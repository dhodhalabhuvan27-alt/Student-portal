"""SQLAlchemy engine, session factory, upload storage paths, and schema migrations."""

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SQLITE_PATH = BASE_DIR / "platform.db"
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_SQLITE_PATH}")
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads")))
AVATAR_DIR = UPLOAD_DIR / "avatars"


def build_engine(database_url: str = DATABASE_URL):
    """Create a configured SQLAlchemy engine for SQLite or PostgreSQL."""
    is_sqlite = database_url.startswith("sqlite")
    connect_args = {"check_same_thread": False} if is_sqlite else {}
    db_engine = create_engine(database_url, connect_args=connect_args, future=True)

    if is_sqlite:
        @event.listens_for(db_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return db_engine


engine = build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    """Declarative base for ORM models."""


def ensure_schema_migrations(db_engine=engine) -> None:
    """Safely add newly introduced columns to pre-existing SQLite/SQL tables."""
    inspector = inspect(db_engine)
    if not inspector.has_table("students"):
        return

    existing_cols = {col["name"] for col in inspector.get_columns("students")}
    with db_engine.begin() as conn:
        if "photo_filename" not in existing_cols:
            conn.execute(
                text("ALTER TABLE students ADD COLUMN photo_filename VARCHAR(255) NOT NULL DEFAULT ''")
            )
        if "badge_code" not in existing_cols:
            conn.execute(
                text("ALTER TABLE students ADD COLUMN badge_code VARCHAR(32) NOT NULL DEFAULT ''")
            )
        if "id_theme" not in existing_cols:
            conn.execute(
                text("ALTER TABLE students ADD COLUMN id_theme VARCHAR(32) NOT NULL DEFAULT 'cyan'")
            )


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and ensure cleanup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
