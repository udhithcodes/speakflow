from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


class LessonSummaryOut(BaseModel):
    id: UUID
    day_number: int
    level_number: int
    title: str
    objective: str
    estimated_minutes: int
    is_assessment_day: bool
    status: str = "not_started"
    score: Optional[float] = None
    xp_earned: int = 0


class CourseLevelOut(BaseModel):
    id: UUID
    level_number: int
    title: str
    description: str
    day_start: int
    day_end: int
    lessons: List[LessonSummaryOut]


class CourseOverviewOut(BaseModel):
    id: UUID
    slug: str
    title: str
    tagline: str
    description: str
    total_days: int
    current_day: int
    completed_days: int
    levels: List[CourseLevelOut]


class LessonActivityOut(BaseModel):
    id: UUID
    activity_type: str
    order_index: int
    title: str
    instructions: str
    instructions_tamil: Optional[str] = None
    payload: Dict[str, Any]

    model_config = {"from_attributes": True}


class VocabularyItemOut(BaseModel):
    id: UUID
    lesson_id: Optional[UUID] = None
    word: str
    phonetic: Optional[str] = None
    part_of_speech: str
    meaning_english: str
    meaning_tamil: str
    example_sentence: str
    example_tamil: Optional[str] = None
    difficulty_level: str
    mastery_status: str = "learning"
    is_weak_point: bool = False
    weak_note: Optional[str] = None
    spoken_count: int = 0
    spoken_today: bool = False
    listened_count: int = 0
    listened_today: bool = False


class VocabularyReviewRequest(BaseModel):
    mastery_status: Optional[Literal["learning", "practiced", "mastered"]] = None
    is_weak_point: Optional[bool] = None
    weak_note: Optional[str] = Field(default=None, max_length=300)
    spoken_practiced: bool = False
    listened_practiced: bool = False


class TranslationQuizQuestionOut(BaseModel):
    id: str
    english_sentence: str
    context: Optional[str] = None
    options: List[str]


class AssessmentQuestionOut(BaseModel):
    id: UUID
    assessment_type: str
    skill_category: str
    prompt: str
    prompt_tamil: Optional[str] = None
    options: List[str]
    order_index: int

    model_config = {"from_attributes": True}


class LessonTranslationOut(BaseModel):
    language_code: str
    objective: str
    concept_explanation: str
    grammar_tip: str
    useful_sentences_notes: List[Dict[str, Any]]
    speaking_prompt_note: str
    daily_challenge_note: str

    model_config = {"from_attributes": True}


class LessonDetailOut(BaseModel):
    id: UUID
    day_number: int
    level_number: int
    level_title: str
    title: str
    objective: str
    concept_explanation: str
    grammar_tip: str
    grammar_examples: List[Dict[str, Any]]
    useful_sentences: List[Dict[str, Any]]
    speaking_prompt: str
    daily_challenge_prompt: str
    listening_script: Dict[str, Any]
    writing_prompt: str
    estimated_minutes: int
    is_assessment_day: bool
    translation_tamil: Optional[LessonTranslationOut] = None
    activities: List[LessonActivityOut]
    vocabulary_items: List[VocabularyItemOut]
    assessment_questions: List[AssessmentQuestionOut]
    translation_quiz: List[TranslationQuizQuestionOut] = Field(default_factory=list)
    progress_status: str
    completed_sections: List[str]
    score: Optional[float] = None
    xp_earned: int = 0


class ActivitySubmissionRequest(BaseModel):
    activity_id: Optional[UUID] = None
    activity_type: str = Field(min_length=2, max_length=32)
    user_response: Dict[str, Any]


class ActivitySubmissionResponse(BaseModel):
    is_correct: Optional[bool] = None
    score: Optional[float] = None
    feedback: Dict[str, Any]
    xp_awarded: int = 0
    completed_sections: List[str]


class LessonCompleteRequest(BaseModel):
    time_spent_seconds: int = Field(default=600, ge=0, le=14400)
    quiz_answers: List[Dict[str, Any]] = Field(default_factory=list)


class LessonCompleteResponse(BaseModel):
    day_number: int
    status: str
    score: float
    xp_earned: int
    current_day: int
    current_streak: int
    newly_unlocked_achievements: List[str]
    quiz_results: List[Dict[str, Any]]


class InitialAssessmentSubmitRequest(BaseModel):
    answers: List[Dict[str, Any]]
    short_speaking_response: str = Field(default="", max_length=1500)
    self_reported_confidence: int = Field(ge=1, le=5)


class InitialAssessmentResultOut(BaseModel):
    id: UUID
    overall_score: float
    recommended_level: str
    skill_breakdown: Dict[str, Any]
    self_reported_confidence: Optional[int] = None
    question_feedback: List[Dict[str, Any]]
    created_at: datetime
