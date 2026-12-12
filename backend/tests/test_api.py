"""Automated integration tests for ConnectMeet REST API, lifecycle, SQLite constraints, and WebSocket signaling."""

import os
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker

TEST_DB_PATH = os.path.join(os.path.dirname(__file__), "test_connectmeet.db")
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"

from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import signaling  # noqa: E402
from app.seed import seed_database  # noqa: E402

test_engine = create_engine(
    f"sqlite:///{TEST_DB_PATH}",
    connect_args={"check_same_thread": False},
    future=True,
)


@event.listens_for(test_engine, "connect")
def _enable_fk(dbapi_connection, _record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
# Ensure signaling WS DB helpers also target the isolated test DB
signaling.SessionLocal = TestingSessionLocal


@pytest.fixture(autouse=True)
def clean_test_db():
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    with TestingSessionLocal() as db:
        seed_database(db)
    yield
    Base.metadata.drop_all(bind=test_engine)


client = TestClient(app)


def test_health_and_idempotent_seeding():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"

    # Calling seed again must not duplicate seeded rows
    with TestingSessionLocal() as db:
        seed_database(db)
        fk_status = db.execute(text("PRAGMA foreign_keys")).scalar()
        assert fk_status == 1

    up = client.get("/api/meetings/upcoming").json()
    rec = client.get("/api/meetings/recent").json()
    assert len(up) == 2
    assert len(rec) == 2


def test_instant_meeting_join_leave_and_end_lifecycle():
    create_res = client.post(
        "/api/meetings/instant",
        json={"title": "Architecture Sync", "description": "Core lifecycle", "duration_minutes": 30},
    )
    assert create_res.status_code == 201
    mtg = create_res.json()
    mid = mtg["meeting_id"]
    assert len(mid) == 11
    assert mtg["status"] == "active"
    assert mtg["invite_link"].endswith(f"/join/{mid}")

    # Join as host
    host_res = client.post(
        f"/api/meetings/{mid}/join",
        json={"display_name": "Alex Rivera", "role": "host"},
    )
    assert host_res.status_code == 201
    host = host_res.json()
    assert host["role"] == "host"

    # Join as participant using formatted ID with spaces
    formatted = f"{mid[:3]} {mid[3:7]} {mid[7:]}"
    guest_res = client.post(
        f"/api/meetings/{formatted}/join",
        json={"display_name": "Maya Chen"},
    )
    assert guest_res.status_code == 201
    guest = guest_res.json()
    assert guest["role"] == "participant"

    # Host removes guest
    rm_res = client.post(
        f"/api/meetings/{mid}/host-action",
        json={
            "action": "remove_participant",
            "actor_participant_id": host["id"],
            "target_participant_id": guest["id"],
        },
    )
    assert rm_res.status_code == 200

    # Non-host cannot run host actions
    forbidden = client.post(
        f"/api/meetings/{mid}/host-action",
        json={"action": "mute_all", "actor_participant_id": guest["id"]},
    )
    assert forbidden.status_code == 403

    # Host leaves idempotently
    lv1 = client.post(f"/api/meetings/{mid}/participants/{host['id']}/leave")
    assert lv1.status_code == 200
    assert lv1.json()["left_at"] is not None
    lv2 = client.post(f"/api/meetings/{mid}/participants/{host['id']}/leave")
    assert lv2.status_code == 200

    # End meeting & reject subsequent join
    end_res = client.post(f"/api/meetings/{mid}/end")
    assert end_res.status_code == 200
    assert end_res.json()["status"] == "ended"

    late_join = client.post(f"/api/meetings/{mid}/join", json={"display_name": "Late User"})
    assert late_join.status_code == 409


def test_scheduled_meeting_early_join_edit_delete_and_recent_separation():
    future = (datetime.now(timezone.utc) + timedelta(hours=4)).isoformat()
    sched_res = client.post(
        "/api/meetings/schedule",
        json={
            "title": "Design Critique",
            "description": "UI review",
            "scheduled_at": future,
            "duration_minutes": 45,
        },
    )
    assert sched_res.status_code == 201
    mtg = sched_res.json()
    mid = mtg["meeting_id"]
    assert mtg["status"] == "scheduled"

    # Must appear in upcoming and NOT in recent while unstarted & in future
    upcoming_ids = [m["meeting_id"] for m in client.get("/api/meetings/upcoming").json()]
    recent_ids = [m["meeting_id"] for m in client.get("/api/meetings/recent").json()]
    assert mid in upcoming_ids
    assert mid not in recent_ids

    # Joining a scheduled meeting early activates it cleanly (fixes 409 inactive bug)
    join_res = client.post(
        f"/api/meetings/{mid}/join",
        json={"display_name": "Early Attendee", "role": "host"},
    )
    assert join_res.status_code == 201
    assert client.get(f"/api/meetings/{mid}").json()["status"] == "active"

    # Edit meeting title
    patch_res = client.patch(
        f"/api/meetings/{mid}",
        json={"title": "Design Critique Updated", "duration_minutes": 60},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Design Critique Updated"
    assert patch_res.json()["duration_minutes"] == 60

    # Delete meeting
    del_res = client.delete(f"/api/meetings/{mid}")
    assert del_res.status_code == 204
    assert client.get(f"/api/meetings/{mid}").status_code == 404


def test_invalid_meeting_returns_404():
    assert client.get("/api/meetings/99900011122").status_code == 404
    assert client.post("/api/meetings/99900011122/join", json={"display_name": "Nobody"}).status_code == 404


def test_websocket_signaling_chat_isolation_and_disconnect_cleanup():
    m1 = client.post("/api/meetings/instant", json={"title": "Room One", "duration_minutes": 30}).json()
    m2 = client.post("/api/meetings/instant", json={"title": "Room Two", "duration_minutes": 30}).json()
    id1, id2 = m1["meeting_id"], m2["meeting_id"]

    p1 = client.post(f"/api/meetings/{id1}/join", json={"display_name": "Host One", "role": "host"}).json()
    p2 = client.post(f"/api/meetings/{id1}/join", json={"display_name": "Guest One"}).json()
    p3 = client.post(f"/api/meetings/{id2}/join", json={"display_name": "Other Room"}).json()

    with (
        client.websocket_connect(f"/ws/{id1}?display_name=Host%20One&role=host&participant_id={p1['id']}") as ws1,
        client.websocket_connect(f"/ws/{id2}?display_name=Other%20Room&participant_id={p3['id']}") as ws_other,
    ):
        init1 = ws1.receive_json()
        assert init1["type"] == "existing-peers"
        assert ws_other.receive_json()["type"] == "existing-peers"

        with client.websocket_connect(
            f"/ws/{id1}?display_name=Guest%20One&role=participant&participant_id={p2['id']}"
        ) as ws2:
            init2 = ws2.receive_json()
            assert init2["type"] == "existing-peers"
            assert len(init2["peers_info"]) == 1
            assert init2["peers_info"][0]["display_name"] == "Host One"

            joined = ws1.receive_json()
            assert joined["type"] == "peer-joined"
            assert joined["display_name"] == "Guest One"

            # Offer relay
            ws1.send_json({"type": "offer", "target_id": init2["peer_id"], "sdp": {"type": "offer", "sdp": "v=0"}})
            relayed = ws2.receive_json()
            assert relayed["type"] == "offer"
            assert relayed["sender_id"] == init1["peer_id"]

            # Chat broadcast & persistence (isolated to Room One)
            ws1.send_json({"type": "chat", "content": "Hello Room One!"})
            chat1 = ws1.receive_json()
            chat2 = ws2.receive_json()
            assert chat1["type"] == "chat"
            assert chat1["message"]["content"] == "Hello Room One!"
            assert chat1["message"]["sender_name"] == "Host One"
            assert chat2["message"]["content"] == "Hello Room One!"

        # ws2 closed -> ws1 receives peer-left and DB stamps left_at
        left_evt = ws1.receive_json()
        assert left_evt["type"] == "peer-left"

    # Room Two never got Room One's chat
    assert client.get(f"/api/meetings/{id2}/chat").json() == []
    room1_chat = client.get(f"/api/meetings/{id1}/chat").json()
    assert len(room1_chat) == 1
    assert room1_chat[0]["content"] == "Hello Room One!"

    # Verify Guest One left_at was stamped automatically on WS disconnect
    details = client.get(f"/api/meetings/{id1}").json()
    guest_row = [p for p in details["participants"] if p["id"] == p2["id"]][0]
    assert guest_row["left_at"] is not None
