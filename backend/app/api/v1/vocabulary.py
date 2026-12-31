"""Daily 100 spoken words, weak-point tracking, and personal My Dictionary endpoints."""

from datetime import datetime, timezone
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import AuthorizationError, NotFoundError, SpeakFlowError
from app.models import (
    Course,
    Lesson,
    User,
    UserDictionaryWord,
    Vocabulary,
    VocabularyProgress,
)
from app.schemas.common import MessageResponse
from app.schemas.learning import VocabularyItemOut, VocabularyReviewRequest
from app.schemas.practice import (
    DailyWordsResponse,
    MyDictionaryResponse,
    SpeechTtsRequest,
    TamilTtsRequest,
    UserDictionaryWordCreateRequest,
    UserDictionaryWordOut,
    UserDictionaryWordUpdateRequest,
)
from app.services.curriculum_cache import get_day_lookup_map
from app.services.progress_service import (
    ensure_default_enrollment,
    evaluate_and_unlock_achievements,
    record_study_activity,
)
from app.services.tamil_tts import synthesize_speech_audio, synthesize_tamil_audio

router = APIRouter(prefix="/vocabulary", tags=["Daily Words & My Dictionary"])


def to_vocab_item_out(
    vocab: Vocabulary, vp: Optional[VocabularyProgress], today_utc_date=None
) -> VocabularyItemOut:
    if today_utc_date is None:
        today_utc_date = datetime.now(timezone.utc).date()
    spoken_today = bool(
        vp and vp.last_spoken_at and vp.last_spoken_at.astimezone(timezone.utc).date() == today_utc_date
    )
    listened_today = bool(
        vp and vp.last_listened_at and vp.last_listened_at.astimezone(timezone.utc).date() == today_utc_date
    )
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
        mastery_status=vp.mastery_status if vp else "learning",
        is_weak_point=vp.is_weak_point if vp else False,
        weak_note=vp.weak_note if vp else None,
        spoken_count=vp.spoken_count if vp else 0,
        spoken_today=spoken_today,
        listened_count=vp.listened_count if vp else 0,
        listened_today=listened_today,
    )


def apply_vocabulary_review(
    db: Session,
    user_id: UUID,
    vocab: Vocabulary,
    payload: VocabularyReviewRequest,
) -> VocabularyItemOut:
    now = datetime.now(timezone.utc)
    vp = db.scalar(
        select(VocabularyProgress).where(
            VocabularyProgress.user_id == user_id,
            VocabularyProgress.vocabulary_id == vocab.id,
        )
    )
    if vp is None:
        initial_status = payload.mastery_status or ("practiced" if payload.spoken_practiced else "learning")
        vp = VocabularyProgress(
            user_id=user_id,
            vocabulary_id=vocab.id,
            mastery_status=initial_status,
            review_count=1,
            is_weak_point=bool(payload.is_weak_point) if payload.is_weak_point is not None else False,
            weak_note=payload.weak_note,
            spoken_count=1 if payload.spoken_practiced else 0,
            last_spoken_at=now if payload.spoken_practiced else None,
            listened_count=1 if payload.listened_practiced else 0,
            last_listened_at=now if payload.listened_practiced else None,
        )
        db.add(vp)
    else:
        if payload.mastery_status is not None:
            vp.mastery_status = payload.mastery_status
        elif payload.spoken_practiced and vp.mastery_status == "learning":
            vp.mastery_status = "practiced"
        if payload.is_weak_point is not None:
            vp.is_weak_point = payload.is_weak_point
        if payload.weak_note is not None:
            vp.weak_note = payload.weak_note
        if payload.spoken_practiced:
            vp.spoken_count += 1
            vp.last_spoken_at = now
        if payload.listened_practiced:
            vp.listened_count += 1
            vp.last_listened_at = now
        vp.review_count += 1
        vp.last_reviewed_at = now

    if payload.spoken_practiced or payload.mastery_status is not None:
        xp_gain = 5 if payload.mastery_status == "mastered" else (3 if payload.spoken_practiced else 2)
        record_study_activity(
            db,
            user_id,
            skill_type="speaking" if payload.spoken_practiced else "vocabulary",
            minutes_spent=2,
            xp_earned=xp_gain,
        )
        evaluate_and_unlock_achievements(db, user_id)
    elif payload.listened_practiced and vp.listened_count == 1:
        record_study_activity(
            db,
            user_id,
            skill_type="listening",
            minutes_spent=1,
            xp_earned=1,
        )

    db.commit()
    db.refresh(vp)
    return to_vocab_item_out(vocab, vp, now.date())


