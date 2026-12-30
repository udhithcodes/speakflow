import os
from typing import Generator, Optional
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.exceptions import ServiceNotConfiguredError


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for all SpeakFlow models."""


_engine: Optional[Engine] = None
_session_factory: Optional[sessionmaker[Session]] = None


def build_engine(database_url: str) -> Engine:
    connect_args = {}
    kwargs: dict = {"pool_pre_ping": True}

    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    elif os.environ.get("VERCEL"):
        # Serverless functions work cleanly with Neon's pooler using NullPool.
        kwargs["poolclass"] = NullPool
    else:
        # Neon Serverless PostgreSQL closes idle connections; recycle + pre_ping prevents stale pool errors.
        kwargs["pool_recycle"] = 300
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10

    return create_engine(database_url, connect_args=connect_args, **kwargs)


def init_engine(database_url: Optional[str] = None) -> Optional[Engine]:
    global _engine, _session_factory
    url = database_url or get_settings().sqlalchemy_database_url
    if not url:
        return None
    _engine = build_engine(url)
    _session_factory = sessionmaker(autocommit=False, autoflush=False, bind=_engine)
    return _engine


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        engine = init_engine()
        if engine is None:
            raise ServiceNotConfiguredError(
                service_name="Neon PostgreSQL Database",
                env_hint="DATABASE_URL",
                code="DATABASE_NOT_CONFIGURED",
            )
        return engine
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    global _session_factory
    if _session_factory is None:
        get_engine()
    assert _session_factory is not None
    return _session_factory


def reset_engine() -> None:
    """Reset cached engine and session factory (used in tests)."""
    global _engine, _session_factory
    from app.services.curriculum_cache import invalidate_curriculum_cache

    invalidate_curriculum_cache()
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None


def get_db() -> Generator[Session, None, None]:
    factory = get_session_factory()
    db = factory()
    try:
        yield db
    finally:
        db.close()


def check_database_health() -> bool:
    try:
        engine = get_engine()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
