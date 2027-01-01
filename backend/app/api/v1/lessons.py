from datetime import date, datetime, timezone
import os
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.api.v1.speaking import _to_recording_out
from app.api.v1.vocabulary import to_vocab_item_out
from app.core.database import get_db
from app.core.exceptions import AuthorizationError, NotFoundError, SpeakFlowError
from app.core.rate_limit import rate_limit_dependency
from app.models import (
    ActivityAttempt,
    AssessmentQuestion,
    Course,
    Lesson,
    LessonActivity,
    LessonHandwrittenNote,
    LessonProgress,
    LessonReflection,
    LessonTypingResult,
    SkillAssessment,
    SpeakingRecording,
    User,
    VocabularyProgress,
)
from app.schemas.common import MessageResponse
from app.schemas.learning import (
    ActivitySubmissionRequest,
    ActivitySubmissionResponse,
    AssessmentQuestionOut,
    ConversationCompleteRequest,
    HandwrittenNoteOut,
    LessonActivityOut,
    LessonCompleteRequest,
    LessonCompleteResponse,
    LessonDetailOut,
    LessonReflectionOut,
    LessonTranslationOut,
    Level1DayStateOut,
    Level1SummaryOut,
    ReflectionUpsertRequest,
    TranslationQuizQuestionOut,
    TypingResultCreateRequest,
    TypingResultOut,
)
from app.schemas.practice import TranslationPracticeResultOut, TranslationPracticeSubmitRequest
from app.services.progress_service import (
    ensure_default_enrollment,
    evaluate_and_unlock_achievements,
    record_study_activity,
)
from app.seeds.level1_loader import get_level1_day_content
from app.services.storage import PrivateAudioStorage
from app.services.translation_quiz_service import (
    build_lesson_translation_quiz,
    grade_translation_answers,
)

router = APIRouter(prefix="/lessons", tags=["Daily Lessons"])


