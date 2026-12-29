from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class TutorTurnResult:
    reply: str
    natural_alternative: Optional[str] = None
    corrections: List[Dict[str, str]] = field(default_factory=list)
    explanation: Optional[str] = None
    explanation_tamil: Optional[str] = None
    follow_up_question: Optional[str] = None
    provider: str = ""
    model: str = ""


@dataclass
class SpeakingFeedbackResult:
    evaluation_mode: str  # "transcription_based" | "acoustic_pronunciation"
    acoustic_provider_available: bool
    fluency_score: float
    grammar_score: float
    vocabulary_score: float
    relevance_score: float
    pronunciation_score: Optional[float]
    wpm: Optional[float]
    corrected_sentence: str
    feedback_summary: str
    feedback_tamil: Optional[str]
    suggestions: List[Dict[str, str]]
    provider: str = ""
    model: str = ""


@dataclass
class WritingFeedbackResult:
    corrected_text: str
    natural_rewrite: str
    grammar_feedback: List[Dict[str, str]]
    vocabulary_suggestions: List[Dict[str, str]]
    explanation: str
    explanation_tamil: Optional[str]
    score: float
    provider: str = ""
    model: str = ""
