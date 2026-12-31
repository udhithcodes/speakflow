import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy import Boolean, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDTimestampMixin
from app.models.types import GUID, JSONBType


class Course(UUIDTimestampMixin, Base):
    __tablename__ = "courses"

    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    tagline: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    total_days: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    is_published: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    levels: Mapped[list["CourseLevel"]] = relationship(
        back_populates="course", order_by="CourseLevel.level_number", cascade="all, delete-orphan"
    )
    lessons: Mapped[list["Lesson"]] = relationship(
        back_populates="course", order_by="Lesson.day_number", cascade="all, delete-orphan"
    )


class CourseLevel(UUIDTimestampMixin, Base):
    __tablename__ = "course_levels"
    __table_args__ = (
        UniqueConstraint("course_id", "level_number", name="uq_course_level_number"),
    )

    course_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    level_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    day_start: Mapped[int] = mapped_column(Integer, nullable=False)
    day_end: Mapped[int] = mapped_column(Integer, nullable=False)

    course: Mapped["Course"] = relationship(back_populates="levels")
    lessons: Mapped[list["Lesson"]] = relationship(
        back_populates="level", order_by="Lesson.day_number", cascade="all, delete-orphan"
    )


class Lesson(UUIDTimestampMixin, Base):
    __tablename__ = "lessons"
    __table_args__ = (
        UniqueConstraint("course_id", "day_number", name="uq_course_day_number"),
        Index("ix_lessons_level_day", "level_id", "day_number"),
    )

    course_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False
    )
    level_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("course_levels.id", ondelete="CASCADE"), nullable=False
    )
    day_number: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    objective: Mapped[str] = mapped_column(Text, nullable=False)
    concept_explanation: Mapped[str] = mapped_column(Text, nullable=False)
    grammar_tip: Mapped[str] = mapped_column(Text, nullable=False)
    grammar_examples: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    useful_sentences: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    speaking_prompt: Mapped[str] = mapped_column(Text, nullable=False)
    daily_challenge_prompt: Mapped[str] = mapped_column(Text, nullable=False)
    listening_script: Mapped[Dict[str, Any]] = mapped_column(
        JSONBType(), default=dict, nullable=False
    )
    writing_prompt: Mapped[str] = mapped_column(Text, nullable=False)
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=25, nullable=False)
    is_assessment_day: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    structured_content: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSONBType(), nullable=True)

    course: Mapped["Course"] = relationship(back_populates="lessons")
    level: Mapped["CourseLevel"] = relationship(back_populates="lessons")
    translations: Mapped[list["LessonTranslation"]] = relationship(
        back_populates="lesson", cascade="all, delete-orphan"
    )
    activities: Mapped[list["LessonActivity"]] = relationship(
        back_populates="lesson", order_by="LessonActivity.order_index", cascade="all, delete-orphan"
    )
    vocabulary_items: Mapped[list["Vocabulary"]] = relationship(
        back_populates="lesson", cascade="all, delete-orphan"
    )
    assessment_questions: Mapped[list["AssessmentQuestion"]] = relationship(
        back_populates="lesson", cascade="all, delete-orphan"
    )


class LessonTranslation(UUIDTimestampMixin, Base):
    __tablename__ = "lesson_translations"
    __table_args__ = (
        UniqueConstraint("lesson_id", "language_code", name="uq_lesson_translation_lang"),
    )

    lesson_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True
    )
    language_code: Mapped[str] = mapped_column(String(16), nullable=False)
    objective: Mapped[str] = mapped_column(Text, nullable=False)
    concept_explanation: Mapped[str] = mapped_column(Text, nullable=False)
    grammar_tip: Mapped[str] = mapped_column(Text, nullable=False)
    useful_sentences_notes: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONBType(), default=list, nullable=False
    )
    speaking_prompt_note: Mapped[str] = mapped_column(Text, nullable=False)
    daily_challenge_note: Mapped[str] = mapped_column(Text, nullable=False)

    lesson: Mapped["Lesson"] = relationship(back_populates="translations")


class LessonActivity(UUIDTimestampMixin, Base):
    __tablename__ = "lesson_activities"
    __table_args__ = (Index("ix_lesson_activities_lesson_order", "lesson_id", "order_index"),)

    lesson_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False
    )
    activity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    order_index: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    instructions: Mapped[str] = mapped_column(Text, nullable=False)
    instructions_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    payload: Mapped[Dict[str, Any]] = mapped_column(JSONBType(), default=dict, nullable=False)

    lesson: Mapped["Lesson"] = relationship(back_populates="activities")


class Vocabulary(UUIDTimestampMixin, Base):
    __tablename__ = "vocabulary"

    lesson_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=True, index=True
    )
    word: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    phonetic: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    part_of_speech: Mapped[str] = mapped_column(String(48), default="phrase", nullable=False)
    meaning_english: Mapped[str] = mapped_column(Text, nullable=False)
    meaning_tamil: Mapped[str] = mapped_column(Text, nullable=False)
    example_sentence: Mapped[str] = mapped_column(Text, nullable=False)
    example_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    difficulty_level: Mapped[str] = mapped_column(String(32), default="beginner", nullable=False)

    lesson: Mapped[Optional["Lesson"]] = relationship(back_populates="vocabulary_items")


class AssessmentQuestion(UUIDTimestampMixin, Base):
    __tablename__ = "assessment_questions"
    __table_args__ = (Index("ix_assessment_questions_type_order", "assessment_type", "order_index"),)

    assessment_type: Mapped[str] = mapped_column(String(32), nullable=False)
    lesson_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=True, index=True
    )
    skill_category: Mapped[str] = mapped_column(String(48), nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    prompt_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    options: Mapped[List[str]] = mapped_column(JSONBType(), default=list, nullable=False)
    correct_answer: Mapped[str] = mapped_column(Text, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    explanation_tamil: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    lesson: Mapped[Optional["Lesson"]] = relationship(back_populates="assessment_questions")
