from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models import User, UserPreference, UserProfile
from app.schemas.auth import (
    AuthMeResponse,
    OnboardingLearningUpdate,
    OnboardingProfileUpdate,
    PreferencesUpdateRequest,
    ProfileUpdateRequest,
    UserOut,
    UserPreferenceOut,
    UserProfileOut,
)
from app.services.progress_service import ensure_default_enrollment

router = APIRouter(prefix="/users", tags=["Users & Onboarding"])


def _get_or_create_profile(db: Session, user: User) -> UserProfile:
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    if profile is None:
        profile = UserProfile(user_id=user.id, display_name=user.first_name or user.full_name)
        db.add(profile)
        db.flush()
    return profile


def _get_or_create_preferences(db: Session, user: User) -> UserPreference:
    prefs = db.scalar(select(UserPreference).where(UserPreference.user_id == user.id))
    if prefs is None:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        db.flush()
    return prefs


@router.put("/onboarding/personal", response_model=UserProfileOut)
def update_onboarding_personal(
    payload: OnboardingProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    profile = _get_or_create_profile(db, current_user)
    profile.display_name = payload.display_name.strip()
    profile.age_range = payload.age_range.strip() if payload.age_range else None
    profile.country = payload.country.strip()
    profile.city = payload.city.strip() if payload.city else None
    db.commit()
    db.refresh(profile)
    return UserProfileOut.model_validate(profile)


@router.put("/onboarding/learning", response_model=UserProfileOut)
def update_onboarding_learning(
    payload: OnboardingLearningUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    profile = _get_or_create_profile(db, current_user)
    profile.current_level = payload.current_level
    profile.learning_goal = payload.learning_goal.strip()
    profile.preferred_explanation_language = payload.preferred_explanation_language
    profile.daily_study_minutes = payload.daily_study_minutes
    profile.focus_skill = payload.focus_skill
    ensure_default_enrollment(db, current_user.id)
    db.commit()
    db.refresh(profile)
    return UserProfileOut.model_validate(profile)


@router.post("/onboarding/complete", response_model=AuthMeResponse)
def complete_onboarding(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthMeResponse:
    profile = _get_or_create_profile(db, current_user)
    prefs = _get_or_create_preferences(db, current_user)
    ensure_default_enrollment(db, current_user.id)
    current_user.onboarding_completed = True
    db.commit()
    db.refresh(current_user)
    db.refresh(profile)
    db.refresh(prefs)
    return AuthMeResponse(
        user=UserOut.model_validate(current_user),
        profile=UserProfileOut.model_validate(profile),
        preferences=UserPreferenceOut.model_validate(prefs),
    )


@router.patch("/profile", response_model=UserProfileOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    profile = _get_or_create_profile(db, current_user)
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(profile)
    return UserProfileOut.model_validate(profile)


@router.patch("/preferences", response_model=UserPreferenceOut)
def update_preferences(
    payload: PreferencesUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPreferenceOut:
    prefs = _get_or_create_preferences(db, current_user)
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(prefs, field, value)
        if field == "recording_consent_given" and value is True and prefs.recording_consent_at is None:
            prefs.recording_consent_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(prefs)
    return UserPreferenceOut.model_validate(prefs)
