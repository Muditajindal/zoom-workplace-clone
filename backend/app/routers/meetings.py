"""REST API endpoints for meeting management, lifecycle, chat, and host controls."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Participant
from app.routers.signaling import manager
from app.schemas import (
    ChatMessageResponse,
    HostActionRequest,
    InstantMeetingCreate,
    MeetingDetailsResponse,
    MeetingResponse,
    MeetingUpdate,
    ParticipantJoin,
    ParticipantResponse,
    ScheduledMeetingCreate,
)
from app.services.meetings import (
    create_instant_meeting,
    create_scheduled_meeting,
    delete_meeting,
    end_meeting,
    find_meeting_or_raise,
    get_chat_messages,
    get_meeting_details,
    get_recent_meetings,
    get_upcoming_meetings,
    get_utc_now_naive,
    join_meeting,
    leave_meeting,
    normalize_meeting_identifier,
    start_meeting,
    update_meeting,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/meetings", tags=["Meetings"])


@router.post("/instant", response_model=MeetingResponse, status_code=201)
def create_instant_meeting_route(
    meeting_data: InstantMeetingCreate,
    db: Session = Depends(get_db),
):
    try:
        return create_instant_meeting(db, meeting_data)
    except Exception as exc:
        logger.exception("Failed creating instant meeting: %s", exc)
        raise HTTPException(status_code=500, detail="Unable to create instant meeting")


@router.post("/schedule", response_model=MeetingResponse, status_code=201)
def create_scheduled_meeting_route(
    meeting_data: ScheduledMeetingCreate,
    db: Session = Depends(get_db),
):
    try:
        return create_scheduled_meeting(db, meeting_data)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    except Exception as exc:
        logger.exception("Failed scheduling meeting: %s", exc)
        raise HTTPException(status_code=500, detail="Unable to schedule meeting")


@router.get("/upcoming", response_model=list[MeetingResponse])
def upcoming_meetings_route(db: Session = Depends(get_db)):
    return get_upcoming_meetings(db)


@router.get("/recent", response_model=list[MeetingResponse])
def recent_meetings_route(db: Session = Depends(get_db)):
    return get_recent_meetings(db)


@router.patch("/{meeting_id}", response_model=MeetingResponse)
def update_meeting_route(
    meeting_id: str,
    payload: MeetingUpdate,
    db: Session = Depends(get_db),
):
    try:
        return update_meeting(db, meeting_id, payload)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    except RuntimeError as error:
        raise HTTPException(status_code=409, detail=str(error))


@router.delete("/{meeting_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meeting_route(meeting_id: str, db: Session = Depends(get_db)):
    try:
        delete_meeting(db, meeting_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))


@router.post("/{meeting_id}/start", response_model=MeetingResponse)
def start_meeting_route(meeting_id: str, db: Session = Depends(get_db)):
    try:
        return start_meeting(db, meeting_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except RuntimeError as error:
        raise HTTPException(status_code=409, detail=str(error))


@router.post("/{meeting_id}/end", response_model=MeetingResponse)
async def end_meeting_route(meeting_id: str, db: Session = Depends(get_db)):
    try:
        ended = end_meeting(db, meeting_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    await manager.broadcast(
        ended.meeting_id,
        {"type": "meeting-ended", "meeting_id": ended.meeting_id},
    )
    return ended


@router.post("/{meeting_id}/join", response_model=ParticipantResponse, status_code=201)
def join_meeting_route(
    meeting_id: str,
    participant_data: ParticipantJoin,
    db: Session = Depends(get_db),
):
    try:
        return join_meeting(db, meeting_id, participant_data)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except RuntimeError as error:
        raise HTTPException(status_code=409, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.post(
    "/{meeting_id}/participants/{participant_id}/leave",
    response_model=ParticipantResponse,
)
def leave_meeting_route(
    meeting_id: str,
    participant_id: int,
    db: Session = Depends(get_db),
):
    try:
        return leave_meeting(db, meeting_id, participant_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.get("/{meeting_id}/chat", response_model=list[ChatMessageResponse])
def get_chat_messages_route(meeting_id: str, db: Session = Depends(get_db)):
    try:
        return get_chat_messages(db, meeting_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))


@router.post("/{meeting_id}/host-action")
async def host_action_route(
    meeting_id: str,
    payload: HostActionRequest,
    db: Session = Depends(get_db),
):
    try:
        meeting = find_meeting_or_raise(db, meeting_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    if payload.actor_participant_id is not None:
        actor = (
            db.query(Participant)
            .filter(
                Participant.id == payload.actor_participant_id,
                Participant.meeting_id == meeting.id,
            )
            .first()
        )
        if not actor or actor.role != "host":
            raise HTTPException(status_code=403, detail="Only the host can perform this action.")

    normalized_code = normalize_meeting_identifier(meeting.meeting_id)

    if payload.action == "mute_all":
        for p in meeting.participants:
            if p.left_at is None and p.role != "host":
                p.is_muted = True
        db.commit()

        room = manager.active_connections.get(normalized_code, {})
        for peer in room.values():
            if peer.role != "host":
                peer.is_muted = True

        await manager.broadcast(normalized_code, {"type": "host-mute-all"})
        return {"ok": True, "action": "mute_all"}

    if payload.action == "end_meeting":
        ended = end_meeting(db, meeting.meeting_id)
        await manager.broadcast(
            normalized_code,
            {"type": "meeting-ended", "meeting_id": ended.meeting_id},
        )
        return {"ok": True, "action": "end_meeting"}

    if payload.action == "remove_participant":
        if payload.target_participant_id is None:
            raise HTTPException(status_code=400, detail="target_participant_id is required")
        target = (
            db.query(Participant)
            .filter(
                Participant.id == payload.target_participant_id,
                Participant.meeting_id == meeting.id,
            )
            .first()
        )
        if not target:
            raise HTTPException(status_code=404, detail="Participant not found")
        if target.role == "host":
            raise HTTPException(status_code=400, detail="Cannot remove the meeting host")

        target.left_at = get_utc_now_naive()
        db.commit()

        room = dict(manager.active_connections.get(normalized_code, {}))
        for peer_id, peer in room.items():
            if peer.participant_id == target.id:
                await manager.send_to_peer(
                    normalized_code,
                    peer_id,
                    {"type": "removed-by-host", "participant_id": target.id},
                )
                await manager.disconnect(normalized_code, peer_id)
                try:
                    await peer.websocket.close(code=4003)
                except Exception:
                    pass

        return {"ok": True, "action": "remove_participant", "participant_id": target.id}

    raise HTTPException(status_code=400, detail="Unsupported host action")


@router.get("/{meeting_id}", response_model=MeetingDetailsResponse)
def get_meeting_details_route(meeting_id: str, db: Session = Depends(get_db)):
    try:
        return get_meeting_details(db, meeting_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
