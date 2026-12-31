"""Private object storage service for voice recordings and room voice messages."""

import os
import uuid
from pathlib import Path
from typing import Optional, Tuple

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings, get_settings
from app.core.exceptions import ExternalServiceError, NotFoundError, SpeakFlowError


ALLOWED_AUDIO_MIME_TYPES = {
    "audio/webm",
    "audio/webm;codecs=opus",
    "audio/ogg",
    "audio/ogg;codecs=opus",
    "audio/mp4",
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
}

MAX_AUDIO_BYTES = 15 * 1024 * 1024  # 15 MB

ALLOWED_IMAGE_MIME_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB


def _ext_from_mime(mime_type: str) -> str:
    base = mime_type.split(";")[0].strip().lower()
    return {
        "audio/webm": ".webm",
        "audio/ogg": ".ogg",
        "audio/mp4": ".m4a",
        "audio/mpeg": ".mp3",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
    }.get(base, ".webm")


class PrivateAudioStorage:
    """Stores voice audio strictly outside public static directories or in private S3 buckets."""

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    def validate_audio(self, content: bytes, mime_type: str) -> str:
        normalized_mime = mime_type.split(";")[0].strip().lower()
        if normalized_mime not in {m.split(";")[0] for m in ALLOWED_AUDIO_MIME_TYPES}:
            raise SpeakFlowError(
                f"Unsupported audio format '{mime_type}'. Allowed formats: webm, ogg, mp4, mp3, wav.",
                status_code=415,
                code="UNSUPPORTED_AUDIO_FORMAT",
            )
        if len(content) == 0:
            raise SpeakFlowError("Recorded audio file is empty.", status_code=400, code="EMPTY_AUDIO")
        if len(content) > MAX_AUDIO_BYTES:
            raise SpeakFlowError(
                "Audio recording exceeds the 15 MB limit.",
                status_code=413,
                code="AUDIO_TOO_LARGE",
            )
        return normalized_mime

    def save_audio(
        self, user_id: uuid.UUID, category: str, content: bytes, mime_type: str
    ) -> Tuple[str, str, int]:
        normalized_mime = self.validate_audio(content, mime_type)
        ext = _ext_from_mime(normalized_mime)
        object_key = f"{category}/{user_id}/{uuid.uuid4()}{ext}"

        if self.settings.STORAGE_BACKEND.lower() == "s3":
            self._s3_client().put_object(
                Bucket=self.settings.S3_BUCKET,
                Key=object_key,
                Body=content,
                ContentType=normalized_mime,
                ACL="private",
            )
        else:
            target = self._resolve_local_path(object_key)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)

        return object_key, normalized_mime, len(content)

    def validate_image(self, content: bytes, mime_type: str, filename: str = "") -> Tuple[str, str]:
        base = (mime_type or "").split(";")[0].strip().lower()
        if base not in ALLOWED_IMAGE_MIME_TYPES:
            ext_lower = Path(filename).suffix.lower()
            fallback_map = {
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".png": "image/png",
                ".webp": "image/webp",
            }
            base = fallback_map.get(ext_lower, "")
        if base not in ALLOWED_IMAGE_MIME_TYPES:
            raise SpeakFlowError(
                "Unsupported image format. Please upload JPG, JPEG, PNG, or WEBP photos.",
                status_code=415,
                code="UNSUPPORTED_IMAGE_FORMAT",
            )
        if len(content) == 0:
            raise SpeakFlowError("Uploaded image file is empty.", status_code=400, code="EMPTY_IMAGE")
        if len(content) > MAX_IMAGE_BYTES:
            raise SpeakFlowError(
                "Image exceeds the 10 MB size limit.",
                status_code=413,
                code="IMAGE_TOO_LARGE",
            )
        canonical_mime = "image/jpeg" if base == "image/jpg" else base
        return canonical_mime, ALLOWED_IMAGE_MIME_TYPES[base]

    def save_image(
        self, user_id: uuid.UUID, category: str, content: bytes, mime_type: str, filename: str = ""
    ) -> Tuple[str, str, int]:
        normalized_mime, ext = self.validate_image(content, mime_type, filename)
        object_key = f"{category}/{user_id}/{uuid.uuid4()}{ext}"

        if self.settings.STORAGE_BACKEND.lower() == "s3":
            self._s3_client().put_object(
                Bucket=self.settings.S3_BUCKET,
                Key=object_key,
                Body=content,
                ContentType=normalized_mime,
                ACL="private",
            )
        else:
            target = self._resolve_local_path(object_key)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)

        return object_key, normalized_mime, len(content)

    def read_audio(self, object_key: str) -> bytes:
        if self.settings.STORAGE_BACKEND.lower() == "s3":
            try:
                obj = self._s3_client().get_object(Bucket=self.settings.S3_BUCKET, Key=object_key)
                return obj["Body"].read()
            except (BotoCoreError, ClientError) as exc:
                raise NotFoundError("Voice recording not found in private storage.") from exc

        path = self._resolve_local_path(object_key)
        if not path.is_file():
            raise NotFoundError("Voice recording file not found.")
        return path.read_bytes()

    def delete_audio(self, object_key: str) -> None:
        if self.settings.STORAGE_BACKEND.lower() == "s3":
            try:
                self._s3_client().delete_object(Bucket=self.settings.S3_BUCKET, Key=object_key)
            except (BotoCoreError, ClientError):
                pass
            return

        path = self._resolve_local_path(object_key)
        if path.is_file():
            path.unlink()

    def _resolve_local_path(self, object_key: str) -> Path:
        base_dir = "/tmp/speakflow_recordings" if os.environ.get("VERCEL") else self.settings.LOCAL_STORAGE_DIR
        root = Path(base_dir).resolve()
        candidate = (root / object_key).resolve()
        if not str(candidate).startswith(str(root)):
            raise SpeakFlowError("Invalid storage path.", status_code=400, code="INVALID_STORAGE_KEY")
        return candidate

    def _s3_client(self):
        if not self.settings.S3_BUCKET:
            raise ExternalServiceError("S3_BUCKET is not configured for S3 storage backend.")
        return boto3.client(
            "s3",
            region_name=self.settings.S3_REGION or None,
            endpoint_url=self.settings.S3_ENDPOINT_URL or None,
            aws_access_key_id=self.settings.S3_ACCESS_KEY_ID or None,
            aws_secret_access_key=self.settings.S3_SECRET_ACCESS_KEY or None,
        )
