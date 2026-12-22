from __future__ import annotations

import asyncio
import json
import logging
import random
import re
import time
from typing import Any

import httpx
from pydantic import ValidationError

from .config import (
    get_gemini_api_key,
    get_gemini_fallback_model,
    get_gemini_max_retries,
    get_gemini_model,
)
from .schemas import EntryChangeProposal, ExtractedDisruption

logger = logging.getLogger("classrescue.gemini")

# Note: ClassRescue calls the Gemini REST API directly with httpx (no google-genai SDK),
# so there is no hidden SDK retry layer and this module owns the sole retry policy.
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}
BACKOFF_BASE_SECONDS = (2.0, 4.0, 8.0)
MODEL_CACHE_TTL_SECONDS = 600.0

_available_models_cache: tuple[float, set[str]] | None = None


class GeminiConfigError(RuntimeError):
    """Raised when GEMINI_API_KEY is missing in the backend environment."""


class GeminiAuthError(RuntimeError):
    """Raised when GEMINI_API_KEY is invalid or lacks permission."""


class GeminiModelError(RuntimeError):
    """Raised when the configured Gemini model name is invalid or unavailable."""


class GeminiUnavailableError(RuntimeError):
    """Raised when transient Gemini failures persist after all retry attempts."""


class GeminiAPIError(RuntimeError):
    """Raised when the Gemini API returns a non-retryable error or invalid payload."""


