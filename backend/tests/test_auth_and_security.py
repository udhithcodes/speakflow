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


def test_vercel_entrypoint_exports_fastapi_app():
    import api.index as vercel_entry

    with TestClient(vercel_entry.app) as v_client:
        res = v_client.get("/api/v1/health")
        assert res.status_code == 200
        assert res.json()["app_name"] == "SpeakFlow"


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


def test_google_oauth_vercel_proxy_preserves_https_frontend_origin(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-google-client-secret")
    monkeypatch.setenv(
        "GOOGLE_REDIRECT_URI", "http://localhost:8000/api/v1/auth/google/callback"
    )
    get_settings.cache_clear()

    async def fake_exchange(
        self, code: str, code_verifier: str, expected_nonce: str, redirect_uri: str | None = None
    ):
        assert redirect_uri == "https://speakflow-orcin-three.vercel.app/api/v1/auth/google/callback"
        return GoogleUserClaims(
            sub="google-sub-vercel",
            email="mobile.learner@example.com",
            email_verified=True,
            full_name="Mobile Learner",
            first_name="Mobile",
            last_name="Learner",
            avatar_url=None,
        )

    monkeypatch.setattr(GoogleOAuthService, "exchange_code_and_verify", fake_exchange)

    login_res = client.get(
        "/api/v1/auth/google/login",
        headers={
            "Referer": "https://speakflow-orcin-three.vercel.app/login",
            "x-forwarded-proto": "https",
        },
        follow_redirects=False,
    )
    assert login_res.status_code == 302
    params = parse_qs(urlparse(login_res.headers["location"]).query)
    assert (
        params["redirect_uri"][0]
        == "https://speakflow-orcin-three.vercel.app/api/v1/auth/google/callback"
    )
    assert "Secure" in login_res.headers.get("set-cookie", "")

    oauth_tx = login_res.cookies.get("speakflow_oauth_tx")
    assert oauth_tx
    cb_res = client.get(
        f"/api/v1/auth/google/callback?code=code-mobile&state={params['state'][0]}",
        cookies={"speakflow_oauth_tx": oauth_tx},
        headers={"x-forwarded-proto": "https"},
        follow_redirects=False,
    )
    assert cb_res.status_code == 302
    assert cb_res.headers["location"] == "https://speakflow-orcin-three.vercel.app/onboarding"
    assert "Secure" in cb_res.headers.get("set-cookie", "")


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


def test_connect_with_dns_resilience_recovers_from_errno8_preserving_host_sni(monkeypatch):
    import socket
    from types import SimpleNamespace

    import psycopg

    from app.core import database as db_mod

    db_mod._clear_cached_hostaddr()

    calls = []
    fake_conn = SimpleNamespace(info=SimpleNamespace(hostaddr="54.151.200.35"))

    class FakeDialect:
        def connect(self, *args, **kwargs):
            calls.append(kwargs)
            if "hostaddr" not in kwargs:
                raise psycopg.OperationalError("[Errno 8] nodename nor servname provided, or not known")
            return fake_conn

    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, family=0, type=0: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("54.151.200.35", port))
        ],
    )

    conn = db_mod.connect_with_dns_resilience(
        FakeDialect(),
        (),
        {"host": "ep-test.neon.tech", "port": 5432, "sslmode": "require"},
    )
    assert conn is fake_conn
    assert len(calls) == 2
    assert calls[0] == {"host": "ep-test.neon.tech", "port": 5432, "sslmode": "require"}
    # host stays intact for Neon SNI & SSL verification while hostaddr routes the socket
    assert calls[1]["host"] == "ep-test.neon.tech"
    assert calls[1]["hostaddr"] == "54.151.200.35"
    assert db_mod._get_cached_hostaddr("ep-test.neon.tech") == "54.151.200.35"

    # Second call: even if both default connect and getaddrinfo fail, cached hostaddr is used
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *args, **kwargs: (_ for _ in ()).throw(socket.gaierror(8, "nodename nor servname provided, or not known")),
    )
    conn2 = db_mod.connect_with_dns_resilience(
        FakeDialect(),
        (),
        {"host": "ep-test.neon.tech", "port": 5432, "sslmode": "require"},
    )
    assert conn2 is fake_conn
    assert len(calls) == 4
    assert calls[3]["hostaddr"] == "54.151.200.35"

    # If cached hostaddr itself stops working, cache entry is evicted cleanly
    class FailingDialect:
        def connect(self, *args, **kwargs):
            raise psycopg.OperationalError("[Errno 8] nodename nor servname provided, or not known")

    import pytest

    with pytest.raises(psycopg.OperationalError):
        db_mod.connect_with_dns_resilience(
            FailingDialect(),
            (),
            {"host": "ep-test.neon.tech", "port": 5432},
        )
    assert db_mod._get_cached_hostaddr("ep-test.neon.tech") is None


def test_postgres_engine_wires_do_connect_listener(monkeypatch):
    import pytest

    from app.core import database as db_mod

    observed = {}

    def spy_connect(dialect, cargs, cparams):
        observed["cparams"] = dict(cparams)
        raise RuntimeError("do_connect_invoked")

    monkeypatch.setattr(db_mod, "connect_with_dns_resilience", spy_connect)

    engine = db_mod.build_engine("postgresql+psycopg://user:pass@ep-test.neon.tech/neondb?sslmode=require")
    try:
        with pytest.raises(RuntimeError, match="do_connect_invoked"):
            engine.connect()
        assert observed["cparams"]["host"] == "ep-test.neon.tech"
        assert observed["cparams"]["connect_timeout"] == 10
    finally:
        engine.dispose()


def test_database_operational_error_returns_503():
    import psycopg
    from fastapi.testclient import TestClient
    from sqlalchemy.exc import OperationalError

    from app.core.database import get_db
    from app.main import create_app

    app = create_app()

    def broken_db():
        raise OperationalError(
            "SELECT 1",
            {},
            psycopg.OperationalError("[Errno 8] nodename nor servname provided, or not known"),
        )

    app.dependency_overrides[get_db] = broken_db
    test_client = TestClient(app, raise_server_exceptions=False)
    res = test_client.get("/api/v1/lessons/dashboard")
    assert res.status_code == 503
    payload = res.json()
    assert payload["error"]["code"] == "DATABASE_UNAVAILABLE"
