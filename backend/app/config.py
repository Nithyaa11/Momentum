from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """App settings, read from environment variables or a .env file."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Momentum API"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://momentum:momentum@localhost:5433/momentum"
    # Separate database for pytest; created automatically and wiped every test run
    test_database_url: str = "postgresql+psycopg://momentum:momentum@localhost:5433/momentum_test"
    cors_origins: list[str] = ["http://localhost:5173"]

    # LLM (Gemini). Without a key the app still works; AI features fall back or say so.
    gemini_api_key: str | None = None
    # Routing: "cheap" for simple, high-volume calls; "strong" when deeper reasoning pays off.
    # Fixed versions (not "-latest" aliases) so prompts behave the same until we choose to move.
    # Both use flash-lite for now: on the free tier (Dec 2026) gemini-3.5-flash kept failing with
    # "high demand" 503s and timeouts, while flash-lite answered in ~1 s, JSON output included.
    # Point the strong tier at a bigger model in .env once it's reliable.
    llm_cheap_model: str = "gemini-3.5-flash-lite"
    llm_strong_model: str = "gemini-3.5-flash-lite"
    llm_timeout_seconds: float = 30
    llm_max_retries: int = 2  # extra attempts on rate limits and server errors


@lru_cache
def get_settings() -> Settings:
    return Settings()
