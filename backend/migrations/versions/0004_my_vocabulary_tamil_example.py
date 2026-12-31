"""Add example_tamil column to user_dictionary_words for Tamil example sentences.

Revision ID: 0004_my_vocabulary_tamil_example
Revises: 0003_my_vocabulary_upgrades
Create Date: 2026-12-31 11:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_my_vocabulary_tamil_example"
down_revision: Union[str, None] = "0003_my_vocabulary_upgrades"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "user_dictionary_words",
        sa.Column("example_tamil", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("user_dictionary_words", "example_tamil")
