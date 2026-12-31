"""End-to-end automated tests for GitHub Issues #1 through #5."""

from fastapi.testclient import TestClient

from tests.conftest import create_authenticated_user


def test_issue1_english_to_tamil_and_issue3_per_question_confidence(client: TestClient):
    auth = create_authenticated_user(email="tamilquiz@speakflow.test", explanation_language="tamil")
    client.cookies.update(auth["cookies"])

    # 1. Initial assessment includes english_to_tamil questions & per-question confidence
    q_res = client.get("/api/v1/assessments/initial")
    assert q_res.status_code == 200
    questions = q_res.json()
    assert any(q["skill_category"] == "english_to_tamil" for q in questions)

    init_sub = client.post(
        "/api/v1/assessments/initial",
        json={
            "answers": [
                {
                    "question_id": q["id"],
                    "selected_answer": q["options"][0],
                    "confidence": 4 if idx % 2 == 0 else 5,
                }
                for idx, q in enumerate(questions)
            ],
            "short_speaking_response": "Hi I practice English daily for fifteen minutes.",
            "self_reported_confidence": 4,
        },
        headers=auth["headers"],
    )
    assert init_sub.status_code == 200
    init_data = init_sub.json()
    assert init_data["skill_breakdown"]["average_answer_confidence"] >= 4.0
    assert init_data["question_feedback"][0]["confidence"] in (4, 5)

    # 2. Lesson 11 (Levels 2-6) has English -> Tamil translation quiz & per-question confidence on complete
    lesson = client.get("/api/v1/lessons/11").json()
    assert len(lesson["translation_quiz"]) >= 3
    first_tq = lesson["translation_quiz"][0]
    assert len(first_tq["options"]) == 4

    tr_submit = client.post(
        "/api/v1/lessons/translation-practice/submit",
        json={
            "day_number": 11,
            "answers": [
                {
                    "question_id": tq["id"],
                    "selected_tamil": tq["options"][0],
                    "confidence": 5,
                }
                for tq in lesson["translation_quiz"]
            ],
        },
        headers=auth["headers"],
    )
    assert tr_submit.status_code == 200
    tr_data = tr_submit.json()
    assert tr_data["average_confidence"] == 5.0
    assert len(tr_data["results"]) == len(lesson["translation_quiz"])

    # 3. Lesson completion tracks per-question confidence
    comp = client.post(
        "/api/v1/lessons/11/complete",
        json={
            "time_spent_seconds": 600,
            "quiz_answers": [
                {
                    "question_id": q["id"],
                    "selected_answer": q["options"][0],
                    "confidence": 3,
                }
                for q in lesson["assessment_questions"]
            ],
        },
        headers=auth["headers"],
    )
    assert comp.status_code == 200
    assert all(r["confidence"] == 3 for r in comp.json()["quiz_results"])

    # 4. Listening Lab stores per-question confidence
    ex = client.get("/api/v1/listening/exercises").json()[0]
    listen = client.post(
        f"/api/v1/listening/exercises/{ex['id']}/attempt",
        json={
            "answers": [
                {
                    "question_index": idx,
                    "selected_answer": q["answer"],
                    "confidence": 5,
                }
                for idx, q in enumerate(ex["questions"])
            ],
            "playback_speed": 1.0,
            "replay_count": 1,
        },
        headers=auth["headers"],
    )
    assert listen.status_code == 200
    assert all(r["confidence"] == 5 for r in listen.json()["results"])


