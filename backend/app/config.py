import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    APP_NAME: str = "ClassRescue"
    DEPARTMENT_NAME: str = os.getenv(
        "DEPARTMENT_NAME", "Department of Computer Engineering"
    )
    INSTITUTION_NAME: str = os.getenv(
        "INSTITUTION_NAME", "JSPM's Rajarshi Shahu College of Engineering, Pune"
    )
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
    GEMINI_FALLBACK_MODEL: str = os.getenv(
        "GEMINI_FALLBACK_MODEL", "gemini-3.1-flash-lite"
    ).strip()
    GEMINI_MAX_RETRIES: int = int(os.getenv("GEMINI_MAX_RETRIES", "3"))
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL", f"sqlite:///{(BASE_DIR / 'classrescue.db').as_posix()}"
    )
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
        ).split(",")
        if origin.strip()
    ]


def get_gemini_api_key() -> str:
    """Always re-read from environment/.env so runtime configuration updates are visible."""
    load_dotenv(BASE_DIR / ".env", override=False)
    return os.getenv("GEMINI_API_KEY", "").strip()


def get_gemini_model() -> str:
    load_dotenv(BASE_DIR / ".env", override=False)
    return os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()


def get_gemini_fallback_model() -> str:
    load_dotenv(BASE_DIR / ".env", override=False)
    return os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.1-flash-lite").strip()


def get_gemini_max_retries() -> int:
    load_dotenv(BASE_DIR / ".env", override=False)
    raw = os.getenv("GEMINI_MAX_RETRIES", "3").strip()
    try:
        return max(0, min(int(raw), 5))
    except ValueError:
        return 3


settings = Settings()
