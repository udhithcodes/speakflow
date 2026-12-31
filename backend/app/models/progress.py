import uuid
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import Boolean, Date, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDTimestampMixin, utc_now
from app.models.types import GUID, JSONBType, UTCDateTime


class Enrollment(UUIDTimestampMixin, Base):
    __tablename__ = "enrollments"
    __table_args__ = (UniqueConstraint("user_id", "course_id", name="uq_enrollment_user_course"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    course_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    current_day: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime(), nullable=True)


class LessonProgress(UUIDTimestampMixin, Base):
    __tablename__ = "lesson_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "lesson_id", name="uq_lesson_progress_user_lesson"),
        Index("ix_lesson_progress_user_status", "user_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(32), default="not_started", nullable=False)
    completed_sections: Mapped[List[str]] = mapped_column(JSONBType(), default=list, nullable=False)
    score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    xp_earned: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    time_spent_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime(), nullable=True)


class ActivityAttempt(UUIDTimestampMixin, Base):
    __tablename__ = "activity_attempts"
    __table_args__ = (Index("ix_activity_attempts_user_lesson", "user_id", "lesson_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    lesson_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False
    )
    activity_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lesson_activities.id", ondelete="SET NULL"), nullable=True
    )
    activity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    user_response: Mapped[Dict[str, Any]] = mapped_column(JSONBType(), default=dict, nullable=False)
    is_correct: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    feedback: Mapped[Dict[str, Any]] = mapped_column(JSONBType(), default=dict, nullable=False)


class SkillAssessment(UUIDTimestampMixin, Base):
    __tablename__ = "skill_assessments"

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assessment_type: Mapped[str] = mapped_column(String(32), nullable=False)
    lesson_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True
    )
    overall_score: Mapped[float] = mapped_column(Float, nullable=False)
    recommended_level: Mapped[str] = mapped_column(String(32), nullable=False)
    skill_breakdown: Mapped[Dict[str, Any]] = mapped_column(JSONBType(), default=dict, nullable=False)
    self_reported_confidence: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    answers: Mapped[List[Dict[str, Any]]] = mapped_column(JSONBType(), default=list, nullable=False)


class LearningStreak(UUIDTimestampMixin, Base):
    __tablename__ = "learning_streaks"

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    current_streak: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    longest_streak: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_activity_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    total_xp: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_study_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class StudyActivityLog(UUIDTimestampMixin, Base):
    __tablename__ = "study_activity_logs"
    __table_args__ = (
        UniqueConstraint("user_id", "activity_date", "skill_type", name="uq_study_log_day_skill"),
        Index("ix_study_logs_user_date", "user_id", "activity_date"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    activity_date: Mapped[date] = mapped_column(Date, nullable=False)
    skill_type: Mapped[str] = mapped_column(String(32), nullable=False)
    minutes_spent: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    xp_earned: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    activities_completed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class VocabularyProgress(UUIDTimestampMixin, Base):
    __tablename__ = "vocabulary_progress"
    __table_args__ = (UniqueConstraint("user_id", "vocabulary_id", name="uq_vocab_progress_user_word"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    vocabulary_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("vocabulary.id", ondelete="CASCADE"), nullable=False, index=True
    )
    mastery_status: Mapped[str] = mapped_column(String(24), default="learning", nullable=False)
    review_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_weak_point: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    weak_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    spoken_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    last_spoken_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime(), nullable=True)
    listened_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    last_listened_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime(), nullable=True)
    last_reviewed_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class Achievement(UUIDTimestampMixin, Base):
    __tablename__ = "achievements"

    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    description_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    xp_reward: Mapped[int] = mapped_column(Integer, default=50, nullable=False)
    criteria: Mapped[Dict[str, Any]] = mapped_column(JSONBType(), default=dict, nullable=False)
    icon_name: Mapped[str] = mapped_column(String(48), default="Award", nullable=False)


class UserAchievement(UUIDTimestampMixin, Base):
    __tablename__ = "user_achievements"
    __table_args__ = (
        UniqueConstraint("user_id", "achievement_id", name="uq_user_achievement"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    achievement_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("achievements.id", ondelete="CASCADE"), nullable=False
    )
    unlocked_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
