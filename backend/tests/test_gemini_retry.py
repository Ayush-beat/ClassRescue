import asyncio
import json
import logging
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import gemini_client


def _make_response(status_code: int, body: dict) -> httpx.Response:
    return httpx.Response(
        status_code=status_code,
        json=body,
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/models/test:generateContent"),
    )


def _ok_json_response(payload_dict: dict) -> httpx.Response:
    return _make_response(
        200,
        {
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": json.dumps(payload_dict)}],
                    }
                }
            ]
        },
    )


def test_retry_on_503_then_success_primary(caplog):
    gemini_client._available_models_cache = None
    calls = []
    sleeps = []

    async def fake_post(self, url, json=None, headers=None):
        calls.append(url)
        if len(calls) < 3:
            return _make_response(503, {"error": {"message": "This model is currently experiencing high demand."}})
        return _ok_json_response({"ok": True})

    async def fake_sleep(delay):
        sleeps.append(delay)

    with (
        patch.object(gemini_client, "get_gemini_api_key", return_value="SECRET_TEST_KEY_999"),
        patch.object(gemini_client, "get_gemini_model", return_value="gemini-3.5-flash-lite"),
        patch.object(gemini_client, "get_gemini_fallback_model", return_value="gemini-3.1-flash-lite"),
        patch.object(gemini_client, "get_gemini_max_retries", return_value=3),
        patch.object(httpx.AsyncClient, "post", new=fake_post),
        patch.object(asyncio, "sleep", new=fake_sleep),
        caplog.at_level(logging.INFO, logger="classrescue.gemini"),
    ):
        out = asyncio.run(gemini_client._call_gemini("sys", "user", expect_json=True))

    assert json.loads(out) == {"ok": True}
    assert len(calls) == 3
    assert all("gemini-3.5-flash-lite" in u for u in calls)
    # 1st retry ~2s, 2nd retry ~4s
    assert 1.8 <= sleeps[0] <= 2.3
    assert 3.6 <= sleeps[1] <= 4.6
    # Never log API key!
    assert "SECRET_TEST_KEY_999" not in caplog.text
    assert "model=gemini-3.5-flash-lite" in caplog.text
    assert "status=503" in caplog.text
    assert "duration_ms=" in caplog.text


def test_switch_to_verified_fallback_on_final_retry():
    gemini_client._available_models_cache = None
    post_urls = []
    sleeps = []

    async def fake_get(self, url, headers=None, timeout=None):
        return _make_response(
            200,
            {
                "models": [
                    {
                        "name": "models/gemini-3.1-flash-lite",
                        "supportedGenerationMethods": ["generateContent"],
                    }
                ]
            },
        )

    async def fake_post(self, url, json=None, headers=None):
        post_urls.append(url)
        if "gemini-3.5-flash-lite" in url:
            return _make_response(503, {"error": {"message": "High demand"}})
        return _ok_json_response({"fallback": "ok"})

    async def fake_sleep(delay):
        sleeps.append(delay)

    with (
        patch.object(gemini_client, "get_gemini_api_key", return_value="SECRET_TEST_KEY"),
        patch.object(gemini_client, "get_gemini_model", return_value="gemini-3.5-flash-lite"),
        patch.object(gemini_client, "get_gemini_fallback_model", return_value="gemini-3.1-flash-lite"),
        patch.object(gemini_client, "get_gemini_max_retries", return_value=3),
        patch.object(httpx.AsyncClient, "get", new=fake_get),
        patch.object(httpx.AsyncClient, "post", new=fake_post),
        patch.object(asyncio, "sleep", new=fake_sleep),
    ):
        out = asyncio.run(gemini_client._call_gemini("sys", "user", expect_json=True))

    assert json.loads(out) == {"fallback": "ok"}
    # 1 initial + 2 retries on primary + 1 final retry on verified fallback = 4 calls total
    assert len(post_urls) == 4
    assert all("gemini-3.5-flash-lite" in u for u in post_urls[:3])
    assert "gemini-3.1-flash-lite" in post_urls[3]
    assert 1.8 <= sleeps[0] <= 2.3
    assert 3.6 <= sleeps[1] <= 4.6
    assert 7.2 <= sleeps[2] <= 9.2


