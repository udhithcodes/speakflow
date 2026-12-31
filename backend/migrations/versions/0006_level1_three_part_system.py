"""Add Level 1 three-part structured content, typing results, reflections, and handwritten notes.

Revision ID: 0006_level1_three_part_system
Revises: 0005_vocab_listened_progress
Create Date: 2026-12-31 12:05:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_level1_three_part_system"
down_revision: Union[str, None] = "0005_vocab_listened_progress"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("lessons", sa.Column("structured_content", sa.JSON(), nullable=True))
    op.add_column("speaking_recordings", sa.Column("blob_data", sa.LargeBinary(), nullable=True))

    op.create_table(
        "lesson_typing_results",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("lesson_id", sa.Uuid(), nullable=False),
        sa.Column("day_number", sa.Integer(), nullable=False),
        sa.Column("wpm", sa.Float(), nullable=False),
        sa.Column("accuracy", sa.Float(), nullable=False),
        sa.Column("total_mistakes", sa.Integer(), nullable=False),
        sa.Column("time_spent_seconds", sa.Integer(), nullable=False),
        sa.Column("characters_typed", sa.Integer(), nullable=False),
        sa.Column("mistakes_detail", sa.JSON(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_lesson_typing_results_lesson_id"), "lesson_typing_results", ["lesson_id"], unique=False
    )
    op.create_index(
        op.f("ix_lesson_typing_results_user_id"), "lesson_typing_results", ["user_id"], unique=False
    )
    op.create_index(
        "ix_typing_results_user_lesson", "lesson_typing_results", ["user_id", "lesson_id"], unique=False
    )

    op.create_table(
        "lesson_reflections",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("lesson_id", sa.Uuid(), nullable=False),
        sa.Column("day_number", sa.Integer(), nullable=False),
        sa.Column("answers", sa.JSON(), nullable=False),
        sa.Column("word_count", sa.Integer(), nullable=False),
        sa.Column("reflection_date", sa.Date(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "lesson_id", name="uq_lesson_reflection_user_lesson"),
    )
    op.create_index(
        op.f("ix_lesson_reflections_lesson_id"), "lesson_reflections", ["lesson_id"], unique=False
    )
    op.create_index(
        op.f("ix_lesson_reflections_user_id"), "lesson_reflections", ["user_id"], unique=False
    )

    op.create_table(
        "lesson_handwritten_notes",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("lesson_id", sa.Uuid(), nullable=False),
        sa.Column("day_number", sa.Integer(), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=False),
        sa.Column("file_name", sa.String(length=255), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("mime_type", sa.String(length=64), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("blob_data", sa.LargeBinary(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_lesson_handwritten_notes_lesson_id"),
        "lesson_handwritten_notes",
        ["lesson_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_lesson_handwritten_notes_user_id"),
        "lesson_handwritten_notes",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_handwritten_notes_user_lesson",
        "lesson_handwritten_notes",
        ["user_id", "lesson_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_handwritten_notes_user_lesson", table_name="lesson_handwritten_notes")
    op.drop_index(op.f("ix_lesson_handwritten_notes_user_id"), table_name="lesson_handwritten_notes")
    op.drop_index(op.f("ix_lesson_handwritten_notes_lesson_id"), table_name="lesson_handwritten_notes")
    op.drop_table("lesson_handwritten_notes")

    op.drop_index(op.f("ix_lesson_reflections_user_id"), table_name="lesson_reflections")
    op.drop_index(op.f("ix_lesson_reflections_lesson_id"), table_name="lesson_reflections")
    op.drop_table("lesson_reflections")

    op.drop_index("ix_typing_results_user_lesson", table_name="lesson_typing_results")
    op.drop_index(op.f("ix_lesson_typing_results_user_id"), table_name="lesson_typing_results")
    op.drop_index(op.f("ix_lesson_typing_results_lesson_id"), table_name="lesson_typing_results")
    op.drop_table("lesson_typing_results")

    op.drop_column("speaking_recordings", "blob_data")
    op.drop_column("lessons", "structured_content")