def _strip_code_fences(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _extract_error_message(response: httpx.Response) -> str:
    detail = response.text[:300]
    try:
        err_json = response.json()
        detail = err_json.get("error", {}).get("message", detail)
    except Exception:
        pass
    return str(detail)


def _is_invalid_api_key(status_code: int, detail: str) -> bool:
    if status_code == 401:
        return True
    lower = detail.lower()
    if status_code in (400, 403) and (
        "api key" in lower
        or "api_key_invalid" in lower
        or "invalid key" in lower
        or "permission denied" in lower
    ):
        return True
    return False


def _is_invalid_model(status_code: int, detail: str) -> bool:
    if status_code == 404:
        return True
    lower = detail.lower()
    return status_code == 400 and (
        "model" in lower and ("not found" in lower or "not supported" in lower or "deprecated" in lower)
    )


def _compute_backoff_seconds(retry_index: int) -> float:
    """
    Compute exponential backoff delay with jitter:
    - retry_index 0 (1st retry): ~2.0s
    - retry_index 1 (2nd retry): ~4.0s
    - retry_index 2 (3rd retry): ~8.0s
    """
    base = (
        BACKOFF_BASE_SECONDS[retry_index]
        if retry_index < len(BACKOFF_BASE_SECONDS)
        else BACKOFF_BASE_SECONDS[-1] * (2 ** (retry_index - len(BACKOFF_BASE_SECONDS) + 1))
    )
    jitter = random.uniform(-0.1, 0.15) * base
    return max(0.5, round(base + jitter, 2))


async def _verify_model_available(
    client: httpx.AsyncClient,
    model_name: str,
    api_key: str,
) -> bool:
    """
    Verify that a fallback model exists and supports generateContent before using it.
    Results are cached in memory for 10 minutes to avoid extra metadata calls.
    Never logs the API key.
    """
    global _available_models_cache
    now = time.monotonic()

    if _available_models_cache and (now - _available_models_cache[0]) < MODEL_CACHE_TTL_SECONDS:
        return model_name in _available_models_cache[1]

    url = "https://generativelanguage.googleapis.com/v1beta/models"
    try:
        resp = await client.get(url, headers={"x-goog-api-key": api_key}, timeout=8.0)
        if resp.status_code != 200:
            logger.warning(
                "Gemini model verification failed model=%s status=%s",
                model_name,
                resp.status_code,
            )
            return False
        models_raw = resp.json().get("models") or []
        valid_models = {
            m.get("name", "").replace("models/", "").strip()
            for m in models_raw
            if isinstance(m, dict)
            and "generateContent" in (m.get("supportedGenerationMethods") or [])
        }
        _available_models_cache = (now, valid_models)
        available = model_name in valid_models
        logger.info(
            "Gemini fallback model verification model=%s available=%s",
            model_name,
            available,
        )
        return available
    except httpx.HTTPError as exc:
        logger.warning(
            "Gemini model verification error model=%s error=%s",
            model_name,
            type(exc).__name__,
        )
        return False


def _select_model_for_attempt(
    primary_model: str,
    fallback_model: str,
    retry_count: int,
    max_retries: int,
    fallback_verified: bool,
) -> str:
    """
    Keep using the primary model for initial attempt and early retries,
    then switch to the verified fallback model on the final retry attempt
    (only after retryable failures on the primary model).
    """
    if (
        fallback_model
        and fallback_model != primary_model
        and fallback_verified
        and retry_count >= max_retries
        and max_retries >= 1
    ):
        return fallback_model
    return primary_model


def _parse_response_text(response: httpx.Response) -> str:
    try:
        data = response.json()
        candidates = data.get("candidates") or []
        if not candidates:
            block_reason = data.get("promptFeedback", {}).get("blockReason", "No candidates returned")
            raise GeminiAPIError(f"Gemini API returned no response ({block_reason}).")
        parts = candidates[0].get("content", {}).get("parts") or []
        text_parts = [p.get("text", "") for p in parts if isinstance(p, dict) and "text" in p]
        raw_text = "\n".join(text_parts).strip()
        if not raw_text:
            raise GeminiAPIError("Gemini API returned an empty response.")
        return raw_text
    except (KeyError, IndexError, ValueError) as exc:
        raise GeminiAPIError(f"Malformed response envelope from Gemini API: {exc}") from exc


async def _call_gemini(
    system_instruction: str,
    user_prompt: str,
    expect_json: bool = False,
    temperature: float = 0.1,
    timeout: float = 25.0,
) -> str:
    api_key = get_gemini_api_key()
    if not api_key:
        raise GeminiConfigError(
            "GEMINI_API_KEY is not configured on the backend server. "
            "Set GEMINI_API_KEY in backend/.env (or environment variables) and retry. "
            "ClassRescue never substitutes hardcoded AI responses."
        )

    primary_model = get_gemini_model()
    fallback_model = get_gemini_fallback_model()
    max_retries = get_gemini_max_retries()

    generation_config: dict[str, Any] = {
        "temperature": temperature,
    }
    if expect_json:
        generation_config["responseMimeType"] = "application/json"

    payload = {
        "systemInstruction": {
            "parts": [{"text": system_instruction}],
        },
        "contents": [
            {
                "role": "user",
                "parts": [{"text": user_prompt}],
            }
        ],
        "generationConfig": generation_config,
    }

    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }

    fallback_checked = False
    fallback_verified = False
    last_status: int | str = "unknown"

    async with httpx.AsyncClient(timeout=timeout) as client:
        for retry_count in range(max_retries + 1):
            # Only verify fallback when we are actually about to consider switching to it
            if (
                retry_count >= max_retries
                and max_retries >= 1
                and fallback_model
                and fallback_model != primary_model
                and not fallback_checked
            ):
                fallback_checked = True
                fallback_verified = await _verify_model_available(
                    client, fallback_model, api_key
                )

            model = _select_model_for_attempt(
                primary_model=primary_model,
                fallback_model=fallback_model,
                retry_count=retry_count,
                max_retries=max_retries,
                fallback_verified=fallback_verified,
            )
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

            started = time.perf_counter()
            should_retry = False

            try:
                response = await client.post(url, json=payload, headers=headers)
                duration_ms = (time.perf_counter() - started) * 1000.0
                status = response.status_code
                last_status = status

                logger.info(
                    "gemini_request model=%s status=%s retry_count=%d duration_ms=%.0f",
                    model,
                    status,
                    retry_count,
                    duration_ms,
                )

                if status == 200:
                    return _parse_response_text(response)

                detail = _extract_error_message(response)

                # Non-retryable configuration errors: fail fast with clear messages
                if _is_invalid_api_key(status, detail):
                    raise GeminiAuthError(
                        "Invalid Gemini API key configuration. Verify GEMINI_API_KEY in backend/.env."
                    )
                if _is_invalid_model(status, detail):
                    raise GeminiModelError(
                        f"Configured Gemini model '{model}' is invalid or unavailable. "
                        "Verify GEMINI_MODEL in backend/.env."
                    )

                if status in RETRYABLE_STATUS_CODES:
                    should_retry = True
                else:
                    raise GeminiAPIError(f"Gemini API returned HTTP {status}: {detail}")

            except httpx.TimeoutException:
                duration_ms = (time.perf_counter() - started) * 1000.0
                last_status = "timeout"
                logger.warning(
                    "gemini_request model=%s status=timeout retry_count=%d duration_ms=%.0f",
                    model,
                    retry_count,
                    duration_ms,
                )
                should_retry = True
            except httpx.RequestError as exc:
                duration_ms = (time.perf_counter() - started) * 1000.0
                last_status = type(exc).__name__
                logger.warning(
                    "gemini_request model=%s status=%s retry_count=%d duration_ms=%.0f",
                    model,
                    last_status,
                    retry_count,
                    duration_ms,
                )
                should_retry = True

            if should_retry and retry_count < max_retries:
                delay = _compute_backoff_seconds(retry_count)
                logger.warning(
                    "Gemini is experiencing high demand. Retrying model_next=%s retry_count=%d/%d delay_s=%.2f last_status=%s",
                    (
                        fallback_model
                        if (
                            retry_count + 1 >= max_retries
                            and fallback_model
                            and fallback_model != primary_model
                        )
                        else primary_model
                    ),
                    retry_count + 1,
                    max_retries,
                    delay,
                    last_status,
                )
                await asyncio.sleep(delay)
                continue

            break

    logger.error(
        "gemini_request_exhausted primary_model=%s fallback_model=%s max_retries=%d last_status=%s",
        primary_model,
        fallback_model if fallback_verified else "none",
        max_retries,
        last_status,
    )
    raise GeminiUnavailableError(
        "AI service is temporarily unavailable. Please try again shortly."
    )


