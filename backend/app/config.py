from pydantic_settings import BaseSettings, SettingsConfigDict

from . import ROOT


class Settings(BaseSettings):
    """All configuration comes from environment variables or a private .env (never committed)."""

    model_config = SettingsConfigDict(env_file=ROOT / ".env", env_prefix="FP_", extra="ignore")

    database_url: str = f"sqlite:///{ROOT / 'fleetpulse.db'}"
    # "local": run the processor in-process (dev). "kafka": consume Condense output topics.
    mode: str = "local"
    sim_speed: float = 4.0  # scenario seconds per wall-clock second
    sim_autostart: bool = True
    ui_url: str = "http://localhost:5173/command"  # where /app and / redirect when landing/dist is not built
    sim_autoloop_s: float = 30.0  # restart the scenario this many seconds after it ends: Kafka never goes quiet
    live_weather_s: float = 180.0  # real Open-Meteo weather + air quality into raw.context this often

    kafka_bootstrap: str = ""
    kafka_prefix: str = ""
    kafka_security_protocol: str = "SASL_PLAINTEXT"
    kafka_sasl_mechanism: str = "SCRAM-SHA-512"
    kafka_username: str = ""
    kafka_password: str = ""

    anthropic_api_key: str = ""
    anthropic_model: str = "claude-opus-5-5"


settings = Settings()
