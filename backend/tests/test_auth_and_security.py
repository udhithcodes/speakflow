from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
import pytest

from app.core.config import get_settings
from app.services.google_oauth import GoogleOAuthService, GoogleUserClaims
from tests.conftest import create_authenticated_user


def test_health_and_integration_status(client: TestClient):
    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json()["service"] == "SpeakFlow API"

    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["app_name"] == "SpeakFlow"
    assert body["database_healthy"] is True

    status_res = client.get("/api/v1/integrations/status")
    assert status_res.status_code == 200
    assert status_res.json()["google_oauth_configured"] is False
    assert status_res.json()["ai_configured"] is False


def test_vercel_asgi_path_restore_wrapper():
    import api.index as vercel_entry

    with TestClient(vercel_entry.app) as v_client:
        res = v_client.get("/api/index?__sf_path=api/v1/health")
        assert res.status_code == 200
        assert res.json()["app_name"] == "SpeakFlow"

        root_res = v_client.get("/api/index?__sf_path=")
        assert root_res.status_code == 200
        assert root_res.json()["service"] == "SpeakFlow API"


def test_google_login_requires_real_configuration(client: TestClient):
    res = client.get("/api/v1/auth/google/login", follow_redirects=False)
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "GOOGLE_OAUTH_NOT_CONFIGURED"


def test_google_oauth_flow_creates_user_and_enforces_state(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-google-client-secret")
    monkeypatch.setenv(
        "GOOGLE_REDIRECT_URI", "http://localhost:8000/api/v1/auth/google/callback"
    )
    get_settings.cache_clear()

    async def fake_exchange(self, code: str, code_verifier: str, expected_nonce: str):
        assert code == "auth-code-123"
        assert len(code_verifier) > 20
        assert len(expected_nonce) > 10
        return GoogleUserClaims(
            sub="google-sub-999",
            email="ananya@example.com",
            email_verified=True,
            full_name="Ananya Raman",
            first_name="Ananya",
            last_name="Raman",
            avatar_url="https://example.com/avatar.png",
        )

    monkeypatch.setattr(GoogleOAuthService, "exchange_code_and_verify", fake_exchange)

    # Step 1: Start login -> redirects to Google with openid email profile & PKCE
    login_res = client.get("/api/v1/auth/google/login", follow_redirects=False)
    assert login_res.status_code == 302
    location = login_res.headers["location"]
    parsed = urlparse(location)
    params = parse_qs(parsed.query)
    assert params["scope"][0] == "openid email profile"
    assert params["code_challenge_method"][0] == "S256"
    state = params["state"][0]

    # Invalid state must fail
    bad_cb = client.get(
        f"/api/v1/auth/google/callback?code=auth-code-123&state=wrong-state",
        follow_redirects=False,
    )
    assert bad_cb.status_code == 401

    # Valid state completes login and redirects new user to /onboarding
    cb_res = client.get(
        f"/api/v1/auth/google/callback?code=auth-code-123&state={state}",
        follow_redirects=False,
    )
    assert cb_res.status_code == 302
    assert cb_res.headers["location"].endswith("/onboarding")
    assert "speakflow_session" in cb_res.cookies
    assert "speakflow_csrf" in cb_res.cookies

    me_res = client.get("/api/v1/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["user"]["email"] == "ananya@example.com"
    assert me_res.json()["user"]["onboarding_completed"] is False


def test_csrf_protection_and_logout_and_account_deletion(client: TestClient):
    auth = create_authenticated_user()
    client.cookies.update(auth["cookies"])

    # Unauthenticated request rejected
    unauth = TestClient(client.app)
    assert unauth.get("/api/v1/auth/me").status_code == 401

    # Cookie-based PATCH without X-CSRF-Token rejected
    no_csrf = client.patch("/api/v1/users/profile", json={"city": "Chennai"})
    assert no_csrf.status_code == 403
    assert no_csrf.json()["error"]["code"] == "CSRF_FAILED"

    # Valid CSRF succeeds
    ok = client.patch(
        "/api/v1/users/profile",
        json={"city": "Chennai"},
        headers=auth["headers"],
    )
    assert ok.status_code == 200
    assert ok.json()["city"] == "Chennai"

    # Logout revokes session
    out = client.post("/api/v1/auth/logout", headers=auth["headers"])
    assert out.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # New session can delete account
    auth2 = create_authenticated_user(email="delete-me@speakflow.test")
    client.cookies.update(auth2["cookies"])
    del_res = client.delete("/api/v1/auth/account", headers=auth2["headers"])
    assert del_res.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401