def test_issue2_daily_15_words_and_issue4_my_dictionary_weak_points(client: TestClient):
    owner = create_authenticated_user(email="dictowner@speakflow.test")
    other = create_authenticated_user(email="dictother@speakflow.test")
    client.cookies.update(owner["cookies"])

    # Daily endpoint returns 15 words with IPA, part of speech, English & Tamil meanings across days
    for day_check in (1, 15, 31, 60):
        daily = client.get(f"/api/v1/vocabulary/daily?day={day_check}")
        assert daily.status_code == 200
        payload = daily.json()
        assert payload["day_number"] == day_check
        assert payload["total_words"] == 15
        assert len(payload["words"]) == 15
        first = payload["words"][0]
        assert first["part_of_speech"]
        assert first["phonetic"]
        assert first["meaning_english"]
        assert first["meaning_tamil"]
        assert first["example_sentence"]

    # Record listened, spoken aloud, & weak point for persistence across sessions
    day1_words = client.get("/api/v1/vocabulary/daily?day=1").json()["words"]
    w0 = day1_words[0]
    listened = client.post(
        f"/api/v1/vocabulary/{w0['id']}/review",
        json={"listened_practiced": True},
        headers=owner["headers"],
    )
    assert listened.status_code == 200
    assert listened.json()["listened_count"] == 1
    assert listened.json()["listened_today"] is True

    rev = client.post(
        f"/api/v1/vocabulary/{w0['id']}/review",
        json={"spoken_practiced": True, "is_weak_point": True, "weak_note": "Tricky ending"},
        headers=owner["headers"],
    )
    assert rev.status_code == 200
    assert rev.json()["spoken_count"] == 1
    assert rev.json()["is_weak_point"] is True

    daily_after = client.get("/api/v1/vocabulary/daily?day=1").json()
    assert daily_after["listened_count"] == 1
    assert daily_after["spoken_today_count"] == 1
    assert daily_after["completed_count"] == 1
    assert daily_after["weak_count"] == 1

    # Issue #4: Add custom word to My Dictionary & practice weak points frequently
    created = client.post(
        "/api/v1/vocabulary/my-dictionary",
        json={
            "word": "clarify",
            "part_of_speech": "verb",
            "meaning_english": "To make something clearer when speaking",
            "meaning_tamil": "தெளிவுபடுத்துதல்",
            "example_sentence": "Could you clarify the deadline for me?",
            "personal_note": "I often hesitate using this in meetings",
            "is_weak_point": True,
        },
        headers=owner["headers"],
    )
    assert created.status_code == 200
    custom_id = created.json()["id"]

    # Practice it 3 times
    for _ in range(3):
        prac = client.patch(
            f"/api/v1/vocabulary/my-dictionary/{custom_id}",
            json={"practiced_now": True},
            headers=owner["headers"],
        )
        assert prac.status_code == 200
    assert prac.json()["practice_count"] == 3
    assert prac.json()["mastery_status"] == "practiced"

    my_dict = client.get("/api/v1/vocabulary/my-dictionary?weak_only=true").json()
    assert my_dict["total_personal"] == 1
    assert len(my_dict["weak_curriculum_words"]) == 1
    assert my_dict["total_weak_points"] == 2

    # Isolation: another user cannot edit/delete owner's dictionary entry
    other_client = TestClient(client.app)
    other_client.cookies.update(other["cookies"])
    assert (
        other_client.patch(
            f"/api/v1/vocabulary/my-dictionary/{custom_id}",
            json={"practiced_now": True},
            headers=other["headers"],
        ).status_code
        == 403
    )
    assert (
        other_client.delete(
            f"/api/v1/vocabulary/my-dictionary/{custom_id}", headers=other["headers"]
        ).status_code
        == 403
    )

    assert (
        client.delete(
            f"/api/v1/vocabulary/my-dictionary/{custom_id}", headers=owner["headers"]
        ).status_code
        == 200
    )


