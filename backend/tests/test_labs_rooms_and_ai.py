from fastapi.testclient import TestClient
import pytest

from app.core.config import get_settings
from app.services.ai.providers import LLMProviderClient
from tests.conftest import create_authenticated_user


def test_speaking_lab_consent_isolation_and_transcription_evaluation(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    owner = create_authenticated_user(email="owner@speakflow.test")
    other = create_authenticated_user(email="other@speakflow.test")
    client.cookies.update(owner["cookies"])

    # Reject missing consent
    no_consent = client.post(
        "/api/v1/speaking/recordings",
        data={
            "topic": "Self Introduction",
            "prompt": "Introduce yourself",
            "duration_seconds": "15",
            "consent_confirmed": "false",
        },
        files={"audio": ("sample.webm", b"RIFFDATA", "audio/webm")},
        headers=owner["headers"],
    )
    assert no_consent.status_code == 400
    assert no_consent.json()["error"]["code"] == "RECORDING_CONSENT_REQUIRED"

    # Valid upload
    up = client.post(
        "/api/v1/speaking/recordings",
        data={
            "topic": "Self Introduction",
            "prompt": "Introduce yourself",
            "duration_seconds": "20",
            "consent_confirmed": "true",
            "transcript": "Hi I am Karthik from Madurai and I work as a tester.",
        },
        files={"audio": ("sample.webm", b"FAKEWEBMBYTES", "audio/webm")},
        headers=owner["headers"],
    )
    assert up.status_code == 200
    rec = up.json()
    rec_id = rec["id"]

    # Owner can stream audio
    audio_res = client.get(f"/api/v1/speaking/recordings/{rec_id}/audio")
    assert audio_res.status_code == 200
    assert audio_res.content == b"FAKEWEBMBYTES"

    # Another user CANNOT stream or delete owner's audio
    other_client = TestClient(client.app)
    other_client.cookies.update(other["cookies"])
    assert other_client.get(f"/api/v1/speaking/recordings/{rec_id}/audio").status_code == 403
    assert (
        other_client.delete(
            f"/api/v1/speaking/recordings/{rec_id}", headers=other["headers"]
        ).status_code
        == 403
    )

    # Unconfigured AI must fail loudly with 503 rather than inventing feedback
    no_ai_eval = client.post(
        f"/api/v1/speaking/recordings/{rec_id}/evaluate",
        json={},
        headers=owner["headers"],
    )
    assert no_ai_eval.status_code == 503
    assert no_ai_eval.json()["error"]["code"] == "AI_NOT_CONFIGURED"

    # Configure mocked AI provider and verify transcription-based vs acoustic distinction
    monkeypatch.setenv("AI_PROVIDER", "openai")
    monkeypatch.setenv("AI_API_KEY", "test-key")
    get_settings.cache_clear()

    async def fake_complete_json(self, system_prompt: str, messages: list, temperature: float = 0.4):
        return (
            {
                "fluency_score": 82,
                "grammar_score": 85,
                "vocabulary_score": 80,
                "relevance_score": 92,
                "corrected_sentence": "Hi, I'm Karthik from Madurai, and I work as a software tester.",
                "feedback_summary": "Clear, natural introduction with steady flow.",
                "feedback_tamil": "மிகவும் தெளிவான அறிமுகம்.",
                "suggestions": [{"focus": "Punctuation & pauses", "tip": "Pause slightly after your hometown."}],
            },
            "openai",
            "gpt-4o-mini",
        )

    monkeypatch.setattr(LLMProviderClient, "complete_json", fake_complete_json)

    ev = client.post(
        f"/api/v1/speaking/recordings/{rec_id}/evaluate",
        json={},
        headers=owner["headers"],
    )
    assert ev.status_code == 200
    ass = ev.json()["assessment"]
    assert ass["evaluation_mode"] == "transcription_based"
    assert ass["acoustic_provider_available"] is False
    assert ass["pronunciation_score"] is None
    assert ass["fluency_score"] == 82

    # Owner deletes recording
    del_res = client.delete(f"/api/v1/speaking/recordings/{rec_id}", headers=owner["headers"])
    assert del_res.status_code == 200
    assert client.get(f"/api/v1/speaking/recordings/{rec_id}/audio").status_code == 404


def test_ai_tutor_writing_listening_rooms_and_admin(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    learner = create_authenticated_user(email="learner2@speakflow.test", explanation_language="tamil")
    peer = create_authenticated_user(email="peer@speakflow.test")
    admin = create_authenticated_user(email="admin@speakflow.test", role="admin")

    client.cookies.update(learner["cookies"])

    # Listening Lab works without AI keys
    ex_list = client.get("/api/v1/listening/exercises").json()
    assert len(ex_list) >= 3
    ex = ex_list[0]
    listen_res = client.post(
        f"/api/v1/listening/exercises/{ex['id']}/attempt",
        json={
            "answers": [
                {"question_index": idx, "selected_answer": q["answer"]}
                for idx, q in enumerate(ex["questions"])
            ],
            "playback_speed": 1.0,
            "replay_count": 2,
        },
        headers=learner["headers"],
    )
    assert listen_res.status_code == 200
    assert listen_res.json()["score"] == 100.0

    # AI Tutor & Writing Lab return 503 when AI is unconfigured
    assert (
        client.post(
            "/api/v1/ai-tutor/sessions",
            json={"mode": "tutor", "topic": "Daily routine"},
            headers=learner["headers"],
        ).status_code
        == 503
    )

    monkeypatch.setenv("AI_PROVIDER", "gemini")
    monkeypatch.setenv("AI_API_KEY", "test-gemini-key")
    get_settings.cache_clear()

    async def fake_ai(self, system_prompt: str, messages: list, temperature: float = 0.4):
        if "Writing Coach" in system_prompt:
            return (
                {
                    "corrected_text": "I went to college today.",
                    "natural_rewrite": "I went to college earlier today for classes.",
                    "grammar_feedback": [
                        {"issue": "Verb tense", "correction": "went", "explanation": "Use past tense 'went'."}
                    ],
                    "vocabulary_suggestions": [],
                    "explanation": "Use past tense 'went' for completed actions today.",
                    "explanation_tamil": "முடிந்த செயலுக்கு 'went' பயன்படுத்தவும்.",
                    "score": 84,
                },
                "gemini",
                "gemini-2.0-flash",
            )
        return (
            {
                "reply": "Good attempt!",
                "natural_alternative": "I went to college today.",
                "corrections": [{"original": "I am going", "corrected": "I went", "reason": "Past action"}],
                "explanation": "Use 'went' for past actions.",
                "explanation_tamil": "கடந்த கால செயலுக்கு 'went' பயன்படுத்தவும்.",
                "follow_up_question": "What did you do yesterday?",
            },
            "gemini",
            "gemini-2.0-flash",
        )

    monkeypatch.setattr(LLMProviderClient, "complete_json", fake_ai)

    tutor_s = client.post(
        "/api/v1/ai-tutor/sessions",
        json={"mode": "tutor", "topic": "Daily routine"},
        headers=learner["headers"],
    )
    assert tutor_s.status_code == 200
    sid = tutor_s.json()["id"]

    turn = client.post(
        f"/api/v1/ai-tutor/sessions/{sid}/messages",
        json={"content": "I am going college today."},
        headers=learner["headers"],
    )
    assert turn.status_code == 200
    assert len(turn.json()["messages"]) == 3

    writing = client.post(
        "/api/v1/writing/submissions",
        json={
            "submission_type": "sentence",
            "prompt": "Tell me about your morning",
            "original_text": "I am going college today.",
        },
        headers=learner["headers"],
    )
    assert writing.status_code == 200
    assert writing.json()["explanation_tamil"] is not None

    # Human Conversation Room: create, peer join, message, block & report, admin review
    room = client.post(
        "/api/v1/rooms",
        json={
            "title": "Evening Speaking Circle",
            "topic": "Hobbies and routines",
            "room_type": "group",
            "difficulty_level": "beginner",
            "max_participants": 6,
        },
        headers=learner["headers"],
    ).json()

    peer_client = TestClient(client.app)
    peer_client.cookies.update(peer["cookies"])
    assert peer_client.post(f"/api/v1/rooms/{room['id']}/join", headers=peer["headers"]).status_code == 200
    peer_msg = peer_client.post(
        f"/api/v1/rooms/{room['id']}/messages",
        json={"content": "Hello everyone!"},
        headers=peer["headers"],
    ).json()

    assert len(client.get(f"/api/v1/rooms/{room['id']}/messages").json()) == 1

    # Report and block peer
    assert (
        client.post(
            "/api/v1/rooms/report",
            json={
                "reported_user_id": peer["user_id"],
                "room_id": room["id"],
                "message_id": peer_msg["id"],
                "reason": "Off-topic spam",
            },
            headers=learner["headers"],
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/rooms/block",
            json={"blocked_user_id": peer["user_id"]},
            headers=learner["headers"],
        ).status_code
        == 200
    )
    assert len(client.get(f"/api/v1/rooms/{room['id']}/messages").json()) == 0

    # Non-admin blocked from /admin
    assert client.get("/api/v1/admin/overview").status_code == 403
    assert client.get("/api/v1/admin/users").status_code == 403

    # Admin accesses moderation queue and user tracking
    admin_client = TestClient(client.app)
    admin_client.cookies.update(admin["cookies"])
    ov = admin_client.get("/api/v1/admin/overview")
    assert ov.status_code == 200
    assert ov.json()["open_reports"] == 1

    users_res = admin_client.get("/api/v1/admin/users")
    assert users_res.status_code == 200
    assert any(u["email"] == "learner2@speakflow.test" for u in users_res.json())
