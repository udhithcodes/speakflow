from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


class SpeakingAssessmentOut(BaseModel):
    id: UUID
    evaluation_mode: str
    acoustic_provider_available: bool
    fluency_score: Optional[float] = None
    grammar_score: Optional[float] = None
    vocabulary_score: Optional[float] = None
    relevance_score: Optional[float] = None
    pronunciation_score: Optional[float] = None
    wpm: Optional[float] = None
    corrected_sentence: Optional[str] = None
    feedback_summary: str
    feedback_tamil: Optional[str] = None
    suggestions: List[Dict[str, Any]]
    created_at: datetime

    model_config = {"from_attributes": True}


class SpeakingRecordingOut(BaseModel):
    id: UUID
    lesson_id: Optional[UUID] = None
    topic: str
    prompt: str
    mime_type: str
    file_size_bytes: int
    duration_seconds: float
    transcript: Optional[str] = None
    consent_confirmed: bool
    audio_url: str
    created_at: datetime
    assessment: Optional[SpeakingAssessmentOut] = None


class SpeakingEvaluateRequest(BaseModel):
    transcript: Optional[str] = Field(default=None, max_length=4000)


class ListeningExerciseOut(BaseModel):
    id: UUID
    lesson_id: Optional[UUID] = None
    title: str
    situation: str
    difficulty_level: str
    dialogue_lines: List[Dict[str, Any]]
    transcript: str
    vocabulary_notes: List[Dict[str, Any]]
    questions: List[Dict[str, Any]]

    model_config = {"from_attributes": True}


class ListeningAttemptRequest(BaseModel):
    answers: List[Dict[str, Any]]
    playback_speed: float = Field(default=1.0, ge=0.6, le=1.6)
    replay_count: int = Field(default=1, ge=1, le=50)


class ListeningAttemptOut(BaseModel):
    id: UUID
    exercise_id: UUID
    score: float
    playback_speed: float
    replay_count: int
    results: List[Dict[str, Any]]
    completed_at: datetime


class WritingSubmitRequest(BaseModel):
    lesson_id: Optional[UUID] = None
    submission_type: Literal["sentence", "paragraph", "daily_exercise"] = "sentence"
    prompt: str = Field(min_length=3, max_length=1000)
    original_text: str = Field(min_length=3, max_length=5000)


class WritingSubmissionOut(BaseModel):
    id: UUID
    lesson_id: Optional[UUID] = None
    submission_type: str
    prompt: str
    original_text: str
    corrected_text: Optional[str] = None
    natural_rewrite: Optional[str] = None
    grammar_feedback: List[Dict[str, Any]]
    vocabulary_suggestions: List[Dict[str, Any]]
    explanation: Optional[str] = None
    explanation_tamil: Optional[str] = None
    score: Optional[float] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AISessionCreateRequest(BaseModel):
    lesson_id: Optional[UUID] = None
    mode: Literal["tutor", "speaking_practice", "roleplay", "interview"] = "tutor"
    topic: str = Field(min_length=2, max_length=255)


class AIMessageOut(BaseModel):
    id: UUID
    role: str
    content: str
    transcript: Optional[str] = None
    corrections: List[Dict[str, Any]]
    explanation: Optional[str] = None
    explanation_tamil: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AISessionOut(BaseModel):
    id: UUID
    lesson_id: Optional[UUID] = None
    mode: str
    topic: str
    explanation_language: str
    difficulty_level: str
    status: str
    created_at: datetime
    messages: List[AIMessageOut] = []

    model_config = {"from_attributes": True}


class AIMessageCreateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2500)


class TTSSpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    speed: float = Field(default=1.0, ge=0.7, le=1.3)
