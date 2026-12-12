"""Pydantic v2 request and response schemas for ConnectMeet API."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MeetingBase(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    description: str | None = None
    duration_minutes: int = Field(default=30, ge=1, le=1440)


class InstantMeetingCreate(MeetingBase):
    pass


class ScheduledMeetingCreate(MeetingBase):
    scheduled_at: datetime


class MeetingUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = None
    scheduled_at: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=1, le=1440)


class MeetingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    meeting_id: str
    title: str
    description: str | None
    scheduled_at: datetime | None
    duration_minutes: int
    invite_link: str
    status: str
    created_at: datetime


class ParticipantJoin(BaseModel):
    display_name: str = Field(min_length=1, max_length=100)
    role: Literal["host", "participant"] = "participant"


class ParticipantResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    meeting_id: int
    display_name: str
    role: str
    joined_at: datetime
    left_at: datetime | None
    is_muted: bool


class ChatMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    meeting_id: int
    sender_name: str
    sender_role: str
    content: str
    created_at: datetime


class MeetingDetailsResponse(MeetingResponse):
    participants: list[ParticipantResponse] = Field(default_factory=list)


class HostActionRequest(BaseModel):
    action: Literal["mute_all", "remove_participant", "end_meeting"]
    actor_participant_id: int | None = None
    target_participant_id: int | None = None
