from fastapi.testclient import TestClient

from tests.conftest import create_authenticated_user


def test_onboarding_and_initial_assessment_flow(client: TestClient):
    auth = create_authenticated_user(onboarding_completed=False)
    client.cookies.update(auth["cookies"])

    p_res = client.put(
        "/api/v1/users/onboarding/personal",
        json={"display_name": "Divya", "country": "India", "city": "Madurai", "age_range": "25-34"},
        headers=auth["headers"],
    )
    assert p_res.status_code == 200
    assert p_res.json()["city"] == "Madurai"

    l_res = client.put(
        "/api/v1/users/onboarding/learning",
        json={
            "current_level": "elementary",
            "learning_goal": "Prepare for interviews",
            "preferred_explanation_language": "tamil",
            "daily_study_minutes": 30,
            "focus_skill": "speaking",
        },
        headers=auth["headers"],
    )
    assert l_res.status_code == 200
    assert l_res.json()["preferred_explanation_language"] == "tamil"

    q_res = client.get("/api/v1/assessments/initial")
    assert q_res.status_code == 200
    questions = q_res.json()
    assert len(questions) >= 6

    sub_res = client.post(
        "/api/v1/assessments/initial",
        json={
            "answers": [
                {"question_id": q["id"], "selected_answer": q["options"][0]}
                for q in questions
            ],
            "short_speaking_response": "Hi, I work in software support and I want to speak English confidently in client calls.",
            "self_reported_confidence": 3,
        },
        headers=auth["headers"],
    )
    assert sub_res.status_code == 200
    assert "recommended_level" in sub_res.json()

    done_res = client.post("/api/v1/users/onboarding/complete", headers=auth["headers"])
    assert done_res.status_code == 200
    assert done_res.json()["user"]["onboarding_completed"] is True


def test_60_day_roadmap_daily_lesson_and_progress_tracking(client: TestClient):
    auth = create_authenticated_user(explanation_language="tamil")
    client.cookies.update(auth["cookies"])

    roadmap_res = client.get("/api/v1/courses/roadmap")
    assert roadmap_res.status_code == 200
    roadmap = roadmap_res.json()
    assert roadmap["total_days"] == 60
    assert len(roadmap["levels"]) == 6
    assert sum(len(lvl["lessons"]) for lvl in roadmap["levels"]) == 60

    lesson_res = client.get("/api/v1/lessons/1")
    assert lesson_res.status_code == 200
    lesson = lesson_res.json()
    assert lesson["day_number"] == 1
    assert lesson["title"] == "Introducing Yourself"
    assert lesson["translation_tamil"] is not None
    assert len(lesson["vocabulary_items"]) >= 2

    sent_act = next(a for a in lesson["activities"] if a["activity_type"] == "sentence_formation")
    act_res = client.post(
        "/api/v1/lessons/1/activities",
        json={
            "activity_id": sent_act["id"],
            "activity_type": "sentence_formation",
            "user_response": {"sentence": sent_act["payload"]["expected_sentence"]},
        },
        headers=auth["headers"],
    )
    assert act_res.status_code == 200
    assert act_res.json()["is_correct"] is True
    assert act_res.json()["xp_awarded"] == 15

    complete_res = client.post(
        "/api/v1/lessons/1/complete",
        json={
            "time_spent_seconds": 900,
            "quiz_answers": [
                {"question_id": q["id"], "selected_answer": q["options"][1] if i == 0 else q["options"][0]}
                for i, q in enumerate(lesson["assessment_questions"])
            ],
        },
        headers=auth["headers"],
    )
    assert complete_res.status_code == 200
    comp_data = complete_res.json()
    assert comp_data["status"] == "completed"
    assert comp_data["current_day"] == 2
    assert comp_data["current_streak"] == 1
    assert "First Brave Step" in comp_data["newly_unlocked_achievements"]

    dash = client.get("/api/v1/progress/dashboard").json()
    assert dash["completed_days"] == 1
    assert dash["current_day"] == 2
    assert dash["total_xp"] > 0

    vocab_res = client.get("/api/v1/courses/vocabulary")
    assert vocab_res.status_code == 200
    first_vocab_id = vocab_res.json()[0]["id"]
    rev = client.post(
        f"/api/v1/courses/vocabulary/{first_vocab_id}/review",
        json={"mastery_status": "mastered"},
        headers=auth["headers"],
    )
    assert rev.status_code == 200
    assert rev.json()["mastery_status"] == "mastered"
