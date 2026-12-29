from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import AuthorizationError, NotFoundError
from app.core.rate_limit import rate_limit_dependency
from app.models import AIFeedback, User, UserProfile, WritingSubmission
from app.schemas.common import MessageResponse
from app.schemas.labs import WritingSubmissionOut, WritingSubmitRequest
from app.services.ai import AIService
from app.services.progress_service import evaluate_and_unlock_achievements, record_study_activity

router = APIRouter(prefix="/writing", tags=["Writing Lab"])


@router.get("/submissions", response_model=list[WritingSubmissionOut])
def list_writing_submissions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WritingSubmissionOut]:
    rows = db.scalars(
        select(WritingSubmission)
        .where(WritingSubmission.user_id == current_user.id)
        .order_by(WritingSubmission.created_at.desc())
        .limit(50)
    ).all()
    return [WritingSubmissionOut.model_validate(r) for r in rows]


@router.post(
    "/submissions",
    response_model=WritingSubmissionOut,
    dependencies=[Depends(rate_limit_dependency("writing_eval", max_requests=25, window_seconds=60))],
)
async def submit_writing(
    payload: WritingSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WritingSubmissionOut:
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    ai_svc = AIService()
    result = await ai_svc.evaluate_writing(
        prompt=payload.prompt.strip(),
        original_text=payload.original_text.strip(),
        submission_type=payload.submission_type,
        learner_level=profile.current_level if profile else "beginner",
        explanation_language=profile.preferred_explanation_language if profile else "english",
    )

    submission = WritingSubmission(
        user_id=current_user.id,
        lesson_id=payload.lesson_id,
        submission_type=payload.submission_type,
        prompt=payload.prompt.strip(),
        original_text=payload.original_text.strip(),
        corrected_text=result.corrected_text,
        natural_rewrite=result.natural_rewrite,
        grammar_feedback=result.grammar_feedback,
        vocabulary_suggestions=result.vocabulary_suggestions,
        explanation=result.explanation,
        explanation_tamil=result.explanation_tamil,
        score=result.score,
    )
    db.add(submission)
    db.flush()
    db.add(
        AIFeedback(
            user_id=current_user.id,
            source_type="writing",
            source_id=submission.id,
            provider=result.provider,
            model=result.model,
            feedback_data={"score": result.score},
        )
    )
    record_study_activity(
        db, current_user.id, skill_type="writing", minutes_spent=6, xp_earned=20
    )
    evaluate_and_unlock_achievements(db, current_user.id)
    db.commit()
    db.refresh(submission)
    return WritingSubmissionOut.model_validate(submission)


@router.delete("/submissions/{submission_id}", response_model=MessageResponse)
def delete_writing_submission(
    submission_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    row = db.scalar(select(WritingSubmission).where(WritingSubmission.id == submission_id))
    if row is None:
        raise NotFoundError("Writing submission not found.")
    if row.user_id != current_user.id:
        raise AuthorizationError("You may only delete your own writing submissions.")
    db.delete(row)
    db.commit()
    return MessageResponse(message="Writing submission deleted.")
