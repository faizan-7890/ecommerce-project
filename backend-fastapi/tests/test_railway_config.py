import config
import database
import main


def test_resolve_database_url_normalizes_railway_mysql_scheme(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "mysql://user:pass@mysql.railway.internal:3306/railway")
    monkeypatch.delenv("MYSQL_URL", raising=False)
    assert database.resolve_database_url() == "mysql+pymysql://user:pass@mysql.railway.internal:3306/railway"


def test_resolve_database_url_falls_back_to_mysql_url(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("MYSQL_URL", "mysql://root:pw@host:3306/railway")
    assert database.resolve_database_url() == "mysql+pymysql://root:pw@host:3306/railway"


def test_resolve_database_url_prefers_explicit_database_url(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "sqlite:///./custom.db")
    monkeypatch.setenv("MYSQL_URL", "mysql://root:pw@host:3306/railway")
    assert database.resolve_database_url() == "sqlite:///./custom.db"


def test_get_allowed_origins_parses_and_strips_slashes(monkeypatch):
    monkeypatch.setenv("FRONTEND_URL", "https://veloce.up.railway.app/")
    monkeypatch.setenv("CORS_ORIGINS", "https://custom.shop/, http://localhost:3000")
    assert main.get_allowed_origins() == [
        "https://veloce.up.railway.app",
        "https://custom.shop",
        "http://localhost:3000",
    ]


def test_is_production_supports_railway_environment(monkeypatch):
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.delenv("NODE_ENV", raising=False)
    monkeypatch.setenv("RAILWAY_ENVIRONMENT", "production")
    assert config.is_production() is True

    monkeypatch.setenv("APP_ENV", "development")
    assert config.is_production() is False
