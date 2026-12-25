"""Application configuration using Pydantic v2 settings."""

from functools import lru_cache
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated application settings loaded from environment / .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = Field(default="Twiggy Genie API", min_length=1)
    app_env: str = Field(default="development")
    debug: bool = Field(default=False)
    api_v1_prefix: str = Field(default="/api/v1")
    database_url: str = Field(..., min_length=1)
    jwt_secret_key: str = Field(..., min_length=16)
    jwt_algorithm: str = Field(default="HS256")
    jwt_expire_minutes: int = Field(default=60, ge=1, le=10080)
    gemini_api_key: str | None = Field(default=None)
    gemini_model: str = Field(default="gemini-2.5-flash")
    llm_timeout_seconds: int = Field(default=30, ge=5, le=120)
    llm_fallback_enabled: bool = Field(default=True)
    groq_api_key: str | None = Field(default=None)
    groq_model: str = Field(default="llama-3.3-70b-versatile")
    openrouter_api_key: str | None = Field(default=None)
    openrouter_model: str = Field(default="google/gemini-2.0-flash-001")
    cors_origins: list[str] = Field(
        default=["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    auth_cookie_name: str = Field(default="twiggy_access_token")
    auth_cookie_secure: bool = Field(default=False)
    auth_cookie_samesite: str = Field(default="lax")
    rate_limit_enabled: bool = Field(default=True)
    rate_limit_auth_per_minute: int = Field(default=20, ge=1)
    rate_limit_eval_per_minute: int = Field(default=120, ge=1)
    rate_limit_ai_per_minute: int = Field(default=30, ge=1)
    rate_limit_order_per_minute: int = Field(default=20, ge=1)
    trust_proxy_headers: bool = Field(default=False)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: object) -> object:
        if isinstance(v, str):
            raw = v.strip()
            if raw.startswith("["):
                return v
            return [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
        return v

    @field_validator("cors_origins")
    @classmethod
    def validate_cors_origins(cls, v: list[str]) -> list[str]:
        cleaned = [origin.strip().rstrip("/") for origin in v if origin.strip()]
        if "*" in cleaned:
            raise ValueError("Wildcard '*' CORS origin is forbidden with credentials")
        return cleaned

    @field_validator("app_env")
    @classmethod
    def validate_app_env(cls, v: str) -> str:
        allowed = {"development", "test", "staging", "production"}
        if v not in allowed:
            raise ValueError(f"app_env must be one of {sorted(allowed)}")
        return v

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, v: str) -> str:
        if not v.startswith(("postgresql+psycopg://", "postgresql://", "sqlite://")):
            raise ValueError("database_url must be a valid PostgreSQL or SQLite URL")
        return v


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
