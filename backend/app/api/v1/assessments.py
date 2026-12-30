from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models import AssessmentQuestion, SkillAssessment, User, UserProfile
from app.schemas.learning import (
    AssessmentQuestionOut,
    InitialAssessmentResultOut,
    InitialAssessmentSubmitRequest,
)
from app.services.progress_service import record_study_activity

router = APIRouter(prefix="/assessments", tags=["Assessments"])


@router.get("/initial", response_model=list[AssessmentQuestionOut])
def get_initial_assessment_questions(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AssessmentQuestionOut]:
    questions = db.scalars(
        select(AssessmentQuestion)
        .where(AssessmentQuestion.assessment_type == "initial")
        .order_by(AssessmentQuestion.order_index.asc())
    ).all()
    return [AssessmentQuestionOut.model_validate(q) for q in questions]


@router.post("/initial", response_model=InitialAssessmentResultOut)
def submit_initial_assessment(
    payload: InitialAssessmentSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InitialAssessmentResultOut:
    questions = db.scalars(
        select(AssessmentQuestion)
        .where(AssessmentQuestion.assessment_type == "initial")
        .order_by(AssessmentQuestion.order_index.asc())
    ).all()
    q_map = {str(q.id): q for q in questions}

    by_category: dict[str, dict[str, int]] = {}
    feedback_list = []
    correct_total = 0
    confidence_values = []

    for ans in payload.answers:
        qid = str(ans.get("question_id", ""))
        selected = str(ans.get("selected_answer", "")).strip()
        raw_conf = ans.get("confidence")
        conf = None
        if raw_conf is not None:
            try:
                parsed = int(raw_conf)
                if 1 <= parsed <= 5:
                    conf = parsed
                    confidence_values.append(parsed)
            except (TypeError, ValueError):
                conf = None

        q = q_map.get(qid)
        if not q:
            continue
        is_ok = selected == q.correct_answer
        if is_ok:
            correct_total += 1
        cat = by_category.setdefault(q.skill_category, {"correct": 0, "total": 0})
        cat["total"] += 1
        if is_ok:
            cat["correct"] += 1
        feedback_list.append(
            {
                "question_id": qid,
                "skill_category": q.skill_category,
                "selected_answer": selected,
                "correct_answer": q.correct_answer,
                "is_correct": is_ok,
                "confidence": conf,
                "explanation": q.explanation,
                "explanation_tamil": q.explanation_tamil,
            }
        )

    quiz_score = (correct_total / len(questions)) * 100.0 if questions else 70.0
    speaking_bonus = 100.0 if len(payload.short_speaking_response.strip().split()) >= 12 else (
        70.0 if payload.short_speaking_response.strip() else 40.0
    )
    overall_score = round((quiz_score * 0.75) + (speaking_bonus * 0.25), 1)

    if overall_score >= 85 and payload.self_reported_confidence >= 4:
        recommended = "upper_intermediate"
    elif overall_score >= 68:
        recommended = "intermediate"
    elif overall_score >= 48:
        recommended = "elementary"
    else:
        recommended = "beginner"

    skill_breakdown = {
        cat: round((counts["correct"] / counts["total"]) * 100.0, 1)
        for cat, counts in by_category.items()
        if counts["total"] > 0
    }
    skill_breakdown["speaking_sample"] = speaking_bonus
    if confidence_values:
        skill_breakdown["average_answer_confidence"] = round(
            sum(confidence_values) / len(confidence_values), 2
        )

    record = SkillAssessment(
        user_id=current_user.id,
        assessment_type="initial",
        overall_score=overall_score,
        recommended_level=recommended,
        skill_breakdown=skill_breakdown,
        self_reported_confidence=payload.self_reported_confidence,
        answers=feedback_list,
    )
    db.add(record)

    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    if profile:
        profile.initial_confidence_score = payload.self_reported_confidence

    record_study_activity(db, current_user.id, skill_type="assessment", minutes_spent=5, xp_earned=25)
    db.commit()
    db.refresh(record)

    return InitialAssessmentResultOut(
        id=record.id,
        overall_score=record.overall_score,
        recommended_level=record.recommended_level,
        skill_breakdown=record.skill_breakdown,
        self_reported_confidence=record.self_reported_confidence,
        question_feedback=feedback_list,
        created_at=record.created_at,
    )


@router.get("/history", response_model=list[InitialAssessmentResultOut])
def assessment_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[InitialAssessmentResultOut]:
    rows = db.scalars(
        select(SkillAssessment)
        .where(SkillAssessment.user_id == current_user.id)
        .order_by(SkillAssessment.created_at.desc())
        .limit(20)
    ).all()
    return [
        InitialAssessmentResultOut(
            id=r.id,
            overall_score=r.overall_score,
            recommended_level=r.recommended_level,
            skill_breakdown=r.skill_breakdown,
            self_reported_confidence=r.self_reported_confidence,
            question_feedback=r.answers if isinstance(r.answers, list) else [],
            created_at=r.created_at,
        )
        for r in rows
    ]
