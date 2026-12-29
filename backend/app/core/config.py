from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application settings loaded strictly from environment variables."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    APP_NAME: str = "SpeakFlow"
    APP_ENV: str = "development"
    DEBUG: bool = False

    DATABASE_URL: str = ""

    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/google/callback"

    SESSION_SECRET: str = "dev-only-change-session-secret-before-production"
    JWT_SECRET: str = "dev-only-change-jwt-secret-before-production"
    SESSION_COOKIE_NAME: str = "speakflow_session"
    SESSION_TTL_HOURS: int = 168
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    AI_PROVIDER: str = ""
    AI_API_KEY: str = ""
    AI_MODEL: str = ""
    AI_BASE_URL: str = ""

    STT_PROVIDER: str = ""
    STT_API_KEY: str = ""
    TTS_PROVIDER: str = ""
    TTS_API_KEY: str = ""
    PRONUNCIATION_PROVIDER: str = ""
    PRONUNCIATION_API_KEY: str = ""

    STORAGE_BACKEND: str = "local"
    LOCAL_STORAGE_DIR: str = str(BACKEND_DIR / "storage" / "recordings")
    S3_BUCKET: str = ""
    S3_REGION: str = ""
    S3_ENDPOINT_URL: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""

    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_URL: str = "http://localhost:8000"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    ADMIN_EMAILS: str = ""

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.ADMIN_EMAILS.split(",") if e.strip()}

    @property
    def is_database_configured(self) -> bool:
        return bool(self.DATABASE_URL.strip())

    @property
    def sqlalchemy_database_url(self) -> str:
        raw = self.DATABASE_URL.strip()
        if not raw:
            return ""
        if raw.startswith("postgres://"):
            return "postgresql+psycopg://" + raw[len("postgres://") :]
        if raw.startswith("postgresql://"):
            return "postgresql+psycopg://" + raw[len("postgresql://") :]
        return raw

    @property
    def is_google_oauth_configured(self) -> bool:
        return bool(
            self.GOOGLE_CLIENT_ID.strip()
            and self.GOOGLE_CLIENT_SECRET.strip()
            and self.GOOGLE_REDIRECT_URI.strip()
        )

    @property
    def is_ai_configured(self) -> bool:
        return bool(self.AI_PROVIDER.strip() and self.AI_API_KEY.strip())

    @property
    def is_stt_configured(self) -> bool:
        if self.STT_PROVIDER.strip() and self.STT_API_KEY.strip():
            return True
        return self.AI_PROVIDER.strip().lower() in {"openai", "openai_compatible"} and bool(
            self.AI_API_KEY.strip()
        )

    @property
    def is_tts_configured(self) -> bool:
        if self.TTS_PROVIDER.strip() and self.TTS_API_KEY.strip():
            return True
        return self.AI_PROVIDER.strip().lower() in {"openai", "openai_compatible"} and bool(
            self.AI_API_KEY.strip()
        )

    @property
    def is_pronunciation_configured(self) -> bool:
        return bool(
            self.PRONUNCIATION_PROVIDER.strip() and self.PRONUNCIATION_API_KEY.strip()
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
