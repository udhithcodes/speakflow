"""High-quality Tamil text-to-speech service with in-memory caching.

Uses backend-only credentials or neural speech synthesis (`ta-IN-PallaviNeural`
with automatic fallback) so learners hear clear, natural Indian Tamil across
desktop, Android, tablet, and iPhone Safari browsers without relying on patchy
local OS speech voices.
"""

from __future__ import annotations

import asyncio
import base64
from collections import OrderedDict
import logging
import ssl
from typing import Literal, Optional

import aiohttp
import certifi
import edge_tts
import httpx

from app.core.config import get_settings
from app.core.exceptions import SpeakFlowError

logger = logging.getLogger("speakflow.tamil_tts")

SpeedPreset = Literal["slow", "normal", "fast"]
SpeechLanguage = Literal["en", "ta"]

SPEED_TO_EDGE_RATE: dict[SpeedPreset, str] = {
    "slow": "-20%",
    "normal": "-6%",
    "fast": "+8%",
}

SPEED_TO_GOOGLE_RATE: dict[SpeedPreset, float] = {
    "slow": 0.82,
    "normal": 0.94,
    "fast": 1.08,
}

DEFAULT_TAMIL_VOICES = ("ta-IN-PallaviNeural", "ta-IN-ValluvarNeural")
DEFAULT_ENGLISH_VOICES = ("en-US-AriaNeural", "en-US-JennyNeural")
MAX_TTS_CHARS = 800
MAX_CACHE_ITEMS = 256

_audio_cache: OrderedDict[tuple[str, str, str], bytes] = OrderedDict()
_SSL_CONTEXT: Optional[ssl.SSLContext] = None
_inflight_synthesis: dict[tuple[int, str, str, str], asyncio.Task[tuple[bytes, str]]] = {}


def _ssl_context() -> ssl.SSLContext:
    global _SSL_CONTEXT
    if _SSL_CONTEXT is None:
        _SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
    return _SSL_CONTEXT


def normalize_tts_text(raw_text: str) -> str:
    return " ".join(raw_text.strip().split())


def clear_tamil_tts_cache() -> None:
    _audio_cache.clear()


def _cache_get(key: tuple[str, str, str]) -> Optional[bytes]:
    cached = _audio_cache.get(key)
    if cached is not None:
        _audio_cache.move_to_end(key)
    return cached


def _cache_set(key: tuple[str, str, str], audio_bytes: bytes) -> None:
    if key in _audio_cache:
        _audio_cache.move_to_end(key)
    _audio_cache[key] = audio_bytes
    while len(_audio_cache) > MAX_CACHE_ITEMS:
        _audio_cache.popitem(last=False)


async def _synthesize_via_google_tts(
    clean_text: str,
    speed: SpeedPreset,
    api_key: str,
    language: SpeechLanguage = "ta",
) -> tuple[bytes, str]:
    url = f"https://texttospeech.googleapis.com/v1/text:synthesize?key={api_key}"
    if language == "en":
        lang_code = "en-US"
        voice_name = "en-US-Neural2-F"
    else:
        lang_code = "ta-IN"
        voice_name = "ta-IN-Wavenet-A"
    payload = {
        "input": {"text": clean_text},
        "voice": {
            "languageCode": lang_code,
            "name": voice_name,
        },
        "audioConfig": {
            "audioEncoding": "MP3",
            "speakingRate": SPEED_TO_GOOGLE_RATE[speed],
        },
    }
    async with httpx.AsyncClient(timeout=15.0, verify=_ssl_context()) as client:
        response = await client.post(url, json=payload)
        response.raise_for_status()
        encoded = response.json().get("audioContent")
        if not encoded:
            raise RuntimeError("Google TTS returned empty audioContent.")
        return base64.b64decode(encoded), voice_name


