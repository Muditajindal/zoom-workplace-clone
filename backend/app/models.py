"""Relational SQLite models for ConnectMeet meetings, participants, and chat messages."""

from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow_naive() -> datetime:
    """Return UTC timestamp without tzinfo for consistent SQLite storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Meeting(Base):
    __tablename__ = "meetings"

    id = Column(Integer, primary_key=True, index=True)
    meeting_id = Column(String(20), unique=True, index=True, nullable=False)
    title = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    scheduled_at = Column(DateTime(timezone=True), nullable=True)
    duration_minutes = Column(Integer, default=30)
    invite_link = Column(String(500), nullable=False)
    status = Column(String(20), default="scheduled", nullable=False)  # scheduled | active | ended
    created_at = Column(DateTime(timezone=True), default=utcnow_naive)

    participants = relationship(
        "Participant",
        back_populates="meeting",
        cascade="all, delete-orphan",
    )
    chat_messages = relationship(
        "ChatMessage",
        back_populates="meeting",
        cascade="all, delete-orphan",
    )


class Participant(Base):
    __tablename__ = "participants"

    id = Column(Integer, primary_key=True, index=True)
    meeting_id = Column(
        Integer,
        ForeignKey("meetings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    display_name = Column(String(100), nullable=False)
    role = Column(String(20), default="participant", nullable=False)  # host | participant
    joined_at = Column(DateTime(timezone=True), default=utcnow_naive)
    left_at = Column(DateTime(timezone=True), nullable=True)
    is_muted = Column(Boolean, default=False)

    meeting = relationship("Meeting", back_populates="participants")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    meeting_id = Column(
        Integer,
        ForeignKey("meetings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sender_name = Column(String(100), nullable=False)
    sender_role = Column(String(20), default="participant", nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow_naive)

    meeting = relationship("Meeting", back_populates="chat_messages")
