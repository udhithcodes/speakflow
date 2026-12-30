"""Proctor Console endpoints for grading student 100-sentence weekly tests and managing sessions."""

from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_proctor_or_admin
from app.api.v1.read_aloud import serialize_weekly_test
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.models import (
    ProctorWeeklySession,
    ProctorWeeklyTest,
    StudentSentenceProgress,
    User,
    UserProfile,
)
from app.schemas.practice import (
    ProctorGradeRequest,
    ProctorWeeklySessionCreateRequest,
    ProctorWeeklySessionOut,
    ProctorWeeklyTestOut,
)
from app.services.progress_service import evaluate_and_unlock_achievements, record_study_activity

router = APIRouter(prefix="/proctor", tags=["Proctor Evaluation Console"])


@router.get("/tests", response_model=list[ProctorWeeklyTestOut])
def list_weekly_tests_for_proctor(
    status: Optional[str] = Query(default=None),
    week: Optional[int] = Query(default=None, ge=1, le=10),
    _: User = Depends(get_current_proctor_or_admin),
    db: Session = Depends(get_db),
) -> list[ProctorWeeklyTestOut]:
    stmt = select(ProctorWeeklyTest).order_by(ProctorWeeklyTest.submitted_at.desc()).limit(100)
    if status:
        stmt = stmt.where(ProctorWeeklyTest.status == status)
    if week:
        stmt = stmt.where(ProctorWeeklyTest.week_number == week)
    tests = db.scalars(stmt).all()
    if not tests:
        return []

    user_ids = list({t.user_id for t in tests})
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()}
    profiles = {
        p.user_id: p
        for p in db.scalars(select(UserProfile).where(UserProfile.user_id.in_(user_ids))).all()
    }

    output = []
    for t in tests:
        u = users.get(t.user_id)
        p = profiles.get(t.user_id)
        display = p.display_name if p else (u.full_name if u else "Learner")
        output.append(
            serialize_weekly_test(
                t,
                student_name=display,
                student_email=u.email if u else None,
            )
        )
    return output


@router.patch("/tests/{test_id}/grade", response_model=ProctorWeeklyTestOut)
def grade_weekly_test(
    test_id: UUID,
    payload: ProctorGradeRequest,
    proctor: User = Depends(get_current_proctor_or_admin),
    db: Session = Depends(get_db),
) -> ProctorWeeklyTestOut:
    test = db.scalar(select(ProctorWeeklyTest).where(ProctorWeeklyTest.id == test_id))
    if test is None:
        raise NotFoundError("Weekly test submission not found.")

    proctor_profile = db.scalar(select(UserProfile).where(UserProfile.user_id == proctor.id))
    test.status = payload.status
    test.clarity_score = payload.clarity_score
    test.fluency_score = payload.fluency_score
    test.overall_score = payload.overall_score
    test.proctor_remarks = payload.proctor_remarks.strip()
    test.proctor_id = proctor.id
    test.proctor_name = proctor_profile.display_name if proctor_profile else proctor.full_name
    test.reviewed_at = datetime.now(timezone.utc)

    if payload.status == "passed":
        record_study_activity(
            db, test.user_id, skill_type="speaking", minutes_spent=5, xp_earned=50
        )
    evaluate_and_unlock_achievements(db, test.user_id)
    db.commit()
    db.refresh(test)

    student = db.scalar(select(User).where(User.id == test.user_id))
    student_prof = db.scalar(select(UserProfile).where(UserProfile.user_id == test.user_id))
    return serialize_weekly_test(
        test,
        student_name=student_prof.display_name if student_prof else (student.full_name if student else None),
        student_email=student.email if student else None,
    )


@router.get("/sessions", response_model=list[ProctorWeeklySessionOut])
def list_proctor_sessions(
    _: User = Depends(get_current_proctor_or_admin),
    db: Session = Depends(get_db),
) -> list[ProctorWeeklySessionOut]:
    rows = db.scalars(
        select(ProctorWeeklySession).order_by(
            ProctorWeeklySession.week_number.asc(), ProctorWeeklySession.scheduled_at.asc()
        )
    ).all()
    return [ProctorWeeklySessionOut.model_validate(r) for r in rows]


@router.post("/sessions", response_model=ProctorWeeklySessionOut)
def create_proctor_session(
    payload: ProctorWeeklySessionCreateRequest,
    proctor: User = Depends(get_current_proctor_or_admin),
    db: Session = Depends(get_db),
) -> ProctorWeeklySessionOut:
    prof = db.scalar(select(UserProfile).where(UserProfile.user_id == proctor.id))
    default_name = prof.display_name if prof else proctor.full_name
    session = ProctorWeeklySession(
        week_number=payload.week_number,
        title=payload.title.strip(),
        proctor_id=proctor.id,
        proctor_name=(payload.proctor_name or default_name).strip(),
        scheduled_at=payload.scheduled_at,
        meeting_info=payload.meeting_info.strip() if payload.meeting_info else None,
        notes=payload.notes.strip() if payload.notes else None,
        is_active=True,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return ProctorWeeklySessionOut.model_validate(session)


@router.get("/students")
def list_students_sentence_progress(
    _: User = Depends(get_current_proctor_or_admin),
    db: Session = Depends(get_db),
) -> list[dict]:
    users = db.scalars(select(User).order_by(User.created_at.desc()).limit(200)).all()
    if not users:
        return []
    uids = [u.id for u in users]
    profiles = {
        p.user_id: p
        for p in db.scalars(select(UserProfile).where(UserProfile.user_id.in_(uids))).all()
    }
    read_counts = dict(
        db.execute(
            select(StudentSentenceProgress.user_id, func.count(StudentSentenceProgress.id))
            .where(
                StudentSentenceProgress.user_id.in_(uids),
                StudentSentenceProgress.is_completed.is_(True),
            )
            .group_by(StudentSentenceProgress.user_id)
        ).all()
    )
    passed_counts = dict(
        db.execute(
            select(ProctorWeeklyTest.user_id, func.count(ProctorWeeklyTest.id))
            .where(
                ProctorWeeklyTest.user_id.in_(uids),
                ProctorWeeklyTest.status == "passed",
            )
            .group_by(ProctorWeeklyTest.user_id)
        ).all()
    )
    pending_counts = dict(
        db.execute(
            select(ProctorWeeklyTest.user_id, func.count(ProctorWeeklyTest.id))
            .where(
                ProctorWeeklyTest.user_id.in_(uids),
                ProctorWeeklyTest.status == "submitted",
            )
            .group_by(ProctorWeeklyTest.user_id)
        ).all()
    )

    return [
        {
            "user_id": str(u.id),
            "display_name": profiles[u.id].display_name if u.id in profiles else u.full_name,
            "email": u.email,
            "sentences_read_count": int(read_counts.get(u.id, 0)),
            "passed_weekly_tests": int(passed_counts.get(u.id, 0)),
            "pending_weekly_tests": int(pending_counts.get(u.id, 0)),
        }
        for u in users
    ]
