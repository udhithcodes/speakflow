import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.types import GUID, UTCDateTime


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class UUIDTimestampMixin:
    """Common UUID primary key and UTC created_at/updated_at columns."""

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    created_at: Mapped[datetime] = mapped_column(
        UTCDateTime(),
        default=utc_now,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime(),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )


__all__ = ["Base", "UUIDTimestampMixin", "utc_now"]
