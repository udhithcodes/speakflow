"""Shared service for building and grading English->Tamil MCQ questions with confidence tracking."""

import hashlib
from typing import Dict, List

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Lesson, ReadAloudSentence
from app.services.curriculum_cache import get_translation_distractors


def _deterministic_shuffle(seed_key: str, items: List[str]) -> List[str]:
    return sorted(
        items,
        key=lambda val: hashlib.sha256(f"{seed_key}:{val}".encode("utf-8")).hexdigest(),
    )


def build_lesson_translation_quiz(
    db: Session, lesson: Lesson, max_questions: int = 4
) -> List[Dict]:
    """Generate 4-option English->Tamil MCQs for a lesson from curriculum sentences."""
    sentences = [
        s for s in (lesson.useful_sentences or []) if isinstance(s, dict) and s.get("en") and s.get("ta")
    ]
    if not sentences:
        return []

    unique_distractors = get_translation_distractors(db, lesson.course_id)

    questions: List[Dict] = []
    for idx, sent in enumerate(sentences[:max_questions], start=1):
        en_text = str(sent["en"]).strip()
        ta_correct = str(sent["ta"]).strip()
        candidates = [d for d in unique_distractors if d != ta_correct]
        rotated = _deterministic_shuffle(f"lesson-{lesson.day_number}-{idx}", candidates)[:3]
        options = _deterministic_shuffle(f"opt-{lesson.day_number}-{idx}", [ta_correct, *rotated])
        questions.append(
            {
                "id": f"tr-day-{lesson.day_number}-{idx}",
                "english_sentence": en_text,
                "context": sent.get("context"),
                "options": options,
                "correct_tamil": ta_correct,
            }
        )
    return questions


def build_weekly_sentence_translation_quiz(
    db: Session, week_number: int, max_questions: int = 5
) -> List[Dict]:
    """Generate English->Tamil MCQs for a weekly proctor test from that week's read-aloud sentences."""
    week_rows = db.scalars(
        select(ReadAloudSentence)
        .where(ReadAloudSentence.week_number == week_number)
        .order_by(ReadAloudSentence.sentence_number.asc())
    ).all()
    if not week_rows:
        return []

    other_rows = db.scalars(
        select(ReadAloudSentence)
        .where(ReadAloudSentence.week_number != week_number)
        .order_by(ReadAloudSentence.sentence_number.asc())
        .limit(40)
    ).all()
    distractor_pool = [r.tamil_meaning.strip() for r in other_rows if r.tamil_meaning]
    if len(distractor_pool) < 3:
        distractor_pool.extend(
            r.tamil_meaning.strip() for r in week_rows if r.tamil_meaning
        )

    questions: List[Dict] = []
    for idx, row in enumerate(week_rows[:max_questions], start=1):
        ta_correct = row.tamil_meaning.strip()
        candidates = [d for d in dict.fromkeys(distractor_pool) if d != ta_correct]
        distractors = _deterministic_shuffle(f"week-{week_number}-{row.sentence_number}", candidates)[:3]
        options = _deterministic_shuffle(
            f"week-opt-{week_number}-{row.sentence_number}", [ta_correct, *distractors]
        )
        questions.append(
            {
                "id": f"tr-week-{week_number}-{row.sentence_number}",
                "english_sentence": row.english_text.strip(),
                "context": f"Sentence #{row.sentence_number} • {row.category}",
                "options": options,
                "correct_tamil": ta_correct,
            }
        )
    return questions


def grade_translation_answers(questions: List[Dict], submitted_answers: List[Dict]) -> Dict:
    """Check submitted Tamil choices against reference answers while tracking per-question confidence."""
    q_by_id = {q["id"]: q for q in questions}
    results = []
    correct_count = 0
    confidence_values: List[int] = []

    for item in submitted_answers:
        qid = str(item.get("question_id", ""))
        selected = str(item.get("selected_tamil") or item.get("selected_answer") or "").strip()
        raw_conf = item.get("confidence")
        conf: int | None = None
        if raw_conf is not None:
            try:
                parsed = int(raw_conf)
                if 1 <= parsed <= 5:
                    conf = parsed
                    confidence_values.append(parsed)
            except (TypeError, ValueError):
                conf = None

        q = q_by_id.get(qid)
        if not q:
            continue
        is_ok = selected == q["correct_tamil"]
        if is_ok:
            correct_count += 1
        results.append(
            {
                "question_id": qid,
                "english_sentence": q["english_sentence"],
                "selected_tamil": selected,
                "correct_tamil": q["correct_tamil"],
                "is_correct": is_ok,
                "confidence": conf,
            }
        )

    total = len(questions)
    score = round((correct_count / total) * 100.0, 1) if total else 100.0
    avg_conf = (
        round(sum(confidence_values) / len(confidence_values), 2)
        if confidence_values
        else None
    )
    return {
        "score": score,
        "correct_count": correct_count,
        "total_questions": total,
        "average_confidence": avg_conf,
        "results": results,
    }
