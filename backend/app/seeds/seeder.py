"""Idempotent database seeder for SpeakFlow's 60-day curriculum, assessments, and labs."""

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
    Vocabulary,
)
from app.seeds.curriculum_data_1_3 import LESSONS_1_TO_30, LEVELS_1_TO_3
from app.seeds.curriculum_data_4_6 import LESSONS_31_TO_60, LEVELS_4_TO_6
from app.seeds.extras_data import ACHIEVEMENTS, INITIAL_ASSESSMENT_QUESTIONS, LISTENING_EXERCISES


COURSE_SLUG = "speakflow-60-days"


def seed_database(db: Session) -> dict:
    """Seed SpeakFlow course, 6 levels, 60 days, Tamil translations, exercises, and achievements."""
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

    for item in all_lessons:
        existing_lesson = db.scalar(
            select(Lesson).where(
                Lesson.course_id == course.id,
                Lesson.day_number == item["day_number"],
            )
        )
        if existing_lesson is not None:
            continue

        level = levels_by_number[item["level_number"]]
        lesson = Lesson(
            course_id=course.id,
            level_id=level.id,
            day_number=item["day_number"],
            title=item["title"],
            objective=item["objective"],
            concept_explanation=item["concept_explanation"],
            grammar_tip=item["grammar_tip"],
            grammar_examples=item["grammar_examples"],
            useful_sentences=item["useful_sentences"],
            speaking_prompt=item["speaking_prompt"],
            daily_challenge_prompt=item["daily_challenge_prompt"],
            listening_script=item["listening_script"],
            writing_prompt=item["writing_prompt"],
            estimated_minutes=item["estimated_minutes"],
            is_assessment_day=item["is_assessment_day"],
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

        difficulty = (
            "beginner"
            if item["level_number"] <= 2
            else ("intermediate" if item["level_number"] <= 4 else "advanced")
        )
        for v in item["vocabulary"]:
            db.add(
                Vocabulary(
                    lesson_id=lesson.id,
                    word=v["word"],
                    phonetic=v.get("phonetic"),
                    part_of_speech=v.get("pos", "phrase"),
                    meaning_english=v["en"],
                    meaning_tamil=v["ta"],
                    example_sentence=v["example"],
                    difficulty_level=difficulty,
                )
            )

        # Structured lesson activities matching Section 7 flow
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

    existing_initial_count = (
        db.query(AssessmentQuestion)
        .filter(AssessmentQuestion.assessment_type == "initial")
        .count()
    )
    if existing_initial_count == 0:
        for q in INITIAL_ASSESSMENT_QUESTIONS:
            db.add(AssessmentQuestion(assessment_type="initial", **q))

    existing_listening_count = db.query(ListeningExercise).count()
    if existing_listening_count == 0:
        for ex in LISTENING_EXERCISES:
            db.add(ListeningExercise(**ex))

    for ach in ACHIEVEMENTS:
        if db.scalar(select(Achievement).where(Achievement.code == ach["code"])) is None:
            db.add(Achievement(**ach))

    db.commit()
    return {
        "course_id": str(course.id),
        "created_lessons": created_lessons,
        "total_lessons": db.query(Lesson).filter(Lesson.course_id == course.id).count(),
    }


def main() -> None:
    factory = get_session_factory()
    with factory() as db:
        result = seed_database(db)
        print(f"SpeakFlow seed complete: {result}")


if __name__ == "__main__":
    main()
