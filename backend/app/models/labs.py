import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, LargeBinary, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDTimestampMixin, utc_now
from app.models.types import GUID, JSONBType, UTCDateTime


class AISession(UUIDTimestampMixin, Base):
    __tablename__ = "ai_sessions"
    __table_args__ = (Index("ix_ai_sessions_user_created", "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True
    )
    mode: Mapped[str] = mapped_column(String(32), default="tutor", nullable=False)
    topic: Mapped[str] = mapped_column(String(255), nullable=False)
    explanation_language: Mapped[str] = mapped_column(String(16), default="english", nullable=False)
    difficulty_level: Mapped[str] = mapped_column(String(32), default="beginner", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False)

    messages: Mapped[list["AIMessage"]] = relationship(
        back_populates="session", order_by="AIMessage.created_at", cascade="all, delete-orphan"
    )


class AIMessage(UUIDTimestampMixin, Base):
    __tablename__ = "ai_messages"

    session_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("ai_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(24), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    corrections: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    explanation: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    explanation_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    session: Mapped["AISession"] = relationship(back_populates="messages")


class AIFeedback(UUIDTimestampMixin, Base):
    __tablename__ = "ai_feedback"

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_type: Mapped[str] = mapped_column(String(32), nullable=False)
    source_id: Mapped[uuid.UUID] = mapped_column(GUID(), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(64), nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False)
    feedback_data: Mapped[Dict[str, Any]] = mapped_column(JSONBType(), default=dict, nullable=False)


class SpeakingRecording(UUIDTimestampMixin, Base):
    __tablename__ = "speaking_recordings"
    __table_args__ = (Index("ix_speaking_recordings_user_created", "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True
    )
    topic: Mapped[str] = mapped_column(String(255), nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), default="audio/webm", nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    consent_confirmed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    blob_data: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)

    assessment: Mapped[Optional["SpeakingAssessment"]] = relationship(
        back_populates="recording", uselist=False, cascade="all, delete-orphan"
    )


class SpeakingAssessment(UUIDTimestampMixin, Base):
    __tablename__ = "speaking_assessments"

    recording_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("speaking_recordings.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    evaluation_mode: Mapped[str] = mapped_column(
        String(48), default="transcription_based", nullable=False
    )
    acoustic_provider_available: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    fluency_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    grammar_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    vocabulary_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    relevance_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pronunciation_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    wpm: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    corrected_sentence: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    feedback_summary: Mapped[str] = mapped_column(Text, nullable=False)
    feedback_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    suggestions: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )

    recording: Mapped["SpeakingRecording"] = relationship(back_populates="assessment")


class ListeningExercise(UUIDTimestampMixin, Base):
    __tablename__ = "listening_exercises"

    lesson_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    situation: Mapped[str] = mapped_column(String(200), nullable=False)
    difficulty_level: Mapped[str] = mapped_column(String(32), default="beginner", nullable=False)
    dialogue_lines: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    transcript: Mapped[str] = mapped_column(Text, nullable=False)
    vocabulary_notes: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    questions: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )


class ListeningAttempt(UUIDTimestampMixin, Base):
    __tablename__ = "listening_attempts"

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("listening_exercises.id", ondelete="CASCADE"), nullable=False, index=True
    )
    answers: Mapped[List[Dict[str, Any]]] = mapped_column(JSONBType(), default=list, nullable=False)
    score: Mapped[float] = mapped_column(Float, nullable=False)
    playback_speed: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    replay_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class WritingSubmission(UUIDTimestampMixin, Base):
    __tablename__ = "writing_submissions"
    __table_args__ = (Index("ix_writing_submissions_user_created", "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True
    )
    submission_type: Mapped[str] = mapped_column(String(32), default="sentence", nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    original_text: Mapped[str] = mapped_column(Text, nullable=False)
    corrected_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    natural_rewrite: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    grammar_feedback: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    vocabulary_suggestions: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    explanation: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    explanation_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
