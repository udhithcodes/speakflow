"""100 Read-Aloud Sentences & Student Weekly Proctor Test endpoints."""

from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import AuthorizationError, NotFoundError, SpeakFlowError
from app.core.rate_limit import rate_limit_dependency
from app.models import (
    ProctorWeeklySession,
    ProctorWeeklyTest,
    ReadAloudSentence,
    StudentSentenceProgress,
    User,
    UserPreference,
)
from app.schemas.practice import (
    ProctorWeeklySessionOut,
    ProctorWeeklyTestOut,
    ReadAloudOverviewOut,
    ReadAloudSentenceOut,
    TranslationQuizQuestionOut,
    WeeklyTestClipMeta,
    WeeklyTestOverviewOut,
    WeeklyTestSubmitRequest,
)
from app.services.curriculum_cache import get_read_aloud_template
from app.services.progress_service import evaluate_and_unlock_achievements, record_study_activity
from app.services.storage import PrivateAudioStorage
from app.services.translation_quiz_service import (
    build_weekly_sentence_translation_quiz,
    grade_translation_answers,
)

router = APIRouter(prefix="/read-aloud", tags=["100 Read-Aloud Sentences & Weekly Tests"])


def _to_sentence_out(
    s: ReadAloudSentence, prog: Optional[StudentSentenceProgress]
) -> ReadAloudSentenceOut:
    has_audio = bool(prog and prog.storage_key)
    return ReadAloudSentenceOut(
        id=s.id,
        sentence_number=s.sentence_number,
        week_number=s.week_number,
        lesson_day=s.lesson_day,
        category=s.category,
        english_text=s.english_text,
        tamil_meaning=s.tamil_meaning,
        pronunciation_tip=s.pronunciation_tip,
        difficulty_level=s.difficulty_level,
        is_completed=bool(prog and prog.is_completed),
        read_aloud_count=prog.read_aloud_count if prog else 0,
        last_peak_volume=prog.last_peak_volume if prog else None,
        has_audio=has_audio,
        audio_url=f"/api/v1/read-aloud/sentences/{s.sentence_number}/audio" if has_audio else None,
        last_read_at=prog.last_read_at if prog else None,
    )


def serialize_weekly_test(
    test: ProctorWeeklyTest, student_name: Optional[str] = None, student_email: Optional[str] = None
) -> ProctorWeeklyTestOut:
    clips_out = []
    for idx, meta in enumerate(test.recordings_meta or []):
        entry = dict(meta)
        entry["audio_url"] = f"/api/v1/read-aloud/weekly-tests/{test.id}/clip/{idx}"
        clips_out.append(entry)

    return ProctorWeeklyTestOut(
        id=test.id,
        user_id=test.user_id,
        student_name=student_name,
        student_email=student_email,
        week_number=test.week_number,
        session_id=test.session_id,
        status=test.status,
        sentence_numbers=list(test.sentence_numbers or []),
        clips=clips_out,
        quiz_answers=list(test.quiz_answers or []),
        student_notes=test.student_notes,
        clarity_score=test.clarity_score,
        fluency_score=test.fluency_score,
        overall_score=test.overall_score,
        proctor_remarks=test.proctor_remarks,
        proctor_name=test.proctor_name,
        submitted_at=test.submitted_at,
        reviewed_at=test.reviewed_at,
    )


