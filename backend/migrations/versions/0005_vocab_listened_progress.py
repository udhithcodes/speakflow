"""Add listened_count and last_listened_at to vocabulary_progress.

Revision ID: 0005_vocab_listened_progress
Revises: 0004_my_vocabulary_tamil_example
Create Date: 2026-12-31 11:35:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_vocab_listened_progress"
down_revision: Union[str, None] = "0004_my_vocabulary_tamil_example"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "vocabulary_progress",
        sa.Column("listened_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.add_column(
        "vocabulary_progress",
        sa.Column("last_listened_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("vocabulary_progress", "last_listened_at")
    op.drop_column("vocabulary_progress", "listened_count")
