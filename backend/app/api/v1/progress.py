from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models import (
    Achievement,
    LearningStreak,
    LessonProgress,
    ListeningAttempt,
    SkillAssessment,
    SpeakingAssessment,
    SpeakingRecording,
    StudentSentenceProgress,
    User,
    UserAchievement,
    UserDictionaryWord,
    UserProfile,
    VocabularyProgress,
    WritingSubmission,
)
from app.schemas.progress import (
    AchievementOut,
    AssessmentHistoryItem,
    DashboardResponse,
    ProgressReportResponse,
    SkillProgressSummary,
)
from app.services.curriculum_cache import get_day_lookup_map
from app.services.progress_service import build_weekly_activity, ensure_default_enrollment

router = APIRouter(prefix="/progress", tags=["Progress & Achievements"])


def _compute_skill_summary(db: Session, user_id, completed_days: int) -> SkillProgressSummary:
    speaking_avg = db.scalar(
        select(func.avg(SpeakingAssessment.fluency_score)).where(
            SpeakingAssessment.user_id == user_id
        )
    )
    speaking_cnt = (
        db.scalar(select(func.count(SpeakingRecording.id)).where(SpeakingRecording.user_id == user_id))
        or 0
    )
    listening_avg = db.scalar(
        select(func.avg(ListeningAttempt.score)).where(ListeningAttempt.user_id == user_id)
    )
    writing_avg = db.scalar(
        select(func.avg(WritingSubmission.score)).where(WritingSubmission.user_id == user_id)
    )
    vocab_mastered = (
        db.scalar(
            select(func.count(VocabularyProgress.id)).where(
                VocabularyProgress.user_id == user_id,
                VocabularyProgress.mastery_status == "mastered",
            )
        )
        or 0
    )

    speaking_pct = round(float(speaking_avg), 1) if speaking_avg is not None else min(100.0, speaking_cnt * 12.0)
    listening_pct = round(float(listening_avg), 1) if listening_avg is not None else 0.0
    writing_pct = round(float(writing_avg), 1) if writing_avg is not None else 0.0
    vocab_pct = round(min(100.0, (vocab_mastered / 30.0) * 100.0), 1)
    course_pct = round((completed_days / 60.0) * 100.0, 1)

    return SkillProgressSummary(
        speaking=speaking_pct,
        listening=listening_pct,
        writing=writing_pct,
        vocabulary=vocab_pct,
        overall_course=course_pct,
    )


@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    streak = db.scalar(select(LearningStreak).where(LearningStreak.user_id == current_user.id))
    enrollment = ensure_default_enrollment(db, current_user.id)
    if db.new or db.dirty:
        db.commit()

    current_day = enrollment.current_day if enrollment else 1
    day_map = get_day_lookup_map(db)
    day_info = day_map.get(current_day)
    today_lesson_id = day_info["lesson_id"] if day_info else None
    today_topic = day_info["title"] if day_info else "Introducing Yourself"
    level_number = day_info["level_number"] if day_info else 1
    level_title = day_info["level_title"] if day_info else "English Foundations"

    lesson_prog_rows = db.execute(
        select(LessonProgress.lesson_id, LessonProgress.status).where(
            LessonProgress.user_id == current_user.id
        )
    ).all()
    completed_days = sum(1 for _, st in lesson_prog_rows if st == "completed")
    today_status = next(
        (st for lid, st in lesson_prog_rows if lid == today_lesson_id),
        "not_started",
    )

    summary = _compute_skill_summary(db, current_user.id, completed_days)
    weekly = build_weekly_activity(db, current_user.id)

    vocab_prog_rows = db.execute(
        select(
            VocabularyProgress.vocabulary_id,
            VocabularyProgress.spoken_count,
            VocabularyProgress.is_weak_point,
        ).where(VocabularyProgress.user_id == current_user.id)
    ).all()
    today_vocab_set = set(day_info["vocab_ids"]) if day_info else set()
    today_vocab_spoken = sum(
        1 for vid, spoken_cnt, _ in vocab_prog_rows if vid in today_vocab_set and spoken_cnt >= 1
    )
    weak_vocab = sum(1 for _, _, is_weak in vocab_prog_rows if is_weak)

    sentences_read_count = (
        db.scalar(
            select(func.count(StudentSentenceProgress.id)).where(
                StudentSentenceProgress.user_id == current_user.id,
                StudentSentenceProgress.is_completed.is_(True),
            )
        )
        or 0
    )
    weak_personal = (
        db.scalar(
            select(func.count(UserDictionaryWord.id)).where(
                UserDictionaryWord.user_id == current_user.id,
                UserDictionaryWord.is_weak_point.is_(True),
            )
        )
        or 0
    )

    return DashboardResponse(
        user_display_name=profile.display_name if profile else current_user.full_name,
        preferred_explanation_language=(
            profile.preferred_explanation_language if profile else "english"
        ),
        current_level=profile.current_level if profile else "beginner",
        learning_goal=profile.learning_goal if profile else "Speak English confidently",
        daily_study_minutes=profile.daily_study_minutes if profile else 30,
        current_day=current_day,
        current_level_number=level_number,
        current_level_title=level_title,
        today_lesson_id=today_lesson_id,
        today_topic=today_topic,
        today_lesson_status=today_status,
        completed_days=completed_days,
        total_days=60,
        current_streak=streak.current_streak if streak else 0,
        longest_streak=streak.longest_streak if streak else 0,
        total_xp=streak.total_xp if streak else 0,
        total_study_minutes=streak.total_study_minutes if streak else 0,
        daily_words_spoken_count=today_vocab_spoken,
        sentences_read_count=sentences_read_count,
        weak_points_count=weak_personal + weak_vocab,
        progress=summary,
        weekly_activity=weekly,
    )