def _get_lesson_or_404(
    db: Session,
    day_number: int,
    *,
    include_legacy_children: bool = True,
) -> Lesson:
    course = db.scalar(select(Course).where(Course.is_published.is_(True)).limit(1))
    if course is None:
        raise NotFoundError("SpeakFlow curriculum not found.")
    options = [selectinload(Lesson.level)]
    if include_legacy_children:
        options.extend(
            [
                selectinload(Lesson.translations),
                selectinload(Lesson.activities),
                selectinload(Lesson.vocabulary_items),
                selectinload(Lesson.assessment_questions),
            ]
        )
    lesson = db.scalar(
        select(Lesson)
        .options(*options)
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


def _get_or_create_progress(db: Session, user_id: UUID, lesson_id: UUID) -> LessonProgress:
    progress = db.scalar(
        select(LessonProgress).where(
            LessonProgress.user_id == user_id,
            LessonProgress.lesson_id == lesson_id,
        )
    )
    if progress is None:
        progress = LessonProgress(
            user_id=user_id,
            lesson_id=lesson_id,
            status="in_progress",
            completed_sections=[],
        )
        db.add(progress)
        db.flush()
    elif progress.status == "not_started":
        progress.status = "in_progress"
    return progress


def _mark_section(progress: LessonProgress, section_name: str) -> list[str]:
    sections = list(progress.completed_sections or [])
    if section_name not in sections:
        sections.append(section_name)
        progress.completed_sections = sections
    return sections


def _build_level1_state(
    db: Session,
    user_id: UUID,
    lesson: Lesson,
    progress: Optional[LessonProgress],
) -> Optional[Level1DayStateOut]:
    sc = lesson.structured_content
    if lesson.day_number > 10 or not isinstance(sc, dict) or not sc.get("reading_passage"):
        return None

    sections = set(progress.completed_sections or []) if progress else set()
    reading_completed = "part1_reading" in sections

    typing_rows = db.scalars(
        select(LessonTypingResult)
        .where(
            LessonTypingResult.user_id == user_id,
            LessonTypingResult.lesson_id == lesson.id,
        )
        .order_by(LessonTypingResult.created_at.desc())
        .limit(20)
    ).all()

    part1_completed = reading_completed and len(typing_rows) > 0
    conversation_completed = "part2" in sections

    attempts = db.scalars(
        select(ActivityAttempt)
        .where(
            ActivityAttempt.user_id == user_id,
            ActivityAttempt.lesson_id == lesson.id,
            ActivityAttempt.activity_type.in_(["part2_conversation", "part1_reading_diff"]),
        )
        .order_by(ActivityAttempt.created_at.desc())
    ).all()
    conv_attempt = next((a for a in attempts if a.activity_type == "part2_conversation"), None)
    conv_lines_practiced = 0
    if conv_attempt and isinstance(conv_attempt.user_response, dict):
        conv_lines_practiced = int(conv_attempt.user_response.get("lines_practiced", 0) or 0)

    diff_attempt = next((a for a in attempts if a.activity_type == "part1_reading_diff"), None)
    reading_point_ratings: dict[str, str] = {}
    if diff_attempt and isinstance(diff_attempt.user_response, dict):
        raw_ratings = diff_attempt.user_response.get("ratings")
        if isinstance(raw_ratings, dict):
            for pt_key, level_val in raw_ratings.items():
                if str(level_val) in {"easy", "medium", "hard"}:
                    reading_point_ratings[str(pt_key)] = str(level_val)

    rec_rows = db.scalars(
        select(SpeakingRecording)
        .where(
            SpeakingRecording.user_id == user_id,
            SpeakingRecording.lesson_id == lesson.id,
        )
        .order_by(SpeakingRecording.created_at.desc())
    ).all()

    reflection = db.scalar(
        select(LessonReflection).where(
            LessonReflection.user_id == user_id,
            LessonReflection.lesson_id == lesson.id,
        )
    )

    note_rows = db.scalars(
        select(LessonHandwrittenNote)
        .where(
            LessonHandwrittenNote.user_id == user_id,
            LessonHandwrittenNote.lesson_id == lesson.id,
        )
        .order_by(LessonHandwrittenNote.page_number.asc(), LessonHandwrittenNote.created_at.asc())
    ).all()

    part3_completed = bool(
        len(rec_rows) > 0
        and reflection is not None
        and reflection.word_count > 0
        and len(note_rows) > 0
    )

    level1_summary: Optional[Level1SummaryOut] = None
    if lesson.day_number == 10:
        l1_lesson_ids = list(
            db.scalars(
                select(Lesson.id).where(
                    Lesson.course_id == lesson.course_id,
                    Lesson.day_number <= 10,
                )
            ).all()
        )
        days_completed = (
            db.scalar(
                select(func.count(LessonProgress.id)).where(
                    LessonProgress.user_id == user_id,
                    LessonProgress.lesson_id.in_(l1_lesson_ids),
                    LessonProgress.status == "completed",
                )
            )
            or 0
        )
        all_typing = db.scalars(
            select(LessonTypingResult).where(
                LessonTypingResult.user_id == user_id,
                LessonTypingResult.day_number <= 10,
            )
        ).all()
        avg_wpm = round(sum(t.wpm for t in all_typing) / len(all_typing), 1) if all_typing else 0.0
        best_wpm = round(max((t.wpm for t in all_typing), default=0.0), 1)
        avg_acc = (
            round(sum(t.accuracy for t in all_typing) / len(all_typing), 1)
            if all_typing
            else 0.0
        )
        rec_count = (
            db.scalar(
                select(func.count(SpeakingRecording.id)).where(
                    SpeakingRecording.user_id == user_id,
                    SpeakingRecording.lesson_id.in_(l1_lesson_ids),
                )
            )
            or 0
        )
        all_refs = db.scalars(
            select(LessonReflection).where(
                LessonReflection.user_id == user_id,
                LessonReflection.day_number <= 10,
            )
        ).all()
        pages_count = (
            db.scalar(
                select(func.count(LessonHandwrittenNote.id)).where(
                    LessonHandwrittenNote.user_id == user_id,
                    LessonHandwrittenNote.day_number <= 10,
                )
            )
            or 0
        )
        level1_summary = Level1SummaryOut(
            days_completed=int(days_completed),
            average_wpm=avg_wpm,
            best_wpm=best_wpm,
            average_accuracy=avg_acc,
            recordings_count=int(rec_count),
            reflections_count=len([r for r in all_refs if r.word_count > 0]),
            handwritten_pages_count=int(pages_count),
            total_reflection_words=sum(r.word_count for r in all_refs),
        )

    reading_points = list(
        sc.get("reading_points")
        or (get_level1_day_content(lesson.day_number) or {}).get("reading_points")
        or []
    )

    return Level1DayStateOut(
        reading_title=str(sc.get("reading_title", lesson.title)),
        reading_passage=str(sc.get("reading_passage", "")),
        reading_word_count=int(sc.get("reading_word_count", 0) or 0),
        reading_points=reading_points,
        reading_point_ratings=reading_point_ratings,
        highlights=list(sc.get("highlights", [])),
        speakers=list(sc.get("speakers", ["Person A", "Person B"])),
        conversation_lines=list(sc.get("conversation_lines", [])),
        speaking_prompt=str(sc.get("speaking_prompt", lesson.speaking_prompt)),
        reflection_questions=list(sc.get("reflection_questions", [])),
        reading_completed=reading_completed,
        typing_results=[TypingResultOut.model_validate(t) for t in typing_rows],
        part1_completed=part1_completed,
        conversation_completed=conversation_completed,
        conversation_lines_practiced=conv_lines_practiced,
        part2_completed=conversation_completed,
        recordings=[_to_recording_out(r) for r in rec_rows],
        reflection=LessonReflectionOut.model_validate(reflection) if reflection else None,
        handwritten_notes=[
            HandwrittenNoteOut(
                id=n.id,
                day_number=n.day_number,
                page_number=n.page_number,
                file_name=n.file_name,
                mime_type=n.mime_type,
                file_size_bytes=n.file_size_bytes,
                image_url=f"/api/v1/lessons/{lesson.day_number}/notes/{n.id}/image",
                created_at=n.created_at,
            )
            for n in note_rows
        ],
        part3_completed=part3_completed,
        day_completed=bool(progress and progress.status == "completed"),
        level1_summary=level1_summary,
    )


@router.get("/{day_number}", response_model=LessonDetailOut)
def get_lesson_detail(
    day_number: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LessonDetailOut:
    is_level1_fast_path = day_number <= 10
    lesson = _get_lesson_or_404(
        db,
        day_number,
        include_legacy_children=not is_level1_fast_path,
    )
    progress = db.scalar(
        select(LessonProgress).where(
            LessonProgress.user_id == current_user.id,
            LessonProgress.lesson_id == lesson.id,
        )
    )
    level1_data = _build_level1_state(db, current_user.id, lesson, progress)

    if is_level1_fast_path and level1_data is not None:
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
            translation_tamil=None,
            activities=[],
            vocabulary_items=[],
            assessment_questions=[],
            translation_quiz=[],
            progress_status=progress.status if progress else "not_started",
            completed_sections=list(progress.completed_sections) if progress else [],
            score=progress.score if progress else None,
            xp_earned=progress.xp_earned if progress else 0,
            level1_data=level1_data,
        )

    vocab_ids = [v.id for v in lesson.vocabulary_items]
    vocab_prog = (
        {
            vp.vocabulary_id: vp
            for vp in db.scalars(
                select(VocabularyProgress).where(
                    VocabularyProgress.user_id == current_user.id,
                    VocabularyProgress.vocabulary_id.in_(vocab_ids),
                )
            ).all()
        }
        if vocab_ids
        else {}
    )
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
        level1_data=level1_data,
    )