async def extract_disruption(
    message: str,
    known_faculty: list[str],
    known_rooms: list[str],
    known_labs: list[str],
    day_start: str = "10:00",
    day_end: str = "13:00",
    timetable_context: list[dict] | None = None,
) -> ExtractedDisruption:
    """
    Use Google Gemini to extract a validated structured disruption JSON object
    from English, Hindi, or Marathi natural-language text.
    """
    system_instruction = f"""You are a precise academic timetable disruption extraction parser for ClassRescue.
Your ONLY job is to convert the coordinator's natural-language message (which may be in English, Hindi, or Marathi) into a strict JSON object matching this exact schema:
{{
  "resource_type": "teacher" | "room" | "lab" | null,
  "resource_name": string | null,
  "disruption_type": "unavailable" | "relocate" | "delay" | "unknown",
  "start_time": "HH:MM" | null,
  "end_time": "HH:MM" | null,
  "scope": "today" | "period" | "tomorrow" | "unknown",
  "requires_clarification": boolean,
  "clarification_question": string | null,
  "confidence": number between 0 and 1,
  "interpreted_summary": string
}}

Known academic context:
- Schedule day window: {day_start} to {day_end} (24-hour format).
- Known faculty names: {json.dumps(known_faculty)}
- Known classrooms: {json.dumps(known_rooms)}
- Known laboratories: {json.dumps(known_labs)}
- Current timetable entries: {json.dumps(timetable_context or [])}

STRICT EXTRACTION RULES:
1. Map equivalent expressions identically:
   - "Patil sir is on leave after 11", "Patil sir won't be available post 11", "Patil isn't taking classes from 11 onwards"
     -> resource_type="teacher", resource_name="Patil", disruption_type="unavailable", start_time="11:00", end_time="{day_end}", scope="period", requires_clarification=false.
   - "after 12", "post 12", "from 12" -> start_time="12:00", end_time="{day_end}".
   - "10 to 11", "10–11", "at 10" -> start_time="10:00", end_time="11:00".
   - "11 to 12", "11–12", "at 11" -> start_time="11:00", end_time="12:00".
   - "12 to 1", "12–1", "at 12" -> start_time="12:00", end_time="13:00".
   - Remember college daytime hours are morning/early afternoon: "1" means "13:00", "12" means "12:00", "11" means "11:00", "10" means "10:00".
2. Whole-day phrasing:
   - "today", "whole day", "all day", "PCs are down today", "cannot take classes today", "aaj", "poora din"
     -> start_time="{day_start}", end_time="{day_end}", scope="today", requires_clarification=false.
3. Ambiguity — NEVER GUESS missing information:
   - If the message mentions a teacher, room, or lab being unavailable/broken/busy WITHOUT specifying a time range AND WITHOUT saying today/whole day/all day (for example: "Patil sir is unavailable.", "Kulkarni cannot come.", "Room 302 has an issue."):
     SET requires_clarification=true, start_time=null, end_time=null, scope="unknown", and write a short, direct clarification_question asking whether it applies for the whole day or a specific period.
   - If the message refers to an ambiguous subject like "The DBMS lab needs to be shifted" without saying why or whether the faculty/lab is unavailable or what target time is requested, check if a unique resource matches: if clear which entry, still ask what changed (e.g., whether Lab 2 or Kulkarni is unavailable, or which period it should shift to) by setting requires_clarification=true.
   - If no resource can be identified, set requires_clarification=true and ask which faculty member, classroom, or laboratory is affected.
4. Canonical names:
   - Strip honorifics like "sir", "madam", "ma'am", "prof", "dr". Return exact matching name from known lists (e.g. "Patil", "302", "Lab 2").
   - For classrooms use just the room identifier (e.g. "302" not "Room 302").
   - For laboratories use the canonical lab name (e.g. "Lab 2").
5. Return ONLY valid JSON. Do not include markdown fences or commentary."""

    raw_text = await _call_gemini(
        system_instruction=system_instruction,
        user_prompt=f"Coordinator message: {message.strip()}",
        expect_json=True,
        temperature=0.05,
    )

    try:
        parsed = json.loads(_strip_code_fences(raw_text))
    except json.JSONDecodeError as exc:
        raise GeminiAPIError(
            f"Gemini returned invalid JSON during disruption extraction: {exc}"
        ) from exc

    try:
        return ExtractedDisruption.model_validate(parsed)
    except ValidationError as exc:
        raise GeminiAPIError(
            f"Gemini extraction did not match expected schema: {exc}"
        ) from exc


