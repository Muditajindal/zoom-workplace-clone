"""WebSocket signaling, real-time chat, media state sync, and host controls."""

import logging
import secrets
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.database import SessionLocal
from app.models import ChatMessage, Meeting, Participant
from app.services.meetings import get_utc_now_naive, normalize_meeting_identifier

logger = logging.getLogger(__name__)

router = APIRouter(tags=["WebSocket Signaling"])


@dataclass
class PeerConnection:
    websocket: WebSocket
    peer_id: str
    display_name: str = "Participant"
    role: str = "participant"
    participant_id: int | None = None
    is_muted: bool = False
    is_video_on: bool = False
    is_screen_sharing: bool = False

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "peer_id": self.peer_id,
            "display_name": self.display_name,
            "role": self.role,
            "participant_id": self.participant_id,
            "is_muted": self.is_muted,
            "is_video_on": self.is_video_on,
            "is_screen_sharing": self.is_screen_sharing,
        }


@dataclass
class ConnectionManager:
    active_connections: dict[str, dict[str, PeerConnection]] = field(default_factory=dict)

    async def connect(
        self,
        meeting_id: str,
        websocket: WebSocket,
        display_name: str,
        role: str,
        participant_id: int | None,
    ) -> PeerConnection:
        await websocket.accept()
        peer_id = secrets.token_urlsafe(8)

        room = self.active_connections.setdefault(meeting_id, {})
        existing_peers_info = [peer.to_public_dict() for peer in room.values()]
        existing_peer_ids = [peer.peer_id for peer in room.values()]

        peer = PeerConnection(
            websocket=websocket,
            peer_id=peer_id,
            display_name=display_name or "Participant",
            role=role if role in ("host", "participant") else "participant",
            participant_id=participant_id,
        )
        room[peer_id] = peer

        await websocket.send_json(
            {
                "type": "existing-peers",
                "peer_id": peer_id,
                "peers": existing_peer_ids,
                "peers_info": existing_peers_info,
            }
        )

        await self.broadcast(
            meeting_id,
            {
                "type": "peer-joined",
                **peer.to_public_dict(),
            },
            exclude_peer_id=peer_id,
        )

        return peer

    async def disconnect(self, meeting_id: str, peer_id: str) -> PeerConnection | None:
        room = self.active_connections.get(meeting_id)
        if not room or peer_id not in room:
            return None

        removed = room.pop(peer_id)
        if not room:
            self.active_connections.pop(meeting_id, None)

        await self.broadcast(
            meeting_id,
            {"type": "peer-left", "peer_id": peer_id},
        )
        return removed

    async def send_to_peer(
        self,
        meeting_id: str,
        target_id: str,
        payload: dict[str, Any],
    ) -> None:
        room = self.active_connections.get(meeting_id, {})
        target = room.get(target_id)
        if not target:
            return
        try:
            await target.websocket.send_json(payload)
        except Exception:
            logger.debug("Failed sending WS message to peer %s", target_id)

    async def broadcast(
        self,
        meeting_id: str,
        payload: dict[str, Any],
        exclude_peer_id: str | None = None,
    ) -> None:
        room = dict(self.active_connections.get(meeting_id, {}))
        for pid, peer in room.items():
            if exclude_peer_id and pid == exclude_peer_id:
                continue
            try:
                await peer.websocket.send_json(payload)
            except Exception:
                logger.debug("Failed broadcasting WS message to peer %s", pid)

    async def relay(self, meeting_id: str, sender_id: str, message: dict[str, Any]) -> None:
        target_id = message.get("target_id")
        if not target_id or target_id == sender_id:
            return
        await self.send_to_peer(
            meeting_id,
            target_id,
            {**message, "sender_id": sender_id},
        )


manager = ConnectionManager()


def _mark_participant_left(participant_id: int | None) -> None:
    if not participant_id:
        return
    with SessionLocal() as db:
        participant = db.query(Participant).filter(Participant.id == participant_id).first()
        if participant and participant.left_at is None:
            participant.left_at = get_utc_now_naive()
            db.commit()


def _persist_chat_message(
    meeting_code: str,
    sender_name: str,
    sender_role: str,
    content: str,
) -> dict[str, Any]:
    now = get_utc_now_naive()
    with SessionLocal() as db:
        meeting = db.query(Meeting).filter(Meeting.meeting_id == meeting_code).first()
        if meeting:
            msg = ChatMessage(
                meeting_id=meeting.id,
                sender_name=sender_name,
                sender_role=sender_role,
                content=content,
                created_at=now,
            )
            db.add(msg)
            db.commit()
            db.refresh(msg)
            return {
                "id": msg.id,
                "meeting_id": msg.meeting_id,
                "sender_name": msg.sender_name,
                "sender_role": msg.sender_role,
                "content": msg.content,
                "created_at": msg.created_at.isoformat() + "Z",
            }
    return {
        "id": int(now.timestamp() * 1000),
        "meeting_id": 0,
        "sender_name": sender_name,
        "sender_role": sender_role,
        "content": content,
        "created_at": now.isoformat() + "Z",
    }


@router.websocket("/ws/{meeting_id}")
async def meeting_signaling(
    websocket: WebSocket,
    meeting_id: str,
    display_name: str = Query(default="Participant", max_length=100),
    role: str = Query(default="participant"),
    participant_id: int | None = Query(default=None),
) -> None:
    normalized_id = normalize_meeting_identifier(meeting_id) or meeting_id

    # Verify authoritative role/name from DB if participant_id was supplied
    resolved_name = display_name.strip() or "Participant"
    resolved_role = role if role in ("host", "participant") else "participant"
    if participant_id is not None:
        with SessionLocal() as db:
            p = db.query(Participant).filter(Participant.id == participant_id).first()
            if p:
                resolved_name = p.display_name
                resolved_role = p.role

    peer = await manager.connect(
        normalized_id,
        websocket,
        display_name=resolved_name,
        role=resolved_role,
        participant_id=participant_id,
    )

    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                continue

            message_type = data.get("type")

            if message_type in {"offer", "answer", "ice-candidate"}:
                await manager.relay(normalized_id, peer.peer_id, data)

            elif message_type == "media-state":
                if isinstance(data.get("is_muted"), bool):
                    peer.is_muted = data["is_muted"]
                if isinstance(data.get("is_video_on"), bool):
                    peer.is_video_on = data["is_video_on"]
                if isinstance(data.get("is_screen_sharing"), bool):
                    peer.is_screen_sharing = data["is_screen_sharing"]

                if peer.participant_id is not None and isinstance(data.get("is_muted"), bool):
                    with SessionLocal() as db:
                        p = db.query(Participant).filter(Participant.id == peer.participant_id).first()
                        if p:
                            p.is_muted = peer.is_muted
                            db.commit()

                await manager.broadcast(
                    normalized_id,
                    {
                        "type": "peer-media-state",
                        **peer.to_public_dict(),
                    },
                    exclude_peer_id=peer.peer_id,
                )

            elif message_type == "chat":
                content = str(data.get("content", "")).strip()
                if not content:
                    continue
                content = content[:2000]
                saved = _persist_chat_message(
                    normalized_id,
                    peer.display_name,
                    peer.role,
                    content,
                )
                await manager.broadcast(
                    normalized_id,
                    {
                        "type": "chat",
                        "message": {
                            **saved,
                            "peer_id": peer.peer_id,
                        },
                    },
                )

    except WebSocketDisconnect:
        removed = await manager.disconnect(normalized_id, peer.peer_id)
        if removed:
            _mark_participant_left(removed.participant_id)