async def _synthesize_via_edge_tts(
    clean_text: str,
    voice: str,
    rate: str,
) -> bytes:
    connector = aiohttp.TCPConnector(ssl=_ssl_context())
    communicator = edge_tts.Communicate(
        clean_text,
        voice=voice,
        rate=rate,
        connector=connector,
        connect_timeout=5,
        receive_timeout=15,
        max_retries=1,
    )
    chunks: list[bytes] = []
    async for chunk in communicator.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            chunks.append(chunk["data"])
    audio_bytes = b"".join(chunks)
    if not audio_bytes:
        raise RuntimeError(f"Edge TTS returned zero audio bytes for voice {voice}.")
    return audio_bytes


async def _run_tts_pipeline(
    clean_text: str,
    language: SpeechLanguage,
    speed: SpeedPreset,
    preferred_voice: str,
    default_voices: tuple[str, ...],
    edge_rate: str,
    cache_key: tuple[str, str, str],
) -> tuple[bytes, str]:
    settings = get_settings()
    google_key = (getattr(settings, "GOOGLE_TTS_API_KEY", "") or "").strip()
    if google_key:
        try:
            audio, g_voice = await _synthesize_via_google_tts(clean_text, speed, google_key, language)
            _cache_set(cache_key, audio)
            return audio, g_voice
        except Exception as exc:
            logger.warning("Google TTS failed (%s), falling back to Edge neural voice: %s", language, exc)

    voices_to_try = [preferred_voice] + [v for v in default_voices if v != preferred_voice]
    last_error: Optional[Exception] = None
    for voice_name in voices_to_try:
        try:
            audio = await _synthesize_via_edge_tts(clean_text, voice_name, edge_rate)
            _cache_set(cache_key, audio)
            return audio, voice_name
        except Exception as exc:
            last_error = exc
            logger.warning("TTS synthesis failed for %s: %s", voice_name, exc)

    raise SpeakFlowError(
        "Cloud speech voice is temporarily unreachable.",
        status_code=503,
        code="TTS_UNAVAILABLE",
        details={"reason": str(last_error) if last_error else "unknown", "language": language},
    )


async def synthesize_speech_audio(
    raw_text: str,
    language: SpeechLanguage = "ta",
    speed: SpeedPreset = "normal",
) -> tuple[bytes, str]:
    """Generate MP3 audio bytes and voice label for English or Tamil vocabulary text."""
    clean_text = normalize_tts_text(raw_text)
    if not clean_text:
        raise SpeakFlowError(
            "Please add text before playing audio.",
            status_code=400,
            code="EMPTY_TTS_TEXT",
        )
    if len(clean_text) > MAX_TTS_CHARS:
        clean_text = clean_text[:MAX_TTS_CHARS].rsplit(" ", 1)[0] or clean_text[:MAX_TTS_CHARS]

    settings = get_settings()
    if language == "en":
        default_voices = DEFAULT_ENGLISH_VOICES
        preferred_voice = default_voices[0]
    else:
        default_voices = DEFAULT_TAMIL_VOICES
        preferred_voice = (getattr(settings, "TAMIL_TTS_VOICE", "") or "").strip() or default_voices[0]

    edge_rate = SPEED_TO_EDGE_RATE.get(speed, "-6%")
    cache_key = (f"{language}:{preferred_voice}", speed, clean_text)
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached, preferred_voice

    loop = asyncio.get_running_loop()
    inflight_key = (id(loop), cache_key[0], cache_key[1], cache_key[2])
    task = _inflight_synthesis.get(inflight_key)
    if task is None or task.done():
        task = asyncio.create_task(
            _run_tts_pipeline(
                clean_text=clean_text,
                language=language,
                speed=speed,
                preferred_voice=preferred_voice,
                default_voices=default_voices,
                edge_rate=edge_rate,
                cache_key=cache_key,
            )
        )
        _inflight_synthesis[inflight_key] = task

    try:
        return await asyncio.shield(task)
    finally:
        if task.done() and _inflight_synthesis.get(inflight_key) is task:
            _inflight_synthesis.pop(inflight_key, None)


async def synthesize_tamil_audio(
    raw_text: str,
    speed: SpeedPreset = "normal",
) -> tuple[bytes, str]:
    """Generate MP3 audio bytes and voice label for Tamil text."""
    return await synthesize_speech_audio(raw_text, language="ta", speed=speed)