@router.post("/{day_number}/reading-complete", response_model=ActivitySubmissionResponse)
def mark_level1_reading_complete(
    day_number: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivitySubmissionResponse:
    lesson = _get_lesson_or_404(db, day_number)
    progress = _get_or_create_progress(db, current_user.id, lesson.id)
    first_time = "part1_reading" not in (progress.completed_sections or [])
    sections = _mark_section(progress, "part1_reading")
    xp_awarded = 0
    if first_time:
        xp_awarded = 10
        progress.xp_earned += xp_awarded
        record_study_activity(
            db, current_user.id, skill_type="reading", minutes_spent=4, xp_earned=xp_awarded
        )
    has_typing = (
        db.scalar(
            select(func.count(LessonTypingResult.id)).where(
                LessonTypingResult.user_id == current_user.id,
                LessonTypingResult.lesson_id == lesson.id,
            )
        )
        or 0
    ) > 0
    if has_typing:
        sections = _mark_section(progress, "part1")
    db.commit()
    return ActivitySubmissionResponse(
        is_correct=True,
        score=100.0,
        feedback={"message": "Reading passage marked as completed! Now complete typing practice."},
        xp_awarded=xp_awarded,
        completed_sections=sections,
    )


@router.post("/{day_number}/typing-results", response_model=TypingResultOut)
def submit_level1_typing_result(
    day_number: int,
    payload: TypingResultCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TypingResultOut:
    lesson = _get_lesson_or_404(db, day_number)
    progress = _get_or_create_progress(db, current_user.id, lesson.id)
    first_time = "part1_typing" not in (progress.completed_sections or [])

    row = LessonTypingResult(
        user_id=current_user.id,
        lesson_id=lesson.id,
        day_number=lesson.day_number,
        wpm=round(payload.wpm, 1),
        accuracy=round(payload.accuracy, 1),
        total_mistakes=payload.total_mistakes,
        time_spent_seconds=payload.time_spent_seconds,
        characters_typed=payload.characters_typed,
        mistakes_detail=payload.mistakes_detail[:100],
    )
    db.add(row)

    sections = _mark_section(progress, "part1_typing")
    if "part1_reading" in sections:
        _mark_section(progress, "part1")

    if first_time:
        progress.xp_earned += 15
        record_study_activity(
            db, current_user.id, skill_type="writing", minutes_spent=5, xp_earned=15
        )
    else:
        record_study_activity(
            db, current_user.id, skill_type="writing", minutes_spent=2, xp_earned=5
        )

    db.commit()
    db.refresh(row)
    return TypingResultOut.model_validate(row)


@router.post("/{day_number}/conversation-complete", response_model=ActivitySubmissionResponse)
def complete_level1_conversation(
    day_number: int,
    payload: ConversationCompleteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivitySubmissionResponse:
    lesson = _get_lesson_or_404(db, day_number)
    progress = _get_or_create_progress(db, current_user.id, lesson.id)
    first_time = "part2" not in (progress.completed_sections or [])
    sections = _mark_section(progress, "part2")

    db.add(
        ActivityAttempt(
            user_id=current_user.id,
            lesson_id=lesson.id,
            activity_id=None,
            activity_type="part2_conversation",
            user_response={
                "lines_practiced": payload.lines_practiced,
                "role_play_completed": payload.role_play_completed,
            },
            is_correct=True,
            score=100.0,
            feedback={"message": "Conversation practice completed!"},
        )
    )

    xp_awarded = 0
    if first_time:
        xp_awarded = 15
        progress.xp_earned += xp_awarded
        record_study_activity(
            db, current_user.id, skill_type="speaking", minutes_spent=6, xp_earned=xp_awarded
        )

    db.commit()
    return ActivitySubmissionResponse(
        is_correct=True,
        score=100.0,
        feedback={"message": "Part 2 Conversation Practice completed!"},
        xp_awarded=xp_awarded,
        completed_sections=sections,
    )


@router.put("/{day_number}/reflection", response_model=LessonReflectionOut)
def upsert_level1_reflection(
    day_number: int,
    payload: ReflectionUpsertRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LessonReflectionOut:
    lesson = _get_lesson_or_404(db, day_number)
    progress = _get_or_create_progress(db, current_user.id, lesson.id)

    clean_answers = {
        str(k): str(v).strip()
        for k, v in payload.answers.items()
        if isinstance(v, str)
    }
    words = sum(len([w for w in txt.split() if w]) for txt in clean_answers.values())

    existing = db.scalar(
        select(LessonReflection).where(
            LessonReflection.user_id == current_user.id,
            LessonReflection.lesson_id == lesson.id,
        )
    )
    if existing is None:
        existing = LessonReflection(
            user_id=current_user.id,
            lesson_id=lesson.id,
            day_number=lesson.day_number,
            answers=clean_answers,
            word_count=words,
            reflection_date=date.today(),
        )
        db.add(existing)
    else:
        existing.answers = clean_answers
        existing.word_count = words
        existing.reflection_date = date.today()

    if words > 0:
        first_ref = "part3_reflection" not in (progress.completed_sections or [])
        _mark_section(progress, "part3_reflection")
        if first_ref:
            progress.xp_earned += 10
            record_study_activity(
                db, current_user.id, skill_type="writing", minutes_spent=4, xp_earned=10
            )

    db.commit()
    db.refresh(existing)
    return LessonReflectionOut.model_validate(existing)


@router.post(
    "/{day_number}/notes",
    response_model=HandwrittenNoteOut,
    dependencies=[Depends(rate_limit_dependency("notes_upload", max_requests=30, window_seconds=60))],
)
async def upload_handwritten_note(
    day_number: int,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HandwrittenNoteOut:
    lesson = _get_lesson_or_404(db, day_number)
    progress = _get_or_create_progress(db, current_user.id, lesson.id)
    raw_bytes = await file.read()

    storage = PrivateAudioStorage()
    storage_key, normalized_mime, file_size = storage.save_image(
        user_id=current_user.id,
        category="handwritten_notes",
        content=raw_bytes,
        mime_type=file.content_type or "",
        filename=file.filename or "note.jpg",
    )

    max_page = (
        db.scalar(
            select(func.coalesce(func.max(LessonHandwrittenNote.page_number), 0)).where(
                LessonHandwrittenNote.user_id == current_user.id,
                LessonHandwrittenNote.lesson_id == lesson.id,
            )
        )
        or 0
    )
    keep_blob = bool(
        os.environ.get("VERCEL")
        and storage.settings.STORAGE_BACKEND.lower() != "s3"
        and len(raw_bytes) <= 8 * 1024 * 1024
    )

    note = LessonHandwrittenNote(
        user_id=current_user.id,
        lesson_id=lesson.id,
        day_number=lesson.day_number,
        page_number=int(max_page) + 1,
        file_name=(file.filename or f"day_{day_number}_page_{int(max_page)+1}.jpg")[:250],
        storage_key=storage_key,
        mime_type=normalized_mime,
        file_size_bytes=file_size,
        blob_data=raw_bytes if keep_blob else None,
    )
    db.add(note)
    first_note = "part3_notes" not in (progress.completed_sections or [])
    _mark_section(progress, "part3_notes")
    if first_note:
        progress.xp_earned += 10
    db.commit()
    db.refresh(note)
    return HandwrittenNoteOut(
        id=note.id,
        day_number=note.day_number,
        page_number=note.page_number,
        file_name=note.file_name,
        mime_type=note.mime_type,
        file_size_bytes=note.file_size_bytes,
        image_url=f"/api/v1/lessons/{lesson.day_number}/notes/{note.id}/image",
        created_at=note.created_at,
    )


@router.put("/{day_number}/notes/{note_id}", response_model=HandwrittenNoteOut)
async def replace_handwritten_note(
    day_number: int,
    note_id: UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HandwrittenNoteOut:
    lesson = _get_lesson_or_404(db, day_number)
    note = db.scalar(
        select(LessonHandwrittenNote).where(
            LessonHandwrittenNote.id == note_id,
            LessonHandwrittenNote.lesson_id == lesson.id,
        )
    )
    if note is None:
        raise NotFoundError("Handwritten note photo not found.")
    if note.user_id != current_user.id:
        raise AuthorizationError("You may only replace your own handwritten notes.")

    raw_bytes = await file.read()
    storage = PrivateAudioStorage()
    storage_key, normalized_mime, file_size = storage.save_image(
        user_id=current_user.id,
        category="handwritten_notes",
        content=raw_bytes,
        mime_type=file.content_type or "",
        filename=file.filename or note.file_name,
    )
    storage.delete_audio(note.storage_key)

    keep_blob = bool(
        os.environ.get("VERCEL")
        and storage.settings.STORAGE_BACKEND.lower() != "s3"
        and len(raw_bytes) <= 8 * 1024 * 1024
    )
    note.storage_key = storage_key
    note.mime_type = normalized_mime
    note.file_size_bytes = file_size
    note.file_name = (file.filename or note.file_name)[:250]
    note.blob_data = raw_bytes if keep_blob else None
    db.commit()
    db.refresh(note)
    return HandwrittenNoteOut(
        id=note.id,
        day_number=note.day_number,
        page_number=note.page_number,
        file_name=note.file_name,
        mime_type=note.mime_type,
        file_size_bytes=note.file_size_bytes,
        image_url=f"/api/v1/lessons/{lesson.day_number}/notes/{note.id}/image",
        created_at=note.created_at,
    )


@router.get("/{day_number}/notes/{note_id}/image")
def view_handwritten_note_image(
    day_number: int,
    note_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    lesson = _get_lesson_or_404(db, day_number)
    note = db.scalar(
        select(LessonHandwrittenNote).where(
            LessonHandwrittenNote.id == note_id,
            LessonHandwrittenNote.lesson_id == lesson.id,
        )
    )
    if note is None:
        raise NotFoundError("Handwritten note photo not found.")
    if note.user_id != current_user.id:
        raise AuthorizationError("You may only access your own handwritten notes.")

    try:
        image_bytes = PrivateAudioStorage().read_audio(note.storage_key)
    except NotFoundError:
        if note.blob_data:
            image_bytes = note.blob_data
        else:
            raise
    return Response(content=image_bytes, media_type=note.mime_type)


@router.delete("/{day_number}/notes/{note_id}", response_model=MessageResponse)
def delete_handwritten_note(
    day_number: int,
    note_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    lesson = _get_lesson_or_404(db, day_number)
    note = db.scalar(
        select(LessonHandwrittenNote).where(
            LessonHandwrittenNote.id == note_id,
            LessonHandwrittenNote.lesson_id == lesson.id,
        )
    )
    if note is None:
        raise NotFoundError("Handwritten note photo not found.")
    if note.user_id != current_user.id:
        raise AuthorizationError("You may only delete your own handwritten notes.")

    PrivateAudioStorage().delete_audio(note.storage_key)
    db.delete(note)
    db.flush()

    remaining_notes = (
        db.scalar(
            select(func.count(LessonHandwrittenNote.id)).where(
                LessonHandwrittenNote.user_id == current_user.id,
                LessonHandwrittenNote.lesson_id == lesson.id,
            )
        )
        or 0
    )
    if remaining_notes == 0:
        progress = db.scalar(
            select(LessonProgress).where(
                LessonProgress.user_id == current_user.id,
                LessonProgress.lesson_id == lesson.id,
            )
        )
        if progress:
            progress.completed_sections = [
                s for s in (progress.completed_sections or []) if s not in ("part3_notes", "part3")
            ]

    db.commit()
    return MessageResponse(message="Handwritten note deleted cleanly.")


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

    if lesson.day_number <= 10 and isinstance(lesson.structured_content, dict):
        sections_set = set(progress.completed_sections or []) if progress else set()
        reading_done = "part1_reading" in sections_set
        typing_count = (
            db.scalar(
                select(func.count(LessonTypingResult.id)).where(
                    LessonTypingResult.user_id == current_user.id,
                    LessonTypingResult.lesson_id == lesson.id,
                )
            )
            or 0
        )
        part1_done = reading_done and typing_count > 0
        part2_done = "part2" in sections_set
        rec_count = (
            db.scalar(
                select(func.count(SpeakingRecording.id)).where(
                    SpeakingRecording.user_id == current_user.id,
                    SpeakingRecording.lesson_id == lesson.id,
                )
            )
            or 0
        )
        reflection_row = db.scalar(
            select(LessonReflection).where(
                LessonReflection.user_id == current_user.id,
                LessonReflection.lesson_id == lesson.id,
            )
        )
        notes_count = (
            db.scalar(
                select(func.count(LessonHandwrittenNote.id)).where(
                    LessonHandwrittenNote.user_id == current_user.id,
                    LessonHandwrittenNote.lesson_id == lesson.id,
                )
            )
            or 0
        )
        part3_done = bool(
            rec_count > 0
            and reflection_row is not None
            and reflection_row.word_count > 0
            and notes_count > 0
        )
        if not (part1_done and part2_done and part3_done):
            missing_parts = []
            if not part1_done:
                missing_parts.append("Part 1 (Reading & Typing Practice)")
            if not part2_done:
                missing_parts.append("Part 2 (Conversation Practice)")
            if not part3_done:
                missing_parts.append("Part 3 (Voice Recording, Written Reflection & Handwritten Notes)")
            raise SpeakFlowError(
                f"Complete all three required parts before finishing Day {day_number}: {', '.join(missing_parts)}.",
                status_code=400,
                code="LEVEL1_PARTS_INCOMPLETE",
                details={
                    "part1_completed": part1_done,
                    "part2_completed": part2_done,
                    "part3_completed": part3_done,
                },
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
    for marker in (["part1", "part2", "part3"] if lesson.day_number <= 10 else ["assessment"]):
        if marker not in sections:
            sections.append(marker)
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