def test_unverified_fallback_not_used_and_exhaustion_message():
    gemini_client._available_models_cache = None
    post_urls = []

    async def fake_get(self, url, headers=None, timeout=None):
        # Fallback model is NOT listed as available
        return _make_response(200, {"models": []})

    async def fake_post(self, url, json=None, headers=None):
        post_urls.append(url)
        return _make_response(429, {"error": {"message": "Rate limit exceeded"}})

    with (
        patch.object(gemini_client, "get_gemini_api_key", return_value="SECRET_TEST_KEY"),
        patch.object(gemini_client, "get_gemini_model", return_value="gemini-3.5-flash-lite"),
        patch.object(gemini_client, "get_gemini_fallback_model", return_value="nonexistent-model"),
        patch.object(gemini_client, "get_gemini_max_retries", return_value=3),
        patch.object(httpx.AsyncClient, "get", new=fake_get),
        patch.object(httpx.AsyncClient, "post", new=fake_post),
        patch.object(asyncio, "sleep", new=AsyncMock()),
    ):
        try:
            asyncio.run(gemini_client._call_gemini("sys", "user"))
            raise AssertionError("Expected GeminiUnavailableError")
        except gemini_client.GeminiUnavailableError as exc:
            assert str(exc) == "AI service is temporarily unavailable. Please try again shortly."

    assert len(post_urls) == 4
    assert all("nonexistent-model" not in u for u in post_urls)


def test_retry_on_timeout():
    gemini_client._available_models_cache = None
    calls = 0

    async def fake_post(self, url, json=None, headers=None):
        nonlocal calls
        calls += 1
        if calls == 1:
            raise httpx.ReadTimeout("timed out")
        return _ok_json_response({"recovered": True})

    with (
        patch.object(gemini_client, "get_gemini_api_key", return_value="SECRET_TEST_KEY"),
        patch.object(gemini_client, "get_gemini_model", return_value="gemini-3.5-flash-lite"),
        patch.object(gemini_client, "get_gemini_fallback_model", return_value=""),
        patch.object(gemini_client, "get_gemini_max_retries", return_value=3),
        patch.object(httpx.AsyncClient, "post", new=fake_post),
        patch.object(asyncio, "sleep", new=AsyncMock()),
    ):
        out = asyncio.run(gemini_client._call_gemini("sys", "user"))
    assert json.loads(out) == {"recovered": True}
    assert calls == 2


def test_invalid_api_key_fails_fast_without_retry():
    calls = 0

    async def fake_post(self, url, json=None, headers=None):
        nonlocal calls
        calls += 1
        return _make_response(400, {"error": {"message": "API key not valid. Please pass a valid API key."}})

    with (
        patch.object(gemini_client, "get_gemini_api_key", return_value="BAD_KEY"),
        patch.object(gemini_client, "get_gemini_model", return_value="gemini-3.5-flash-lite"),
        patch.object(httpx.AsyncClient, "post", new=fake_post),
    ):
        try:
            asyncio.run(gemini_client._call_gemini("sys", "user"))
            raise AssertionError("Expected GeminiAuthError")
        except gemini_client.GeminiAuthError:
            pass
    assert calls == 1


def test_invalid_model_fails_fast_without_retry():
    calls = 0

    async def fake_post(self, url, json=None, headers=None):
        nonlocal calls
        calls += 1
        return _make_response(404, {"error": {"message": "Model not found"}})

    with (
        patch.object(gemini_client, "get_gemini_api_key", return_value="KEY"),
        patch.object(gemini_client, "get_gemini_model", return_value="bad-model"),
        patch.object(httpx.AsyncClient, "post", new=fake_post),
    ):
        try:
            asyncio.run(gemini_client._call_gemini("sys", "user"))
            raise AssertionError("Expected GeminiModelError")
        except gemini_client.GeminiModelError:
            pass
    assert calls == 1