def test_issue5_100_sentences_loud_reading_and_proctor_weekly_test(client: TestClient):
    student = create_authenticated_user(email="student100@speakflow.test")
    outsider = create_authenticated_user(email="outsider@speakflow.test")
    admin = create_authenticated_user(email="adminproctor@speakflow.test", role="admin")
    proctor_candidate = create_authenticated_user(email="mentor@speakflow.test", role="learner")

    client.cookies.update(student["cookies"])

    # 1. Verify all 100 sentences are seeded across 10 weeks
    overview = client.get("/api/v1/read-aloud/sentences").json()
    assert overview["total_sentences"] == 100
    assert overview["completed_count"] == 0
    assert len(overview["sentences"]) == 100

    # 2. Record sentence #1 aloud with consent & peak volume
    rec_res = client.post(
        "/api/v1/read-aloud/sentences/1/practice",
        data={
            "peak_volume": "72.5",
            "duration_seconds": "5",
            "consent_confirmed": "true",
        },
        files={"audio": ("s1.webm", b"SENTENCEONEAUDIO", "audio/webm")},
        headers=student["headers"],
    )
    assert rec_res.status_code == 200
    assert rec_res.json()["is_completed"] is True
    assert rec_res.json()["has_audio"] is True

    audio_stream = client.get("/api/v1/read-aloud/sentences/1/audio")
    assert audio_stream.status_code == 200
    assert audio_stream.content == b"SENTENCEONEAUDIO"

    # 3. Weekly Proctor Test (Week 1): upload clip, answer Tamil check + confidence, submit
    w1 = client.get("/api/v1/read-aloud/weekly-tests?week=1").json()
    assert len(w1["sentences"]) == 10
    assert len(w1["sessions"]) >= 1
    assert len(w1["translation_quiz"]) >= 3

    clip_res = client.post(
        "/api/v1/read-aloud/weekly-tests/1/upload-clip",
        data={
            "sentence_number": "1",
            "duration_seconds": "6",
            "consent_confirmed": "true",
        },
        files={"audio": ("week1-s1.webm", b"PROCTORTESTCLIP", "audio/webm")},
        headers=student["headers"],
    )
    assert clip_res.status_code == 200
    clip_meta = clip_res.json()

    sub_test = client.post(
        "/api/v1/read-aloud/weekly-tests/1/submit",
        json={
            "session_id": w1["sessions"][0]["id"],
            "sentence_numbers": [s["sentence_number"] for s in w1["sentences"]],
            "clips": [clip_meta],
            "quiz_answers": [
                {
                    "question_id": q["id"],
                    "selected_tamil": q["options"][0],
                    "confidence": 4,
                }
                for q in w1["translation_quiz"]
            ],
            "student_notes": "Focused carefully on clear endings.",
        },
        headers=student["headers"],
    )
    assert sub_test.status_code == 200
    test_id = sub_test.json()["id"]
    assert sub_test.json()["status"] == "submitted"

    # Outsider learner cannot access student's weekly test audio or proctor queue
    outsider_client = TestClient(client.app)
    outsider_client.cookies.update(outsider["cookies"])
    assert (
        outsider_client.get(f"/api/v1/read-aloud/weekly-tests/{test_id}/clip/0").status_code
        == 403
    )
    assert outsider_client.get("/api/v1/proctor/tests").status_code == 403

    # 4. Admin promotes a user to Proctor role
    admin_client = TestClient(client.app)
    admin_client.cookies.update(admin["cookies"])
    promote = admin_client.patch(
        f"/api/v1/admin/users/{proctor_candidate['user_id']}/role",
        json={"role": "proctor"},
        headers=admin["headers"],
    )
    assert promote.status_code == 200

    # 5. Promoted Proctor accesses queue, streams clip, and grades test
    proctor_client = TestClient(client.app)
    proctor_client.cookies.update(proctor_candidate["cookies"])

    queue = proctor_client.get("/api/v1/proctor/tests?status=submitted&week=1")
    assert queue.status_code == 200
    assert any(t["id"] == test_id for t in queue.json())

    proctor_clip = proctor_client.get(f"/api/v1/read-aloud/weekly-tests/{test_id}/clip/0")
    assert proctor_clip.status_code == 200
    assert proctor_clip.content == b"PROCTORTESTCLIP"

    graded = proctor_client.patch(
        f"/api/v1/proctor/tests/{test_id}/grade",
        json={
            "status": "passed",
            "clarity_score": 92,
            "fluency_score": 88,
            "overall_score": 90,
            "proctor_remarks": "Very clear word endings and natural confidence!",
        },
        headers=proctor_candidate["headers"],
    )
    assert graded.status_code == 200
    assert graded.json()["status"] == "passed"
    assert graded.json()["overall_score"] == 90.0

    # Check Dashboard reflects sentences read count
    dash = client.get("/api/v1/progress/dashboard").json()
    assert dash["sentences_read_count"] == 1


