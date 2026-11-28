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

    kafka_bootstrap: str = ""
    kafka_prefix: str = ""
    kafka_security_protocol: str = "SASL_PLAINTEXT"
    kafka_sasl_mechanism: str = "SCRAM-SHA-512"
    kafka_username: str = ""
    kafka_password: str = ""

    anthropic_api_key: str = ""
    anthropic_model: str = "claude-opus-5-5"


settings = Settings()
