"""Process-local cache for static SpeakFlow curriculum metadata (invalidated on writes/resets)."""

import threading
import time
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session, load_only

from app.core.database import get_engine
from app.models import Course, CourseLevel, Lesson, ReadAloudSentence, Vocabulary

_LOCK = threading.Lock()
_TTL_SECONDS = 300.0
_CACHE: Dict[str, Any] = {
    "engine_id": None,
    "expires_at": 0.0,
    "roadmap": None,
    "day_map": None,
    "distractors": None,
    "sentences_100": None,
}


def invalidate_curriculum_cache() -> None:
    with _LOCK:
        _CACHE["expires_at"] = 0.0
        _CACHE["roadmap"] = None
        _CACHE["day_map"] = None
        _CACHE["distractors"] = None
        _CACHE["sentences_100"] = None


def _ensure_engine_scope_locked() -> None:
    try:
        current_id = id(get_engine())
    except Exception:
        current_id = None
    now = time.monotonic()
    if _CACHE["engine_id"] != current_id or now >= _CACHE["expires_at"]:
        _CACHE["engine_id"] = current_id
        _CACHE["expires_at"] = now + _TTL_SECONDS
        _CACHE["roadmap"] = None
        _CACHE["day_map"] = None
        _CACHE["distractors"] = None
        _CACHE["sentences_100"] = None


def get_roadmap_template(db: Session) -> Optional[Dict[str, Any]]:
    with _LOCK:
        _ensure_engine_scope_locked()
        if _CACHE["roadmap"] is not None:
            return _CACHE["roadmap"]

    course = db.scalar(select(Course).where(Course.is_published.is_(True)).limit(1))
    if course is None:
        return None

    levels = db.scalars(
        select(CourseLevel)
        .where(CourseLevel.course_id == course.id)
        .order_by(CourseLevel.level_number.asc())
    ).all()

    lessons = db.scalars(
        select(Lesson)
        .options(
            load_only(
                Lesson.id,
                Lesson.level_id,
                Lesson.day_number,
                Lesson.title,
                Lesson.objective,
                Lesson.estimated_minutes,
                Lesson.is_assessment_day,
            )
        )
        .where(Lesson.course_id == course.id)
        .order_by(Lesson.day_number.asc())
    ).all()

    lessons_by_level: Dict[Any, List[Dict[str, Any]]] = {}
    for ls in lessons:
        lessons_by_level.setdefault(ls.level_id, []).append(
            {
                "id": ls.id,
                "day_number": ls.day_number,
                "title": ls.title,
                "objective": ls.objective,
                "estimated_minutes": ls.estimated_minutes,
                "is_assessment_day": ls.is_assessment_day,
            }
        )

    template = {
        "id": course.id,
        "slug": course.slug,
        "title": course.title,
        "tagline": course.tagline,
        "description": course.description,
        "total_days": course.total_days,
        "levels": [
            {
                "id": lvl.id,
                "level_number": lvl.level_number,
                "title": lvl.title,
                "description": lvl.description,
                "day_start": lvl.day_start,
                "day_end": lvl.day_end,
                "lessons": lessons_by_level.get(lvl.id, []),
            }
            for lvl in levels
        ],
    }

    with _LOCK:
        _ensure_engine_scope_locked()
        _CACHE["roadmap"] = template
    return template


def get_day_lookup_map(db: Session) -> Dict[int, Dict[str, Any]]:
    with _LOCK:
        _ensure_engine_scope_locked()
        if _CACHE["day_map"] is not None:
            return _CACHE["day_map"]

    course = db.scalar(select(Course).where(Course.is_published.is_(True)).limit(1))
    if course is None:
        return {}

    levels = {
        lvl.id: lvl
        for lvl in db.scalars(
            select(CourseLevel).where(CourseLevel.course_id == course.id)
        ).all()
    }
    lessons = db.scalars(
        select(Lesson)
        .options(load_only(Lesson.id, Lesson.level_id, Lesson.day_number, Lesson.title))
        .where(Lesson.course_id == course.id)
    ).all()
    vocab_pairs = db.execute(select(Vocabulary.lesson_id, Vocabulary.id)).all()
    vocab_by_lesson: Dict[Any, List[Any]] = {}
    for lid, vid in vocab_pairs:
        if lid:
            vocab_by_lesson.setdefault(lid, []).append(vid)

    day_map: Dict[int, Dict[str, Any]] = {}
    for ls in lessons:
        lvl = levels.get(ls.level_id)
        day_map[ls.day_number] = {
            "lesson_id": ls.id,
            "title": ls.title,
            "level_number": lvl.level_number if lvl else 1,
            "level_title": lvl.title if lvl else "English Foundations",
            "vocab_ids": vocab_by_lesson.get(ls.id, []),
        }

    with _LOCK:
        _ensure_engine_scope_locked()
        _CACHE["day_map"] = day_map
    return day_map


def get_translation_distractors(db: Session, course_id: Any) -> List[str]:
    with _LOCK:
        _ensure_engine_scope_locked()
        if _CACHE["distractors"] is not None:
            return _CACHE["distractors"]

    rows = db.scalars(
        select(Lesson)
        .options(load_only(Lesson.useful_sentences))
        .where(Lesson.course_id == course_id)
        .limit(20)
    ).all()
    seen = set()
    pool: List[str] = []
    for row in rows:
        for s in row.useful_sentences or []:
            if isinstance(s, dict) and s.get("ta"):
                txt = str(s["ta"]).strip()
                if txt and txt not in seen:
                    seen.add(txt)
                    pool.append(txt)

    with _LOCK:
        _ensure_engine_scope_locked()
        _CACHE["distractors"] = pool
    return pool


def get_read_aloud_template(db: Session) -> List[Dict[str, Any]]:
    with _LOCK:
        _ensure_engine_scope_locked()
        if _CACHE["sentences_100"] is not None:
            return _CACHE["sentences_100"]

    rows = db.scalars(
        select(ReadAloudSentence).order_by(ReadAloudSentence.sentence_number.asc())
    ).all()
    data = [
        {
            "id": r.id,
            "sentence_number": r.sentence_number,
            "week_number": r.week_number,
            "lesson_day": r.lesson_day,
            "category": r.category,
            "english_text": r.english_text,
            "tamil_meaning": r.tamil_meaning,
            "pronunciation_tip": r.pronunciation_tip,
            "difficulty_level": r.difficulty_level,
        }
        for r in rows
    ]

    with _LOCK:
        _ensure_engine_scope_locked()
        _CACHE["sentences_100"] = data
    return data
