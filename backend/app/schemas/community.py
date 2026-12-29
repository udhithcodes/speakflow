from datetime import datetime
from typing import Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


class RoomCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    topic: str = Field(min_length=3, max_length=255)
    room_type: Literal["one_to_one", "group"] = "group"
    difficulty_level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    max_participants: int = Field(default=6, ge=2, le=20)


class RoomOut(BaseModel):
    id: UUID
    title: str
    topic: str
    room_type: str
    difficulty_level: str
    max_participants: int
    created_by: UUID
    is_active: bool
    member_count: int = 0
    joined: bool = False
    created_at: datetime


class RoomMessageCreateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


class RoomMessageOut(BaseModel):
    id: UUID
    room_id: UUID
    user_id: UUID
    sender_name: str
    sender_avatar: Optional[str] = None
    content: str
    is_flagged: bool
    created_at: datetime


class VoiceMessageOut(BaseModel):
    id: UUID
    room_id: UUID
    user_id: UUID
    sender_name: str
    mime_type: str
    duration_seconds: float
    transcript: Optional[str] = None
    audio_url: str
    created_at: datetime


class UserReportCreateRequest(BaseModel):
    reported_user_id: UUID
    room_id: Optional[UUID] = None
    message_id: Optional[UUID] = None
    reason: str = Field(min_length=3, max_length=120)
    details: Optional[str] = Field(default=None, max_length=1000)


class UserBlockCreateRequest(BaseModel):
    blocked_user_id: UUID
