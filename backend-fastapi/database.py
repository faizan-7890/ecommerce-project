"""
Database configuration — SQLAlchemy engine and session factory for MySQL.
"""
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv()

from config import is_production


def resolve_database_url() -> str:
    """Resolve DATABASE_URL (or Railway's MYSQL_URL) and ensure pymysql driver."""
    raw_url = (
        os.getenv("DATABASE_URL")
        or os.getenv("MYSQL_URL")
        or "mysql+pymysql://root:root@localhost:3306/ecommerce"
    )
    if raw_url.startswith("mysql://"):
        return "mysql+pymysql://" + raw_url[len("mysql://"):]
    return raw_url


DATABASE_URL = resolve_database_url()


def _init_engine():
    if "sqlite" in DATABASE_URL:
        return create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

    # Try connecting to MySQL with 5-second timeout (safe for Railway private network cold starts)
    try:
        my_engine = create_engine(
            DATABASE_URL,
            pool_size=10,
            max_overflow=20,
            pool_pre_ping=True,
            echo=False,
            connect_args={"connect_timeout": 5},
        )
        with my_engine.connect():
            pass
        return my_engine
    except Exception as e:
        # SQLite ignores FOR UPDATE and would silently split data, so never fall back in production
        if is_production():
            raise
        print(f"[WARN] MySQL connection failed ({e}). Falling back to SQLite for local development.")
        return create_engine("sqlite:///./ecommerce.db", connect_args={"check_same_thread": False})


engine = _init_engine()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
