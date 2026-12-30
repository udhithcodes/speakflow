from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, Header, Request
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.exceptions import AuthenticationError, AuthorizationError
from app.core.security import constant_time_equals, hash_token
from app.models import User, UserSession


def _extract_session_token(
    cookie_token: Optional[str], authorization: Optional[str]
) -> Optional[str]:
    if cookie_token:
        return cookie_token
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


def get_current_session(
    request: Request,
    db: Session = Depends(get_db),
    authorization: Optional[str] = Header(default=None),
    x_csrf_token: Optional[str] = Header(default=None),
) -> UserSession:
    settings = get_settings()
    session_cookie = request.cookies.get(settings.SESSION_COOKIE_NAME)
    csrf_cookie = request.cookies.get("speakflow_csrf")
    raw_token = _extract_session_token(session_cookie, authorization)
    if not raw_token:
        raise AuthenticationError("Please sign in with Google to continue.")

    token_hash = hash_token(raw_token)
    session = db.scalar(
        select(UserSession)
        .options(joinedload(UserSession.user))
        .where(UserSession.token_hash == token_hash)
    )
    now = datetime.now(timezone.utc)
    if session is None or session.revoked_at is not None or session.expires_at <= now:
        raise AuthenticationError("Your session has expired. Please sign in again.")

    if not session.user or not session.user.is_active:
        raise AuthenticationError("Account is inactive or unavailable.")

    # Enforce CSRF protection for cookie-authenticated state-changing HTTP calls
    uses_cookie_auth = bool(session_cookie) and not (
        authorization and authorization.lower().startswith("bearer ")
    )
    if uses_cookie_auth and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        if not x_csrf_token or not csrf_cookie:
            raise AuthorizationError("Missing CSRF verification token.", code="CSRF_FAILED")
        if not constant_time_equals(hash_token(x_csrf_token), session.csrf_token_hash):
            raise AuthorizationError("Invalid CSRF verification token.", code="CSRF_FAILED")

    return session


def get_current_user(session: UserSession = Depends(get_current_session)) -> User:
    return session.user


def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise AuthorizationError("Admin privileges are required.", code="ADMIN_REQUIRED")
    return user


def get_current_proctor_or_admin(user: User = Depends(get_current_user)) -> User:
    if user.role not in {"admin", "proctor"}:
        raise AuthorizationError(
            "Proctor or Admin privileges are required.", code="PROCTOR_REQUIRED"
        )
    return user
