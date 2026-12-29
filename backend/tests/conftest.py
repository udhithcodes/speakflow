import os
from pathlib import Path
from typing import Generator

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.database import get_engine, get_session_factory, init_engine, reset_engine
from app.core.rate_limit import rate_limiter
from app.core.security import generate_opaque_token, hash_token, session_expiry
from app.main import create_app
from app.models import Base, LearningStreak, User, UserPreference, UserProfile, UserSession
from app.seeds.seeder import seed_database
from app.services.progress_service import ensure_default_enrollment


@pytest.fixture(autouse=True)
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Path, None, None]:
    db_file = tmp_path / "test_speakflow.db"
    storage_dir = tmp_path / "recordings"
    storage_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(storage_dir))
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("SESSION_SECRET", "test-session-secret-1234567890")
    monkeypatch.setenv("JWT_SECRET", "test-jwt-secret-1234567890")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "")
    monkeypatch.setenv("AI_PROVIDER", "")
    monkeypatch.setenv("AI_API_KEY", "")
    monkeypatch.setenv("ADMIN_EMAILS", "admin@speakflow.test")

    get_settings.cache_clear()
    reset_engine()
    rate_limiter.reset()

    engine = init_engine(f"sqlite:///{db_file}")
    assert engine is not None
    Base.metadata.create_all(bind=engine)
    factory = get_session_factory()
    with factory() as db:
        seed_database(db)

    yield tmp_path

    reset_engine()
    get_settings.cache_clear()


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    app = create_app()
    with TestClient(app) as tc:
        yield tc


def create_authenticated_user(
    email: str = "learner@speakflow.test",
    full_name: str = "Karthik Kumar",
    role: str = "learner",
    onboarding_completed: bool = True,
    explanation_language: str = "english",
) -> dict:
    factory = get_session_factory()
    raw_session = generate_opaque_token(32)
    raw_csrf = generate_opaque_token(24)

    with factory() as db:
        user = User(
            email=email,
            email_verified=True,
            full_name=full_name,
            first_name=full_name.split()[0],
            role=role,
            onboarding_completed=onboarding_completed,
        )
        db.add(user)
        db.flush()
        db.add(
            UserProfile(
                user_id=user.id,
                display_name=full_name.split()[0],
                preferred_explanation_language=explanation_language,
            )
        )
        db.add(UserPreference(user_id=user.id, recording_consent_given=True))
        db.add(LearningStreak(user_id=user.id))
        ensure_default_enrollment(db, user.id)
        db.add(
            UserSession(
                user_id=user.id,
                token_hash=hash_token(raw_session),
                csrf_token_hash=hash_token(raw_csrf),
                expires_at=session_expiry(24),
            )
        )
        db.commit()
        user_id = str(user.id)

    return {
        "user_id": user_id,
        "session_token": raw_session,
        "csrf_token": raw_csrf,
        "cookies": {"speakflow_session": raw_session, "speakflow_csrf": raw_csrf},
        "headers": {"X-CSRF-Token": raw_csrf},
    }
