import os
from datetime import datetime, timezone
from urllib.parse import urlencode, urlparse

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_session, get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.exceptions import AuthenticationError
from app.core.rate_limit import rate_limit_dependency
from app.core.security import (
    constant_time_equals,
    generate_opaque_token,
    generate_pkce_pair,
    hash_token,
    session_expiry,
    sign_oauth_state_payload,
    verify_oauth_state_payload,
)
from app.models import (
    AuthAccount,
    LearningStreak,
    SpeakingRecording,
    User,
    UserPreference,
    UserProfile,
    UserSession,
    VoiceMessage,
)
from app.schemas.auth import AuthMeResponse, UserOut, UserPreferenceOut, UserProfileOut
from app.schemas.common import MessageResponse
from app.services.google_oauth import GoogleOAuthService
from app.services.progress_service import ensure_default_enrollment
from app.services.storage import PrivateAudioStorage

router = APIRouter(prefix="/auth", tags=["Authentication"])
OAUTH_COOKIE_NAME = "speakflow_oauth_tx"


def _is_https_request(request: Request, settings) -> bool:
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    return bool(settings.COOKIE_SECURE or proto == "https" or request.url.scheme == "https")


def _resolve_frontend_base(request: Request, settings) -> str:
    configured = settings.FRONTEND_URL.rstrip("/")
    allowed = {configured}
    for origin in settings.cors_origin_list:
        cleaned = origin.rstrip("/")
        if cleaned:
            allowed.add(cleaned)

    for header_name in ("origin", "referer"):
        raw = request.headers.get(header_name, "").strip()
        if raw:
            parsed = urlparse(raw)
            if parsed.scheme and parsed.netloc:
                candidate = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
                if candidate in allowed or (
                    bool(os.environ.get("VERCEL"))
                    and parsed.scheme == "https"
                    and parsed.netloc.endswith(".vercel.app")
                    and parsed.netloc.startswith("speakflow")
                ):
                    return candidate
    return configured


