from datetime import datetime, timezone
from typing import Dict, Set
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, WebSocket, WebSocketDisconnect
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db, get_session_factory
from app.core.exceptions import AuthorizationError, ConflictError, NotFoundError, SpeakFlowError
from app.core.rate_limit import rate_limit_dependency
from app.core.security import hash_token
from app.models import (
    ConversationRoom,
    RoomMember,
    RoomMessage,
    User,
    UserBlock,
    UserProfile,
    UserReport,
    UserSession,
    VoiceMessage,
)
from app.schemas.common import MessageResponse
from app.schemas.community import (
    RoomCreateRequest,
    RoomMessageCreateRequest,
    RoomMessageOut,
    RoomOut,
    UserBlockCreateRequest,
    UserReportCreateRequest,
    VoiceMessageOut,
)
from app.services.storage import PrivateAudioStorage

router = APIRouter(prefix="/rooms", tags=["Human Conversation Rooms"])


class RoomConnectionManager:
    """In-process WebSocket fan-out per conversation room."""

    def __init__(self) -> None:
        self._rooms: Dict[str, Set[WebSocket]] = {}

    async def connect(self, room_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._rooms.setdefault(room_id, set()).add(websocket)

    def disconnect(self, room_id: str, websocket: WebSocket) -> None:
        peers = self._rooms.get(room_id)
        if peers and websocket in peers:
            peers.remove(websocket)
            if not peers:
                self._rooms.pop(room_id, None)

    async def broadcast(self, room_id: str, payload: dict) -> None:
        peers = list(self._rooms.get(room_id, set()))
        dead: list[WebSocket] = []
        for ws in peers:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(room_id, ws)


ws_manager = RoomConnectionManager()


def _blocked_user_ids(db: Session, user_id: UUID) -> set[UUID]:
    return set(
        db.scalars(select(UserBlock.blocked_id).where(UserBlock.blocker_id == user_id)).all()
    )


def _display_name_map(db: Session, user_ids: list[UUID]) -> dict[UUID, tuple[str, str | None]]:
    if not user_ids:
        return {}
    users = db.scalars(select(User).where(User.id.in_(user_ids))).all()
    profiles = db.scalars(select(UserProfile).where(UserProfile.user_id.in_(user_ids))).all()
    p_map = {p.user_id: p.display_name for p in profiles}
    return {u.id: (p_map.get(u.id, u.full_name), u.avatar_url) for u in users}


def _require_room_member(db: Session, room_id: UUID, user_id: UUID) -> ConversationRoom:
    room = db.scalar(select(ConversationRoom).where(ConversationRoom.id == room_id))
    if room is None or not room.is_active:
        raise NotFoundError("Conversation room not found.")
    member = db.scalar(
        select(RoomMember).where(
            RoomMember.room_id == room_id,
            RoomMember.user_id == user_id,
            RoomMember.left_at.is_(None),
        )
    )
    if member is None:
        raise AuthorizationError("Join the conversation room first to participate.")
    return room


@router.get("", response_model=list[RoomOut])
def list_rooms(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RoomOut]:
    rooms = db.scalars(
        select(ConversationRoom)
        .where(ConversationRoom.is_active.is_(True))
        .order_by(ConversationRoom.created_at.desc())
        .limit(50)
    ).all()

    counts = dict(
        db.execute(
            select(RoomMember.room_id, func.count(RoomMember.id))
            .where(RoomMember.left_at.is_(None))
            .group_by(RoomMember.room_id)
        ).all()
    )
    joined_ids = set(
        db.scalars(
            select(RoomMember.room_id).where(
                RoomMember.user_id == current_user.id,
                RoomMember.left_at.is_(None),
            )
        ).all()
    )

    return [
        RoomOut(
            id=r.id,
            title=r.title,
            topic=r.topic,
            room_type=r.room_type,
            difficulty_level=r.difficulty_level,
            max_participants=r.max_participants,
            created_by=r.created_by,
            is_active=r.is_active,
            member_count=int(counts.get(r.id, 0)),
            joined=r.id in joined_ids,
            created_at=r.created_at,
        )
        for r in rooms
    ]


@router.post("", response_model=RoomOut)
def create_room(
    payload: RoomCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RoomOut:
    max_p = 2 if payload.room_type == "one_to_one" else payload.max_participants
    room = ConversationRoom(
        title=payload.title.strip(),
        topic=payload.topic.strip(),
        room_type=payload.room_type,
        difficulty_level=payload.difficulty_level,
        max_participants=max_p,
        created_by=current_user.id,
        is_active=True,
    )
    db.add(room)
    db.flush()
    db.add(RoomMember(room_id=room.id, user_id=current_user.id, role="host"))
    db.commit()
    db.refresh(room)
    return RoomOut(
        id=room.id,
        title=room.title,
        topic=room.topic,
        room_type=room.room_type,
        difficulty_level=room.difficulty_level,
        max_participants=room.max_participants,
        created_by=room.created_by,
        is_active=room.is_active,
        member_count=1,
        joined=True,
        created_at=room.created_at,
    )


@router.post("/{room_id}/join", response_model=MessageResponse)
def join_room(
    room_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    room = db.scalar(select(ConversationRoom).where(ConversationRoom.id == room_id))
    if room is None or not room.is_active:
        raise NotFoundError("Conversation room not found.")

    existing = db.scalar(
        select(RoomMember).where(
            RoomMember.room_id == room_id, RoomMember.user_id == current_user.id
        )
    )
    if existing and existing.left_at is None:
        return MessageResponse(message="Already joined room.")

    active_count = (
        db.scalar(
            select(func.count(RoomMember.id)).where(
                RoomMember.room_id == room_id, RoomMember.left_at.is_(None)
            )
        )
        or 0
    )
    if active_count >= room.max_participants:
        raise ConflictError("This conversation room is currently full.")

    if existing:
        existing.left_at = None
        existing.joined_at = datetime.now(timezone.utc)
    else:
        db.add(RoomMember(room_id=room_id, user_id=current_user.id, role="participant"))
    db.commit()
    return MessageResponse(message="Joined conversation room.")


@router.post("/{room_id}/leave", response_model=MessageResponse)
def leave_room(
    room_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    member = db.scalar(
        select(RoomMember).where(
            RoomMember.room_id == room_id,
            RoomMember.user_id == current_user.id,
            RoomMember.left_at.is_(None),
        )
    )
    if member:
        member.left_at = datetime.now(timezone.utc)
        db.commit()
    return MessageResponse(message="Left conversation room.")


@router.get("/{room_id}/messages", response_model=list[RoomMessageOut])
def list_room_messages(
    room_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RoomMessageOut]:
    _require_room_member(db, room_id, current_user.id)
    blocked = _blocked_user_ids(db, current_user.id)

    rows = db.scalars(
        select(RoomMessage)
        .where(
            RoomMessage.room_id == room_id,
            RoomMessage.deleted_at.is_(None),
        )
        .order_by(RoomMessage.created_at.asc())
        .limit(100)
    ).all()
    visible = [r for r in rows if r.user_id not in blocked]
    names = _display_name_map(db, list({r.user_id for r in visible}))

    return [
        RoomMessageOut(
            id=r.id,
            room_id=r.room_id,
            user_id=r.user_id,
            sender_name=names.get(r.user_id, ("Learner", None))[0],
            sender_avatar=names.get(r.user_id, ("Learner", None))[1],
            content=r.content,
            is_flagged=r.is_flagged,
            created_at=r.created_at,
        )
        for r in visible
    ]


@router.post(
    "/{room_id}/messages",
    response_model=RoomMessageOut,
    dependencies=[Depends(rate_limit_dependency("room_msg", max_requests=45, window_seconds=60))],
)
async def post_room_message(
    room_id: UUID,
    payload: RoomMessageCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RoomMessageOut:
    _require_room_member(db, room_id, current_user.id)
    msg = RoomMessage(
        room_id=room_id,
        user_id=current_user.id,
        content=payload.content.strip(),
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)

    names = _display_name_map(db, [current_user.id])
    sender_name, sender_avatar = names.get(current_user.id, (current_user.full_name, current_user.avatar_url))
    out = RoomMessageOut(
        id=msg.id,
        room_id=msg.room_id,
        user_id=msg.user_id,
        sender_name=sender_name,
        sender_avatar=sender_avatar,
        content=msg.content,
        is_flagged=msg.is_flagged,
        created_at=msg.created_at,
    )
    await ws_manager.broadcast(
        str(room_id),
        {"type": "text_message", "data": out.model_dump(mode="json")},
    )
    return out


@router.get("/{room_id}/voice-messages", response_model=list[VoiceMessageOut])
def list_voice_messages(
    room_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[VoiceMessageOut]:
    _require_room_member(db, room_id, current_user.id)
    blocked = _blocked_user_ids(db, current_user.id)
    rows = db.scalars(
        select(VoiceMessage)
        .where(VoiceMessage.room_id == room_id)
        .order_by(VoiceMessage.created_at.asc())
        .limit(50)
    ).all()
    visible = [r for r in rows if r.user_id not in blocked]
    names = _display_name_map(db, list({r.user_id for r in visible}))
    return [
        VoiceMessageOut(
            id=r.id,
            room_id=r.room_id,
            user_id=r.user_id,
            sender_name=names.get(r.user_id, ("Learner", None))[0],
            mime_type=r.mime_type,
            duration_seconds=r.duration_seconds,
            transcript=r.transcript,
            audio_url=f"/api/v1/rooms/{room_id}/voice-messages/{r.id}/audio",
            created_at=r.created_at,
        )
        for r in visible
    ]


@router.post("/{room_id}/voice-messages", response_model=VoiceMessageOut)
async def upload_voice_message(
    room_id: UUID,
    audio: UploadFile = File(...),
    duration_seconds: float = Form(default=0.0),
    consent_confirmed: bool = Form(...),
    transcript: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceMessageOut:
    if not consent_confirmed:
        raise SpeakFlowError(
            "Microphone consent is required to share voice messages.",
            status_code=400,
            code="RECORDING_CONSENT_REQUIRED",
        )
    _require_room_member(db, room_id, current_user.id)
    raw = await audio.read()
    key, mime, _ = PrivateAudioStorage().save_audio(
        user_id=current_user.id,
        category="rooms",
        content=raw,
        mime_type=audio.content_type or "audio/webm",
    )
    vm = VoiceMessage(
        room_id=room_id,
        user_id=current_user.id,
        storage_key=key,
        mime_type=mime,
        duration_seconds=max(0.0, duration_seconds),
        transcript=transcript.strip() if transcript else None,
    )
    db.add(vm)
    db.commit()
    db.refresh(vm)

    names = _display_name_map(db, [current_user.id])
    out = VoiceMessageOut(
        id=vm.id,
        room_id=vm.room_id,
        user_id=vm.user_id,
        sender_name=names.get(current_user.id, (current_user.full_name, None))[0],
        mime_type=vm.mime_type,
        duration_seconds=vm.duration_seconds,
        transcript=vm.transcript,
        audio_url=f"/api/v1/rooms/{room_id}/voice-messages/{vm.id}/audio",
        created_at=vm.created_at,
    )
    await ws_manager.broadcast(
        str(room_id),
        {"type": "voice_message", "data": out.model_dump(mode="json")},
    )
    return out


@router.get("/{room_id}/voice-messages/{voice_id}/audio")
def get_voice_message_audio(
    room_id: UUID,
    voice_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    _require_room_member(db, room_id, current_user.id)
    vm = db.scalar(
        select(VoiceMessage).where(VoiceMessage.id == voice_id, VoiceMessage.room_id == room_id)
    )
    if vm is None:
        raise NotFoundError("Voice message not found.")
    data = PrivateAudioStorage().read_audio(vm.storage_key)
    return Response(content=data, media_type=vm.mime_type)


@router.post("/report", response_model=MessageResponse)
def report_user(
    payload: UserReportCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if payload.reported_user_id == current_user.id:
        raise SpeakFlowError("You cannot report yourself.", status_code=400)

    report = UserReport(
        reporter_id=current_user.id,
        reported_user_id=payload.reported_user_id,
        room_id=payload.room_id,
        message_id=payload.message_id,
        reason=payload.reason.strip(),
        details=payload.details.strip() if payload.details else None,
        status="open",
    )
    db.add(report)
    if payload.message_id:
        msg = db.scalar(select(RoomMessage).where(RoomMessage.id == payload.message_id))
        if msg:
            msg.is_flagged = True
    db.commit()
    return MessageResponse(message="Thank you. Your safety report has been submitted for review.")


@router.get("/blocks", response_model=list[UUID])
def list_blocked_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UUID]:
    return list(
        db.scalars(select(UserBlock.blocked_id).where(UserBlock.blocker_id == current_user.id)).all()
    )


@router.post("/block", response_model=MessageResponse)
def block_user(
    payload: UserBlockCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if payload.blocked_user_id == current_user.id:
        raise SpeakFlowError("You cannot block yourself.", status_code=400)
    existing = db.scalar(
        select(UserBlock).where(
            UserBlock.blocker_id == current_user.id,
            UserBlock.blocked_id == payload.blocked_user_id,
        )
    )
    if existing is None:
        db.add(UserBlock(blocker_id=current_user.id, blocked_id=payload.blocked_user_id))
        db.commit()
    return MessageResponse(message="User blocked. Their messages are now hidden from you.")


@router.delete("/block/{blocked_user_id}", response_model=MessageResponse)
def unblock_user(
    blocked_user_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    row = db.scalar(
        select(UserBlock).where(
            UserBlock.blocker_id == current_user.id,
            UserBlock.blocked_id == blocked_user_id,
        )
    )
    if row:
        db.delete(row)
        db.commit()
    return MessageResponse(message="User unblocked.")


@router.websocket("/{room_id}/ws")
async def room_websocket(websocket: WebSocket, room_id: UUID):
    settings = get_settings()
    token = websocket.cookies.get(settings.SESSION_COOKIE_NAME)
    if not token:
        await websocket.close(code=4401)
        return

    factory = get_session_factory()
    with factory() as db:
        session = db.scalar(
            select(UserSession).where(UserSession.token_hash == hash_token(token))
        )
        now = datetime.now(timezone.utc)
        if session is None or session.revoked_at is not None or session.expires_at <= now:
            await websocket.close(code=4401)
            return

        member = db.scalar(
            select(RoomMember).where(
                RoomMember.room_id == room_id,
                RoomMember.user_id == session.user_id,
                RoomMember.left_at.is_(None),
            )
        )
        if member is None:
            await websocket.close(code=4403)
            return

        user_id = session.user_id
        names = _display_name_map(db, [user_id])
        sender_name, sender_avatar = names.get(user_id, ("Learner", None))

    room_key = str(room_id)
    await ws_manager.connect(room_key, websocket)
    try:
        while True:
            incoming = await websocket.receive_json()
            text_body = str(incoming.get("content", "")).strip()
            if not text_body:
                continue
            with factory() as db:
                msg = RoomMessage(
                    room_id=room_id,
                    user_id=user_id,
                    content=text_body[:2000],
                )
                db.add(msg)
                db.commit()
                db.refresh(msg)
                out = RoomMessageOut(
                    id=msg.id,
                    room_id=msg.room_id,
                    user_id=msg.user_id,
                    sender_name=sender_name,
                    sender_avatar=sender_avatar,
                    content=msg.content,
                    is_flagged=msg.is_flagged,
                    created_at=msg.created_at,
                )
            await ws_manager.broadcast(
                room_key,
                {"type": "text_message", "data": out.model_dump(mode="json")},
            )
    except WebSocketDisconnect:
        ws_manager.disconnect(room_key, websocket)
