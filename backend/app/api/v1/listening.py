from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.models import ListeningAttempt, ListeningExercise, User
from app.schemas.labs import (
    ListeningAttemptOut,
    ListeningAttemptRequest,
    ListeningExerciseOut,
)
from app.services.progress_service import evaluate_and_unlock_achievements, record_study_activity

router = APIRouter(prefix="/listening", tags=["Listening Lab"])


@router.get("/exercises", response_model=list[ListeningExerciseOut])
def list_listening_exercises(
    difficulty: Optional[str] = Query(default=None),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ListeningExerciseOut]:
    stmt = select(ListeningExercise)
    if difficulty:
        stmt = stmt.where(ListeningExercise.difficulty_level == difficulty)
    rows = db.scalars(stmt.order_by(ListeningExercise.created_at.asc())).all()
    return [ListeningExerciseOut.model_validate(r) for r in rows]


@router.post("/exercises/{exercise_id}/attempt", response_model=ListeningAttemptOut)
def submit_listening_attempt(
    exercise_id: UUID,
    payload: ListeningAttemptRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ListeningAttemptOut:
    exercise = db.scalar(select(ListeningExercise).where(ListeningExercise.id == exercise_id))
    if exercise is None:
        raise NotFoundError("Listening exercise not found.")

    questions = exercise.questions or []
    submitted_by_index = {
        int(a.get("question_index")): {
            "selected_answer": str(a.get("selected_answer", "")).strip(),
            "confidence": a.get("confidence"),
        }
        for a in payload.answers
        if "question_index" in a
    }

    correct = 0
    results = []
    for idx, q in enumerate(questions):
        expected = str(q.get("answer", "")).strip()
        ans_entry = submitted_by_index.get(idx, {})
        chosen = ans_entry.get("selected_answer", "")
        raw_conf = ans_entry.get("confidence")
        conf = None
        if raw_conf is not None:
            try:
                parsed = int(raw_conf)
                if 1 <= parsed <= 5:
                    conf = parsed
            except (TypeError, ValueError):
                conf = None
        ok = chosen == expected
        if ok:
            correct += 1
        results.append(
            {
                "question_index": idx,
                "question": q.get("question"),
                "selected_answer": chosen,
                "correct_answer": expected,
                "is_correct": ok,
                "confidence": conf,
            }
        )

    score = round((correct / len(questions)) * 100.0, 1) if questions else 100.0
    attempt = ListeningAttempt(
        user_id=current_user.id,
        exercise_id=exercise.id,
        answers=results,
        score=score,
        playback_speed=payload.playback_speed,
        replay_count=payload.replay_count,
    )
    db.add(attempt)
    record_study_activity(
        db, current_user.id, skill_type="listening", minutes_spent=5, xp_earned=20
    )
    evaluate_and_unlock_achievements(db, current_user.id)
    db.commit()
    db.refresh(attempt)

    return ListeningAttemptOut(
        id=attempt.id,
        exercise_id=attempt.exercise_id,
        score=attempt.score,
        playback_speed=attempt.playback_speed,
        replay_count=attempt.replay_count,
        results=results,
        completed_at=attempt.completed_at,
    )


@router.get("/attempts", response_model=list[ListeningAttemptOut])
def list_listening_attempts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ListeningAttemptOut]:
    rows = db.scalars(
        select(ListeningAttempt)
        .where(ListeningAttempt.user_id == current_user.id)
        .order_by(ListeningAttempt.completed_at.desc())
        .limit(30)
    ).all()
    return [
        ListeningAttemptOut(
            id=r.id,
            exercise_id=r.exercise_id,
            score=r.score,
            playback_speed=r.playback_speed,
            replay_count=r.replay_count,
            results=r.answers if isinstance(r.answers, list) else [],
            completed_at=r.completed_at,
        )
        for r in rows
    ]
