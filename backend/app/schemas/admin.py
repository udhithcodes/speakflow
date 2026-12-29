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


class AdminLessonUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=255)
    objective: Optional[str] = Field(default=None, min_length=5)
    speaking_prompt: Optional[str] = Field(default=None, min_length=5)
