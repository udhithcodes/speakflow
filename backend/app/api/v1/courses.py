from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.models import (
    Course,
    CourseLevel,
    Lesson,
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
from app.services.progress_service import ensure_default_enrollment, record_study_activity

router = APIRouter(prefix="/courses", tags=["Courses & Roadmap"])


@router.get("/roadmap", response_model=CourseOverviewOut)
def get_roadmap(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CourseOverviewOut:
    course = db.scalar(
        select(Course)
        .options(selectinload(Course.levels).selectinload(CourseLevel.lessons))
        .where(Course.is_published.is_(True))
        .limit(1)
    )
    if course is None:
        raise NotFoundError("SpeakFlow 60-day curriculum is not seeded yet.")

    enrollment = ensure_default_enrollment(db, current_user.id)
    db.commit()

    progress_rows = db.scalars(
        select(LessonProgress).where(LessonProgress.user_id == current_user.id)
    ).all()
    progress_by_lesson = {p.lesson_id: p for p in progress_rows}

    completed_days = sum(1 for p in progress_rows if p.status == "completed")
    levels_out = []
    for level in sorted(course.levels, key=lambda l: l.level_number):
        lessons_out = []
        for lesson in sorted(level.lessons, key=lambda ls: ls.day_number):
            prog = progress_by_lesson.get(lesson.id)
            lessons_out.append(
                LessonSummaryOut(
                    id=lesson.id,
                    day_number=lesson.day_number,
                    level_number=level.level_number,
                    title=lesson.title,
                    objective=lesson.objective,
                    estimated_minutes=lesson.estimated_minutes,
                    is_assessment_day=lesson.is_assessment_day,
                    status=prog.status if prog else "not_started",
                    score=prog.score if prog else None,
                    xp_earned=prog.xp_earned if prog else 0,
                )
            )
        levels_out.append(
            CourseLevelOut(
                id=level.id,
                level_number=level.level_number,
                title=level.title,
                description=level.description,
                day_start=level.day_start,
                day_end=level.day_end,
                lessons=lessons_out,
            )
        )

    return CourseOverviewOut(
        id=course.id,
        slug=course.slug,
        title=course.title,
        tagline=course.tagline,
        description=course.description,
        total_days=course.total_days,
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
    status_by_id = {p.vocabulary_id: p.mastery_status for p in prog_rows}

    return [
        VocabularyItemOut(
            id=v.id,
            lesson_id=v.lesson_id,
            word=v.word,
            phonetic=v.phonetic,
            part_of_speech=v.part_of_speech,
            meaning_english=v.meaning_english,
            meaning_tamil=v.meaning_tamil,
            example_sentence=v.example_sentence,
            example_tamil=v.example_tamil,
            difficulty_level=v.difficulty_level,
            mastery_status=status_by_id.get(v.id, "learning"),
        )
        for v in items
    ]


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

    vp = db.scalar(
        select(VocabularyProgress).where(
            VocabularyProgress.user_id == current_user.id,
            VocabularyProgress.vocabulary_id == vocabulary_id,
        )
    )
    if vp is None:
        vp = VocabularyProgress(
            user_id=current_user.id,
            vocabulary_id=vocabulary_id,
            mastery_status=payload.mastery_status,
            review_count=1,
        )
        db.add(vp)
    else:
        vp.mastery_status = payload.mastery_status
        vp.review_count += 1

    record_study_activity(
        db,
        current_user.id,
        skill_type="vocabulary",
        minutes_spent=2,
        xp_earned=5 if payload.mastery_status == "mastered" else 2,
    )
    db.commit()

    return VocabularyItemOut(
        id=vocab.id,
        lesson_id=vocab.lesson_id,
        word=vocab.word,
        phonetic=vocab.phonetic,
        part_of_speech=vocab.part_of_speech,
        meaning_english=vocab.meaning_english,
        meaning_tamil=vocab.meaning_tamil,
        example_sentence=vocab.example_sentence,
        example_tamil=vocab.example_tamil,
        difficulty_level=vocab.difficulty_level,
        mastery_status=vp.mastery_status,
    )
