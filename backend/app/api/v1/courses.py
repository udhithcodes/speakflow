from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.v1.vocabulary import apply_vocabulary_review, to_vocab_item_out
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.models import (
    LessonProgress,
    User,
    Vocabulary,
    VocabularyProgress,
)
from app.schemas.learning import (
    CourseLevelOut,
    CourseOverviewOut,
    LessonSummaryOut,
    VocabularyItemOut,
    VocabularyReviewRequest,
)
from app.services.curriculum_cache import get_roadmap_template
from app.services.progress_service import ensure_default_enrollment

router = APIRouter(prefix="/courses", tags=["Courses & Roadmap"])


@router.get("/roadmap", response_model=CourseOverviewOut)
def get_roadmap(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CourseOverviewOut:
    template = get_roadmap_template(db)
    if template is None:
        raise NotFoundError("SpeakFlow 60-day curriculum is not seeded yet.")

    enrollment = ensure_default_enrollment(db, current_user.id)
    if db.new or db.dirty:
        db.commit()

    progress_rows = db.execute(
        select(
            LessonProgress.lesson_id,
            LessonProgress.status,
            LessonProgress.score,
            LessonProgress.xp_earned,
        ).where(LessonProgress.user_id == current_user.id)
    ).all()
    progress_by_lesson = {row[0]: row for row in progress_rows}

    completed_days = sum(1 for row in progress_rows if row[1] == "completed")
    levels_out = []
    for level in template["levels"]:
        lessons_out = []
        for lesson in level["lessons"]:
            prog = progress_by_lesson.get(lesson["id"])
            lessons_out.append(
                LessonSummaryOut(
                    id=lesson["id"],
                    day_number=lesson["day_number"],
                    level_number=level["level_number"],
                    title=lesson["title"],
                    objective=lesson["objective"],
                    estimated_minutes=lesson["estimated_minutes"],
                    is_assessment_day=lesson["is_assessment_day"],
                    status=prog[1] if prog else "not_started",
                    score=prog[2] if prog else None,
                    xp_earned=prog[3] if prog else 0,
                )
            )
        levels_out.append(
            CourseLevelOut(
                id=level["id"],
                level_number=level["level_number"],
                title=level["title"],
                description=level["description"],
                day_start=level["day_start"],
                day_end=level["day_end"],
                lessons=lessons_out,
            )
        )

    return CourseOverviewOut(
        id=template["id"],
        slug=template["slug"],
        title=template["title"],
        tagline=template["tagline"],
        description=template["description"],
        total_days=template["total_days"],
        current_day=enrollment.current_day if enrollment else 1,
        completed_days=completed_days,
        levels=levels_out,
    )


@router.get("/vocabulary", response_model=list[VocabularyItemOut])
def list_vocabulary(
    difficulty: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=80, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[VocabularyItemOut]:
    stmt = select(Vocabulary)
    if difficulty:
        stmt = stmt.where(Vocabulary.difficulty_level == difficulty)
    if search:
        stmt = stmt.where(Vocabulary.word.ilike(f"%{search.strip()}%"))
    items = db.scalars(stmt.order_by(Vocabulary.created_at.asc()).limit(limit)).all()

    prog_rows = db.scalars(
        select(VocabularyProgress).where(VocabularyProgress.user_id == current_user.id)
    ).all()
    prog_by_id = {p.vocabulary_id: p for p in prog_rows}
    today = datetime.now(timezone.utc).date()

    return [to_vocab_item_out(v, prog_by_id.get(v.id), today) for v in items]


@router.post("/vocabulary/{vocabulary_id}/review", response_model=VocabularyItemOut)
def review_vocabulary(
    vocabulary_id: UUID,
    payload: VocabularyReviewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VocabularyItemOut:
    vocab = db.scalar(select(Vocabulary).where(Vocabulary.id == vocabulary_id))
    if vocab is None:
        raise NotFoundError("Vocabulary item not found.")
    return apply_vocabulary_review(db, current_user.id, vocab, payload)
