"""High-level AI English Tutor, Speaking Evaluation, and Writing Coach service."""

from typing import Any, Dict, List, Optional

from app.core.config import Settings, get_settings
from app.core.exceptions import SpeakFlowError
from app.services.ai.base import (
    SpeakingFeedbackResult,
    TutorTurnResult,
    WritingFeedbackResult,
)
from app.services.ai.providers import LLMProviderClient, SpeechServiceClient


class AIService:
    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()
        self.llm = LLMProviderClient(self.settings)
        self.speech = SpeechServiceClient(self.settings)

    def capability_status(self) -> Dict[str, Any]:
        return {
            "ai_configured": self.settings.is_ai_configured,
            "ai_provider": self.settings.AI_PROVIDER or None,
            "stt_configured": self.settings.is_stt_configured,
            "tts_configured": self.settings.is_tts_configured,
            "acoustic_pronunciation_configured": self.settings.is_pronunciation_configured,
        }

    async def generate_tutor_opening(
        self,
        topic: str,
        learner_level: str,
        explanation_language: str,
        mode: str,
    ) -> TutorTurnResult:
        system_prompt = (
            "You are SpeakFlow's friendly, patient English communication coach. "
            "Your goal is to get the learner speaking comfortably—not to overwhelm them with rules. "
            "Ask ONE warm, simple opening question related to the topic. "
            f"Learner level: {learner_level}. Practice mode: {mode}. "
            f"Explanation language preference: {explanation_language}. "
            "Respond strictly in JSON with keys: reply, explanation, explanation_tamil, follow_up_question."
        )
        messages = [
            {
                "role": "user",
                "content": f"Start a gentle {mode} conversation on the topic: '{topic}'. Ask one clear question.",
            }
        ]
        data, provider, model = await self.llm.complete_json(system_prompt, messages, temperature=0.6)
        return TutorTurnResult(
            reply=str(data.get("reply") or f"Hi! Let's practice talking about {topic}. How does this topic come up in your daily life?"),
            explanation=data.get("explanation"),
            explanation_tamil=data.get("explanation_tamil"),
            follow_up_question=data.get("follow_up_question"),
            provider=provider,
            model=model,
        )

    async def generate_tutor_reply(
        self,
        topic: str,
        learner_level: str,
        explanation_language: str,
        history: List[Dict[str, str]],
        user_message: str,
    ) -> TutorTurnResult:
        lang_instruction = (
            "Include clear Tamil explanations in 'explanation_tamil' alongside simple English in 'explanation'."
            if explanation_language == "tamil"
            else "Keep 'explanation' in simple, encouraging English and leave 'explanation_tamil' null unless helpful."
        )
        system_prompt = (
            "You are SpeakFlow's patient, encouraging AI English teacher. "
            "Rules:\n"
            "1. Acknowledge and encourage what the learner communicated first.\n"
            "2. Correct ONLY important grammatical mistakes gently—never nitpick every minor slip.\n"
            "3. Suggest one natural sentence alternative in 'natural_alternative'.\n"
            "4. Ask ONE clear follow-up question in 'follow_up_question' to keep them talking.\n"
            f"5. Adapt complexity to learner level '{learner_level}' on topic '{topic}'.\n"
            f"6. {lang_instruction}\n"
            "Respond strictly in JSON with keys: "
            "reply (string), natural_alternative (string or null), "
            "corrections (array of {original, corrected, reason}), "
            "explanation (string or null), explanation_tamil (string or null), "
            "follow_up_question (string)."
        )
        conversation = [*history[-10:], {"role": "user", "content": user_message}]
        data, provider, model = await self.llm.complete_json(
            system_prompt, conversation, temperature=0.45
        )
        return TutorTurnResult(
            reply=str(data.get("reply") or "Good effort!"),
            natural_alternative=data.get("natural_alternative"),
            corrections=data.get("corrections") if isinstance(data.get("corrections"), list) else [],
            explanation=data.get("explanation"),
            explanation_tamil=data.get("explanation_tamil"),
            follow_up_question=data.get("follow_up_question"),
            provider=provider,
            model=model,
        )

    async def evaluate_speaking_transcript(
        self,
        prompt: str,
        transcript: str,
        duration_seconds: float,
        learner_level: str,
        explanation_language: str,
    ) -> SpeakingFeedbackResult:
        if not transcript.strip():
            raise SpeakFlowError(
                "A speech transcript is required for AI speaking evaluation.",
                status_code=400,
                code="TRANSCRIPT_REQUIRED",
            )

        words = [w for w in transcript.strip().split() if w]
        wpm = round((len(words) / duration_seconds) * 60.0, 1) if duration_seconds > 1.0 else None

        system_prompt = (
            "You are SpeakFlow's Speaking Lab assessor evaluating a learner's spoken English transcript. "
            "IMPORTANT: You are evaluating the text transcript ONLY—do NOT claim acoustic pronunciation scoring. "
            f"Learner level: {learner_level}. Explanation language: {explanation_language}. "
            "Score each criterion from 0 to 100 realistically and encouragingly. "
            "Respond strictly in JSON with keys: "
            "fluency_score (number), grammar_score (number), vocabulary_score (number), "
            "relevance_score (number), corrected_sentence (string), feedback_summary (string), "
            "feedback_tamil (string or null), suggestions (array of {focus, tip})."
        )
        user_msg = (
            f"Speaking prompt: {prompt}\n"
            f"Duration seconds: {duration_seconds:.1f}\n"
            f"Estimated words per minute: {wpm}\n"
            f"Learner transcript: {transcript}"
        )
        data, provider, model = await self.llm.complete_json(
            system_prompt, [{"role": "user", "content": user_msg}], temperature=0.3
        )

        # Pronunciation score remains strictly null unless an acoustic provider is explicitly configured
        acoustic_available = self.settings.is_pronunciation_configured
        return SpeakingFeedbackResult(
            evaluation_mode="acoustic_pronunciation" if acoustic_available else "transcription_based",
            acoustic_provider_available=acoustic_available,
            fluency_score=float(data.get("fluency_score", 72)),
            grammar_score=float(data.get("grammar_score", 72)),
            vocabulary_score=float(data.get("vocabulary_score", 74)),
            relevance_score=float(data.get("relevance_score", 78)),
            pronunciation_score=None,
            wpm=wpm,
            corrected_sentence=str(data.get("corrected_sentence") or transcript),
            feedback_summary=str(
                data.get("feedback_summary")
                or "Transcription-based feedback completed. Review the natural rewrite and keep practicing aloud."
            ),
            feedback_tamil=data.get("feedback_tamil"),
            suggestions=data.get("suggestions") if isinstance(data.get("suggestions"), list) else [],
            provider=provider,
            model=model,
        )

    async def evaluate_writing(
        self,
        prompt: str,
        original_text: str,
        submission_type: str,
        learner_level: str,
        explanation_language: str,
    ) -> WritingFeedbackResult:
        system_prompt = (
            "You are SpeakFlow's Writing Coach. Help beginner and intermediate learners write natural, clear English. "
            "Do NOT only output a corrected answer—explain clearly why each improvement works. "
            f"Learner level: {learner_level}. Submission type: {submission_type}. "
            f"Explanation language preference: {explanation_language}. "
            "Respond strictly in JSON with keys: "
            "corrected_text (string), natural_rewrite (string), "
            "grammar_feedback (array of {issue, correction, explanation}), "
            "vocabulary_suggestions (array of {original, better, reason}), "
            "explanation (string), explanation_tamil (string or null), score (number 0-100)."
        )
        user_msg = f"Prompt: {prompt}\n\nLearner writing:\n{original_text}"
        data, provider, model = await self.llm.complete_json(
            system_prompt, [{"role": "user", "content": user_msg}], temperature=0.3
        )
        return WritingFeedbackResult(
            corrected_text=str(data.get("corrected_text") or original_text),
            natural_rewrite=str(data.get("natural_rewrite") or data.get("corrected_text") or original_text),
            grammar_feedback=(
                data.get("grammar_feedback") if isinstance(data.get("grammar_feedback"), list) else []
            ),
            vocabulary_suggestions=(
                data.get("vocabulary_suggestions")
                if isinstance(data.get("vocabulary_suggestions"), list)
                else []
            ),
            explanation=str(data.get("explanation") or "Review the grammar notes and natural phrasing above."),
            explanation_tamil=data.get("explanation_tamil"),
            score=float(data.get("score", 78)),
            provider=provider,
            model=model,
        )
