"""Add personal dictionary, weak points, 100 read-aloud sentences, and weekly proctor tests.

Revision ID: 0002_user_requested_features
Revises: 0001_initial_schema
Create Date: 2026-12-30 16:15:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.models.types

revision: str = "0002_user_requested_features"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "vocabulary_progress",
        sa.Column("is_weak_point", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "vocabulary_progress",
        sa.Column("weak_note", sa.Text(), nullable=True),
    )
    op.add_column(
        "vocabulary_progress",
        sa.Column("spoken_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.add_column(
        "vocabulary_progress",
        sa.Column("last_spoken_at", app.models.types.UTCDateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "user_dictionary_words",
        sa.Column("user_id", app.models.types.GUID(), nullable=False),
        sa.Column("word", sa.String(length=160), nullable=False),
        sa.Column("phonetic", sa.String(length=120), nullable=True),
        sa.Column("part_of_speech", sa.String(length=48), nullable=False),
        sa.Column("meaning_english", sa.Text(), nullable=False),
        sa.Column("meaning_tamil", sa.Text(), nullable=True),
        sa.Column("example_sentence", sa.Text(), nullable=True),
        sa.Column("personal_note", sa.Text(), nullable=True),
        sa.Column("is_weak_point", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("mastery_status", sa.String(length=24), nullable=False),
        sa.Column("practice_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("last_practiced_at", app.models.types.UTCDateTime(timezone=True), nullable=True),
        sa.Column("id", app.models.types.GUID(), nullable=False),
        sa.Column("created_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_user_dictionary_words_user_id"), "user_dictionary_words", ["user_id"], unique=False)
    op.create_index(op.f("ix_user_dictionary_words_word"), "user_dictionary_words", ["word"], unique=False)
    op.create_index("ix_user_dict_user_weak", "user_dictionary_words", ["user_id", "is_weak_point"], unique=False)

    op.create_table(
        "read_aloud_sentences",
        sa.Column("sentence_number", sa.Integer(), nullable=False),
        sa.Column("week_number", sa.Integer(), nullable=False),
        sa.Column("lesson_day", sa.Integer(), nullable=True),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("english_text", sa.Text(), nullable=False),
        sa.Column("tamil_meaning", sa.Text(), nullable=False),
        sa.Column("pronunciation_tip", sa.Text(), nullable=True),
        sa.Column("difficulty_level", sa.String(length=32), nullable=False),
        sa.Column("id", app.models.types.GUID(), nullable=False),
        sa.Column("created_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_read_aloud_sentences_sentence_number"), "read_aloud_sentences", ["sentence_number"], unique=True)
    op.create_index(op.f("ix_read_aloud_sentences_week_number"), "read_aloud_sentences", ["week_number"], unique=False)
    op.create_index("ix_read_aloud_week_num", "read_aloud_sentences", ["week_number", "sentence_number"], unique=False)

    op.create_table(
        "student_sentence_progress",
        sa.Column("user_id", app.models.types.GUID(), nullable=False),
        sa.Column("sentence_id", app.models.types.GUID(), nullable=False),
        sa.Column("read_aloud_count", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("is_completed", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("last_peak_volume", sa.Float(), nullable=True),
        sa.Column("storage_key", sa.String(length=512), nullable=True),
        sa.Column("mime_type", sa.String(length=64), nullable=True),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.Column("last_read_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("id", app.models.types.GUID(), nullable=False),
        sa.Column("created_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["sentence_id"], ["read_aloud_sentences.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "sentence_id", name="uq_student_sentence_progress"),
    )
    op.create_index(op.f("ix_student_sentence_progress_sentence_id"), "student_sentence_progress", ["sentence_id"], unique=False)
    op.create_index(op.f("ix_student_sentence_progress_user_id"), "student_sentence_progress", ["user_id"], unique=False)

    op.create_table(
        "proctor_weekly_sessions",
        sa.Column("week_number", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("proctor_id", app.models.types.GUID(), nullable=True),
        sa.Column("proctor_name", sa.String(length=160), nullable=False),
        sa.Column("scheduled_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("meeting_info", sa.String(length=255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", app.models.types.GUID(), nullable=False),
        sa.Column("created_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["proctor_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_proctor_weekly_sessions_week_number"), "proctor_weekly_sessions", ["week_number"], unique=False)

    op.create_table(
        "proctor_weekly_tests",
        sa.Column("user_id", app.models.types.GUID(), nullable=False),
        sa.Column("week_number", sa.Integer(), nullable=False),
        sa.Column("session_id", app.models.types.GUID(), nullable=True),
        sa.Column("proctor_id", app.models.types.GUID(), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("sentence_numbers", app.models.types.JSONBType(), nullable=False),
        sa.Column("recordings_meta", app.models.types.JSONBType(), nullable=False),
        sa.Column("quiz_answers", app.models.types.JSONBType(), nullable=False),
        sa.Column("student_notes", sa.Text(), nullable=True),
        sa.Column("clarity_score", sa.Float(), nullable=True),
        sa.Column("fluency_score", sa.Float(), nullable=True),
        sa.Column("overall_score", sa.Float(), nullable=True),
        sa.Column("proctor_remarks", sa.Text(), nullable=True),
        sa.Column("proctor_name", sa.String(length=160), nullable=True),
        sa.Column("submitted_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", app.models.types.UTCDateTime(timezone=True), nullable=True),
        sa.Column("id", app.models.types.GUID(), nullable=False),
        sa.Column("created_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", app.models.types.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["proctor_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["session_id"], ["proctor_weekly_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_proctor_tests_user_week", "proctor_weekly_tests", ["user_id", "week_number"], unique=False)
    op.create_index(op.f("ix_proctor_weekly_tests_user_id"), "proctor_weekly_tests", ["user_id"], unique=False)
    op.create_index(op.f("ix_proctor_weekly_tests_week_number"), "proctor_weekly_tests", ["week_number"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_proctor_weekly_tests_week_number"), table_name="proctor_weekly_tests")
    op.drop_index(op.f("ix_proctor_weekly_tests_user_id"), table_name="proctor_weekly_tests")
    op.drop_index("ix_proctor_tests_user_week", table_name="proctor_weekly_tests")
    op.drop_table("proctor_weekly_tests")
    op.drop_index(op.f("ix_proctor_weekly_sessions_week_number"), table_name="proctor_weekly_sessions")
    op.drop_table("proctor_weekly_sessions")
    op.drop_index(op.f("ix_student_sentence_progress_user_id"), table_name="student_sentence_progress")
    op.drop_index(op.f("ix_student_sentence_progress_sentence_id"), table_name="student_sentence_progress")
    op.drop_table("student_sentence_progress")
    op.drop_index("ix_read_aloud_week_num", table_name="read_aloud_sentences")
    op.drop_index(op.f("ix_read_aloud_sentences_week_number"), table_name="read_aloud_sentences")
    op.drop_index(op.f("ix_read_aloud_sentences_sentence_number"), table_name="read_aloud_sentences")
    op.drop_table("read_aloud_sentences")
    op.drop_index("ix_user_dict_user_weak", table_name="user_dictionary_words")
    op.drop_index(op.f("ix_user_dictionary_words_word"), table_name="user_dictionary_words")
    op.drop_index(op.f("ix_user_dictionary_words_user_id"), table_name="user_dictionary_words")
    op.drop_table("user_dictionary_words")
    op.drop_column("vocabulary_progress", "last_spoken_at")
    op.drop_column("vocabulary_progress", "spoken_count")
    op.drop_column("vocabulary_progress", "weak_note")
    op.drop_column("vocabulary_progress", "is_weak_point")
