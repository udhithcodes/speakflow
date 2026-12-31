"""Database models for Level 1 (Days 1-10) Typing Results, Daily Reflections, and Handwritten Notes."""

from datetime import date
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy import Date, Float, ForeignKey, Index, Integer, LargeBinary, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDTimestampMixin
from app.models.types import GUID, JSONBType


class LessonTypingResult(UUIDTimestampMixin, Base):
    __tablename__ = "lesson_typing_results"
    __table_args__ = (
        Index("ix_typing_results_user_lesson", "user_id", "lesson_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day_number: Mapped[int] = mapped_column(Integer, nullable=False)
    wpm: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    total_mistakes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    time_spent_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    characters_typed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    mistakes_detail: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )


class LessonReflection(UUIDTimestampMixin, Base):
    __tablename__ = "lesson_reflections"
    __table_args__ = (
        UniqueConstraint("user_id", "lesson_id", name="uq_lesson_reflection_user_lesson"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day_number: Mapped[int] = mapped_column(Integer, nullable=False)
    answers: Mapped[Dict[str, str]] = mapped_column(JSONBType(), default=dict, nullable=False)
    word_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reflection_date: Mapped[date] = mapped_column(Date, default=date.today, nullable=False)


class LessonHandwrittenNote(UUIDTimestampMixin, Base):
    __tablename__ = "lesson_handwritten_notes"
    __table_args__ = (
        Index("ix_handwritten_notes_user_lesson", "user_id", "lesson_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day_number: Mapped[int] = mapped_column(Integer, nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(64), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    blob_data: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
