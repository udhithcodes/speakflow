"""High-quality Tamil text-to-speech service with in-memory caching.

Uses backend-only credentials or neural speech synthesis (`ta-IN-PallaviNeural`
with automatic fallback) so learners hear clear, natural Indian Tamil across
desktop, Android, tablet, and iPhone Safari browsers without relying on patchy
local OS speech voices.
"""

from __future__ import annotations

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

SPEED_TO_EDGE_RATE: dict[SpeedPreset, str] = {
    "slow": "-20%",
    "normal": "-5%",
    "fast": "+8%",
}

SPEED_TO_GOOGLE_RATE: dict[SpeedPreset, float] = {
    "slow": 0.82,
    "normal": 0.95,
    "fast": 1.08,
}

DEFAULT_TAMIL_VOICES = ("ta-IN-PallaviNeural", "ta-IN-ValluvarNeural")
MAX_TTS_CHARS = 600
MAX_CACHE_ITEMS = 256

_audio_cache: OrderedDict[tuple[str, str, str], bytes] = OrderedDict()


def _ssl_context() -> ssl.SSLContext:
    return ssl.create_default_context(cafile=certifi.where())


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
) -> bytes:
    url = f"https://texttospeech.googleapis.com/v1/text:synthesize?key={api_key}"
    payload = {
        "input": {"text": clean_text},
        "voice": {
            "languageCode": "ta-IN",
            "name": "ta-IN-Wavenet-A",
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
        return base64.b64decode(encoded)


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
        connect_timeout=10,
        receive_timeout=25,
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


async def synthesize_tamil_audio(
    raw_text: str,
    speed: SpeedPreset = "normal",
) -> tuple[bytes, str]:
    """Generate MP3 audio bytes and voice label for a Tamil meaning or example."""
    clean_text = normalize_tts_text(raw_text)
    if not clean_text:
        raise SpeakFlowError(
            "Please add Tamil text before playing audio.",
            status_code=400,
            code="EMPTY_TTS_TEXT",
        )
    if len(clean_text) > MAX_TTS_CHARS:
        clean_text = clean_text[:MAX_TTS_CHARS].rsplit(" ", 1)[0] or clean_text[:MAX_TTS_CHARS]

    settings = get_settings()
    preferred_voice = (getattr(settings, "TAMIL_TTS_VOICE", "") or "").strip() or DEFAULT_TAMIL_VOICES[0]
    edge_rate = SPEED_TO_EDGE_RATE.get(speed, "-5%")

    cache_key = (preferred_voice, speed, clean_text)
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached, preferred_voice

    google_key = (getattr(settings, "GOOGLE_TTS_API_KEY", "") or "").strip()
    if google_key:
        try:
            audio = await _synthesize_via_google_tts(clean_text, speed, google_key)
            _cache_set(cache_key, audio)
            return audio, "ta-IN-Wavenet-A"
        except Exception as exc:
            logger.warning("Google Tamil TTS failed, falling back to Edge neural voice: %s", exc)

    voices_to_try = [preferred_voice] + [v for v in DEFAULT_TAMIL_VOICES if v != preferred_voice]
    last_error: Optional[Exception] = None
    for voice_name in voices_to_try:
        try:
            audio = await _synthesize_via_edge_tts(clean_text, voice_name, edge_rate)
            _cache_set(cache_key, audio)
            return audio, voice_name
        except Exception as exc:
            last_error = exc
            logger.warning("Tamil TTS synthesis failed for %s: %s", voice_name, exc)

    raise SpeakFlowError(
        "Cloud Tamil voice is temporarily unreachable.",
        status_code=503,
        code="TAMIL_TTS_UNAVAILABLE",
        details={"reason": str(last_error) if last_error else "unknown"},
    )
