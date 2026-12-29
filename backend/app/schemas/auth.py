from datetime import datetime
from typing import Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


EnglishLevel = Literal["beginner", "elementary", "intermediate", "upper_intermediate"]
ExplanationLanguage = Literal["english", "tamil"]
FocusSkill = Literal["speaking", "listening", "grammar", "vocabulary", "writing", "all"]


class UserOut(BaseModel):
    id: UUID
    email: str
    email_verified: bool
    full_name: str
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    avatar_url: Optional[str] = None
    role: str
    onboarding_completed: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class UserProfileOut(BaseModel):
    display_name: str
    age_range: Optional[str] = None
    country: Optional[str] = None
    city: Optional[str] = None
    current_level: str
    learning_goal: str
    preferred_explanation_language: str
    daily_study_minutes: int
    focus_skill: str
    initial_confidence_score: Optional[int] = None
    bio: Optional[str] = None

    model_config = {"from_attributes": True}


class UserPreferenceOut(BaseModel):
    recording_consent_given: bool
    recording_consent_at: Optional[datetime] = None
    allow_human_room_invites: bool
    email_reminders: bool
    tts_speed: str
    privacy_profile_visible: bool

    model_config = {"from_attributes": True}


class AuthMeResponse(BaseModel):
    user: UserOut
    profile: UserProfileOut
    preferences: UserPreferenceOut
    csrf_token: Optional[str] = None


class OnboardingProfileUpdate(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    age_range: Optional[str] = Field(default=None, max_length=32)
    country: str = Field(min_length=2, max_length=120)
    city: Optional[str] = Field(default=None, max_length=120)


class OnboardingLearningUpdate(BaseModel):
    current_level: EnglishLevel
    learning_goal: str = Field(min_length=3, max_length=120)
    preferred_explanation_language: ExplanationLanguage
    daily_study_minutes: Literal[15, 30, 45, 60]
    focus_skill: FocusSkill


class ProfileUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    age_range: Optional[str] = Field(default=None, max_length=32)
    country: Optional[str] = Field(default=None, max_length=120)
    city: Optional[str] = Field(default=None, max_length=120)
    current_level: Optional[EnglishLevel] = None
    learning_goal: Optional[str] = Field(default=None, max_length=120)
    preferred_explanation_language: Optional[ExplanationLanguage] = None
    daily_study_minutes: Optional[Literal[15, 30, 45, 60]] = None
    focus_skill: Optional[FocusSkill] = None
    bio: Optional[str] = Field(default=None, max_length=500)


class PreferencesUpdateRequest(BaseModel):
    recording_consent_given: Optional[bool] = None
    allow_human_room_invites: Optional[bool] = None
    email_reminders: Optional[bool] = None
    tts_speed: Optional[Literal["slow", "normal", "fast"]] = None
    privacy_profile_visible: Optional[bool] = None