async def generate_student_notices(
    changes: list[EntryChangeProposal],
    disruption_summary: str,
) -> list[dict]:
    """
    Generate short, class-group-ready student notices using Gemini.
    Every notice is strictly grounded in validated change records.
    """
    facts = [
        {
            "class_name": c.class_name,
            "subject": c.subject,
            "previous_time": c.before_slot_label,
            "new_time": c.after_slot_label,
            "previous_faculty": c.before_faculty,
            "new_faculty": c.after_faculty,
            "previous_room": c.before_room,
            "new_room": c.after_room,
            "changed_fields": c.changed_fields,
        }
        for c in changes
    ]

    system_instruction = """You write concise, professional, accurate student timetable announcements for a college class group.
Rules:
- Return ONLY a JSON array of objects, one per changed lecture:
  [{"class_name": "...", "subject": "...", "time_slot": "...", "message": "..."}]
- Each message must clearly state: affected class, subject, time slot, and the new faculty and/or room (and new time if moved).
- Keep each message under 2 sentences, crisp, polite, and suitable to copy-paste into a class group.
- Do NOT invent names, rooms, dates, or contact details.
- Do NOT claim the message was already sent via WhatsApp or email.
- Start each message with "Notice:"."""

    user_prompt = (
        f"Disruption context: {disruption_summary}\n"
        f"Validated timetable changes: {json.dumps(facts)}"
    )

    raw_text = await _call_gemini(
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        expect_json=True,
        temperature=0.2,
    )

    parsed = json.loads(_strip_code_fences(raw_text))
    if not isinstance(parsed, list):
        raise GeminiAPIError("Expected a JSON array of notices from Gemini.")

    results: list[dict] = []
    for item in parsed:
        if not isinstance(item, dict) or not item.get("message"):
            continue
        results.append(
            {
                "class_name": str(item.get("class_name", "")),
                "subject": str(item.get("subject", "")),
                "time_slot": str(item.get("time_slot", "")),
                "message": str(item.get("message", "")).strip(),
                "source": "gemini",
            }
        )
    if not results:
        raise GeminiAPIError("Gemini returned zero valid notice objects.")
    return results


def build_grounded_notice(change: EntryChangeProposal) -> dict:
    """Deterministic factual notice formatted strictly from validated database state."""
    subject = change.subject
    cls = change.class_name
    parts: list[str] = []

    time_changed = "time" in change.changed_fields
    faculty_changed = "faculty" in change.changed_fields
    room_changed = "room" in change.changed_fields

    room_label = (
        change.after_room
        if change.after_room.lower().startswith("lab")
        else f"Room {change.after_room}"
    )

    if time_changed:
        parts.append(
            f"Notice: {cls} {subject} originally scheduled for {change.before_slot_label} "
            f"has been moved to {change.after_slot_label} in {room_label}, "
            f"conducted by {change.after_faculty} sir."
        )
    elif faculty_changed and not room_changed:
        parts.append(
            f"Notice: {cls} {subject} scheduled for {change.after_slot_label} "
            f"will now be conducted by {change.after_faculty} sir in {room_label}."
        )
    elif room_changed and not faculty_changed:
        parts.append(
            f"Notice: {cls} {subject} scheduled for {change.after_slot_label} "
            f"with {change.after_faculty} sir has been shifted to {room_label}."
        )
    else:
        parts.append(
            f"Notice: {cls} {subject} scheduled for {change.after_slot_label} "
            f"will now be conducted by {change.after_faculty} sir in {room_label}."
        )

    parts.append("Please follow the updated timetable.")
    return {
        "class_name": cls,
        "subject": subject,
        "time_slot": change.after_slot_label,
        "message": " ".join(parts),
        "source": "structured",
    }


async def answer_schedule_query(question: str, context: dict) -> str:
    """Answer coordinator schedule questions strictly grounded in live DB context."""
    system_instruction = """You are ClassRescue's academic schedule query assistant.
Answer the coordinator's question concisely and accurately using ONLY the live JSON database snapshot provided.
Rules:
- Never invent faculty, rooms, availability windows, or changes not present in the snapshot.
- If a teacher or room has no explicitly listed free period for a requested time, state that explicitly.
- Be brief, direct, and structured (bullet points if listing multiple items).
- Plain text only (no markdown headings, no emojis)."""

    user_prompt = (
        f"Live schedule snapshot:\n{json.dumps(context)}\n\n"
        f"Coordinator question: {question.strip()}"
    )

    return await _call_gemini(
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        expect_json=False,
        temperature=0.1,
    )
