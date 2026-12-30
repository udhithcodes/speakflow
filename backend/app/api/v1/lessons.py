from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.api.v1.vocabulary import to_vocab_item_out
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.models import (
    ActivityAttempt,
    AssessmentQuestion,
    Course,
    Lesson,
    LessonActivity,
    LessonProgress,
    SkillAssessment,
    User,
    VocabularyProgress,
)
from app.schemas.learning import (
    ActivitySubmissionRequest,
    ActivitySubmissionResponse,
    AssessmentQuestionOut,
    LessonActivityOut,
    LessonCompleteRequest,
    LessonCompleteResponse,
    LessonDetailOut,
    LessonTranslationOut,
    TranslationQuizQuestionOut,
)
from app.schemas.practice import TranslationPracticeResultOut, TranslationPracticeSubmitRequest
from app.services.progress_service import (
    ensure_default_enrollment,
    evaluate_and_unlock_achievements,
    record_study_activity,
)
from app.services.translation_quiz_service import (
    build_lesson_translation_quiz,
    grade_translation_answers,
)

router = APIRouter(prefix="/lessons", tags=["Daily Lessons"])


def _get_lesson_or_404(db: Session, day_number: int) -> Lesson:
    course = db.scalar(select(Course).where(Course.is_published.is_(True)).limit(1))
    if course is None:
        raise NotFoundError("SpeakFlow curriculum not found.")
    lesson = db.scalar(
        select(Lesson)
        .options(
            selectinload(Lesson.level),
            selectinload(Lesson.translations),
            selectinload(Lesson.activities),
            selectinload(Lesson.vocabulary_items),
            selectinload(Lesson.assessment_questions),
        )
        .where(Lesson.course_id == course.id, Lesson.day_number == day_number)
    )
    if lesson is None:
        raise NotFoundError(f"Lesson for Day {day_number} not found.")
    return lesson


@router.get("/translation-practice/quiz", response_model=list[TranslationQuizQuestionOut])
def get_translation_practice_quiz(
    day: Optional[int] = Query(default=None, ge=1, le=60),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TranslationQuizQuestionOut]:
    enrollment = ensure_default_enrollment(db, current_user.id)
    target_day = day if day is not None else (enrollment.current_day if enrollment else 1)
    lesson = _get_lesson_or_404(db, target_day)
    raw = build_lesson_translation_quiz(db, lesson, max_questions=4)
    db.commit()
    return [
        TranslationQuizQuestionOut(
            id=q["id"],
            english_sentence=q["english_sentence"],
            context=q.get("context"),
            options=q["options"],
        )
        for q in raw
    ]


