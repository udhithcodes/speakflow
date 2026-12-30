import logging
import os
import socket
import threading
import time
from typing import Any, Generator, Optional

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.exceptions import ServiceNotConfiguredError

logger = logging.getLogger("speakflow.database")

_HOST_IP_CACHE_TTL_SECONDS = 15 * 60
_HOST_IP_LOCK = threading.Lock()
_HOST_IP_CACHE: dict[str, tuple[str, float]] = {}

_TRANSIENT_DNS_MARKERS = (
    "nodename nor servname provided",
    "temporary failure in name resolution",
    "name or service not known",
    "could not translate host name",
    "[errno 8]",
    "getaddrinfo failed",
)


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for all SpeakFlow models."""


_engine: Optional[Engine] = None
_session_factory: Optional[sessionmaker[Session]] = None


def _is_transient_dns_error(exc: Exception) -> bool:
    message = str(exc).lower()
    return any(marker in message for marker in _TRANSIENT_DNS_MARKERS)


def _get_cached_hostaddr(host: str) -> Optional[str]:
    now = time.monotonic()
    with _HOST_IP_LOCK:
        entry = _HOST_IP_CACHE.get(host)
        if not entry:
            return None
        ip, expires_at = entry
        if now >= expires_at:
            _HOST_IP_CACHE.pop(host, None)
            return None
        return ip


def _set_cached_hostaddr(host: str, ip: str) -> None:
    with _HOST_IP_LOCK:
        _HOST_IP_CACHE[host] = (ip, time.monotonic() + _HOST_IP_CACHE_TTL_SECONDS)


def _clear_cached_hostaddr(host: Optional[str] = None) -> None:
    with _HOST_IP_LOCK:
        if host is None:
            _HOST_IP_CACHE.clear()
        else:
            _HOST_IP_CACHE.pop(host, None)


def _resolve_ipv4_with_retry(host: str, port: int) -> Optional[str]:
    """Resolve hostname preferring IPv4 to bypass flaky IPv6/router DNS paths."""
    delays = (0.0, 0.15, 0.3)
    for index, delay in enumerate(delays):
        if delay > 0:
            time.sleep(delay)
        families = (
            (socket.AF_INET,)
            if index < len(delays) - 1
            else (socket.AF_INET, socket.AF_UNSPEC)
        )
        for family in families:
            try:
                infos = socket.getaddrinfo(host, port, family=family, type=socket.SOCK_STREAM)
                if infos:
                    ip = infos[0][4][0]
                    if ip:
                        return str(ip)
            except OSError:
                continue
    return None


def connect_with_dns_resilience(dialect: Any, cargs: tuple[Any, ...], cparams: dict[str, Any]) -> Any:
    """Connect to PostgreSQL with DNS retry and cached hostaddr fallback while preserving host SNI."""
    params = dict(cparams)
    host = params.get("host")
    port = int(params.get("port") or 5432)

    if not host or "hostaddr" in params:
        return dialect.connect(*cargs, **params)

    try:
        conn = dialect.connect(*cargs, **params)
        hostaddr = getattr(getattr(conn, "info", None), "hostaddr", None)
        if hostaddr:
            _set_cached_hostaddr(str(host), str(hostaddr))
        return conn
    except Exception as exc:
        if not _is_transient_dns_error(exc):
            raise

        host_str = str(host)
        logger.warning("Transient DNS resolution failure for PostgreSQL host %s: %s", host_str, exc)

        resolved_ip = _resolve_ipv4_with_retry(host_str, port)
        if resolved_ip:
            _set_cached_hostaddr(host_str, resolved_ip)
            return dialect.connect(*cargs, **{**params, "hostaddr": resolved_ip})

        cached_ip = _get_cached_hostaddr(host_str)
        if cached_ip:
            logger.warning("Using cached hostaddr %s for PostgreSQL host %s", cached_ip, host_str)
            try:
                return dialect.connect(*cargs, **{**params, "hostaddr": cached_ip})
            except Exception:
                _clear_cached_hostaddr(host_str)
                raise

        raise


def build_engine(database_url: str) -> Engine:
    connect_args: dict[str, Any] = {}
    kwargs: dict[str, Any] = {"pool_pre_ping": True}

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

    if not database_url.startswith("sqlite"):
        connect_args.setdefault("connect_timeout", 10)

    engine = create_engine(database_url, connect_args=connect_args, **kwargs)

    if not database_url.startswith("sqlite"):
        @event.listens_for(engine, "do_connect")
        def _on_do_connect(
            dialect: Any,
            _conn_rec: Any,
            cargs: tuple[Any, ...],
            cparams: dict[str, Any],
        ) -> Any:
            return connect_with_dns_resilience(dialect, cargs, cparams)

    return engine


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
    _clear_cached_hostaddr()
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
