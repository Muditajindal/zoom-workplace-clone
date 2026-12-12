"""Idempotent sample database seeding for fresh deployments."""

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.config import settings
from app.models import ChatMessage, Meeting, Participant


def seed_database(db: Session) -> None:
    """Populate sample upcoming and recent meetings only when the database is empty."""
    if db.query(Meeting.id).first() is not None:
        return

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    base_url = settings.frontend_url.rstrip("/")

    upcoming_1 = Meeting(
        meeting_id="84291034721",
        title="Product Architecture & UI Review",
        description="Reviewing ConnectMeet dashboard polish, WebRTC media reliability, and schedule flows.",
        scheduled_at=now + timedelta(hours=2),
        duration_minutes=45,
        invite_link=f"{base_url}/join/84291034721",
        status="scheduled",
        created_at=now - timedelta(hours=1),
    )

    upcoming_2 = Meeting(
        meeting_id="87532019482",
        title="Frontend Engineering Standup",
        description="Daily sync covering Next.js App Router performance and screen-sharing UX.",
        scheduled_at=now + timedelta(days=1, hours=3),
        duration_minutes=30,
        invite_link=f"{base_url}/join/87532019482",
        status="scheduled",
        created_at=now - timedelta(minutes=30),
    )

    recent_1 = Meeting(
        meeting_id="81920475630",
        title="Sprint Retrospective",
        description="Reviewed WebSocket signaling stability and database constraints.",
        scheduled_at=now - timedelta(hours=5),
        duration_minutes=45,
        invite_link=f"{base_url}/join/81920475630",
        status="ended",
        created_at=now - timedelta(hours=6),
    )

    recent_2 = Meeting(
        meeting_id="86401928374",
        title="Quick Design Sync",
        description="Instant room sync on responsive mobile drawers.",
        scheduled_at=None,
        duration_minutes=30,
        invite_link=f"{base_url}/join/86401928374",
        status="ended",
        created_at=now - timedelta(days=1, hours=2),
    )

    db.add_all([upcoming_1, upcoming_2, recent_1, recent_2])
    db.flush()

    db.add_all([
        Participant(
            meeting_id=recent_1.id,
            display_name="Alex Rivera",
            role="host",
            joined_at=now - timedelta(hours=5),
            left_at=now - timedelta(hours=4, minutes=15),
            is_muted=False,
        ),
        Participant(
            meeting_id=recent_1.id,
            display_name="Maya Chen",
            role="participant",
            joined_at=now - timedelta(hours=5),
            left_at=now - timedelta(hours=4, minutes=15),
            is_muted=False,
        ),
        ChatMessage(
            meeting_id=recent_1.id,
            sender_name="Alex Rivera",
            sender_role="host",
            content="Welcome everyone! Let's walk through today's release items.",
            created_at=now - timedelta(hours=4, minutes=58),
        ),
    ])

    db.commit()
