import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from app.core.config import Settings, get_settings


def hash_token(raw_token: str) -> str:
    """Hash opaque session or CSRF tokens with SHA-256 before storing in PostgreSQL."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_opaque_token(nbytes: int = 48) -> str:
    return secrets.token_urlsafe(nbytes)


def generate_pkce_pair() -> Tuple[str, str]:
    """Return (code_verifier, code_challenge_S256) per RFC 7636."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def get_oauth_state_serializer(settings: Optional[Settings] = None) -> URLSafeTimedSerializer:
    cfg = settings or get_settings()
    return URLSafeTimedSerializer(cfg.SESSION_SECRET, salt="speakflow-google-oauth-v1")


def sign_oauth_state_payload(payload: Dict[str, Any], settings: Optional[Settings] = None) -> str:
    serializer = get_oauth_state_serializer(settings)
    return serializer.dumps(payload)


def verify_oauth_state_payload(
    token: str, max_age_seconds: int = 600, settings: Optional[Settings] = None
) -> Optional[Dict[str, Any]]:
    serializer = get_oauth_state_serializer(settings)
    try:
        data = serializer.loads(token, max_age=max_age_seconds)
        return data if isinstance(data, dict) else None
    except (BadSignature, SignatureExpired):
        return None


def session_expiry(ttl_hours: Optional[int] = None) -> datetime:
    hours = ttl_hours if ttl_hours is not None else get_settings().SESSION_TTL_HOURS
    return datetime.now(timezone.utc) + timedelta(hours=hours)
