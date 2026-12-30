from datetime import date, datetime
from typing import Any, Dict, List, Optional
from uuid import UUID
from pydantic import BaseModel


class WeeklyDayActivity(BaseModel):
    date: date
    day_label: str
    minutes_spent: int
    xp_earned: int
    activities_completed: int


class SkillProgressSummary(BaseModel):
    speaking: float
    listening: float
    writing: float
    vocabulary: float
    overall_course: float


class DashboardResponse(BaseModel):
    user_display_name: str
    preferred_explanation_language: str
    current_level: str
    learning_goal: str
    daily_study_minutes: int
    current_day: int
    current_level_number: int
    current_level_title: str
    today_lesson_id: Optional[UUID] = None
    today_topic: str
    today_lesson_status: str
    completed_days: int
    total_days: int
    current_streak: int
    longest_streak: int
    total_xp: int
    total_study_minutes: int
    daily_words_spoken_count: int = 0
    sentences_read_count: int = 0
    weak_points_count: int = 0
    progress: SkillProgressSummary
    weekly_activity: List[WeeklyDayActivity]


class AchievementOut(BaseModel):
    id: UUID
    code: str
    title: str
    description: str
    description_tamil: Optional[str] = None
    category: str
    xp_reward: int
    icon_name: str
    unlocked: bool
    unlocked_at: Optional[datetime] = None


class AssessmentHistoryItem(BaseModel):
    id: UUID
    assessment_type: str
    overall_score: float
    recommended_level: str
    skill_breakdown: Dict[str, Any]
    self_reported_confidence: Optional[int] = None
    created_at: datetime


class ProgressReportResponse(BaseModel):
    completed_days: int
    total_days: int
    current_streak: int
    longest_streak: int
    total_xp: int
    total_study_minutes: int
    skill_progress: SkillProgressSummary
    weekly_activity: List[WeeklyDayActivity]
    assessment_history: List[AssessmentHistoryItem]
    recent_speaking_count: int
    recent_listening_count: int
    recent_writing_count: int
    mastered_vocabulary_count: int
