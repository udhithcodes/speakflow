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

    # Verify Days 1-10 carry unique 150-200 word reading passages & 150-300 conversation lines
    seen_passages = set()
    for d in range(1, 11):
        res_d = client.get(f"/api/v1/lessons/{d}")
        assert res_d.status_code == 200
        l1 = res_d.json()["level1_data"]
        assert l1 is not None
        passage = l1["reading_passage"]
        wc = len(passage.split())
        assert 150 <= wc <= 200, f"Day {d} reading word count {wc} outside 150-200"
        assert passage not in seen_passages
        seen_passages.add(passage)
        points = l1["reading_points"]
        assert len(points) >= 10
        assert all(
            p.get("point_number") == idx + 1 and p.get("english") and p.get("tamil") and p.get("tanglish")
            for idx, p in enumerate(points)
        )
        assert " ".join(p["english"] for p in points) == " ".join(passage.split())
        assert 150 <= len(l1["conversation_lines"]) <= 300
        assert len(l1["reflection_questions"]) == 7

    # Day 10 includes Level 1 summary
    day10 = client.get("/api/v1/lessons/10").json()
    assert day10["is_assessment_day"] is True
    assert day10["level1_data"]["level1_summary"] is not None

    # Day 1 cannot be completed until all 3 parts are done
    premature = client.post(
        "/api/v1/lessons/1/complete",
        json={"time_spent_seconds": 300, "quiz_answers": []},
        headers=auth["headers"],
    )
    assert premature.status_code == 400
    assert premature.json()["error"]["code"] == "LEVEL1_PARTS_INCOMPLETE"

    # Part 1: Reading point difficulty ratings persist + Reading complete + Typing practice results
    diff_res = client.post(
        "/api/v1/lessons/1/activities",
        json={
            "activity_type": "part1_reading_diff",
            "user_response": {"ratings": {"1": "easy", "2": "hard", "4": "medium"}},
        },
        headers=auth["headers"],
    )
    assert diff_res.status_code == 200
    assert client.get("/api/v1/lessons/1").json()["level1_data"]["reading_point_ratings"] == {
        "1": "easy",
        "2": "hard",
        "4": "medium",
    }

    r_done = client.post("/api/v1/lessons/1/reading-complete", headers=auth["headers"])
    assert r_done.status_code == 200
    assert "part1_reading" in r_done.json()["completed_sections"]
    assert client.get("/api/v1/lessons/1").json()["level1_data"]["part1_completed"] is False

    typing_res = client.post(
        "/api/v1/lessons/1/typing-results",
        json={
            "wpm": 42.5,
            "accuracy": 96.2,
            "total_mistakes": 4,
            "time_spent_seconds": 210,
            "characters_typed": 920,
            "mistakes_detail": [{"position": 12, "expected": "e", "typed": "a"}],
        },
        headers=auth["headers"],
    )
    assert typing_res.status_code == 200
    assert typing_res.json()["wpm"] == 42.5

    # Part 2: Conversation completion
    conv_res = client.post(
        "/api/v1/lessons/1/conversation-complete",
        json={"lines_practiced": 18, "role_play_completed": True},
        headers=auth["headers"],
    )
    assert conv_res.status_code == 200
    assert "part2" in conv_res.json()["completed_sections"]

    # Part 3A: Voice recording associated with Day 1
    day1_id = client.get("/api/v1/lessons/1").json()["id"]
    rec_res = client.post(
        "/api/v1/speaking/recordings",
        files={"audio": ("day1.webm", b"WEBM-LEVEL1-AUDIO", "audio/webm")},
        data={
            "topic": "Day 1 Reflection",
            "prompt": "Introduce yourself",
            "duration_seconds": "25",
            "consent_confirmed": "true",
            "lesson_id": day1_id,
        },
        headers=auth["headers"],
    )
    assert rec_res.status_code == 200

    # Part 3B: Written Reflection (7 questions)
    ref_res = client.put(
        "/api/v1/lessons/1/reflection",
        json={
            "answers": {
                "q1": "I learned how to introduce myself clearly.",
                "q2": "impression, background, confident",
                "q3": "First impressions start with calm eye contact.",
                "q4": "Meeting someone new for the first time.",
                "q5": "Speaking slowly without rushing.",
                "q6": "Reading, typing, and speaking aloud.",
                "q7": "Use more follow-up questions tomorrow.",
            }
        },
        headers=auth["headers"],
    )
    assert ref_res.status_code == 200
    assert ref_res.json()["word_count"] > 20

    # Part 3C: Upload multiple handwritten note photos, preview, replace one
    p1 = client.post(
        "/api/v1/lessons/1/notes",
        files={"file": ("page1.png", b"\x89PNG\r\n\x1a\nFAKEPNGDATA1", "image/png")},
        headers=auth["headers"],
    )
    assert p1.status_code == 200
    assert p1.json()["page_number"] == 1
    p2 = client.post(
        "/api/v1/lessons/1/notes",
        files={"file": ("page2.jpg", b"\xff\xd8\xff\xe0FAKEJPGDATA2", "image/jpeg")},
        headers=auth["headers"],
    )
    assert p2.status_code == 200
    assert p2.json()["page_number"] == 2

    img_res = client.get(p1.json()["image_url"])
    assert img_res.status_code == 200
    assert img_res.content == b"\x89PNG\r\n\x1a\nFAKEPNGDATA1"

    # Now all 3 parts are done -> Complete Day 1 succeeds!
    l1_state = client.get("/api/v1/lessons/1").json()["level1_data"]
    assert l1_state["part1_completed"] is True
    assert l1_state["part2_completed"] is True
    assert l1_state["part3_completed"] is True

    complete_res = client.post(
        "/api/v1/lessons/1/complete",
        json={"time_spent_seconds": 900, "quiz_answers": []},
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

    # Days 11-60 remain completely unchanged
    day11 = client.get("/api/v1/lessons/11").json()
    assert day11["day_number"] == 11
    assert day11["level1_data"] is None
    assert day11["title"] == "Starting Conversations"
    sent_act = next(a for a in day11["activities"] if a["activity_type"] == "sentence_formation")
    act_res = client.post(
        "/api/v1/lessons/11/activities",
        json={
            "activity_id": sent_act["id"],
            "activity_type": "sentence_formation",
            "user_response": {"sentence": sent_act["payload"]["expected_sentence"]},
        },
        headers=auth["headers"],
    )
    assert act_res.status_code == 200
    assert act_res.json()["is_correct"] is True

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
