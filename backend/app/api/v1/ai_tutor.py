from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import AuthorizationError, NotFoundError
from app.core.rate_limit import rate_limit_dependency
from app.models import AIFeedback, AIMessage, AISession, User, UserProfile
from app.schemas.labs import (
    AIMessageCreateRequest,
    AISessionCreateRequest,
    AISessionOut,
    TTSSpeakRequest,
)
from app.services.ai import AIService
from app.services.progress_service import record_study_activity

router = APIRouter(prefix="/ai-tutor", tags=["AI Tutor"])


@router.get("/sessions", response_model=list[AISessionOut])
def list_ai_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AISessionOut]:
    rows = db.scalars(
        select(AISession)
        .options(selectinload(AISession.messages))
        .where(AISession.user_id == current_user.id)
        .order_by(AISession.created_at.desc())
        .limit(30)
    ).all()
    return [AISessionOut.model_validate(s) for s in rows]


@router.post(
    "/sessions",
    response_model=AISessionOut,
    dependencies=[Depends(rate_limit_dependency("ai_session", max_requests=20, window_seconds=60))],
)
async def create_ai_session(
    payload: AISessionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AISessionOut:
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    level = profile.current_level if profile else "beginner"
    lang = profile.preferred_explanation_language if profile else "english"

    ai_svc = AIService()
    opening = await ai_svc.generate_tutor_opening(
        topic=payload.topic.strip(),
        learner_level=level,
        explanation_language=lang,
        mode=payload.mode,
    )

    session = AISession(
        user_id=current_user.id,
        lesson_id=payload.lesson_id,
        mode=payload.mode,
        topic=payload.topic.strip(),
        explanation_language=lang,
        difficulty_level=level,
        status="active",
    )
    db.add(session)
    db.flush()

    opening_text = opening.reply
    if opening.follow_up_question and opening.follow_up_question not in opening.reply:
        opening_text = f"{opening.reply}\n\n{opening.follow_up_question}"

    msg = AIMessage(
        session_id=session.id,
        role="assistant",
        content=opening_text,
        explanation=opening.explanation,
        explanation_tamil=opening.explanation_tamil,
    )
    db.add(msg)
    db.commit()
    db.refresh(session)
    return AISessionOut.model_validate(session)


@router.get("/sessions/{session_id}", response_model=AISessionOut)
def get_ai_session(
    session_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AISessionOut:
    session = db.scalar(
        select(AISession)
        .options(selectinload(AISession.messages))
        .where(AISession.id == session_id)
    )
    if session is None:
        raise NotFoundError("AI Tutor session not found.")
    if session.user_id != current_user.id:
        raise AuthorizationError("You may only view your own tutor sessions.")
    return AISessionOut.model_validate(session)


@router.post(
    "/sessions/{session_id}/messages",
    response_model=AISessionOut,
    dependencies=[Depends(rate_limit_dependency("ai_turn", max_requests=40, window_seconds=60))],
)
async def send_tutor_message(
    session_id: UUID,
    payload: AIMessageCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AISessionOut:
    session = db.scalar(
        select(AISession)
        .options(selectinload(AISession.messages))
        .where(AISession.id == session_id)
    )
    if session is None:
        raise NotFoundError("AI Tutor session not found.")
    if session.user_id != current_user.id:
        raise AuthorizationError("You may only reply inside your own tutor sessions.")

    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    lang = profile.preferred_explanation_language if profile else session.explanation_language
    level = profile.current_level if profile else session.difficulty_level

    history = [
        {"role": m.role, "content": m.content}
        for m in session.messages
        if m.role in {"user", "assistant"}
    ]

    ai_svc = AIService()
    turn = await ai_svc.generate_tutor_reply(
        topic=session.topic,
        learner_level=level,
        explanation_language=lang,
        history=history,
        user_message=payload.content.strip(),
    )

    user_msg = AIMessage(
        session_id=session.id,
        role="user",
        content=payload.content.strip(),
    )
    db.add(user_msg)

    full_reply = turn.reply
    if turn.natural_alternative:
        full_reply += f"\n\nNatural alternative: \"{turn.natural_alternative}\""
    if turn.follow_up_question and turn.follow_up_question not in full_reply:
        full_reply += f"\n\n{turn.follow_up_question}"

    assistant_msg = AIMessage(
        session_id=session.id,
        role="assistant",
        content=full_reply,
        corrections=turn.corrections,
        explanation=turn.explanation,
        explanation_tamil=turn.explanation_tamil,
    )
    db.add(assistant_msg)
    db.flush()

    db.add(
        AIFeedback(
            user_id=current_user.id,
            source_type="ai_message",
            source_id=assistant_msg.id,
            provider=turn.provider,
            model=turn.model,
            feedback_data={"corrections_count": len(turn.corrections)},
        )
    )
    record_study_activity(
        db, current_user.id, skill_type="speaking", minutes_spent=2, xp_earned=10
    )
    db.commit()

    refreshed = db.scalar(
        select(AISession)
        .options(selectinload(AISession.messages))
        .where(AISession.id == session.id)
    )
    return AISessionOut.model_validate(refreshed)


@router.post(
    "/tts",
    dependencies=[Depends(rate_limit_dependency("tts", max_requests=30, window_seconds=60))],
)
async def synthesize_tts(
    payload: TTSSpeakRequest,
    _: User = Depends(get_current_user),
) -> Response:
    ai_svc = AIService()
    audio_bytes, media_type = await ai_svc.speech.synthesize_speech(
        payload.text.strip(), speed=payload.speed
    )
    return Response(content=audio_bytes, media_type=media_type)