@router.post("/translation-practice/submit", response_model=TranslationPracticeResultOut)
def submit_translation_practice(
    payload: TranslationPracticeSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TranslationPracticeResultOut:
    lesson = _get_lesson_or_404(db, payload.day_number)
    questions = build_lesson_translation_quiz(db, lesson, max_questions=4)
    graded = grade_translation_answers(questions, payload.answers)
    record_study_activity(
        db, current_user.id, skill_type="translation", minutes_spent=3, xp_earned=15
    )
    db.commit()
    return TranslationPracticeResultOut(day_number=lesson.day_number, **graded)


@router.get("/{day_number}", response_model=LessonDetailOut)
def get_lesson_detail(
    day_number: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LessonDetailOut:
    lesson = _get_lesson_or_404(db, day_number)
    progress = db.scalar(
        select(LessonProgress).where(
            LessonProgress.user_id == current_user.id,
            LessonProgress.lesson_id == lesson.id,
        )
    )
    vocab_prog = {
        vp.vocabulary_id: vp
        for vp in db.scalars(
            select(VocabularyProgress).where(VocabularyProgress.user_id == current_user.id)
        ).all()
    }
    tamil_tr = next(
        (tr for tr in lesson.translations if tr.language_code == "tamil"), None
    )
    today = datetime.now(timezone.utc).date()
    translation_questions = build_lesson_translation_quiz(db, lesson, max_questions=4)

    return LessonDetailOut(
        id=lesson.id,
        day_number=lesson.day_number,
        level_number=lesson.level.level_number,
        level_title=lesson.level.title,
        title=lesson.title,
        objective=lesson.objective,
        concept_explanation=lesson.concept_explanation,
        grammar_tip=lesson.grammar_tip,
        grammar_examples=lesson.grammar_examples,
        useful_sentences=lesson.useful_sentences,
        speaking_prompt=lesson.speaking_prompt,
        daily_challenge_prompt=lesson.daily_challenge_prompt,
        listening_script=lesson.listening_script,
        writing_prompt=lesson.writing_prompt,
        estimated_minutes=lesson.estimated_minutes,
        is_assessment_day=lesson.is_assessment_day,
        translation_tamil=LessonTranslationOut.model_validate(tamil_tr) if tamil_tr else None,
        activities=[
            LessonActivityOut.model_validate(act)
            for act in sorted(lesson.activities, key=lambda a: a.order_index)
        ],
        vocabulary_items=[
            to_vocab_item_out(v, vocab_prog.get(v.id), today)
            for v in sorted(lesson.vocabulary_items, key=lambda x: x.created_at)
        ],
        assessment_questions=[
            AssessmentQuestionOut.model_validate(q)
            for q in sorted(lesson.assessment_questions, key=lambda q: q.order_index)
        ],
        translation_quiz=[
            TranslationQuizQuestionOut(
                id=q["id"],
                english_sentence=q["english_sentence"],
                context=q.get("context"),
                options=q["options"],
            )
            for q in translation_questions
        ],
        progress_status=progress.status if progress else "not_started",
        completed_sections=list(progress.completed_sections) if progress else [],
        score=progress.score if progress else None,
        xp_earned=progress.xp_earned if progress else 0,
    )


@router.post("/{day_number}/activities", response_model=ActivitySubmissionResponse)
def submit_lesson_activity(
    day_number: int,
    payload: ActivitySubmissionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivitySubmissionResponse:
    lesson = _get_lesson_or_404(db, day_number)
    progress = db.scalar(
        select(LessonProgress).where(
            LessonProgress.user_id == current_user.id,
            LessonProgress.lesson_id == lesson.id,
        )
    )
    if progress is None:
        progress = LessonProgress(
            user_id=current_user.id,
            lesson_id=lesson.id,
            status="in_progress",
            completed_sections=[],
        )
        db.add(progress)
        db.flush()
    elif progress.status == "not_started":
        progress.status = "in_progress"

    activity = None
    if payload.activity_id:
        activity = db.scalar(
            select(LessonActivity).where(
                LessonActivity.id == payload.activity_id,
                LessonActivity.lesson_id == lesson.id,
            )
        )

    is_correct = None
    score = None
    feedback: dict = {}

    if payload.activity_type == "sentence_formation":
        submitted = " ".join(str(payload.user_response.get("sentence", "")).strip().split())
        expected = ""
        if activity and isinstance(activity.payload, dict):
            expected = str(activity.payload.get("expected_sentence", "")).strip()
        is_correct = submitted.lower().rstrip(".!?") == expected.lower().rstrip(".!?")
        score = 100.0 if is_correct else 50.0
        feedback = {
            "expected": expected,
            "submitted": submitted,
            "message": (
                "Great sentence structure! Say it aloud once to build fluency."
                if is_correct
                else f"Close! Natural order is: '{expected}'"
            ),
        }
    elif payload.activity_type == "listening":
        selected = str(payload.user_response.get("answer", "")).strip()
        correct = str((lesson.listening_script or {}).get("answer", "")).strip()
        is_correct = selected == correct
        score = 100.0 if is_correct else 40.0
        feedback = {
            "correct_answer": correct,
            "confidence": payload.user_response.get("confidence"),
            "message": "Spot on! You caught the key detail." if is_correct else f"The answer is: '{correct}'. Replay the dialogue once more.",
        }
    elif payload.activity_type == "english_to_tamil":
        questions = build_lesson_translation_quiz(db, lesson, max_questions=4)
        submitted = list(payload.user_response.get("answers", []))
        graded = grade_translation_answers(questions, submitted)
        score = graded["score"]
        is_correct = graded["correct_count"] == graded["total_questions"] and graded["total_questions"] > 0
        feedback = {
            "correct_count": graded["correct_count"],
            "total_questions": graded["total_questions"],
            "average_confidence": graded["average_confidence"],
            "results": graded["results"],
            "message": f"English → Tamil Match: {graded['correct_count']}/{graded['total_questions']} correct ({score}%).",
        }
    else:
        score = 100.0
        is_correct = True
        feedback = {"message": "Activity recorded! Great effort practicing."}

    db.add(
        ActivityAttempt(
            user_id=current_user.id,
            lesson_id=lesson.id,
            activity_id=activity.id if activity else None,
            activity_type=payload.activity_type,
            user_response=payload.user_response,
            is_correct=is_correct,
            score=score,
            feedback=feedback,
        )
    )

    sections = list(progress.completed_sections or [])
    xp_awarded = 0
    if payload.activity_type not in sections:
        sections.append(payload.activity_type)
        progress.completed_sections = sections
        xp_awarded = 15
        progress.xp_earned += xp_awarded
        record_study_activity(
            db,
            current_user.id,
            skill_type=payload.activity_type,
            minutes_spent=4,
            xp_earned=xp_awarded,
        )

    db.commit()
    return ActivitySubmissionResponse(
        is_correct=is_correct,
        score=score,
        feedback=feedback,
        xp_awarded=xp_awarded,
        completed_sections=sections,
    )


@router.post("/{day_number}/complete", response_model=LessonCompleteResponse)
def complete_lesson(
    day_number: int,
    payload: LessonCompleteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LessonCompleteResponse:
    lesson = _get_lesson_or_404(db, day_number)
    questions = db.scalars(
        select(AssessmentQuestion).where(AssessmentQuestion.lesson_id == lesson.id)
    ).all()
    q_by_id = {str(q.id): q for q in questions}

    correct_count = 0
    quiz_results = []
    confidences = []
    for item in payload.quiz_answers:
        qid = str(item.get("question_id", ""))
        selected = str(item.get("selected_answer", "")).strip()
        raw_conf = item.get("confidence")
        conf = None
        if raw_conf is not None:
            try:
                parsed = int(raw_conf)
                if 1 <= parsed <= 5:
                    conf = parsed
                    confidences.append(parsed)
            except (TypeError, ValueError):
                conf = None

        q = q_by_id.get(qid)
        if not q:
            continue
        ok = selected == q.correct_answer
        if ok:
            correct_count += 1
        quiz_results.append(
            {
                "question_id": qid,
                "selected_answer": selected,
                "correct_answer": q.correct_answer,
                "is_correct": ok,
                "confidence": conf,
                "explanation": q.explanation,
            }
        )

    score = round((correct_count / len(questions)) * 100.0, 1) if questions else 100.0

    progress = db.scalar(
        select(LessonProgress).where(
            LessonProgress.user_id == current_user.id,
            LessonProgress.lesson_id == lesson.id,
        )
    )
    first_completion = progress is None or progress.status != "completed"
    if progress is None:
        progress = LessonProgress(
            user_id=current_user.id,
            lesson_id=lesson.id,
            completed_sections=[],
            xp_earned=0,
            time_spent_seconds=0,
        )
        db.add(progress)

    sections = list(progress.completed_sections or [])
    if "assessment" not in sections:
        sections.append("assessment")
    progress.completed_sections = sections
    progress.status = "completed"
    progress.score = score
    progress.time_spent_seconds = (progress.time_spent_seconds or 0) + payload.time_spent_seconds
    progress.completed_at = datetime.now(timezone.utc)

    xp_gain = 40 if first_completion else 10
    progress.xp_earned = (progress.xp_earned or 0) + xp_gain

    if lesson.is_assessment_day:
        rec_level = "intermediate" if score >= 80 else ("elementary" if score >= 50 else "beginner")
        breakdown = {"day": day_number, "quiz_score": score}
        if confidences:
            breakdown["average_confidence"] = round(sum(confidences) / len(confidences), 2)
        db.add(
            SkillAssessment(
                user_id=current_user.id,
                assessment_type="milestone",
                lesson_id=lesson.id,
                overall_score=score,
                recommended_level=rec_level,
                skill_breakdown=breakdown,
                answers=quiz_results,
            )
        )

    enrollment = ensure_default_enrollment(db, current_user.id)
    if enrollment and day_number >= enrollment.current_day and day_number < 60:
        enrollment.current_day = day_number + 1
    elif enrollment and day_number == 60:
        enrollment.current_day = 60
        enrollment.status = "completed"
        enrollment.completed_at = datetime.now(timezone.utc)

    minutes = max(5, round(payload.time_spent_seconds / 60))
    streak = record_study_activity(
        db,
        current_user.id,
        skill_type="speaking" if lesson.is_assessment_day else "lesson",
        minutes_spent=minutes,
        xp_earned=xp_gain,
    )
    unlocked = evaluate_and_unlock_achievements(db, current_user.id)
    db.commit()

    return LessonCompleteResponse(
        day_number=day_number,
        status=progress.status,
        score=score,
        xp_earned=progress.xp_earned,
        current_day=enrollment.current_day if enrollment else day_number,
        current_streak=streak.current_streak,
        newly_unlocked_achievements=unlocked,
        quiz_results=quiz_results,
    )
