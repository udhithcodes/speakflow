from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import AuthorizationError, NotFoundError, SpeakFlowError
from app.core.rate_limit import rate_limit_dependency
from app.models import (
    AIFeedback,
    SpeakingAssessment,
    SpeakingRecording,
    User,
    UserPreference,
    UserProfile,
)
from app.schemas.common import MessageResponse
from app.schemas.labs import (
    SpeakingAssessmentOut,
    SpeakingEvaluateRequest,
    SpeakingRecordingOut,
)
from app.services.ai import AIService
from app.services.progress_service import evaluate_and_unlock_achievements, record_study_activity
from app.services.storage import PrivateAudioStorage

router = APIRouter(prefix="/speaking", tags=["Speaking Lab"])


def _to_recording_out(rec: SpeakingRecording) -> SpeakingRecordingOut:
    return SpeakingRecordingOut(
        id=rec.id,
        lesson_id=rec.lesson_id,
        topic=rec.topic,
        prompt=rec.prompt,
        mime_type=rec.mime_type,
        file_size_bytes=rec.file_size_bytes,
        duration_seconds=rec.duration_seconds,
        transcript=rec.transcript,
        consent_confirmed=rec.consent_confirmed,
        audio_url=f"/api/v1/speaking/recordings/{rec.id}/audio",
        created_at=rec.created_at,
        assessment=(
            SpeakingAssessmentOut.model_validate(rec.assessment) if rec.assessment else None
        ),
    )


@router.get("/recordings", response_model=list[SpeakingRecordingOut])
def list_recordings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SpeakingRecordingOut]:
    rows = db.scalars(
        select(SpeakingRecording)
        .options(selectinload(SpeakingRecording.assessment))
        .where(SpeakingRecording.user_id == current_user.id)
        .order_by(SpeakingRecording.created_at.desc())
        .limit(50)
    ).all()
    return [_to_recording_out(r) for r in rows]