def _set_auth_cookies(
    response: Response, raw_session: str, raw_csrf: str, secure_cookie: bool
) -> None:
    settings = get_settings()
    max_age = settings.SESSION_TTL_HOURS * 3600
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=raw_session,
        httponly=True,
        secure=secure_cookie,
        samesite=settings.COOKIE_SAMESITE,  # type: ignore[arg-type]
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key="speakflow_csrf",
        value=raw_csrf,
        httponly=False,
        secure=secure_cookie,
        samesite=settings.COOKIE_SAMESITE,  # type: ignore[arg-type]
        max_age=max_age,
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(key=settings.SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(key="speakflow_csrf", path="/")


@router.get(
    "/google/login",
    dependencies=[Depends(rate_limit_dependency("oauth_login", max_requests=20, window_seconds=60))],
)
def google_login(request: Request):
    settings = get_settings()
    oauth = GoogleOAuthService(settings)
    oauth.ensure_configured()

    frontend_base = _resolve_frontend_base(request, settings)
    configured_redirect = settings.GOOGLE_REDIRECT_URI.strip()
    effective_redirect_uri = (
        f"{frontend_base}/api/v1/auth/google/callback"
        if os.environ.get("VERCEL")
        and frontend_base.startswith("https://")
        and ("localhost" in configured_redirect or "127.0.0.1" in configured_redirect)
        else configured_redirect
    )

    state = generate_opaque_token(24)
    nonce = generate_opaque_token(24)
    code_verifier, code_challenge = generate_pkce_pair()

    auth_url = oauth.build_authorization_url(
        state=state,
        nonce=nonce,
        code_challenge=code_challenge,
        redirect_uri=effective_redirect_uri,
    )
    signed_tx = sign_oauth_state_payload(
        {
            "state": state,
            "nonce": nonce,
            "code_verifier": code_verifier,
            "frontend_base": frontend_base,
            "redirect_uri": effective_redirect_uri,
        },
        settings=settings,
    )

    redirect = RedirectResponse(url=auth_url, status_code=302)
    redirect.set_cookie(
        key=OAUTH_COOKIE_NAME,
        value=signed_tx,
        httponly=True,
        secure=_is_https_request(request, settings),
        samesite="lax",
        max_age=600,
        path="/",
    )
    return redirect


@router.get(
    "/google/callback",
    dependencies=[Depends(rate_limit_dependency("oauth_callback", max_requests=20, window_seconds=60))],
)
async def google_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    tx_cookie = request.cookies.get(OAUTH_COOKIE_NAME)
    tx_data = verify_oauth_state_payload(tx_cookie, settings=settings) if tx_cookie else None
    frontend_base = str((tx_data or {}).get("frontend_base") or _resolve_frontend_base(request, settings)).rstrip("/")

    if error:
        qs = urlencode({"error": f"Google sign-in was cancelled or denied ({error})."})
        return RedirectResponse(url=f"{frontend_base}/login?{qs}", status_code=302)

    if not code or not state:
        raise AuthenticationError("Missing Google OAuth authorization code or state.")

    if not tx_cookie:
        raise AuthenticationError("OAuth session expired. Please try signing in again.")

    if not tx_data or not constant_time_equals(str(tx_data.get("state", "")), state):
        raise AuthenticationError("Invalid OAuth state parameter.", code="INVALID_OAUTH_STATE")

    oauth = GoogleOAuthService(settings)
    effective_redirect_uri = str(
        tx_data.get("redirect_uri") or settings.GOOGLE_REDIRECT_URI
    )
    if effective_redirect_uri != settings.GOOGLE_REDIRECT_URI:
        claims = await oauth.exchange_code_and_verify(
            code=code,
            code_verifier=str(tx_data["code_verifier"]),
            expected_nonce=str(tx_data["nonce"]),
            redirect_uri=effective_redirect_uri,
        )
    else:
        claims = await oauth.exchange_code_and_verify(
            code=code,
            code_verifier=str(tx_data["code_verifier"]),
            expected_nonce=str(tx_data["nonce"]),
        )

    now = datetime.now(timezone.utc)
    auth_account = db.scalar(
        select(AuthAccount).where(
            AuthAccount.provider == "google",
            AuthAccount.provider_account_id == claims.sub,
        )
    )

    if auth_account is not None:
        user = db.scalar(select(User).where(User.id == auth_account.user_id))
        if user is None:
            raise AuthenticationError("User record linked to Google account was not found.")
        user.email = claims.email
        user.email_verified = claims.email_verified
        user.full_name = claims.full_name
        user.first_name = claims.first_name
        user.last_name = claims.last_name
        if claims.avatar_url:
            user.avatar_url = claims.avatar_url
        if claims.email in settings.admin_email_set:
            user.role = "admin"
        auth_account.email = claims.email
        auth_account.last_login_at = now
    else:
        # Check if email exists (only link if Google verified email)
        user = db.scalar(select(User).where(User.email == claims.email))
        if user is None:
            role = "admin" if claims.email in settings.admin_email_set else "learner"
            user = User(
                email=claims.email,
                email_verified=claims.email_verified,
                full_name=claims.full_name,
                first_name=claims.first_name,
                last_name=claims.last_name,
                avatar_url=claims.avatar_url,
                role=role,
                is_active=True,
                onboarding_completed=False,
            )
            db.add(user)
            db.flush()

            db.add(
                UserProfile(
                    user_id=user.id,
                    display_name=claims.first_name or claims.full_name,
                    current_level="beginner",
                    learning_goal="Speak English confidently",
                    preferred_explanation_language="english",
                    daily_study_minutes=30,
                    focus_skill="speaking",
                )
            )
            db.add(UserPreference(user_id=user.id))
            db.add(LearningStreak(user_id=user.id, current_streak=0, longest_streak=0))

        db.add(
            AuthAccount(
                user_id=user.id,
                provider="google",
                provider_account_id=claims.sub,
                email=claims.email,
                last_login_at=now,
            )
        )

    ensure_default_enrollment(db, user.id)

    raw_session = generate_opaque_token(48)
    raw_csrf = generate_opaque_token(32)
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=hash_token(raw_session),
            csrf_token_hash=hash_token(raw_csrf),
            expires_at=session_expiry(settings.SESSION_TTL_HOURS),
            user_agent=request.headers.get("user-agent", "")[:512],
            ip_address=request.client.host if request.client else None,
        )
    )
    db.commit()

    target_path = "/dashboard" if user.onboarding_completed else "/onboarding"
    redirect = RedirectResponse(url=f"{frontend_base}{target_path}", status_code=302)
    redirect.delete_cookie(key=OAUTH_COOKIE_NAME, path="/")
    _set_auth_cookies(
        redirect,
        raw_session,
        raw_csrf,
        secure_cookie=_is_https_request(request, settings),
    )
    return redirect


@router.get("/me", response_model=AuthMeResponse)
def get_me(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthMeResponse:
    row = db.execute(
        select(UserProfile, UserPreference)
        .outerjoin(UserPreference, UserPreference.user_id == UserProfile.user_id)
        .where(UserProfile.user_id == current_user.id)
    ).first()
    profile = row[0] if row else None
    prefs = row[1] if row else None
    if profile is None:
        profile = UserProfile(user_id=current_user.id, display_name=current_user.full_name)
        db.add(profile)
    if prefs is None:
        prefs = db.scalar(select(UserPreference).where(UserPreference.user_id == current_user.id))
    if prefs is None:
        prefs = UserPreference(user_id=current_user.id)
        db.add(prefs)
    if db.new:
        db.commit()
        db.refresh(profile)
        db.refresh(prefs)

    return AuthMeResponse(
        user=UserOut.model_validate(current_user),
        profile=UserProfileOut.model_validate(profile),
        preferences=UserPreferenceOut.model_validate(prefs),
        csrf_token=request.cookies.get("speakflow_csrf"),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(
    response: Response,
    session: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> MessageResponse:
    session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    _clear_auth_cookies(response)
    return MessageResponse(message="Signed out successfully.")


@router.delete("/account", response_model=MessageResponse)
def delete_account(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    storage = PrivateAudioStorage()
    recordings = db.scalars(
        select(SpeakingRecording).where(SpeakingRecording.user_id == current_user.id)
    ).all()
    for rec in recordings:
        storage.delete_audio(rec.storage_key)

    voice_msgs = db.scalars(
        select(VoiceMessage).where(VoiceMessage.user_id == current_user.id)
    ).all()
    for vm in voice_msgs:
        storage.delete_audio(vm.storage_key)

    db.delete(current_user)
    db.commit()
    _clear_auth_cookies(response)
    return MessageResponse(message="Your SpeakFlow account and all stored voice recordings have been permanently deleted.")
