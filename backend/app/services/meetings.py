"""Business logic for meeting creation, lifecycle transitions, participants, and chat."""

import re
import secrets
from datetime import datetime, timezone
from urllib.parse import urlparse

from sqlalchemy import and_, not_
from sqlalchemy.orm import Session

from app.config import settings
from app.models import ChatMessage, Meeting, Participant
from app.schemas import InstantMeetingCreate, MeetingUpdate, ParticipantJoin, ScheduledMeetingCreate


def get_utc_now_naive() -> datetime:
    """Return current UTC time without tzinfo to match SQLite storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def normalize_meeting_identifier(identifier: str) -> str:
    """Extract a clean meeting ID from a raw ID, formatted ID, or full invite URL."""
    raw = identifier.strip()
    if not raw:
        return ""
    if raw.startswith("http://") or raw.startswith("https://"):
        parsed = urlparse(raw)
        segments = [seg for seg in parsed.path.split("/") if seg]
        if segments:
            raw = segments[-1]
    elif "/" in raw:
        without_query = raw.split("?", 1)[0].split("#", 1)[0]
        segments = [seg for seg in without_query.split("/") if seg]
        if segments:
            raw = segments[-1]
    return re.sub(r"[\s-]+", "", raw)


def build_invite_link(meeting_id: str) -> str:
    base = settings.frontend_url.rstrip("/")
    return f"{base}/join/{meeting_id}"


def generate_meeting_id(db: Session) -> str:
    """Generate a unique 11-digit meeting ID."""
    for _ in range(15):
        meeting_id = str(secrets.randbelow(90_000_000_000) + 10_000_000_000)
        existing = db.query(Meeting).filter(Meeting.meeting_id == meeting_id).first()
        if not existing:
            return meeting_id
    raise RuntimeError("Unable to generate a unique meeting ID")


def find_meeting_or_raise(db: Session, meeting_id: str) -> Meeting:
    clean_id = normalize_meeting_identifier(meeting_id)
    meeting = db.query(Meeting).filter(Meeting.meeting_id == clean_id).first()
    if not meeting:
        raise LookupError("Meeting not found")
    return meeting


def create_instant_meeting(db: Session, meeting_data: InstantMeetingCreate) -> Meeting:
    """Create an active instant meeting."""
    meeting_id = generate_meeting_id(db)
    new_meeting = Meeting(
        meeting_id=meeting_id,
        title=meeting_data.title.strip(),
        description=meeting_data.description,
        duration_minutes=meeting_data.duration_minutes,
        scheduled_at=None,
        invite_link=build_invite_link(meeting_id),
        status="active",
    )
    try:
        db.add(new_meeting)
        db.commit()
        db.refresh(new_meeting)
    except Exception:
        db.rollback()
        raise
    return new_meeting


def create_scheduled_meeting(db: Session, meeting_data: ScheduledMeetingCreate) -> Meeting:
    """Create a meeting scheduled for a future date and time."""
    scheduled_at = meeting_data.scheduled_at
    if scheduled_at.tzinfo is None or scheduled_at.utcoffset() is None:
        raise ValueError("Scheduled date and time must include a timezone")
    if scheduled_at <= datetime.now(timezone.utc):
        raise ValueError("Meeting must be scheduled for a future date and time")

    scheduled_at_utc = scheduled_at.astimezone(timezone.utc).replace(tzinfo=None)
    meeting_id = generate_meeting_id(db)

    new_meeting = Meeting(
        meeting_id=meeting_id,
        title=meeting_data.title.strip(),
        description=meeting_data.description,
        duration_minutes=meeting_data.duration_minutes,
        scheduled_at=scheduled_at_utc,
        invite_link=build_invite_link(meeting_id),
        status="scheduled",
    )
    try:
        db.add(new_meeting)
        db.commit()
        db.refresh(new_meeting)
    except Exception:
        db.rollback()
        raise
    return new_meeting


def update_meeting(db: Session, meeting_id: str, payload: MeetingUpdate) -> Meeting:
    """Update scheduled meeting details."""
    meeting = find_meeting_or_raise(db, meeting_id)
    if meeting.status == "ended":
        raise RuntimeError("Ended meetings cannot be edited")

    if payload.title is not None:
        meeting.title = payload.title.strip()
    if payload.description is not None:
        meeting.description = payload.description.strip() or None
    if payload.duration_minutes is not None:
        meeting.duration_minutes = payload.duration_minutes
    if payload.scheduled_at is not None:
        if payload.scheduled_at.tzinfo is None or payload.scheduled_at.utcoffset() is None:
            raise ValueError("Scheduled date and time must include a timezone")
        if payload.scheduled_at <= datetime.now(timezone.utc):
            raise ValueError("Meeting must be scheduled for a future date and time")
        meeting.scheduled_at = payload.scheduled_at.astimezone(timezone.utc).replace(tzinfo=None)

    try:
        db.commit()
        db.refresh(meeting)
    except Exception:
        db.rollback()
        raise
    return meeting


def delete_meeting(db: Session, meeting_id: str) -> None:
    """Delete a meeting and cascade its participants/messages."""
    meeting = find_meeting_or_raise(db, meeting_id)
    try:
        db.delete(meeting)
        db.commit()
    except Exception:
        db.rollback()
        raise


def start_meeting(db: Session, meeting_id: str) -> Meeting:
    """Activate a scheduled meeting so participants can join."""
    meeting = find_meeting_or_raise(db, meeting_id)
    if meeting.status == "ended":
        raise RuntimeError("This meeting has ended and cannot be restarted")
    if meeting.status == "scheduled":
        meeting.status = "active"
        db.commit()
        db.refresh(meeting)
    return meeting


def end_meeting(db: Session, meeting_id: str) -> Meeting:
    """Mark a meeting ended and stamp departure times for active participants."""
    meeting = find_meeting_or_raise(db, meeting_id)
    now = get_utc_now_naive()
    meeting.status = "ended"
    for participant in meeting.participants:
        if participant.left_at is None:
            participant.left_at = now
    try:
        db.commit()
        db.refresh(meeting)
    except Exception:
        db.rollback()
        raise
    return meeting


def join_meeting(db: Session, meeting_id: str, participant_data: ParticipantJoin) -> Participant:
    """Register a participant in a scheduled or active meeting, activating scheduled rooms."""
    meeting = find_meeting_or_raise(db, meeting_id)

    if meeting.status == "ended":
        raise RuntimeError("This meeting has ended and can no longer be joined.")

    display_name = participant_data.display_name.strip()
    if not display_name:
        raise ValueError("Display name cannot be empty")

    if meeting.status == "scheduled":
        meeting.status = "active"

    role = "host" if participant_data.role == "host" else "participant"

    new_participant = Participant(
        meeting_id=meeting.id,
        display_name=display_name,
        role=role,
        is_muted=False,
    )
    try:
        db.add(new_participant)
        db.commit()
        db.refresh(new_participant)
    except Exception:
        db.rollback()
        raise
    return new_participant


def leave_meeting(db: Session, meeting_id: str, participant_id: int) -> Participant:
    """Record participant departure idempotently."""
    meeting = find_meeting_or_raise(db, meeting_id)
    participant = (
        db.query(Participant)
        .filter(Participant.id == participant_id, Participant.meeting_id == meeting.id)
        .first()
    )
    if not participant:
        raise LookupError("Participant not found")

    if participant.left_at is None:
        participant.left_at = get_utc_now_naive()
        try:
            db.commit()
            db.refresh(participant)
        except Exception:
            db.rollback()
            raise
    return participant


def get_meeting_details(db: Session, meeting_id: str) -> Meeting:
    """Fetch meeting details and participants."""
    return find_meeting_or_raise(db, meeting_id)


def get_upcoming_meetings(db: Session) -> list[Meeting]:
    """Return future scheduled (or currently active future-scheduled) meetings."""
    now = get_utc_now_naive()
    return (
        db.query(Meeting)
        .filter(
            Meeting.status.in_(["scheduled", "active"]),
            Meeting.scheduled_at.isnot(None),
            Meeting.scheduled_at >= now,
        )
        .order_by(Meeting.scheduled_at.asc())
        .all()
    )


def get_recent_meetings(db: Session, limit: int = 10) -> list[Meeting]:
    """Return recent meetings excluding future unstarted scheduled meetings."""
    now = get_utc_now_naive()
    future_unstarted = and_(
        Meeting.status == "scheduled",
        Meeting.scheduled_at.isnot(None),
        Meeting.scheduled_at > now,
    )
    return (
        db.query(Meeting)
        .filter(not_(future_unstarted))
        .order_by(Meeting.created_at.desc())
        .limit(limit)
        .all()
    )


def get_chat_messages(db: Session, meeting_id: str) -> list[ChatMessage]:
    """Return persisted chat messages for a meeting in chronological order."""
    meeting = find_meeting_or_raise(db, meeting_id)
    return (
        db.query(ChatMessage)
        .filter(ChatMessage.meeting_id == meeting.id)
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
        .all()
    )
