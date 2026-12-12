"""Application configuration loaded from environment variables or local defaults."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    app_name: str = "ConnectMeet API"
    database_url: str = "sqlite:///./zoom_clone.db"
    frontend_url: str = "http://localhost:3000"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000,http://172.20.10.2:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
