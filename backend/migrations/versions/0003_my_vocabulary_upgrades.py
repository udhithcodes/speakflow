"""Add My Vocabulary favourite flag, optional English meaning, and case-insensitive uniqueness.

Revision ID: 0003_my_vocabulary_upgrades
Revises: 0002_user_requested_features
Create Date: 2026-12-30 21:40:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_my_vocabulary_upgrades"
down_revision: Union[str, None] = "0002_user_requested_features"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "user_dictionary_words",
        sa.Column("word_normalized", sa.String(length=160), nullable=True),
    )
    op.add_column(
        "user_dictionary_words",
        sa.Column("is_favourite", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.alter_column(
        "user_dictionary_words",
        "meaning_english",
        existing_type=sa.Text(),
        nullable=True,
    )

    op.execute("UPDATE user_dictionary_words SET word_normalized = LOWER(TRIM(word))")
    op.execute(
        """
        DELETE FROM user_dictionary_words a
        USING user_dictionary_words b
        WHERE a.id > b.id
          AND a.user_id = b.user_id
          AND a.word_normalized = b.word_normalized
        """
    )

    op.alter_column(
        "user_dictionary_words",
        "word_normalized",
        existing_type=sa.String(length=160),
        nullable=False,
    )
    op.create_index(
        op.f("ix_user_dictionary_words_word_normalized"),
        "user_dictionary_words",
        ["word_normalized"],
        unique=False,
    )
    op.create_unique_constraint(
        "uq_user_dict_user_word_norm",
        "user_dictionary_words",
        ["user_id", "word_normalized"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_user_dict_user_word_norm", "user_dictionary_words", type_="unique")
    op.drop_index(op.f("ix_user_dictionary_words_word_normalized"), table_name="user_dictionary_words")
    op.alter_column(
        "user_dictionary_words",
        "meaning_english",
        existing_type=sa.Text(),
        nullable=False,
    )
    op.drop_column("user_dictionary_words", "is_favourite")
    op.drop_column("user_dictionary_words", "word_normalized")
