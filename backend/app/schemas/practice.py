"""Pydantic schemas for Personal Dictionary, Daily Words, English->Tamil Quiz, 100 Sentences, and Proctor Tests."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field

from app.schemas.learning import TranslationQuizQuestionOut, VocabularyItemOut


class DailyWordsResponse(BaseModel):
    day_number: int
    lesson_title: str
    total_words: int
    spoken_today_count: int
    listened_count: int = 0
    completed_count: int = 0
    weak_count: int = 0
    words: List[VocabularyItemOut]


class UserDictionaryWordCreateRequest(BaseModel):
    word: str = Field(min_length=1, max_length=160)
    phonetic: Optional[str] = Field(default=None, max_length=120)
    part_of_speech: str = Field(default="phrase", max_length=48)
    meaning_english: Optional[str] = Field(default=None, max_length=1500)
    meaning_tamil: Optional[str] = Field(default=None, max_length=1500)
    example_sentence: Optional[str] = Field(default=None, max_length=1500)
    example_tamil: Optional[str] = Field(default=None, max_length=1500)
    personal_note: Optional[str] = Field(default=None, max_length=1000)
    is_favourite: bool = False
    is_weak_point: bool = True


class UserDictionaryWordUpdateRequest(BaseModel):
    word: Optional[str] = Field(default=None, min_length=1, max_length=160)
    meaning_english: Optional[str] = Field(default=None, max_length=1500)
    meaning_tamil: Optional[str] = Field(default=None, max_length=1500)
    example_sentence: Optional[str] = Field(default=None, max_length=1500)
    example_tamil: Optional[str] = Field(default=None, max_length=1500)
    personal_note: Optional[str] = Field(default=None, max_length=1000)
    is_favourite: Optional[bool] = None
    is_weak_point: Optional[bool] = None
    mastery_status: Optional[Literal["learning", "practiced", "mastered"]] = None
    practiced_now: bool = False


class UserDictionaryWordOut(BaseModel):
    id: UUID
    word: str
    phonetic: Optional[str] = None
    part_of_speech: str
    meaning_english: Optional[str] = None
    meaning_tamil: Optional[str] = None
    example_sentence: Optional[str] = None
    example_tamil: Optional[str] = None
    personal_note: Optional[str] = None
    is_favourite: bool
    is_weak_point: bool
    mastery_status: str
    practice_count: int
    last_practiced_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class TamilTtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=800)
    speed: Literal["slow", "normal", "fast"] = "normal"


class SpeechTtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1200)
    language: Literal["en", "ta"] = "en"
    speed: Literal["slow", "normal", "fast"] = "normal"


class MyDictionaryResponse(BaseModel):
    personal_words: List[UserDictionaryWordOut]
    weak_curriculum_words: List[VocabularyItemOut]
    total_personal: int
    total_weak_points: int
    total_favourites: int = 0


class TranslationPracticeSubmitRequest(BaseModel):
    day_number: int = Field(ge=1, le=60)
    answers: List[Dict[str, Any]]  # { question_id, selected_tamil, confidence }


class TranslationPracticeResultOut(BaseModel):
    day_number: int
    score: float
    correct_count: int
    total_questions: int
    average_confidence: Optional[float] = None
    results: List[Dict[str, Any]]


class ReadAloudSentenceOut(BaseModel):
    id: UUID
    sentence_number: int
    week_number: int
    lesson_day: Optional[int] = None
    category: str
    english_text: str
    tamil_meaning: str
    pronunciation_tip: Optional[str] = None
    difficulty_level: str
    is_completed: bool = False
    read_aloud_count: int = 0
    last_peak_volume: Optional[float] = None
    has_audio: bool = False
    audio_url: Optional[str] = None
    last_read_at: Optional[datetime] = None


class ReadAloudOverviewOut(BaseModel):
    total_sentences: int
    completed_count: int
    sentences: List[ReadAloudSentenceOut]


class ProctorWeeklySessionOut(BaseModel):
    id: UUID
    week_number: int
    title: str
    proctor_name: str
    scheduled_at: datetime
    meeting_info: Optional[str] = None
    notes: Optional[str] = None
    is_active: bool

    model_config = {"from_attributes": True}


class ProctorWeeklySessionCreateRequest(BaseModel):
    week_number: int = Field(ge=1, le=10)
    title: str = Field(min_length=4, max_length=200)
    proctor_name: Optional[str] = Field(default=None, max_length=160)
    scheduled_at: datetime
    meeting_info: Optional[str] = Field(default=None, max_length=255)
    notes: Optional[str] = Field(default=None, max_length=1000)


class WeeklyTestClipMeta(BaseModel):
    sentence_number: int
    english_text: str
    storage_key: str
    mime_type: str = "audio/webm"
    duration_seconds: float = 0.0
    audio_url: Optional[str] = None


class WeeklyTestSubmitRequest(BaseModel):
    session_id: Optional[UUID] = None
    sentence_numbers: List[int]
    clips: List[WeeklyTestClipMeta] = Field(default_factory=list)
    quiz_answers: List[Dict[str, Any]] = Field(default_factory=list)
    student_notes: Optional[str] = Field(default=None, max_length=1000)


class ProctorWeeklyTestOut(BaseModel):
    id: UUID
    user_id: UUID
    student_name: Optional[str] = None
    student_email: Optional[str] = None
    week_number: int
    session_id: Optional[UUID] = None
    status: str
    sentence_numbers: List[int]
    clips: List[Dict[str, Any]]
    quiz_answers: List[Dict[str, Any]]
    student_notes: Optional[str] = None
    clarity_score: Optional[float] = None
    fluency_score: Optional[float] = None
    overall_score: Optional[float] = None
    proctor_remarks: Optional[str] = None
    proctor_name: Optional[str] = None
    submitted_at: datetime
    reviewed_at: Optional[datetime] = None


class ProctorGradeRequest(BaseModel):
    status: Literal["passed", "needs_retry"]
    clarity_score: float = Field(ge=0, le=100)
    fluency_score: float = Field(ge=0, le=100)
    overall_score: float = Field(ge=0, le=100)
    proctor_remarks: str = Field(min_length=3, max_length=1500)


class WeeklyTestOverviewOut(BaseModel):
    week_number: int
    sentences: List[ReadAloudSentenceOut]
    translation_quiz: List[TranslationQuizQuestionOut]
    sessions: List[ProctorWeeklySessionOut]
    my_tests: List[ProctorWeeklyTestOut]
