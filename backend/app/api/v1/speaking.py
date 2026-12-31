from datetime import datetime, timezone
import os
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import AuthorizationError, NotFoundError, SpeakFlowError
from app.core.rate_limit import rate_limit_dependency
from app.models import SpeakingRecording, User, UserPreference
from app.schemas.common import MessageResponse
from app.schemas.labs import SpeakingRecordingOut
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

    settings_env = os.environ.get("VERCEL")
    keep_blob = bool(settings_env and storage.settings.STORAGE_BACKEND.lower() != "s3" and len(raw_bytes) <= 8 * 1024 * 1024)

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
        blob_data=raw_bytes if keep_blob else None,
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

    try:
        audio_bytes = PrivateAudioStorage().read_audio(rec.storage_key)
    except NotFoundError:
        if rec.blob_data:
            audio_bytes = rec.blob_data
        else:
            raise
    return Response(content=audio_bytes, media_type=rec.mime_type)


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
