"""Loader for Level 1 (Days 1-10) three-part passages, dialogues, and prompts."""

from functools import lru_cache
import json
from pathlib import Path
from typing import Any, Dict, Optional

LEVEL1_DIR = Path(__file__).resolve().parent / "level1_days"


@lru_cache(maxsize=16)
def get_level1_day_content(day_number: int) -> Optional[Dict[str, Any]]:
    if day_number < 1 or day_number > 10:
        return None
    path = LEVEL1_DIR / f"day_{day_number:02d}.json"
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not data.get("reading_passage") or not data.get("conversation_lines"):
            return None
        return data
    except Exception:
        return None
