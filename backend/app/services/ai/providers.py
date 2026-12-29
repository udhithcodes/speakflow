"""HTTP provider adapters for OpenAI / OpenAI-compatible, Gemini, Anthropic, and STT/TTS."""

import json
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import Settings
from app.core.exceptions import ExternalServiceError, ServiceNotConfiguredError


def extract_json_object(raw_text: str) -> Dict[str, Any]:
    """Extract JSON payload cleanly even if wrapped in markdown fences."""
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        brace_start = cleaned.find("{")
        brace_end = cleaned.rfind("}")
        if brace_start != -1 and brace_end > brace_start:
            cleaned = cleaned[brace_start : brace_end + 1]
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


class LLMProviderClient:
    """Unified chat completion client across configured LLM providers."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def provider_name(self) -> str:
        return self.settings.AI_PROVIDER.strip().lower()

    @property
    def model_name(self) -> str:
        if self.settings.AI_MODEL.strip():
            return self.settings.AI_MODEL.strip()
        defaults = {
            "openai": "gpt-4o-mini",
            "openai_compatible": "gpt-4o-mini",
            "gemini": "gemini-2.0-flash",
            "anthropic": "claude-3-5-haiku-latest",
        }
        return defaults.get(self.provider_name, "gpt-4o-mini")

    def ensure_configured(self) -> None:
        if not self.settings.is_ai_configured:
            raise ServiceNotConfiguredError(
                service_name="AI Tutor / Feedback Service",
                env_hint="AI_PROVIDER and AI_API_KEY",
                code="AI_NOT_CONFIGURED",
            )

    async def complete_json(
        self, system_prompt: str, messages: List[Dict[str, str]], temperature: float = 0.4
    ) -> Tuple[Dict[str, Any], str, str]:
        self.ensure_configured()
        provider = self.provider_name
        model = self.model_name

        if provider in {"openai", "openai_compatible"}:
            raw = await self._call_openai_compatible(system_prompt, messages, model, temperature)
        elif provider == "gemini":
            raw = await self._call_gemini(system_prompt, messages, model, temperature)
        elif provider == "anthropic":
            raw = await self._call_anthropic(system_prompt, messages, model, temperature)
        else:
            raise ServiceNotConfiguredError(
                service_name=f"Unsupported AI_PROVIDER '{provider}'",
                env_hint="AI_PROVIDER (openai | gemini | anthropic | openai_compatible)",
                code="AI_PROVIDER_UNSUPPORTED",
            )

        parsed = extract_json_object(raw)
        if not parsed:
            # Wrap plain-text fallback gracefully when provider ignores JSON formatting
            parsed = {"reply": raw.strip()}
        return parsed, provider, model

    async def _call_openai_compatible(
        self, system_prompt: str, messages: List[Dict[str, str]], model: str, temperature: float
    ) -> str:
        base_url = (self.settings.AI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
        payload = {
            "model": model,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system_prompt}, *messages],
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.settings.AI_API_KEY}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
        if resp.status_code >= 400:
            raise ExternalServiceError(
                f"AI provider returned error ({resp.status_code}). Check AI_API_KEY and AI_MODEL."
            )
        data = resp.json()
        return str(data["choices"][0]["message"]["content"])

    async def _call_gemini(
        self, system_prompt: str, messages: List[Dict[str, str]], model: str, temperature: float
    ) -> str:
        base_url = (
            self.settings.AI_BASE_URL or "https://generativelanguage.googleapis.com/v1beta"
        ).rstrip("/")
        contents = [
            {
                "role": "model" if m["role"] == "assistant" else "user",
                "parts": [{"text": m["content"]}],
            }
            for m in messages
        ]
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{base_url}/models/{model}:generateContent",
                params={"key": self.settings.AI_API_KEY},
                json=payload,
            )
        if resp.status_code >= 400:
            raise ExternalServiceError(
                f"Gemini API returned error ({resp.status_code}). Check AI_API_KEY and AI_MODEL."
            )
        data = resp.json()
        return str(data["candidates"][0]["content"]["parts"][0]["text"])

    async def _call_anthropic(
        self, system_prompt: str, messages: List[Dict[str, str]], model: str, temperature: float
    ) -> str:
        base_url = (self.settings.AI_BASE_URL or "https://api.anthropic.com/v1").rstrip("/")
        payload = {
            "model": model,
            "max_tokens": 900,
            "temperature": temperature,
            "system": system_prompt,
            "messages": messages,
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{base_url}/messages",
                headers={
                    "x-api-key": self.settings.AI_API_KEY,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json=payload,
            )
        if resp.status_code >= 400:
            raise ExternalServiceError(
                f"Anthropic API returned error ({resp.status_code}). Check AI_API_KEY and AI_MODEL."
            )
        data = resp.json()
        return str(data["content"][0]["text"])


class SpeechServiceClient:
    """Optional STT, TTS, and acoustic pronunciation service client."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def transcribe_audio(
        self, audio_bytes: bytes, filename: str, mime_type: str
    ) -> Optional[str]:
        if not self.settings.is_stt_configured:
            return None

        provider = (self.settings.STT_PROVIDER or self.settings.AI_PROVIDER).strip().lower()
        api_key = self.settings.STT_API_KEY or self.settings.AI_API_KEY
        if provider in {"openai", "openai_compatible"}:
            base_url = (self.settings.AI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(
                    f"{base_url}/audio/transcriptions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    data={"model": "whisper-1", "language": "en"},
                    files={"file": (filename, audio_bytes, mime_type)},
                )
            if resp.status_code >= 400:
                raise ExternalServiceError(
                    f"Speech-to-text transcription failed ({resp.status_code})."
                )
            return str(resp.json().get("text", "")).strip() or None

        return None

    async def synthesize_speech(self, text: str, speed: float = 1.0) -> Tuple[bytes, str]:
        if not self.settings.is_tts_configured:
            raise ServiceNotConfiguredError(
                service_name="Text-to-Speech Service",
                env_hint="TTS_PROVIDER and TTS_API_KEY (or AI_PROVIDER=openai)",
                code="TTS_NOT_CONFIGURED",
            )
        provider = (self.settings.TTS_PROVIDER or self.settings.AI_PROVIDER).strip().lower()
        api_key = self.settings.TTS_API_KEY or self.settings.AI_API_KEY
        if provider in {"openai", "openai_compatible"}:
            base_url = (self.settings.AI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(
                    f"{base_url}/audio/speech",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": "tts-1",
                        "voice": "alloy",
                        "input": text[:1500],
                        "speed": max(0.7, min(1.3, speed)),
                    },
                )
            if resp.status_code >= 400:
                raise ExternalServiceError(f"Text-to-speech failed ({resp.status_code}).")
            return resp.content, "audio/mpeg"

        raise ServiceNotConfiguredError(
            service_name=f"Unsupported TTS_PROVIDER '{provider}'",
            env_hint="TTS_PROVIDER=openai",
            code="TTS_NOT_CONFIGURED",
        )