def test_my_vocabulary_selection_save_duplicates_favourites_and_sorting(client: TestClient):
    user = create_authenticated_user(email="myvocab@speakflow.test")
    other = create_authenticated_user(email="othervocab@speakflow.test")
    client.cookies.update(user["cookies"])

    # 1. Save an unfamiliar word selected from text WITHOUT meaning_english
    save1 = client.post(
        "/api/v1/vocabulary/my-dictionary",
        json={"word": "Improve", "is_favourite": False, "is_weak_point": False},
        headers=user["headers"],
    )
    assert save1.status_code == 200
    d1 = save1.json()
    assert d1["word"] == "Improve"
    assert d1["meaning_english"] is None
    assert d1["is_favourite"] is False

    # 2. Prevent case-insensitive duplicate for same user
    dup = client.post(
        "/api/v1/vocabulary/my-dictionary",
        json={"word": " improve ", "is_favourite": False},
        headers=user["headers"],
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "WORD_ALREADY_SAVED"

    # Another user CAN save the same word independently
    other_client = TestClient(client.app)
    other_client.cookies.update(other["cookies"])
    other_save = other_client.post(
        "/api/v1/vocabulary/my-dictionary",
        json={"word": "Improve"},
        headers=other["headers"],
    )
    assert other_save.status_code == 200

    # 3. Save a second word ("Articulate") and toggle favourite
    save2 = client.post(
        "/api/v1/vocabulary/my-dictionary",
        json={
            "word": "Articulate",
            "meaning_english": "Able to express ideas clearly",
            "is_favourite": True,
        },
        headers=user["headers"],
    )
    assert save2.status_code == 200
    d2_id = save2.json()["id"]

    # 4. Sorting: alphabetical vs recent, plus favourites filter & search
    alpha = client.get("/api/v1/vocabulary/my-dictionary?sort=alphabetical").json()
    assert [w["word"] for w in alpha["personal_words"]] == ["Articulate", "Improve"]
    assert alpha["total_favourites"] == 1

    favs = client.get("/api/v1/vocabulary/my-dictionary?favourite_only=true").json()
    assert [w["word"] for w in favs["personal_words"]] == ["Articulate"]

    searched = client.get("/api/v1/vocabulary/my-dictionary?search=express").json()
    assert [w["word"] for w in searched["personal_words"]] == ["Articulate"]

    # 5. Edit saved word meaning and favourite status
    upd = client.patch(
        f"/api/v1/vocabulary/my-dictionary/{d1['id']}",
        json={"meaning_english": "To get better at something", "is_favourite": True},
        headers=user["headers"],
    )
    assert upd.status_code == 200
    assert upd.json()["meaning_english"] == "To get better at something"
    assert upd.json()["is_favourite"] is True

    # Editing into an existing word fails with 409
    dup_edit = client.patch(
        f"/api/v1/vocabulary/my-dictionary/{d2_id}",
        json={"word": "IMPROVE"},
        headers=user["headers"],
    )
    assert dup_edit.status_code == 409


def test_my_vocabulary_chatgpt_fields_tamil_search_and_weak_toggle(client: TestClient):
    user = create_authenticated_user(email="chatgptvocab@speakflow.test")
    client.cookies.update(user["cookies"])

    # Create full imported entry with Tamil meaning and Tamil example
    created = client.post(
        "/api/v1/vocabulary/my-dictionary",
        json={
            "word": "Highlight",
            "meaning_english": "To make something stand out or attract attention.",
            "meaning_tamil": "முக்கியத்துவம் கொடுத்து காட்டுதல்.",
            "example_sentence": "Please highlight the important points in the document.",
            "example_tamil": "ஆவணத்தில் உள்ள முக்கியமான குறிப்புகளைத் தெளிவாகக் காட்டுங்கள்.",
            "is_favourite": False,
            "is_weak_point": False,
        },
        headers=user["headers"],
    )
    assert created.status_code == 200
    body = created.json()
    assert body["word"] == "Highlight"
    assert body["meaning_tamil"] == "முக்கியத்துவம் கொடுத்து காட்டுதல்."
    assert body["example_tamil"] == "ஆவணத்தில் உள்ள முக்கியமான குறிப்புகளைத் தெளிவாகக் காட்டுங்கள்."

    # Search by Tamil meaning matches cleanly
    ta_search = client.get(
        "/api/v1/vocabulary/my-dictionary",
        params={"search": "முக்கியத்துவம்"},
    )
    assert ta_search.status_code == 200
    assert [w["word"] for w in ta_search.json()["personal_words"]] == ["Highlight"]

    # Toggle weak point on & off and update Tamil example
    toggled = client.patch(
        f"/api/v1/vocabulary/my-dictionary/{body['id']}",
        json={
            "is_weak_point": True,
            "example_tamil": "முக்கிய வார்த்தையை அடிக்கோடிடுங்கள்.",
        },
        headers=user["headers"],
    )
    assert toggled.status_code == 200
    assert toggled.json()["is_weak_point"] is True
    assert toggled.json()["example_tamil"] == "முக்கிய வார்த்தையை அடிக்கோடிடுங்கள்."

    weak_list = client.get("/api/v1/vocabulary/my-dictionary?weak_only=true").json()
    assert any(w["word"] == "Highlight" for w in weak_list["personal_words"])


def test_tamil_tts_endpoint_auth_validation_and_caching(client: TestClient, monkeypatch):
    from app.services import tamil_tts

    tamil_tts.clear_tamil_tts_cache()
    calls = {"count": 0}

    async def fake_edge_tts(clean_text: str, voice: str, rate: str) -> bytes:
        calls["count"] += 1
        assert clean_text == "நான் ஆங்கிலம் கற்கிறேன்"
        assert voice == "ta-IN-PallaviNeural"
        return b"ID3-FAKE-TAMIL-MP3-AUDIO"

    monkeypatch.setattr(tamil_tts, "_synthesize_via_edge_tts", fake_edge_tts)

    # Requires authenticated user
    unauth = TestClient(client.app).post(
        "/api/v1/vocabulary/tts/tamil",
        json={"text": "வணக்கம்", "speed": "normal"},
    )
    assert unauth.status_code == 401

    user = create_authenticated_user(email="ttsvoice@speakflow.test")
    client.cookies.update(user["cookies"])

    # Empty / whitespace text rejected cleanly
    empty_res = client.post(
        "/api/v1/vocabulary/tts/tamil",
        json={"text": "   ", "speed": "normal"},
        headers=user["headers"],
    )
    assert empty_res.status_code == 400
    assert empty_res.json()["error"]["code"] == "EMPTY_TTS_TEXT"

    # First synthesis call hits synthesizer and caches normalized text
    first = client.post(
        "/api/v1/vocabulary/tts/tamil",
        json={"text": "  நான்   ஆங்கிலம்   கற்கிறேன் ", "speed": "normal"},
        headers=user["headers"],
    )
    assert first.status_code == 200
    assert first.headers["content-type"].startswith("audio/mpeg")
    assert first.content == b"ID3-FAKE-TAMIL-MP3-AUDIO"
    assert calls["count"] == 1

    # Second call with same normalized text returns cached MP3 without re-calling synthesizer
    second = client.post(
        "/api/v1/vocabulary/tts/tamil",
        json={"text": "நான் ஆங்கிலம் கற்கிறேன்", "speed": "normal"},
        headers=user["headers"],
    )
    assert second.status_code == 200
    assert second.content == b"ID3-FAKE-TAMIL-MP3-AUDIO"
    assert calls["count"] == 1


def test_unified_speech_tts_endpoint_english_and_tamil(client: TestClient, monkeypatch):
    from app.services import tamil_tts

    tamil_tts.clear_tamil_tts_cache()
    recorded: list[tuple[str, str]] = []

    async def fake_edge_tts(clean_text: str, voice: str, rate: str) -> bytes:
        recorded.append((clean_text, voice))
        return f"MP3:{voice}:{clean_text}".encode("utf-8")

    monkeypatch.setattr(tamil_tts, "_synthesize_via_edge_tts", fake_edge_tts)

    # Requires auth
    unauth = TestClient(client.app).post(
        "/api/v1/vocabulary/tts/speech",
        json={"text": "Import", "language": "en", "speed": "normal"},
    )
    assert unauth.status_code == 401

    user = create_authenticated_user(email="bilingualtts@speakflow.test")
    client.cookies.update(user["cookies"])

    # Empty rejected
    empty_res = client.post(
        "/api/v1/vocabulary/tts/speech",
        json={"text": "   ", "language": "en"},
        headers=user["headers"],
    )
    assert empty_res.status_code == 400

    # English word pronunciation picks English neural voice & caches separately
    en_word = client.post(
        "/api/v1/vocabulary/tts/speech",
        json={"text": "Import", "language": "en", "speed": "normal"},
        headers=user["headers"],
    )
    assert en_word.status_code == 200
    assert en_word.headers["content-type"].startswith("audio/mpeg")
    assert en_word.content == b"MP3:en-US-AriaNeural:Import"

    # Tamil meaning pronunciation picks Tamil neural voice
    ta_res = client.post(
        "/api/v1/vocabulary/tts/speech",
        json={"text": "இறக்குமதி செய்", "language": "ta", "speed": "normal"},
        headers=user["headers"],
    )
    assert ta_res.status_code == 200
    assert ta_res.content == "MP3:ta-IN-PallaviNeural:இறக்குமதி செய்".encode("utf-8")
    assert recorded == [
        ("Import", "en-US-AriaNeural"),
        ("இறக்குமதி செய்", "ta-IN-PallaviNeural"),
    ]