@router.get("/daily", response_model=DailyWordsResponse)
def get_daily_speaking_words(
    day: Optional[int] = Query(default=None, ge=1, le=60),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DailyWordsResponse:
    """Return 100 daily speaking words with bilingual meanings and examples for the given day."""
    enrollment = ensure_default_enrollment(db, current_user.id)
    target_day = day if day is not None else (enrollment.current_day if enrollment else 1)

    day_map = get_day_lookup_map(db)
    day_info = day_map.get(target_day)
    if day_info is None:
        raise NotFoundError(f"Lesson for Day {target_day} not found.")

    vocab_rows = db.scalars(
        select(Vocabulary)
        .where(Vocabulary.lesson_id == day_info["lesson_id"])
        .order_by(Vocabulary.created_at.asc(), Vocabulary.word.asc())
        .limit(15)
    ).all()

    vocab_ids = [v.id for v in vocab_rows]
    prog_by_id = {}
    if vocab_ids:
        for vp in db.scalars(
            select(VocabularyProgress).where(
                VocabularyProgress.user_id == current_user.id,
                VocabularyProgress.vocabulary_id.in_(vocab_ids),
            )
        ).all():
            prog_by_id[vp.vocabulary_id] = vp

    today = datetime.now(timezone.utc).date()
    words_out = [to_vocab_item_out(v, prog_by_id.get(v.id), today) for v in vocab_rows]
    spoken_today_count = sum(1 for w in words_out if w.spoken_today or w.spoken_count > 0)
    listened_count = sum(1 for w in words_out if w.listened_count > 0)
    completed_count = sum(
        1 for w in words_out if w.spoken_count > 0 or w.mastery_status in ("practiced", "mastered")
    )
    weak_count = sum(1 for w in words_out if w.is_weak_point)

    if db.new or db.dirty:
        db.commit()
    return DailyWordsResponse(
        day_number=target_day,
        lesson_title=day_info["title"],
        total_words=len(words_out),
        spoken_today_count=spoken_today_count,
        listened_count=listened_count,
        completed_count=completed_count,
        weak_count=weak_count,
        words=words_out,
    )


@router.post("/{vocabulary_id}/review", response_model=VocabularyItemOut)
def review_vocabulary_word(
    vocabulary_id: UUID,
    payload: VocabularyReviewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VocabularyItemOut:
    vocab = db.scalar(select(Vocabulary).where(Vocabulary.id == vocabulary_id))
    if vocab is None:
        raise NotFoundError("Vocabulary item not found.")
    return apply_vocabulary_review(db, current_user.id, vocab, payload)


@router.get("/my-dictionary", response_model=MyDictionaryResponse)
def get_my_dictionary(
    weak_only: bool = Query(default=False),
    favourite_only: bool = Query(default=False),
    sort: Literal["recent", "alphabetical"] = Query(default="recent"),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MyDictionaryResponse:
    """List personal My Vocabulary words (with search, filter, sort) and weak-point course words."""
    all_user_rows = db.scalars(
        select(UserDictionaryWord).where(UserDictionaryWord.user_id == current_user.id)
    ).all()
    total_personal = len(all_user_rows)
    total_favourites = sum(1 for r in all_user_rows if r.is_favourite)
    personal_weak_count = sum(1 for r in all_user_rows if r.is_weak_point)

    stmt = select(UserDictionaryWord).where(UserDictionaryWord.user_id == current_user.id)
    if weak_only:
        stmt = stmt.where(UserDictionaryWord.is_weak_point.is_(True))
    if favourite_only:
        stmt = stmt.where(UserDictionaryWord.is_favourite.is_(True))
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                UserDictionaryWord.word.ilike(q),
                UserDictionaryWord.meaning_english.ilike(q),
                UserDictionaryWord.meaning_tamil.ilike(q),
            )
        )
    if sort == "alphabetical":
        stmt = stmt.order_by(func.lower(UserDictionaryWord.word).asc())
    else:
        stmt = stmt.order_by(UserDictionaryWord.created_at.desc())

    personal_rows = db.scalars(stmt).all()

    weak_vp_rows = db.scalars(
        select(VocabularyProgress).where(
            VocabularyProgress.user_id == current_user.id,
            VocabularyProgress.is_weak_point.is_(True),
        )
    ).all()
    weak_curriculum_out: list[VocabularyItemOut] = []
    if weak_vp_rows:
        vp_by_vid = {vp.vocabulary_id: vp for vp in weak_vp_rows}
        v_stmt = select(Vocabulary).where(Vocabulary.id.in_(list(vp_by_vid.keys())))
        if search and search.strip():
            q = f"%{search.strip()}%"
            v_stmt = v_stmt.where(
                or_(Vocabulary.word.ilike(q), Vocabulary.meaning_english.ilike(q))
            )
        today = datetime.now(timezone.utc).date()
        for v in db.scalars(v_stmt).all():
            weak_curriculum_out.append(to_vocab_item_out(v, vp_by_vid.get(v.id), today))

    total_weak = personal_weak_count + len(weak_vp_rows)
    return MyDictionaryResponse(
        personal_words=[UserDictionaryWordOut.model_validate(r) for r in personal_rows],
        weak_curriculum_words=weak_curriculum_out,
        total_personal=total_personal,
        total_weak_points=total_weak,
        total_favourites=total_favourites,
    )


@router.post("/my-dictionary", response_model=UserDictionaryWordOut)
def add_my_dictionary_word(
    payload: UserDictionaryWordCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserDictionaryWordOut:
    """Save a word into the user's personal My Vocabulary collection (prevents duplicates)."""
    clean_word = " ".join(payload.word.strip().split())
    if not clean_word:
        raise SpeakFlowError("Please enter a valid English word.", status_code=400, code="INVALID_WORD")
    normalized = clean_word.lower()

    existing = db.scalar(
        select(UserDictionaryWord).where(
            UserDictionaryWord.user_id == current_user.id,
            UserDictionaryWord.word_normalized == normalized,
        )
    )
    if existing is not None:
        raise SpeakFlowError(
            f'"{existing.word}" is already saved in My Vocabulary.',
            status_code=409,
            code="WORD_ALREADY_SAVED",
        )

    clean_meaning_en = (
        payload.meaning_english.strip()
        if payload.meaning_english and payload.meaning_english.strip()
        else None
    )

    item = UserDictionaryWord(
        user_id=current_user.id,
        word=clean_word,
        word_normalized=normalized,
        phonetic=payload.phonetic.strip() if payload.phonetic and payload.phonetic.strip() else None,
        part_of_speech=payload.part_of_speech.strip() or "phrase",
        meaning_english=clean_meaning_en,
        meaning_tamil=payload.meaning_tamil.strip() if payload.meaning_tamil and payload.meaning_tamil.strip() else None,
        example_sentence=payload.example_sentence.strip() if payload.example_sentence and payload.example_sentence.strip() else None,
        example_tamil=payload.example_tamil.strip() if payload.example_tamil and payload.example_tamil.strip() else None,
        personal_note=payload.personal_note.strip() if payload.personal_note and payload.personal_note.strip() else None,
        is_favourite=payload.is_favourite,
        is_weak_point=payload.is_weak_point,
        mastery_status="learning",
        practice_count=0,
    )
    db.add(item)
    record_study_activity(
        db, current_user.id, skill_type="vocabulary", minutes_spent=2, xp_earned=5
    )
    evaluate_and_unlock_achievements(db, current_user.id)
    db.commit()
    db.refresh(item)
    return UserDictionaryWordOut.model_validate(item)


@router.patch("/my-dictionary/{word_id}", response_model=UserDictionaryWordOut)
def update_my_dictionary_word(
    word_id: UUID,
    payload: UserDictionaryWordUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserDictionaryWordOut:
    item = db.scalar(select(UserDictionaryWord).where(UserDictionaryWord.id == word_id))
    if item is None:
        raise NotFoundError("Vocabulary word not found.")
    if item.user_id != current_user.id:
        raise AuthorizationError("You may only modify your own saved words.")

    data = payload.model_dump(exclude_unset=True)
    practiced_now = data.pop("practiced_now", False)

    if "word" in data and data["word"] is not None:
        clean_word = " ".join(str(data.pop("word")).strip().split())
        if not clean_word:
            raise SpeakFlowError("Word cannot be empty.", status_code=400, code="INVALID_WORD")
        norm = clean_word.lower()
        duplicate = db.scalar(
            select(UserDictionaryWord).where(
                UserDictionaryWord.user_id == current_user.id,
                UserDictionaryWord.word_normalized == norm,
                UserDictionaryWord.id != item.id,
            )
        )
        if duplicate is not None:
            raise SpeakFlowError(
                f'"{duplicate.word}" is already saved in My Vocabulary.',
                status_code=409,
                code="WORD_ALREADY_SAVED",
            )
        item.word = clean_word
        item.word_normalized = norm

    for field, val in data.items():
        if isinstance(val, str):
            trimmed = val.strip()
            setattr(item, field, trimmed if trimmed else None)
        else:
            setattr(item, field, val)

    if practiced_now:
        item.practice_count += 1
        item.last_practiced_at = datetime.now(timezone.utc)
        if item.mastery_status == "learning" and item.practice_count >= 3:
            item.mastery_status = "practiced"
        record_study_activity(
            db, current_user.id, skill_type="speaking", minutes_spent=1, xp_earned=3
        )

    db.commit()
    db.refresh(item)
    return UserDictionaryWordOut.model_validate(item)


@router.delete("/my-dictionary/{word_id}", response_model=MessageResponse)
def delete_my_dictionary_word(
    word_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    item = db.scalar(select(UserDictionaryWord).where(UserDictionaryWord.id == word_id))
    if item is None:
        raise NotFoundError("Dictionary entry not found.")
    if item.user_id != current_user.id:
        raise AuthorizationError("You may only delete your own dictionary entries.")
    db.delete(item)
    db.commit()
    return MessageResponse(message="Word removed from My Dictionary.")


@router.post("/tts/tamil")
async def synthesize_tamil_tts_audio(
    payload: TamilTtsRequest,
    current_user: User = Depends(get_current_user),
) -> Response:
    """Synthesize natural Indian Tamil MP3 audio for meanings or examples."""
    _ = current_user
    audio_bytes, voice_used = await synthesize_tamil_audio(payload.text, speed=payload.speed)
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={
            "X-SpeakFlow-TTS-Voice": voice_used,
            "Cache-Control": "private, max-age=3600",
        },
    )


@router.post("/tts/speech")
async def synthesize_speech_tts_audio(
    payload: SpeechTtsRequest,
    current_user: User = Depends(get_current_user),
) -> Response:
    """Synthesize natural English or Tamil MP3 audio for vocabulary cards."""
    _ = current_user
    audio_bytes, voice_used = await synthesize_speech_audio(
        payload.text,
        language=payload.language,
        speed=payload.speed,
    )
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={
            "X-SpeakFlow-TTS-Voice": voice_used,
            "Cache-Control": "private, max-age=3600",
        },
    )