@router.post(
    "/recordings",
    response_model=SpeakingRecordingOut,
    dependencies=[Depends(rate_limit_dependency("speaking_upload", max_requests=20, window_seconds=60))],
)
async def upload_recording(
    audio: UploadFile = File(...),
    topic: str = Form(..., min_length=2, max_length=255),
    prompt: str = Form(..., min_length=2, max_length=2000),
    duration_seconds: float = Form(default=0.0),
    consent_confirmed: bool = Form(...),
    lesson_id: Optional[UUID] = Form(default=None),
    transcript: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SpeakingRecordingOut:
    if not consent_confirmed:
        raise SpeakFlowError(
            "Explicit microphone and recording consent is required before saving voice recordings.",
            status_code=400,
            code="RECORDING_CONSENT_REQUIRED",
        )

    prefs = db.scalar(select(UserPreference).where(UserPreference.user_id == current_user.id))
    if prefs and not prefs.recording_consent_given:
        prefs.recording_consent_given = True
        prefs.recording_consent_at = datetime.now(timezone.utc)

    raw_bytes = await audio.read()
    storage = PrivateAudioStorage()
    storage_key, normalized_mime, file_size = storage.save_audio(
        user_id=current_user.id,
        category="speaking",
        content=raw_bytes,
        mime_type=audio.content_type or "audio/webm",
    )

    cleaned_transcript = transcript.strip() if transcript and transcript.strip() else None
    if cleaned_transcript is None:
        ai_svc = AIService()
        if ai_svc.settings.is_stt_configured:
            cleaned_transcript = await ai_svc.speech.transcribe_audio(
                raw_bytes,
                filename=audio.filename or "recording.webm",
                mime_type=normalized_mime,
            )

    rec = SpeakingRecording(
        user_id=current_user.id,
        lesson_id=lesson_id,
        topic=topic.strip(),
        prompt=prompt.strip(),
        storage_key=storage_key,
        mime_type=normalized_mime,
        file_size_bytes=file_size,
        duration_seconds=max(0.0, duration_seconds),
        transcript=cleaned_transcript,
        consent_confirmed=True,
    )
    db.add(rec)
    record_study_activity(
        db,
        current_user.id,
        skill_type="speaking",
        minutes_spent=max(2, round(duration_seconds / 60) + 1),
        xp_earned=20,
    )
    evaluate_and_unlock_achievements(db, current_user.id)
    db.commit()
    db.refresh(rec)
    return _to_recording_out(rec)


@router.get("/recordings/{recording_id}/audio")
def stream_recording_audio(
    recording_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    rec = db.scalar(select(SpeakingRecording).where(SpeakingRecording.id == recording_id))
    if rec is None:
        raise NotFoundError("Speaking recording not found.")
    if rec.user_id != current_user.id:
        raise AuthorizationError("You may only access your own private recordings.")

    audio_bytes = PrivateAudioStorage().read_audio(rec.storage_key)
    return Response(content=audio_bytes, media_type=rec.mime_type)


@router.post(
    "/recordings/{recording_id}/evaluate",
    response_model=SpeakingRecordingOut,
    dependencies=[Depends(rate_limit_dependency("speaking_eval", max_requests=20, window_seconds=60))],
)
async def evaluate_recording(
    recording_id: UUID,
    payload: SpeakingEvaluateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SpeakingRecordingOut:
    rec = db.scalar(
        select(SpeakingRecording)
        .options(selectinload(SpeakingRecording.assessment))
        .where(SpeakingRecording.id == recording_id)
    )
    if rec is None:
        raise NotFoundError("Speaking recording not found.")
    if rec.user_id != current_user.id:
        raise AuthorizationError("You may only evaluate your own recordings.")

    transcript_text = (payload.transcript or rec.transcript or "").strip()
    if not transcript_text:
        ai_svc = AIService()
        if ai_svc.settings.is_stt_configured:
            audio_bytes = PrivateAudioStorage().read_audio(rec.storage_key)
            transcribed = await ai_svc.speech.transcribe_audio(
                audio_bytes, filename="recording.webm", mime_type=rec.mime_type
            )
            transcript_text = (transcribed or "").strip()

    if not transcript_text:
        raise SpeakFlowError(
            "No transcript is available yet for this recording. Configure STT_PROVIDER/AI_API_KEY or type/confirm your spoken transcript before requesting AI evaluation.",
            status_code=400,
            code="TRANSCRIPT_REQUIRED",
        )

    rec.transcript = transcript_text
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    ai_svc = AIService()
    result = await ai_svc.evaluate_speaking_transcript(
        prompt=rec.prompt,
        transcript=transcript_text,
        duration_seconds=rec.duration_seconds,
        learner_level=profile.current_level if profile else "beginner",
        explanation_language=profile.preferred_explanation_language if profile else "english",
    )

    if rec.assessment is not None:
        db.delete(rec.assessment)
        db.flush()

    assessment = SpeakingAssessment(
        recording_id=rec.id,
        user_id=current_user.id,
        evaluation_mode=result.evaluation_mode,
        acoustic_provider_available=result.acoustic_provider_available,
        fluency_score=result.fluency_score,
        grammar_score=result.grammar_score,
        vocabulary_score=result.vocabulary_score,
        relevance_score=result.relevance_score,
        pronunciation_score=result.pronunciation_score,
        wpm=result.wpm,
        corrected_sentence=result.corrected_sentence,
        feedback_summary=result.feedback_summary,
        feedback_tamil=result.feedback_tamil,
        suggestions=result.suggestions,
    )
    db.add(assessment)
    db.flush()
    db.add(
        AIFeedback(
            user_id=current_user.id,
            source_type="speaking",
            source_id=rec.id,
            provider=result.provider,
            model=result.model,
            feedback_data={
                "evaluation_mode": result.evaluation_mode,
                "fluency_score": result.fluency_score,
                "grammar_score": result.grammar_score,
            },
        )
    )
    db.commit()
    db.refresh(rec)
    return _to_recording_out(rec)


@router.delete("/recordings/{recording_id}", response_model=MessageResponse)
def delete_recording(
    recording_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    rec = db.scalar(select(SpeakingRecording).where(SpeakingRecording.id == recording_id))
    if rec is None:
        raise NotFoundError("Speaking recording not found.")
    if rec.user_id != current_user.id:
        raise AuthorizationError("You may only delete your own recordings.")

    PrivateAudioStorage().delete_audio(rec.storage_key)
    db.delete(rec)
    db.commit()
    return MessageResponse(message="Speaking recording deleted permanently.")
