from datetime import datetime
from typing import Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


class AdminOverviewOut(BaseModel):
    total_users: int
    onboarded_users: int
    total_lessons: int
    total_completed_lessons: int
    total_speaking_recordings: int
    total_writing_submissions: int
    open_reports: int
    active_rooms: int


class AdminReportOut(BaseModel):
    id: UUID
    reporter_id: UUID
    reported_user_id: UUID
    room_id: Optional[UUID] = None
    message_id: Optional[UUID] = None
    reason: str
    details: Optional[str] = None
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminReportUpdateRequest(BaseModel):
    status: Literal["open", "reviewed", "resolved", "dismissed"]


class AdminUserSummaryOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    display_name: str
    avatar_url: Optional[str] = None
    role: str
    onboarding_completed: bool
    current_level: str
    preferred_explanation_language: str
    current_day: int
    completed_days: int
    current_streak: int
    total_xp: int
    total_study_minutes: int
    speaking_recordings_count: int
    last_login_at: Optional[datetime] = None
    created_at: datetime


class AdminLessonUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=255)
    objective: Optional[str] = Field(default=None, min_length=5)
    speaking_prompt: Optional[str] = Field(default=None, min_length=5)


class AdminUserRoleUpdateRequest(BaseModel):
    role: Literal["learner", "proctor", "admin"]
