"""Google OAuth 2.0 + OpenID Connect verification service (strictly openid, email, profile scopes)."""

import ssl
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import certifi
import httpx
import jwt
from jwt import PyJWKClient

from app.core.config import Settings, get_settings
from app.core.exceptions import AuthenticationError, ExternalServiceError, ServiceNotConfiguredError


GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
ALLOWED_SCOPES = "openid email profile"


@lru_cache(maxsize=1)
def _get_google_jwk_client() -> PyJWKClient:
    ssl_context = ssl.create_default_context(cafile=certifi.where())
    return PyJWKClient(
        GOOGLE_JWKS_URL,
        cache_keys=True,
        cache_jwk_set=True,
        lifespan=300,
        ssl_context=ssl_context,
    )


@dataclass
class GoogleUserClaims:
    sub: str
    email: str
    email_verified: bool
    full_name: str
    first_name: Optional[str]
    last_name: Optional[str]
    avatar_url: Optional[str]


class GoogleOAuthService:
    """Real Google OAuth 2.0 + OIDC Authorization Code + PKCE client."""

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    def ensure_configured(self) -> None:
        if not self.settings.is_google_oauth_configured:
            raise ServiceNotConfiguredError(
                service_name="Google OAuth 2.0",
                env_hint="GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI",
                code="GOOGLE_OAUTH_NOT_CONFIGURED",
            )

    def build_authorization_url(
        self,
        state: str,
        nonce: str,
        code_challenge: str,
        redirect_uri: Optional[str] = None,
    ) -> str:
        self.ensure_configured()
        params = {
            "client_id": self.settings.GOOGLE_CLIENT_ID,
            "redirect_uri": redirect_uri or self.settings.GOOGLE_REDIRECT_URI,
            "response_type": "code",
            "scope": ALLOWED_SCOPES,
            "state": state,
            "nonce": nonce,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "access_type": "online",
            "prompt": "select_account",
        }
        return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"

    async def exchange_code_and_verify(
        self,
        code: str,
        code_verifier: str,
        expected_nonce: str,
        redirect_uri: Optional[str] = None,
    ) -> GoogleUserClaims:
        self.ensure_configured()
        async with httpx.AsyncClient(timeout=15.0) as client:
            token_resp = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": self.settings.GOOGLE_CLIENT_ID,
                    "client_secret": self.settings.GOOGLE_CLIENT_SECRET,
                    "redirect_uri": redirect_uri or self.settings.GOOGLE_REDIRECT_URI,
                    "grant_type": "authorization_code",
                    "code_verifier": code_verifier,
                },
                headers={"Accept": "application/json"},
            )

        if token_resp.status_code != 200:
            raise AuthenticationError(
                "Failed to verify authorization code with Google.",
                code="GOOGLE_TOKEN_EXCHANGE_FAILED",
            )

        token_data: Dict[str, Any] = token_resp.json()
        id_token = token_data.get("id_token")
        if not id_token:
            raise AuthenticationError(
                "Google did not return an OpenID Connect ID token.",
                code="MISSING_ID_TOKEN",
            )

        claims = self._verify_id_token(id_token, expected_nonce=expected_nonce)

        # Fallback to userinfo only if profile claims weren't embedded in id_token
        if (not claims.get("name") or not claims.get("picture")) and token_data.get("access_token"):
            async with httpx.AsyncClient(timeout=10.0) as client:
                ui_resp = await client.get(
                    GOOGLE_USERINFO_URL,
                    headers={"Authorization": f"Bearer {token_data['access_token']}"},
                )
            if ui_resp.status_code == 200:
                ui = ui_resp.json()
                claims.setdefault("name", ui.get("name"))
                claims.setdefault("given_name", ui.get("given_name"))
                claims.setdefault("family_name", ui.get("family_name"))
                claims.setdefault("picture", ui.get("picture"))

        email = str(claims.get("email") or "").strip().lower()
        sub = str(claims.get("sub") or "").strip()
        if not sub or not email:
            raise AuthenticationError(
                "Google account must include a verified identity and email address.",
                code="INCOMPLETE_GOOGLE_CLAIMS",
            )

        full_name = (
            str(claims.get("name") or "").strip()
            or " ".join(
                part
                for part in [claims.get("given_name"), claims.get("family_name")]
                if part
            ).strip()
            or email.split("@")[0]
        )

        return GoogleUserClaims(
            sub=sub,
            email=email,
            email_verified=bool(claims.get("email_verified", False)),
            full_name=full_name,
            first_name=claims.get("given_name"),
            last_name=claims.get("family_name"),
            avatar_url=claims.get("picture"),
        )

    def _verify_id_token(self, id_token: str, expected_nonce: str) -> Dict[str, Any]:
        try:
            jwk_client = _get_google_jwk_client()
            signing_key = jwk_client.get_signing_key_from_jwt(id_token)
            claims = jwt.decode(
                id_token,
                signing_key.key,
                algorithms=["RS256"],
                audience=self.settings.GOOGLE_CLIENT_ID,
                options={"require": ["exp", "iat", "sub", "iss", "aud"]},
            )
        except jwt.PyJWTError as exc:
            raise AuthenticationError(
                f"Invalid Google OpenID Connect ID token: {exc}",
                code="INVALID_ID_TOKEN",
            ) from exc
        except Exception as exc:
            raise ExternalServiceError(
                f"Unable to verify Google public keys: {exc}",
                code="GOOGLE_JWKS_UNAVAILABLE",
            ) from exc

        issuer = claims.get("iss")
        if issuer not in {"https://accounts.google.com", "accounts.google.com"}:
            raise AuthenticationError("Untrusted Google ID token issuer.", code="INVALID_ISSUER")

        token_nonce = claims.get("nonce")
        if not token_nonce or token_nonce != expected_nonce:
            raise AuthenticationError("Google OIDC nonce mismatch.", code="INVALID_NONCE")

        return claims
