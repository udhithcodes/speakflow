from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.models import (
    ConversationRoom,
    Lesson,
    LessonProgress,
    SpeakingRecording,
    User,
    UserReport,
    WritingSubmission,
)
from app.schemas.admin import (
    AdminLessonUpdateRequest,
    AdminOverviewOut,
    AdminReportOut,
    AdminReportUpdateRequest,
)
from app.schemas.common import MessageResponse

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/overview", response_model=AdminOverviewOut)
def admin_overview(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewOut:
    return AdminOverviewOut(
        total_users=db.scalar(select(func.count(User.id))) or 0,
        onboarded_users=db.scalar(
            select(func.count(User.id)).where(User.onboarding_completed.is_(True))
        )
        or 0,
        total_lessons=db.scalar(select(func.count(Lesson.id))) or 0,
        total_completed_lessons=db.scalar(
            select(func.count(LessonProgress.id)).where(LessonProgress.status == "completed")
        )
        or 0,
        total_speaking_recordings=db.scalar(select(func.count(SpeakingRecording.id))) or 0,
        total_writing_submissions=db.scalar(select(func.count(WritingSubmission.id))) or 0,
        open_reports=db.scalar(
            select(func.count(UserReport.id)).where(UserReport.status == "open")
        )
        or 0,
        active_rooms=db.scalar(
            select(func.count(ConversationRoom.id)).where(ConversationRoom.is_active.is_(True))
        )
        or 0,
    )


@router.get("/reports", response_model=list[AdminReportOut])
def list_reports(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminReportOut]:
    rows = db.scalars(select(UserReport).order_by(UserReport.created_at.desc()).limit(100)).all()
    return [AdminReportOut.model_validate(r) for r in rows]


@router.patch("/reports/{report_id}", response_model=AdminReportOut)
def update_report_status(
    report_id: UUID,
    payload: AdminReportUpdateRequest,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminReportOut:
    report = db.scalar(select(UserReport).where(UserReport.id == report_id))
    if report is None:
        raise NotFoundError("Report not found.")
    report.status = payload.status
    db.commit()
    db.refresh(report)
    return AdminReportOut.model_validate(report)


@router.patch("/lessons/{day_number}", response_model=MessageResponse)
def update_lesson_content(
    day_number: int,
    payload: AdminLessonUpdateRequest,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    lesson = db.scalar(select(Lesson).where(Lesson.day_number == day_number))
    if lesson is None:
        raise NotFoundError(f"Lesson Day {day_number} not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(lesson, field, val)
    db.commit()
    return MessageResponse(message=f"Updated Lesson Day {day_number}.")
