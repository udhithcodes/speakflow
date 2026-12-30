"""Domain service for streaks, XP, study activity logs, and achievement unlocking."""

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import List

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Achievement,
    Course,
    Enrollment,
    LearningStreak,
    LessonProgress,
    ListeningAttempt,
    ProctorWeeklyTest,
    SpeakingRecording,
    StudentSentenceProgress,
    StudyActivityLog,
    UserAchievement,
    UserDictionaryWord,
    VocabularyProgress,
    WritingSubmission,
)


def record_study_activity(
    db: Session,
    user_id: uuid.UUID,
    skill_type: str,
    minutes_spent: int = 5,
    xp_earned: int = 10,
) -> LearningStreak:
    """Update user's streak, total XP, and daily study log without ever erasing prior progress."""
    today = datetime.now(timezone.utc).date()

    streak = db.scalar(select(LearningStreak).where(LearningStreak.user_id == user_id))
    if streak is None:
        streak = LearningStreak(
            user_id=user_id,
            current_streak=1,
            longest_streak=1,
            last_activity_date=today,
            total_xp=xp_earned,
            total_study_minutes=max(0, minutes_spent),
        )
        db.add(streak)
    else:
        if streak.last_activity_date is None:
            streak.current_streak = 1
        elif streak.last_activity_date == today:
            pass
        elif streak.last_activity_date == today - timedelta(days=1):
            streak.current_streak += 1
        else:
            # Missed a day: restart consecutive streak at 1 without penalizing XP or completed days
            streak.current_streak = 1

        streak.longest_streak = max(streak.longest_streak, streak.current_streak)
        streak.last_activity_date = today
        streak.total_xp += max(0, xp_earned)
        streak.total_study_minutes += max(0, minutes_spent)

    log = db.scalar(
        select(StudyActivityLog).where(
            StudyActivityLog.user_id == user_id,
            StudyActivityLog.activity_date == today,
            StudyActivityLog.skill_type == skill_type,
        )
    )
    if log is None:
        log = StudyActivityLog(
            user_id=user_id,
            activity_date=today,
            skill_type=skill_type,
            minutes_spent=max(0, minutes_spent),
            xp_earned=max(0, xp_earned),
            activities_completed=1,
        )
        db.add(log)
    else:
        log.minutes_spent += max(0, minutes_spent)
        log.xp_earned += max(0, xp_earned)
        log.activities_completed += 1

    db.flush()
    return streak


def evaluate_and_unlock_achievements(db: Session, user_id: uuid.UUID) -> List[str]:
    """Check milestone criteria and award any newly earned achievements."""
    completed_days = (
        db.scalar(
            select(func.count(LessonProgress.id)).where(
                LessonProgress.user_id == user_id,
                LessonProgress.status == "completed",
            )
        )
        or 0
    )
    speaking_count = (
        db.scalar(
            select(func.count(SpeakingRecording.id)).where(SpeakingRecording.user_id == user_id)
        )
        or 0
    )
    writing_count = (
        db.scalar(
            select(func.count(WritingSubmission.id)).where(WritingSubmission.user_id == user_id)
        )
        or 0
    )
    listening_count = (
        db.scalar(
            select(func.count(ListeningAttempt.id)).where(ListeningAttempt.user_id == user_id)
        )
        or 0
    )
    streak = db.scalar(select(LearningStreak).where(LearningStreak.user_id == user_id))
    longest_streak = streak.longest_streak if streak else 0
    spoken_words = (
        db.scalar(
            select(func.count(VocabularyProgress.id)).where(
                VocabularyProgress.user_id == user_id,
                VocabularyProgress.spoken_count >= 1,
            )
        )
        or 0
    )
    custom_words = (
        db.scalar(
            select(func.count(UserDictionaryWord.id)).where(
                UserDictionaryWord.user_id == user_id
            )
        )
        or 0
    )
    sentences_read = (
        db.scalar(
            select(func.count(StudentSentenceProgress.id)).where(
                StudentSentenceProgress.user_id == user_id,
                StudentSentenceProgress.is_completed.is_(True),
            )
        )
        or 0
    )
    proctor_passed = (
        db.scalar(
            select(func.count(ProctorWeeklyTest.id)).where(
                ProctorWeeklyTest.user_id == user_id,
                ProctorWeeklyTest.status == "passed",
            )
        )
        or 0
    )

    existing_ids = set(
        db.scalars(
            select(UserAchievement.achievement_id).where(UserAchievement.user_id == user_id)
        ).all()
    )
    all_achievements = db.scalars(select(Achievement)).all()
    unlocked_titles: List[str] = []

    for ach in all_achievements:
        if ach.id in existing_ids:
            continue
        criteria = ach.criteria or {}
        qualified = False
        if "completed_days" in criteria and completed_days >= int(criteria["completed_days"]):
            qualified = True
        elif "streak_days" in criteria and longest_streak >= int(criteria["streak_days"]):
            qualified = True
        elif "speaking_recordings" in criteria and speaking_count >= int(
            criteria["speaking_recordings"]
        ):
            qualified = True
        elif "writing_submissions" in criteria and writing_count >= int(
            criteria["writing_submissions"]
        ):
            qualified = True
        elif "listening_attempts" in criteria and listening_count >= int(
            criteria["listening_attempts"]
        ):
            qualified = True
        elif "spoken_words" in criteria and spoken_words >= int(criteria["spoken_words"]):
            qualified = True
        elif "custom_words" in criteria and custom_words >= int(criteria["custom_words"]):
            qualified = True
        elif "sentences_read" in criteria and sentences_read >= int(criteria["sentences_read"]):
            qualified = True
        elif "proctor_passed" in criteria and proctor_passed >= int(criteria["proctor_passed"]):
            qualified = True

        if qualified:
            db.add(UserAchievement(user_id=user_id, achievement_id=ach.id))
            if streak is not None:
                streak.total_xp += ach.xp_reward
            unlocked_titles.append(ach.title)

    db.flush()
    return unlocked_titles


def ensure_default_enrollment(db: Session, user_id: uuid.UUID) -> Enrollment | None:
    enrollment = db.scalar(
        select(Enrollment).where(Enrollment.user_id == user_id).limit(1)
    )
    if enrollment is not None:
        return enrollment

    course = db.scalar(select(Course).where(Course.is_published.is_(True)).limit(1))
    if course is None:
        return None
    enrollment = Enrollment(user_id=user_id, course_id=course.id, current_day=1, status="active")
    db.add(enrollment)
    db.flush()
    return enrollment


def build_weekly_activity(db: Session, user_id: uuid.UUID) -> list[dict]:
    today = datetime.now(timezone.utc).date()
    start_day = today - timedelta(days=6)
    rows = db.scalars(
        select(StudyActivityLog).where(
            StudyActivityLog.user_id == user_id,
            StudyActivityLog.activity_date >= start_day,
            StudyActivityLog.activity_date <= today,
        )
    ).all()

    by_date: dict[date, dict] = {}
    for row in rows:
        bucket = by_date.setdefault(
            row.activity_date, {"minutes": 0, "xp": 0, "activities": 0}
        )
        bucket["minutes"] += row.minutes_spent
        bucket["xp"] += row.xp_earned
        bucket["activities"] += row.activities_completed

    result = []
    for offset in range(6, -1, -1):
        d = today - timedelta(days=offset)
        stats = by_date.get(d, {"minutes": 0, "xp": 0, "activities": 0})
        result.append(
            {
                "date": d,
                "day_label": d.strftime("%a"),
                "minutes_spent": stats["minutes"],
                "xp_earned": stats["xp"],
                "activities_completed": stats["activities"],
            }
        )
    return result