@router.get("/sentences", response_model=ReadAloudOverviewOut)
def list_read_aloud_sentences(
    week: Optional[int] = Query(default=None, ge=1, le=10),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReadAloudOverviewOut:
    all_rows = get_read_aloud_template(db)
    prog_rows = db.scalars(
        select(StudentSentenceProgress).where(StudentSentenceProgress.user_id == current_user.id)
    ).all()
    prog_by_sid = {p.sentence_id: p for p in prog_rows}

    total_sentences = len(all_rows)
    completed_count = sum(
        1 for s in all_rows if prog_by_sid.get(s["id"]) and prog_by_sid[s["id"]].is_completed
    )
    filtered = [s for s in all_rows if week is None or s["week_number"] == week]

    out_sentences = []
    for s in filtered:
        prog = prog_by_sid.get(s["id"])
        has_audio = bool(prog and prog.storage_key)
        out_sentences.append(
            ReadAloudSentenceOut(
                id=s["id"],
                sentence_number=s["sentence_number"],
                week_number=s["week_number"],
                lesson_day=s["lesson_day"],
                category=s["category"],
                english_text=s["english_text"],
                tamil_meaning=s["tamil_meaning"],
                pronunciation_tip=s["pronunciation_tip"],
                difficulty_level=s["difficulty_level"],
                is_completed=bool(prog and prog.is_completed),
                read_aloud_count=prog.read_aloud_count if prog else 0,
                last_peak_volume=prog.last_peak_volume if prog else None,
                has_audio=has_audio,
                audio_url=(
                    f"/api/v1/read-aloud/sentences/{s['sentence_number']}/audio"
                    if has_audio
                    else None
                ),
                last_read_at=prog.last_read_at if prog else None,
            )
        )

    return ReadAloudOverviewOut(
        total_sentences=total_sentences,
        completed_count=completed_count,
        sentences=out_sentences,
    )


@router.post("/sentences/{sentence_number}/practice", response_model=ReadAloudSentenceOut)
async def record_read_aloud_practice(
    sentence_number: int,
    audio: Optional[UploadFile] = File(default=None),
    peak_volume: float = Form(default=0.0),
    duration_seconds: float = Form(default=0.0),
    consent_confirmed: bool = Form(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReadAloudSentenceOut:
    sent = db.scalar(
        select(ReadAloudSentence).where(ReadAloudSentence.sentence_number == sentence_number)
    )
    if sent is None:
        raise NotFoundError(f"Sentence #{sentence_number} not found.")

    storage_key = None
    mime_type = None
    storage = PrivateAudioStorage()

    if audio is not None:
        if not consent_confirmed:
            raise SpeakFlowError(
                "Please confirm recording consent before saving audio.",
                status_code=400,
                code="RECORDING_CONSENT_REQUIRED",
            )
        prefs = db.scalar(select(UserPreference).where(UserPreference.user_id == current_user.id))
        if prefs and not prefs.recording_consent_given:
            prefs.recording_consent_given = True
            prefs.recording_consent_at = datetime.now(timezone.utc)
        raw_bytes = await audio.read()
        storage_key, mime_type, _ = storage.save_audio(
            user_id=current_user.id,
            category="read_aloud",
            content=raw_bytes,
            mime_type=audio.content_type or "audio/webm",
        )

    now = datetime.now(timezone.utc)
    prog = db.scalar(
        select(StudentSentenceProgress).where(
            StudentSentenceProgress.user_id == current_user.id,
            StudentSentenceProgress.sentence_id == sent.id,
        )
    )
    is_first = prog is None or not prog.is_completed

    if prog is None:
        prog = StudentSentenceProgress(
            user_id=current_user.id,
            sentence_id=sent.id,
            read_aloud_count=1,
            is_completed=True,
            last_peak_volume=max(0.0, peak_volume),
            storage_key=storage_key,
            mime_type=mime_type,
            duration_seconds=max(0.0, duration_seconds) if storage_key else None,
            last_read_at=now,
        )
        db.add(prog)
    else:
        prog.read_aloud_count += 1
        prog.is_completed = True
        prog.last_peak_volume = max(prog.last_peak_volume or 0.0, peak_volume)
        prog.last_read_at = now
        if storage_key:
            if prog.storage_key:
                storage.delete_audio(prog.storage_key)
            prog.storage_key = storage_key
            prog.mime_type = mime_type
            prog.duration_seconds = max(0.0, duration_seconds)

    record_study_activity(
        db,
        current_user.id,
        skill_type="speaking",
        minutes_spent=1,
        xp_earned=5 if is_first else 2,
    )
    evaluate_and_unlock_achievements(db, current_user.id)
    db.commit()
    db.refresh(prog)
    return _to_sentence_out(sent, prog)


@router.get("/sentences/{sentence_number}/audio")
def stream_sentence_audio(
    sentence_number: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    sent = db.scalar(
        select(ReadAloudSentence).where(ReadAloudSentence.sentence_number == sentence_number)
    )
    if sent is None:
        raise NotFoundError("Sentence not found.")
    prog = db.scalar(
        select(StudentSentenceProgress).where(
            StudentSentenceProgress.user_id == current_user.id,
            StudentSentenceProgress.sentence_id == sent.id,
        )
    )
    if prog is None or not prog.storage_key:
        raise NotFoundError("No audio recorded for this sentence yet.")
    audio_bytes = PrivateAudioStorage().read_audio(prog.storage_key)
    return Response(content=audio_bytes, media_type=prog.mime_type or "audio/webm")


@router.get("/weekly-tests", response_model=WeeklyTestOverviewOut)
def get_weekly_test_overview(
    week: int = Query(default=1, ge=1, le=10),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WeeklyTestOverviewOut:
    week_rows = db.scalars(
        select(ReadAloudSentence)
        .where(ReadAloudSentence.week_number == week)
        .order_by(ReadAloudSentence.sentence_number.asc())
    ).all()
    prog_by_sid = {
        p.sentence_id: p
        for p in db.scalars(
            select(StudentSentenceProgress).where(
                StudentSentenceProgress.user_id == current_user.id
            )
        ).all()
    }
    raw_quiz = build_weekly_sentence_translation_quiz(db, week, max_questions=5)
    sessions = db.scalars(
        select(ProctorWeeklySession)
        .where(ProctorWeeklySession.is_active.is_(True))
        .order_by(ProctorWeeklySession.week_number.asc(), ProctorWeeklySession.scheduled_at.asc())
    ).all()
    my_tests = db.scalars(
        select(ProctorWeeklyTest)
        .where(ProctorWeeklyTest.user_id == current_user.id)
        .order_by(ProctorWeeklyTest.submitted_at.desc())
        .limit(30)
    ).all()

    return WeeklyTestOverviewOut(
        week_number=week,
        sentences=[_to_sentence_out(s, prog_by_sid.get(s.id)) for s in week_rows],
        translation_quiz=[
            TranslationQuizQuestionOut(
                id=q["id"],
                english_sentence=q["english_sentence"],
                context=q.get("context"),
                options=q["options"],
            )
            for q in raw_quiz
        ],
        sessions=[ProctorWeeklySessionOut.model_validate(s) for s in sessions],
        my_tests=[serialize_weekly_test(t) for t in my_tests],
    )


@router.post(
    "/weekly-tests/{week_number}/upload-clip",
    response_model=WeeklyTestClipMeta,
    dependencies=[Depends(rate_limit_dependency("proctor_clip_upload", max_requests=30, window_seconds=60))],
)
async def upload_weekly_test_clip(
    week_number: int,
    sentence_number: int = Form(..., ge=1, le=100),
    duration_seconds: float = Form(default=0.0),
    consent_confirmed: bool = Form(...),
    audio: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WeeklyTestClipMeta:
    if not 1 <= week_number <= 10:
        raise SpeakFlowError("Week number must be between 1 and 10.", status_code=400)
    if not consent_confirmed:
        raise SpeakFlowError(
            "Explicit recording consent is required for weekly proctor test audio.",
            status_code=400,
            code="RECORDING_CONSENT_REQUIRED",
        )
    sent = db.scalar(
        select(ReadAloudSentence).where(ReadAloudSentence.sentence_number == sentence_number)
    )
    if sent is None:
        raise NotFoundError(f"Sentence #{sentence_number} not found.")

    raw_bytes = await audio.read()
    storage_key, mime_type, _ = PrivateAudioStorage().save_audio(
        user_id=current_user.id,
        category="proctor_test",
        content=raw_bytes,
        mime_type=audio.content_type or "audio/webm",
    )
    return WeeklyTestClipMeta(
        sentence_number=sent.sentence_number,
        english_text=sent.english_text,
        storage_key=storage_key,
        mime_type=mime_type,
        duration_seconds=max(0.0, duration_seconds),
    )


@router.post("/weekly-tests/{week_number}/submit", response_model=ProctorWeeklyTestOut)
def submit_weekly_proctor_test(
    week_number: int,
    payload: WeeklyTestSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProctorWeeklyTestOut:
    if not 1 <= week_number <= 10:
        raise SpeakFlowError("Week number must be between 1 and 10.", status_code=400)
    if not payload.clips:
        raise SpeakFlowError(
            "Record at least one sentence aloud before submitting for weekly proctor review.",
            status_code=400,
            code="CLIPS_REQUIRED",
        )

    expected_prefix = f"proctor_test/{current_user.id}/"
    validated_clips = []
    for c in payload.clips:
        if not c.storage_key.startswith(expected_prefix):
            raise AuthorizationError("Invalid audio storage ownership detected.")
        validated_clips.append(
            {
                "sentence_number": c.sentence_number,
                "english_text": c.english_text,
                "storage_key": c.storage_key,
                "mime_type": c.mime_type,
                "duration_seconds": c.duration_seconds,
            }
        )

    quiz_questions = build_weekly_sentence_translation_quiz(db, week_number, max_questions=5)
    graded_quiz = grade_translation_answers(quiz_questions, payload.quiz_answers)

    session_obj = None
    if payload.session_id:
        session_obj = db.scalar(
            select(ProctorWeeklySession).where(ProctorWeeklySession.id == payload.session_id)
        )

    test = ProctorWeeklyTest(
        user_id=current_user.id,
        week_number=week_number,
        session_id=session_obj.id if session_obj else None,
        status="submitted",
        sentence_numbers=payload.sentence_numbers,
        recordings_meta=validated_clips,
        quiz_answers=graded_quiz["results"],
        student_notes=payload.student_notes.strip() if payload.student_notes else None,
    )
    db.add(test)
    record_study_activity(
        db, current_user.id, skill_type="speaking", minutes_spent=8, xp_earned=25
    )
    db.commit()
    db.refresh(test)
    return serialize_weekly_test(test)


@router.get("/weekly-tests/{test_id}/clip/{clip_index}")
def stream_weekly_test_clip(
    test_id: UUID,
    clip_index: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    test = db.scalar(select(ProctorWeeklyTest).where(ProctorWeeklyTest.id == test_id))
    if test is None:
        raise NotFoundError("Weekly proctor test not found.")
    if test.user_id != current_user.id and current_user.role not in {"admin", "proctor"}:
        raise AuthorizationError("Only the submitting student or a proctor may access this audio.")

    clips = test.recordings_meta or []
    if clip_index < 0 or clip_index >= len(clips):
        raise NotFoundError("Audio clip not found.")
    clip = clips[clip_index]
    audio_bytes = PrivateAudioStorage().read_audio(clip["storage_key"])
    return Response(content=audio_bytes, media_type=clip.get("mime_type") or "audio/webm")
