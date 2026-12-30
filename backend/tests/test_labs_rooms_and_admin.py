from fastapi.testclient import TestClient

from tests.conftest import create_authenticated_user


def test_speaking_lab_consent_isolation_and_deletion(client: TestClient):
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
    assert rec["transcript"].startswith("Hi I am Karthik")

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

    # Owner deletes recording
    del_res = client.delete(f"/api/v1/speaking/recordings/{rec_id}", headers=owner["headers"])
    assert del_res.status_code == 200
    assert client.get(f"/api/v1/speaking/recordings/{rec_id}/audio").status_code == 404


def test_writing_listening_rooms_and_admin(client: TestClient):
    learner = create_authenticated_user(email="learner2@speakflow.test", explanation_language="tamil")
    peer = create_authenticated_user(email="peer@speakflow.test")
    admin = create_authenticated_user(email="admin@speakflow.test", role="admin")

    client.cookies.update(learner["cookies"])

    # Listening Lab grades comprehension directly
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

    # Writing Lab saves practice journal + self-notes directly to DB
    writing = client.post(
        "/api/v1/writing/submissions",
        json={
            "submission_type": "sentence",
            "prompt": "Tell me about your morning",
            "original_text": "I woke up at 6:30 AM and went for a walk in the park.",
            "self_notes": "Used simple past 'went' cleanly.",
        },
        headers=learner["headers"],
    )
    assert writing.status_code == 200
    wid = writing.json()["id"]
    assert writing.json()["natural_rewrite"] == "Used simple past 'went' cleanly."

    # Delete writing submission
    assert client.delete(f"/api/v1/writing/submissions/{wid}", headers=learner["headers"]).status_code == 200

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
