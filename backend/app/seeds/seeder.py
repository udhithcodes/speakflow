"""Idempotent database seeder for SpeakFlow's 60-day curriculum, Level 1 3-part lessons, and exercises."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_session_factory
from app.models import (
    Achievement,
    AssessmentQuestion,
    Course,
    CourseLevel,
    Lesson,
    LessonActivity,
    LessonTranslation,
    ListeningExercise,
    ProctorWeeklySession,
    ReadAloudSentence,
    Vocabulary,
)
from app.seeds.curriculum_data_1_3 import LESSONS_1_TO_30, LEVELS_1_TO_3
from app.seeds.curriculum_data_4_6 import LESSONS_31_TO_60, LEVELS_4_TO_6
from app.seeds.daily_words_data import DAILY_EXTRA_WORDS, RESERVE_DAILY_WORDS
from app.seeds.extras_data import ACHIEVEMENTS, INITIAL_ASSESSMENT_QUESTIONS, LISTENING_EXERCISES
from app.seeds.level1_loader import get_level1_day_content
from app.seeds.sentences_100_data import SENTENCES_100


COURSE_SLUG = "speakflow-60-days"


def seed_database(db: Session) -> dict:
    """Seed SpeakFlow course, 6 levels, 60 days, vocabulary words, 100 sentences, exercises, and achievements."""
    existing_course = db.scalar(select(Course).where(Course.slug == COURSE_SLUG))
    if existing_course is None:
        course = Course(
            slug=COURSE_SLUG,
            title="SpeakFlow – 60 Days to Confident English",
            tagline="60 Days to Confident English",
            description=(
                "A structured, speaking-first 60-day journey taking beginner and intermediate learners "
                "from everyday introductions to confident real-world and workplace communication."
            ),
            total_days=60,
            is_published=True,
        )
        db.add(course)
        db.flush()
    else:
        course = existing_course

    levels_by_number: dict[int, CourseLevel] = {}
    for lvl_data in LEVELS_1_TO_3 + LEVELS_4_TO_6:
        lvl = db.scalar(
            select(CourseLevel).where(
                CourseLevel.course_id == course.id,
                CourseLevel.level_number == lvl_data["level_number"],
            )
        )
        if lvl is None:
            lvl = CourseLevel(course_id=course.id, **lvl_data)
            db.add(lvl)
            db.flush()
        levels_by_number[lvl.level_number] = lvl

    all_lessons = LESSONS_1_TO_30 + LESSONS_31_TO_60
    created_lessons = 0

    existing_lessons_by_day = {
        ls.day_number: ls
        for ls in db.scalars(select(Lesson).where(Lesson.course_id == course.id)).all()
    }
    existing_vocab_rows_by_key: dict[tuple, Vocabulary] = {}
    existing_vocab_by_lesson: dict = {}
    for vocab_row in db.scalars(select(Vocabulary)).all():
        if vocab_row.lesson_id:
            w_norm = vocab_row.word.strip().lower()
            existing_vocab_rows_by_key[(vocab_row.lesson_id, w_norm)] = vocab_row
            existing_vocab_by_lesson.setdefault(vocab_row.lesson_id, set()).add(w_norm)

    new_vocab_batch: list[Vocabulary] = []

    def _build_day_candidates(day_number: int, lesson_item: dict) -> list[dict]:
        fallback = (
            list(lesson_item["vocabulary"])
            + list(DAILY_EXTRA_WORDS.get(day_number, []))
            + RESERVE_DAILY_WORDS
        )
        return [
            {
                "word": v["word"],
                "phonetic": v.get("phonetic"),
                "pos": v.get("pos", "phrase"),
                "en": v["en"],
                "ta": v["ta"],
                "example_sentence": v.get("example_sentence") or v.get("example", ""),
                "example_tamil": v.get("example_tamil"),
            }
            for v in fallback
        ]

    for item in all_lessons:
        day_num = item["day_number"]
        l1_content = get_level1_day_content(day_num)
        existing_lesson = existing_lessons_by_day.get(day_num)
        difficulty = (
            "beginner"
            if item["level_number"] <= 2
            else ("intermediate" if item["level_number"] <= 4 else "advanced")
        )
        combined_vocab = _build_day_candidates(day_num, item)

        if existing_lesson is not None:
            if l1_content is not None:
                existing_lesson.title = l1_content["title"]
                existing_lesson.objective = l1_content["objective"]
                existing_lesson.speaking_prompt = l1_content["speaking_prompt"]
                existing_lesson.is_assessment_day = bool(l1_content.get("is_assessment_day", False))
                existing_lesson.structured_content = l1_content
            existing_words = existing_vocab_by_lesson.setdefault(existing_lesson.id, set())
            for v in combined_vocab:
                w_key = v["word"].strip().lower()
                if not w_key:
                    continue
                existing_obj = existing_vocab_rows_by_key.get((existing_lesson.id, w_key))
                if existing_obj is not None:
                    existing_obj.phonetic = v.get("phonetic")
                    existing_obj.part_of_speech = v.get("pos", "phrase")
                    existing_obj.meaning_english = v["en"]
                    existing_obj.meaning_tamil = v["ta"]
                    existing_obj.example_sentence = v["example_sentence"]
                    if v.get("example_tamil") is not None:
                        existing_obj.example_tamil = v["example_tamil"]
                    existing_obj.difficulty_level = difficulty
                    continue
                if len(existing_words) >= 15:
                    break
                if w_key in existing_words:
                    continue
                existing_words.add(w_key)
                new_vocab_batch.append(
                    Vocabulary(
                        lesson_id=existing_lesson.id,
                        word=v["word"],
                        phonetic=v.get("phonetic"),
                        part_of_speech=v.get("pos", "phrase"),
                        meaning_english=v["en"],
                        meaning_tamil=v["ta"],
                        example_sentence=v["example_sentence"],
                        example_tamil=v.get("example_tamil"),
                        difficulty_level=difficulty,
                    )
                )
            continue

        level = levels_by_number[item["level_number"]]
        lesson = Lesson(
            course_id=course.id,
            level_id=level.id,
            day_number=day_num,
            title=l1_content["title"] if l1_content else item["title"],
            objective=l1_content["objective"] if l1_content else item["objective"],
            concept_explanation=item["concept_explanation"],
            grammar_tip=item["grammar_tip"],
            grammar_examples=item["grammar_examples"],
            useful_sentences=item["useful_sentences"],
            speaking_prompt=l1_content["speaking_prompt"] if l1_content else item["speaking_prompt"],
            daily_challenge_prompt=item["daily_challenge_prompt"],
            listening_script=item["listening_script"],
            writing_prompt=item["writing_prompt"],
            estimated_minutes=item["estimated_minutes"],
            is_assessment_day=(
                bool(l1_content.get("is_assessment_day", False))
                if l1_content
                else item["is_assessment_day"]
            ),
            structured_content=l1_content,
        )
        db.add(lesson)
        db.flush()
        created_lessons += 1

        translation = LessonTranslation(
            lesson_id=lesson.id,
            language_code="tamil",
            objective=item["objective_ta"],
            concept_explanation=item["concept_ta"],
            grammar_tip=item["grammar_ta"],
            useful_sentences_notes=[
                {"en": s["en"], "ta": s["ta"]} for s in item["useful_sentences"]
            ],
            speaking_prompt_note=item["speaking_note_ta"],
            daily_challenge_note=item["challenge_note_ta"],
        )
        db.add(translation)

        seen_words = set()
        for v in combined_vocab:
            if len(seen_words) >= 15:
                break
            w_key = v["word"].strip().lower()
            if not w_key or w_key in seen_words:
                continue
            seen_words.add(w_key)
            new_vocab_batch.append(
                Vocabulary(
                    lesson_id=lesson.id,
                    word=v["word"],
                    phonetic=v.get("phonetic"),
                    part_of_speech=v.get("pos", "phrase"),
                    meaning_english=v["en"],
                    meaning_tamil=v["ta"],
                    example_sentence=v["example_sentence"],
                    example_tamil=v.get("example_tamil"),
                    difficulty_level=difficulty,
                )
            )

        activities = [
            LessonActivity(
                lesson_id=lesson.id,
                activity_type="sentence_formation",
                order_index=1,
                title="Sentence Formation Practice",
                instructions=item["sentence_formation"]["prompt"],
                instructions_tamil=item["sentence_formation"]["prompt_ta"],
                payload=item["sentence_formation"],
            ),
            LessonActivity(
                lesson_id=lesson.id,
                activity_type="listening",
                order_index=2,
                title=item["listening_script"]["title"],
                instructions=item["listening_script"]["situation"],
                instructions_tamil="உரையாடலைக் கேட்டுப் புரிந்து கொண்டு பதிலளிக்கவும்.",
                payload=item["listening_script"],
            ),
            LessonActivity(
                lesson_id=lesson.id,
                activity_type="speaking",
                order_index=3,
                title="Daily Speaking Challenge",
                instructions=item["daily_challenge_prompt"],
                instructions_tamil=item["challenge_note_ta"],
                payload={"prompt": item["daily_challenge_prompt"]},
            ),
            LessonActivity(
                lesson_id=lesson.id,
                activity_type="writing",
                order_index=4,
                title="Practical Writing Check",
                instructions=item["writing_prompt"],
                instructions_tamil="கற்ற வாக்கியங்களைப் பயன்படுத்தி சுருக்கமாக எழுதுங்கள்.",
                payload={"prompt": item["writing_prompt"]},
            ),
        ]
        db.add_all(activities)

        for idx, q in enumerate(item["quiz"], start=1):
            db.add(
                AssessmentQuestion(
                    assessment_type="lesson",
                    lesson_id=lesson.id,
                    skill_category="communication",
                    prompt=q["question"],
                    options=q["options"],
                    correct_answer=q["answer"],
                    explanation=q["explanation"],
                    order_index=idx,
                )
            )

    if new_vocab_batch:
        db.add_all(new_vocab_batch)

    existing_initial_orders = set(
        db.scalars(
            select(AssessmentQuestion.order_index).where(
                AssessmentQuestion.assessment_type == "initial"
            )
        ).all()
    )
    for q in INITIAL_ASSESSMENT_QUESTIONS:
        if q["order_index"] not in existing_initial_orders:
            db.add(AssessmentQuestion(assessment_type="initial", **q))

    if db.query(ListeningExercise).count() == 0:
        for ex in LISTENING_EXERCISES:
            db.add(ListeningExercise(**ex))

    existing_ach_codes = set(db.scalars(select(Achievement.code)).all())
    for ach in ACHIEVEMENTS:
        if ach["code"] not in existing_ach_codes:
            db.add(Achievement(**ach))

    existing_sentence_nums = set(db.scalars(select(ReadAloudSentence.sentence_number)).all())
    new_sentences = [
        ReadAloudSentence(**s)
        for s in SENTENCES_100
        if s["sentence_number"] not in existing_sentence_nums
    ]
    if new_sentences:
        db.add_all(new_sentences)

    if db.query(ProctorWeeklySession).count() == 0:
        now = datetime.now(timezone.utc)
        for week in range(1, 11):
            start_s = (week - 1) * 10 + 1
            end_s = week * 10
            db.add(
                ProctorWeeklySession(
                    week_number=week,
                    title=f"Week {week} Oral & Read-Aloud Proctor Check (Sentences #{start_s}–#{end_s})",
                    proctor_name="SpeakFlow Assigned Proctor",
                    scheduled_at=now + timedelta(days=week * 7),
                    meeting_info="SpeakFlow Conversation Room / Weekly Proctor Evaluation Queue",
                    notes=f"Read sentences #{start_s} to #{end_s} loudly, record your test clips, and submit for proctor review.",
                    is_active=True,
                )
            )

    db.commit()
    from app.services.curriculum_cache import invalidate_curriculum_cache

    invalidate_curriculum_cache()
    return {
        "course_id": str(course.id),
        "created_lessons": created_lessons,
        "total_lessons": db.query(Lesson).filter(Lesson.course_id == course.id).count(),
        "total_vocabulary": db.query(Vocabulary).count(),
        "total_read_aloud_sentences": db.query(ReadAloudSentence).count(),
    }


def main() -> None:
    factory = get_session_factory()
    with factory() as db:
        result = seed_database(db)
        print(f"SpeakFlow seed complete: {result}")


if __name__ == "__main__":
    main()
