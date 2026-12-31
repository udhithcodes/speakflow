"""Database models for Personal Dictionary (My Dict), 100 Read-Aloud Sentences, and Weekly Proctor Tests."""

import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDTimestampMixin, utc_now
from app.models.types import GUID, JSONBType, UTCDateTime


class UserDictionaryWord(UUIDTimestampMixin, Base):
    __tablename__ = "user_dictionary_words"
    __table_args__ = (
        Index("ix_user_dict_user_weak", "user_id", "is_weak_point"),
        UniqueConstraint("user_id", "word_normalized", name="uq_user_dict_user_word_norm"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    word: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    word_normalized: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    phonetic: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    part_of_speech: Mapped[str] = mapped_column(String(48), default="phrase", nullable=False)
    meaning_english: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    meaning_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    example_sentence: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    example_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    personal_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_favourite: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    is_weak_point: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )
    mastery_status: Mapped[str] = mapped_column(String(24), default="learning", nullable=False)
    practice_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    last_practiced_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime(), nullable=True)


class ReadAloudSentence(UUIDTimestampMixin, Base):
    __tablename__ = "read_aloud_sentences"
    __table_args__ = (
        Index("ix_read_aloud_week_num", "week_number", "sentence_number"),
    )

    sentence_number: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    week_number: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    lesson_day: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    english_text: Mapped[str] = mapped_column(Text, nullable=False)
    tamil_meaning: Mapped[str] = mapped_column(Text, nullable=False)
    pronunciation_tip: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    difficulty_level: Mapped[str] = mapped_column(String(32), default="beginner", nullable=False)


class StudentSentenceProgress(UUIDTimestampMixin, Base):
    __tablename__ = "student_sentence_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "sentence_id", name="uq_student_sentence_progress"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sentence_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("read_aloud_sentences.id", ondelete="CASCADE"), nullable=False, index=True
    )
    read_aloud_count: Mapped[int] = mapped_column(
        Integer, default=1, server_default="1", nullable=False
    )
    is_completed: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )
    last_peak_volume: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    storage_key: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    mime_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    duration_seconds: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    last_read_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class ProctorWeeklySession(UUIDTimestampMixin, Base):
    __tablename__ = "proctor_weekly_sessions"

    week_number: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    proctor_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    proctor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    scheduled_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    meeting_info: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )


class ProctorWeeklyTest(UUIDTimestampMixin, Base):
    __tablename__ = "proctor_weekly_tests"
    __table_args__ = (
        Index("ix_proctor_tests_user_week", "user_id", "week_number"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    week_number: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    session_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("proctor_weekly_sessions.id", ondelete="SET NULL"), nullable=True
    )
    proctor_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), default="submitted", nullable=False)
    sentence_numbers: Mapped[List[int]] = mapped_column(JSONBType(), default=list, nullable=False)
    recordings_meta: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    quiz_answers: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    student_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    clarity_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    fluency_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    overall_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    proctor_remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    proctor_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime(), nullable=True)
