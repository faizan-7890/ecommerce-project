"""
Runtime environment helpers shared across the backend.
"""
import os


def is_production() -> bool:
    """APP_ENV wins over NODE_ENV and Railway's RAILWAY_ENVIRONMENT."""
    environment = (
        os.getenv("APP_ENV")
        or os.getenv("NODE_ENV")
        or os.getenv("RAILWAY_ENVIRONMENT")
        or "development"
    )
    return environment.lower() == "production"