@router.get("/report", response_model=ProgressReportResponse)
def get_progress_report(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProgressReportResponse:
    streak = db.scalar(select(LearningStreak).where(LearningStreak.user_id == current_user.id))
    completed_days = (
        db.scalar(
            select(func.count(LessonProgress.id)).where(
                LessonProgress.user_id == current_user.id,
                LessonProgress.status == "completed",
            )
        )
        or 0
    )
    assessments = db.scalars(
        select(SkillAssessment)
        .where(SkillAssessment.user_id == current_user.id)
        .order_by(SkillAssessment.created_at.desc())
        .limit(15)
    ).all()

    return ProgressReportResponse(
        completed_days=completed_days,
        total_days=60,
        current_streak=streak.current_streak if streak else 0,
        longest_streak=streak.longest_streak if streak else 0,
        total_xp=streak.total_xp if streak else 0,
        total_study_minutes=streak.total_study_minutes if streak else 0,
        skill_progress=_compute_skill_summary(db, current_user.id, completed_days),
        weekly_activity=build_weekly_activity(db, current_user.id),
        assessment_history=[
            AssessmentHistoryItem(
                id=a.id,
                assessment_type=a.assessment_type,
                overall_score=a.overall_score,
                recommended_level=a.recommended_level,
                skill_breakdown=a.skill_breakdown,
                self_reported_confidence=a.self_reported_confidence,
                created_at=a.created_at,
            )
            for a in assessments
        ],
        recent_speaking_count=db.scalar(
            select(func.count(SpeakingRecording.id)).where(SpeakingRecording.user_id == current_user.id)
        )
        or 0,
        recent_listening_count=db.scalar(
            select(func.count(ListeningAttempt.id)).where(ListeningAttempt.user_id == current_user.id)
        )
        or 0,
        recent_writing_count=db.scalar(
            select(func.count(WritingSubmission.id)).where(WritingSubmission.user_id == current_user.id)
        )
        or 0,
        mastered_vocabulary_count=db.scalar(
            select(func.count(VocabularyProgress.id)).where(
                VocabularyProgress.user_id == current_user.id,
                VocabularyProgress.mastery_status == "mastered",
            )
        )
        or 0,
    )


@router.get("/achievements", response_model=list[AchievementOut])
def get_achievements(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AchievementOut]:
    all_achievements = db.scalars(select(Achievement).order_by(Achievement.xp_reward.asc())).all()
    unlocked_rows = db.scalars(
        select(UserAchievement).where(UserAchievement.user_id == current_user.id)
    ).all()
    unlocked_map = {u.achievement_id: u.unlocked_at for u in unlocked_rows}

    return [
        AchievementOut(
            id=a.id,
            code=a.code,
            title=a.title,
            description=a.description,
            description_tamil=a.description_tamil,
            category=a.category,
            xp_reward=a.xp_reward,
            icon_name=a.icon_name,
            unlocked=a.id in unlocked_map,
            unlocked_at=unlocked_map.get(a.id),
        )
        for a in all_achievements
    ]
