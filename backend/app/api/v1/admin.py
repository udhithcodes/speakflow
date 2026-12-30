from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.models import (
    AuthAccount,
    ConversationRoom,
    Enrollment,
    LearningStreak,
    Lesson,
    LessonProgress,
    SpeakingRecording,
    User,
    UserProfile,
    UserReport,
    WritingSubmission,
)
from app.schemas.admin import (
    AdminLessonUpdateRequest,
    AdminOverviewOut,
    AdminReportOut,
    AdminReportUpdateRequest,
    AdminUserRoleUpdateRequest,
    AdminUserSummaryOut,
)
from app.schemas.common import MessageResponse
from app.services.curriculum_cache import invalidate_curriculum_cache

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


@router.get("/users", response_model=list[AdminUserSummaryOut])
def list_users_for_tracking(
    search: Optional[str] = Query(default=None),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminUserSummaryOut]:
    stmt = select(User).order_by(User.created_at.desc()).limit(200)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = (
            select(User)
            .where(or_(User.email.ilike(q), User.full_name.ilike(q)))
            .order_by(User.created_at.desc())
            .limit(200)
        )
    users = db.scalars(stmt).all()
    if not users:
        return []

    user_ids = [u.id for u in users]
    profiles = {
        p.user_id: p
        for p in db.scalars(select(UserProfile).where(UserProfile.user_id.in_(user_ids))).all()
    }
    streaks = {
        s.user_id: s
        for s in db.scalars(
            select(LearningStreak).where(LearningStreak.user_id.in_(user_ids))
        ).all()
    }
    enrollments = {
        e.user_id: e
        for e in db.scalars(select(Enrollment).where(Enrollment.user_id.in_(user_ids))).all()
    }
    completed_counts = dict(
        db.execute(
            select(LessonProgress.user_id, func.count(LessonProgress.id))
            .where(
                LessonProgress.user_id.in_(user_ids),
                LessonProgress.status == "completed",
            )
            .group_by(LessonProgress.user_id)
        ).all()
    )
    speaking_counts = dict(
        db.execute(
            select(SpeakingRecording.user_id, func.count(SpeakingRecording.id))
            .where(SpeakingRecording.user_id.in_(user_ids))
            .group_by(SpeakingRecording.user_id)
        ).all()
    )
    last_logins = dict(
        db.execute(
            select(AuthAccount.user_id, func.max(AuthAccount.last_login_at))
            .where(AuthAccount.user_id.in_(user_ids))
            .group_by(AuthAccount.user_id)
        ).all()
    )

    result = []
    for u in users:
        prof = profiles.get(u.id)
        st = streaks.get(u.id)
        en = enrollments.get(u.id)
        result.append(
            AdminUserSummaryOut(
                id=u.id,
                email=u.email,
                full_name=u.full_name,
                display_name=prof.display_name if prof else u.full_name,
                avatar_url=u.avatar_url,
                role=u.role,
                onboarding_completed=u.onboarding_completed,
                current_level=prof.current_level if prof else "beginner",
                preferred_explanation_language=(
                    prof.preferred_explanation_language if prof else "english"
                ),
                current_day=en.current_day if en else 1,
                completed_days=int(completed_counts.get(u.id, 0)),
                current_streak=st.current_streak if st else 0,
                total_xp=st.total_xp if st else 0,
                total_study_minutes=st.total_study_minutes if st else 0,
                speaking_recordings_count=int(speaking_counts.get(u.id, 0)),
                last_login_at=last_logins.get(u.id),
                created_at=u.created_at,
            )
        )
    return result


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
    invalidate_curriculum_cache()
    return MessageResponse(message=f"Updated Lesson Day {day_number}.")


@router.patch("/users/{user_id}/role", response_model=MessageResponse)
def update_user_role(
    user_id: UUID,
    payload: AdminUserRoleUpdateRequest,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise NotFoundError("User not found.")
    user.role = payload.role
    db.commit()
    return MessageResponse(message=f"Updated role for {user.email} to {payload.role}.")
