"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearRoomSession,
  formatMeetingId,
  getApiUrl,
  getIceServers,
  getInitials,
  getRoomSession,
  getWsUrl,
  RoomSession,
  saveRoomSession,
} from "@/lib/config";

type ParticipantRecord = {
  id: number;
  display_name: string;
  role: string;
  joined_at: string;
  left_at: string | null;
  is_muted: boolean;
};

type Meeting = {
  id: number;
  meeting_id: string;
  title: string;
  description: string | null;
  scheduled_at: string | null;
  duration_minutes: number;
  invite_link: string;
  status: string;
  created_at: string;
  participants: ParticipantRecord[];
};

type RemotePeer = {
  peer_id: string;
  display_name: string;
  role: string;
  participant_id: number | null;
  is_muted: boolean;
  is_video_on: boolean;
  is_screen_sharing: boolean;
  stream?: MediaStream;
};

type ChatMessage = {
  id: number;
  sender_name: string;
  sender_role: string;
  content: string;
  created_at: string;
  peer_id?: string;
};

type SignalMessage = {
  type: string;
  peer_id?: string;
  peers?: string[];
  peers_info?: Array<Omit<RemotePeer, "stream">>;
  sender_id?: string;
  target_id?: string;
  display_name?: string;
  role?: string;
  participant_id?: number | null;
  is_muted?: boolean;
  is_video_on?: boolean;
  is_screen_sharing?: boolean;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  message?: ChatMessage;
};

type SidePanelTab = "participants" | "chat";

function formatClock(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function formatMessageTime(iso: string): string {
  const hasTz = /Z$|[+-]\d{2}:\d{2}$/.test(iso);
  const d = new Date(hasTz ? iso : `${iso}Z`);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function BrandLogo({ size = 30 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#0E72ED] text-white"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="currentColor">
        <path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h8a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 14 19H6a2.5 2.5 0 0 1-2.5-2.5v-9Zm14.2 1.85 3.45-2.3A.9.9 0 0 1 22.5 7.8v8.4a.9.9 0 0 1-1.35.75l-3.45-2.3V9.35Z" />
      </svg>
    </span>
  );
}

function RoomIcon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    mic: (
      <>
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8" />
      </>
    ),
    micOff: (
      <>
        <path d="m2 2 20 20M18.89 13.23A7.12 7.12 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.34V5a3 3 0 0 0-5.68-1.33M9 9v3a3 3 0 0 0 5.12 2.12M12 19v3M8 22h8" />
      </>
    ),
    video: (
      <>
        <rect x="2.5" y="6" width="13.5" height="12" rx="2.5" />
        <path d="m16 10 5.5-3.2v10.4L16 14z" />
      </>
    ),
    videoOff: (
      <>
        <path d="M10.66 6H14a2 2 0 0 1 2 2v2.34l1 1L21.5 8v8l-3-2M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2l10 10ZM2 2l20 20" />
      </>
    ),
    share: (
      <>
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 20h8M12 17v3M12 13V8m0 0-2.5 2.5M12 8l2.5 2.5" />
      </>
    ),
    stopShare: (
      <>
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 20h8M12 17v3M9.5 9.5l5 5M14.5 9.5l-5 5" />
      </>
    ),
    chat: (
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
    ),
    participants: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 16v-4M12 8h.01" />
      </>
    ),
    copy: (
      <>
        <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
        <path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
      </>
    ),
    check: <path d="m5 12 4.2 4.2L19 6.5" />,
    close: <path d="m18 6-12 12M6 6l12 12" />,
    send: <path d="m22 2-7 20-4-9-9-4Z" />,
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />,
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.info}
    </svg>
  );
}

function StreamVideo({
  stream,
  muted = false,
  contain = false,
}: {
  stream: MediaStream;
  muted?: boolean;
  contain?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      el.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={`h-full w-full ${contain ? "bg-black object-contain" : "object-cover"}`}
    />
  );
}

export default function MeetingRoomClient({ meetingId }: { meetingId: string }) {
  const router = useRouter();

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removedReason, setRemovedReason] = useState("");

  // Participant registration session
  const [session, setSession] = useState<RoomSession | null>(null);
  const [prejoinName, setPrejoinName] = useState("");
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [prejoinError, setPrejoinError] = useState("");

  // Local media & sharing state
  const [mediaNotice, setMediaNotice] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [cameraStarted, setCameraStarted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [startingMedia, setStartingMedia] = useState(false);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);

  // Signaling, peers, chat, panels
  const [connectionStatus, setConnectionStatus] = useState("Connecting...");
  const [remotePeers, setRemotePeers] = useState<Record<string, RemotePeer>>({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);

  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<SidePanelTab>("participants");
  const [showInfoPopover, setShowInfoPopover] = useState(false);
  const [showLeaveMenu, setShowLeaveMenu] = useState(false);
  const [copiedLabel, setCopiedLabel] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Refs for WebRTC & cleanup
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const myPeerIdRef = useRef<string | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const chatEndRef = useRef<HTMLDivElement>(null);

  const leavingRef = useRef(false);
  const removedByHostRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);

  const refreshMeetingDetails = useCallback(async () => {
    try {
      const res = await fetch(`${getApiUrl()}/api/meetings/${encodeURIComponent(meetingId)}`);
      if (!res.ok) return;
      const data = (await res.json()) as Meeting;
      setMeeting(data);
    } catch {
      // Ignore background refresh failures
    }
  }, [meetingId]);

  // Initial load of meeting + saved participant session
  useEffect(() => {
    let cancelled = false;

    async function loadMeeting() {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(
          `${getApiUrl()}/api/meetings/${encodeURIComponent(meetingId)}`
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.detail || "Meeting could not be found.");
        }
        if (data.status === "ended") {
          throw new Error("This meeting has ended and can no longer be joined.");
        }

        if (cancelled) return;
        setMeeting(data);

        const savedName = window.localStorage.getItem("zoom_display_name") || "";
        setPrejoinName(savedName);

        const existingSession = getRoomSession(data.meeting_id);
        if (existingSession) {
          const stillActive = (data.participants as ParticipantRecord[]).some(
            (p) => p.id === existingSession.participantId && !p.left_at
          );
          if (stillActive) {
            setSession(existingSession);
          } else {
            clearRoomSession(data.meeting_id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load meeting details.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    if (meetingId) {
      void loadMeeting();
    }

    return () => {
      cancelled = true;
    };
  }, [meetingId]);

  // Elapsed meeting timer once inside room
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  // Keep local camera preview attached whenever element mounts/remounts
  useEffect(() => {
    if (localVideoRef.current && camStreamRef.current && cameraOn && !isScreenSharing) {
      localVideoRef.current.srcObject = camStreamRef.current;
    }
  }, [cameraStarted, cameraOn, isScreenSharing, session]);

  // Scroll chat to newest message
  useEffect(() => {
    if (panelOpen && panelTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages, panelOpen, panelTab]);

  // Collapse side panel on mobile by default after mount so video stage stays visible
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setPanelOpen(false);
    }
  }, []);

  function sendSignal(message: object) {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  function broadcastMediaState(overrides?: {
    is_muted?: boolean;
    is_video_on?: boolean;
    is_screen_sharing?: boolean;
  }) {
    sendSignal({
      type: "media-state",
      is_muted: overrides?.is_muted ?? !micOn,
      is_video_on: overrides?.is_video_on ?? cameraOn,
      is_screen_sharing: overrides?.is_screen_sharing ?? isScreenSharing,
    });
  }

  function removePeer(peerId: string) {
    const connection = peerConnectionsRef.current.get(peerId);
    if (connection) {
      connection.close();
      peerConnectionsRef.current.delete(peerId);
    }
    pendingCandidatesRef.current.delete(peerId);
    makingOfferRef.current.delete(peerId);

    setRemotePeers((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }

  function getActiveOutgoingVideoTrack(): MediaStreamTrack | null {
    const screenTrack = screenStreamRef.current?.getVideoTracks()[0];
    if (screenTrack && screenTrack.readyState === "live") {
      return screenTrack;
    }
    const camTrack = camStreamRef.current?.getVideoTracks()[0];
    if (camTrack && camTrack.readyState === "live") {
      return camTrack;
    }
    return null;
  }

  function createPeerConnection(peerId: string): RTCPeerConnection {
    const existing = peerConnectionsRef.current.get(peerId);
    if (existing) return existing;

    const connection = new RTCPeerConnection(getIceServers());

    const audioTrack = camStreamRef.current?.getAudioTracks()[0];
    if (audioTrack && audioTrack.readyState === "live" && camStreamRef.current) {
      connection.addTrack(audioTrack, camStreamRef.current);
    }

    const videoTrack = getActiveOutgoingVideoTrack();
    const videoStream = screenStreamRef.current ?? camStreamRef.current;
    if (videoTrack && videoStream) {
      connection.addTrack(videoTrack, videoStream);
    }

    connection.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({
          type: "ice-candidate",
          target_id: peerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    connection.ontrack = (event) => {
      const incomingStream = event.streams[0] || new MediaStream([event.track]);
      setRemotePeers((prev) => {
        const current = prev[peerId] ?? {
          peer_id: peerId,
          display_name: "Participant",
          role: "participant",
          participant_id: null,
          is_muted: false,
          is_video_on: true,
          is_screen_sharing: false,
        };
        return {
          ...prev,
          [peerId]: {
            ...current,
            stream: incomingStream,
          },
        };
      });
    };

    connection.onconnectionstatechange = () => {
      if (
        connection.connectionState === "failed" ||
        connection.connectionState === "closed"
      ) {
        removePeer(peerId);
      }
    };

    peerConnectionsRef.current.set(peerId, connection);
    return connection;
  }

  async function flushPendingCandidates(peerId: string) {
    const connection = peerConnectionsRef.current.get(peerId);
    const candidates = pendingCandidatesRef.current.get(peerId) || [];
    if (!connection?.remoteDescription) return;

    for (const candidate of candidates) {
      try {
        await connection.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error("Unable to add ICE candidate:", err);
      }
    }
    pendingCandidatesRef.current.delete(peerId);
  }

  async function createOffer(peerId: string) {
    const connection = createPeerConnection(peerId);
    if (makingOfferRef.current.get(peerId) || connection.signalingState !== "stable") {
      return;
    }

    try {
      makingOfferRef.current.set(peerId, true);
      const offer = await connection.createOffer();
      if (connection.signalingState !== "stable") return;
      await connection.setLocalDescription(offer);

      sendSignal({
        type: "offer",
        target_id: peerId,
        sdp: connection.localDescription,
      });
    } catch (err) {
      console.error("Unable to create offer:", err);
      setMediaError("Unable to negotiate media connection with a participant.");
    } finally {
      makingOfferRef.current.set(peerId, false);
    }
  }

  async function stopScreenShare(restoreNotice = false) {
    const screenStream = screenStreamRef.current;
    if (screenStream) {
      screenStream.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      screenStreamRef.current = null;
    }
    setLocalScreenStream(null);
    setIsScreenSharing(false);

    const camTrack = camStreamRef.current?.getVideoTracks()[0] ?? null;

    for (const [peerId, connection] of peerConnectionsRef.current.entries()) {
      const videoSender = connection
        .getSenders()
        .find((sender) => sender.track?.kind === "video") ??
        connection
          .getTransceivers()
          .find((t) => t.receiver.track?.kind === "video")?.sender;

      if (videoSender) {
        try {
          await videoSender.replaceTrack(camTrack);
        } catch {
          if (camTrack && camStreamRef.current) {
            connection.addTrack(camTrack, camStreamRef.current);
            await createOffer(peerId);
          }
        }
      }
    }

    broadcastMediaState({
      is_screen_sharing: false,
      is_video_on: Boolean(camTrack && camTrack.enabled),
    });

    if (restoreNotice) {
      setMediaNotice("Screen sharing stopped. Webcam restored.");
    }
  }

  function cleanupLocalResources() {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    socketRef.current?.close();
    socketRef.current = null;

    peerConnectionsRef.current.forEach((connection) => connection.close());
    peerConnectionsRef.current.clear();
    pendingCandidatesRef.current.clear();
    makingOfferRef.current.clear();

    camStreamRef.current?.getTracks().forEach((track) => track.stop());
    camStreamRef.current = null;

    screenStreamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    screenStreamRef.current = null;
  }

  async function handleSignalMessage(message: SignalMessage) {
    try {
      if (message.type === "existing-peers") {
        myPeerIdRef.current = message.peer_id ?? null;
        const infos = message.peers_info ?? [];
        const peerIds = message.peers ?? infos.map((p) => p.peer_id);

        setRemotePeers((prev) => {
          const next: Record<string, RemotePeer> = {};
          for (const info of infos) {
            next[info.peer_id] = {
              ...info,
              stream: prev[info.peer_id]?.stream,
            };
          }
          return next;
        });

        setConnectionStatus("Connected");
        broadcastMediaState();

        for (const peerId of peerIds) {
          await createOffer(peerId);
        }
        return;
      }

      if (message.type === "peer-joined" && message.peer_id) {
        const peerId = message.peer_id;
        setRemotePeers((prev) => ({
          ...prev,
          [peerId]: {
            peer_id: peerId,
            display_name: message.display_name || "Participant",
            role: message.role || "participant",
            participant_id: message.participant_id ?? null,
            is_muted: Boolean(message.is_muted),
            is_video_on: Boolean(message.is_video_on),
            is_screen_sharing: Boolean(message.is_screen_sharing),
            stream: prev[peerId]?.stream,
          },
        }));
        void refreshMeetingDetails();
        return;
      }

      if (message.type === "peer-media-state" && message.peer_id) {
        const peerId = message.peer_id;
        setRemotePeers((prev) => {
          const existing = prev[peerId];
          if (!existing) return prev;
          return {
            ...prev,
            [peerId]: {
              ...existing,
              is_muted: message.is_muted ?? existing.is_muted,
              is_video_on: message.is_video_on ?? existing.is_video_on,
              is_screen_sharing: message.is_screen_sharing ?? existing.is_screen_sharing,
            },
          };
        });
        return;
      }

      if (message.type === "peer-left" && message.peer_id) {
        removePeer(message.peer_id);
        void refreshMeetingDetails();
        return;
      }

      if (message.type === "chat" && message.message) {
        const incoming = message.message;
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id && m.created_at === incoming.created_at)) {
            return prev;
          }
          return [...prev, incoming];
        });
        if (!panelOpen || panelTab !== "chat") {
          setUnreadChat((prev) => prev + 1);
        }
        return;
      }

      if (message.type === "host-mute-all") {
        if (session?.role !== "host") {
          camStreamRef.current?.getAudioTracks().forEach((track) => {
            track.enabled = false;
          });
          setMicOn(false);
          sendSignal({
            type: "media-state",
            is_muted: true,
            is_video_on: cameraOn,
            is_screen_sharing: isScreenSharing,
          });
          setMediaNotice("The host muted all participants.");
        }
        return;
      }

      if (message.type === "removed-by-host") {
        removedByHostRef.current = true;
        cleanupLocalResources();
        if (meeting) clearRoomSession(meeting.meeting_id);
        setRemovedReason("You were removed from the meeting by the host.");
        return;
      }

      if (message.type === "meeting-ended") {
        removedByHostRef.current = true;
        cleanupLocalResources();
        if (meeting) clearRoomSession(meeting.meeting_id);
        setRemovedReason("The host has ended this meeting.");
        return;
      }

      if (message.type === "offer" && message.sender_id && message.sdp) {
        const peerId = message.sender_id;
        const connection = createPeerConnection(peerId);
        const makingOffer = Boolean(makingOfferRef.current.get(peerId));
        const offerCollision = makingOffer || connection.signalingState !== "stable";
        const polite = (myPeerIdRef.current || "") < peerId;

        if (!polite && offerCollision) {
          return;
        }

        await connection.setRemoteDescription(new RTCSessionDescription(message.sdp));
        await flushPendingCandidates(peerId);

        const answer = await connection.createAnswer();
        await connection.setLocalDescription(answer);

        sendSignal({
          type: "answer",
          target_id: peerId,
          sdp: connection.localDescription,
        });
        return;
      }

      if (message.type === "answer" && message.sender_id && message.sdp) {
        const connection = peerConnectionsRef.current.get(message.sender_id);
        if (!connection || connection.signalingState === "stable") return;

        await connection.setRemoteDescription(new RTCSessionDescription(message.sdp));
        await flushPendingCandidates(message.sender_id);
        return;
      }

      if (message.type === "ice-candidate" && message.sender_id && message.candidate) {
        const peerId = message.sender_id;
        const connection = peerConnectionsRef.current.get(peerId);
        if (connection?.remoteDescription) {
          await connection.addIceCandidate(new RTCIceCandidate(message.candidate));
        } else {
          const pending = pendingCandidatesRef.current.get(peerId) || [];
          pending.push(message.candidate);
          pendingCandidatesRef.current.set(peerId, pending);
        }
      }
    } catch (err) {
      console.error("Signaling error:", err);
      setMediaError("A media signaling error occurred. Reconnecting if needed.");
    }
  }

  const handleSignalMessageRef = useRef(handleSignalMessage);
  useEffect(() => {
    handleSignalMessageRef.current = handleSignalMessage;
  });

  // Connect WebSocket signaling + load chat history once participant session exists
  useEffect(() => {
    if (!meeting?.meeting_id || !session) return;

    const currentMeetingId = meeting.meeting_id;
    let disposed = false;

    async function loadChatHistory() {
      try {
        const res = await fetch(
          `${getApiUrl()}/api/meetings/${encodeURIComponent(currentMeetingId)}/chat`
        );
        if (res.ok && !disposed) {
          setChatMessages(await res.json());
        }
      } catch {
        // Ignore chat history load failure
      }
    }

    void loadChatHistory();

    function connectWs() {
      if (disposed || leavingRef.current || removedByHostRef.current) return;
      if (socketRef.current && socketRef.current.readyState !== WebSocket.CLOSED) {
        return;
      }

      const wsUrl =
        `${getWsUrl()}/ws/${encodeURIComponent(currentMeetingId)}` +
        `?display_name=${encodeURIComponent(session!.displayName)}` +
        `&role=${encodeURIComponent(session!.role)}` +
        `&participant_id=${session!.participantId}`;

      const socket = new WebSocket(wsUrl);
      socketRef.current = socket;

      socket.onopen = () => {
        reconnectAttemptRef.current = 0;
        setMediaError("");
        setConnectionStatus("Connected");
      };

      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data) as SignalMessage;
        void handleSignalMessageRef.current(msg);
      };

      socket.onerror = () => {
        setConnectionStatus("Connection issue");
      };

      socket.onclose = () => {
        socketRef.current = null;
        if (disposed || leavingRef.current || removedByHostRef.current) {
          setConnectionStatus("Disconnected");
          return;
        }
        if (reconnectAttemptRef.current < 5) {
          const delayMs = Math.min(1500 * 2 ** reconnectAttemptRef.current, 10000);
          reconnectAttemptRef.current += 1;
          setConnectionStatus("Reconnecting...");
          reconnectTimerRef.current = window.setTimeout(connectWs, delayMs);
        } else {
          setConnectionStatus("Disconnected");
          setMediaError("Lost connection to the signaling server.");
        }
      };
    }

    connectWs();

    const handlePageHide = () => {
      if (!leavingRef.current && session?.participantId) {
        const leaveUrl = `${getApiUrl()}/api/meetings/${encodeURIComponent(
          currentMeetingId
        )}/participants/${session.participantId}/leave`;
        if (navigator.sendBeacon) {
          navigator.sendBeacon(leaveUrl);
        } else {
          void fetch(leaveUrl, { method: "POST", keepalive: true });
        }
      }
    };

    window.addEventListener("pagehide", handlePageHide);

    return () => {
      disposed = true;
      window.removeEventListener("pagehide", handlePageHide);
      cleanupLocalResources();
    };
  }, [meeting?.meeting_id, session]);

  async function handlePrejoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!meeting) return;
    const cleanName = prejoinName.trim();
    if (!cleanName) {
      setPrejoinError("Please enter your display name.");
      return;
    }

    try {
      setJoiningRoom(true);
      setPrejoinError("");
      const res = await fetch(
        `${getApiUrl()}/api/meetings/${encodeURIComponent(meeting.meeting_id)}/join`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ display_name: cleanName, role: "participant" }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Unable to join meeting.");
      }

      const newSession: RoomSession = {
        participantId: data.id,
        displayName: data.display_name,
        role: data.role === "host" ? "host" : "participant",
      };
      window.localStorage.setItem("zoom_display_name", cleanName);
      saveRoomSession(meeting.meeting_id, newSession);
      setSession(newSession);
      await refreshMeetingDetails();
    } catch (err) {
      setPrejoinError(err instanceof Error ? err.message : "Unable to join meeting.");
    } finally {
      setJoiningRoom(false);
    }
  }

  async function startMedia({
    wantVideo,
    wantAudio,
  }: {
    wantVideo: boolean;
    wantAudio: boolean;
  }) {
    if (startingMedia) return;

    try {
      setStartingMedia(true);
      setMediaError("");
      setMediaNotice("");

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera and microphone access requires localhost or HTTPS.");
      }

      const existing = camStreamRef.current;
      const needVideo = wantVideo && (!existing || existing.getVideoTracks().length === 0);
      const needAudio = wantAudio && (!existing || existing.getAudioTracks().length === 0);

      if (!needVideo && !needAudio) {
        if (existing) {
          if (wantVideo) existing.getVideoTracks().forEach((t) => { t.enabled = true; });
          if (wantAudio) existing.getAudioTracks().forEach((t) => { t.enabled = true; });
          const nextCam = existing.getVideoTracks().some((t) => t.enabled);
          const nextMic = existing.getAudioTracks().some((t) => t.enabled);
          setCameraOn(nextCam);
          setMicOn(nextMic);
          broadcastMediaState({ is_muted: !nextMic, is_video_on: nextCam });
        }
        return;
      }

      const newStream = await navigator.mediaDevices.getUserMedia({
        video: needVideo,
        audio: needAudio,
      });

      const targetStream = existing ?? new MediaStream();
      newStream.getTracks().forEach((track) => targetStream.addTrack(track));
      camStreamRef.current = targetStream;

      if (localVideoRef.current && !isScreenSharing) {
        localVideoRef.current.srcObject = targetStream;
      }

      const hasVideo = targetStream.getVideoTracks().length > 0;
      const hasAudio = targetStream.getAudioTracks().length > 0;
      const nextCam = hasVideo && targetStream.getVideoTracks().some((t) => t.enabled);
      const nextMic = hasAudio && targetStream.getAudioTracks().some((t) => t.enabled);

      setCameraStarted(hasVideo || hasAudio);
      setCameraOn(nextCam);
      setMicOn(nextMic);

      for (const [peerId, connection] of peerConnectionsRef.current.entries()) {
        let needsOffer = false;
        const senders = connection.getSenders();

        for (const track of newStream.getTracks()) {
          if (track.kind === "video" && isScreenSharing) {
            continue;
          }
          if (!senders.some((s) => s.track === track)) {
            const existingKindSender = senders.find((s) => s.track?.kind === track.kind);
            if (existingKindSender) {
              await existingKindSender.replaceTrack(track);
            } else {
              connection.addTrack(track, targetStream);
              needsOffer = true;
            }
          }
        }
        if (needsOffer) {
          await createOffer(peerId);
        }
      }

      broadcastMediaState({ is_muted: !nextMic, is_video_on: nextCam });
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setMediaError(
          "Camera or microphone permission was denied. Allow access in your browser settings and try again."
        );
      } else if (err instanceof DOMException && err.name === "NotFoundError") {
        setMediaError("No camera or microphone device was detected.");
      } else {
        setMediaError(
          err instanceof Error ? err.message : "Unable to access camera or microphone."
        );
      }
    } finally {
      setStartingMedia(false);
    }
  }

  function toggleCamera() {
    const stream = camStreamRef.current;
    const videoTracks = stream?.getVideoTracks() ?? [];
    if (!stream || videoTracks.length === 0) {
      void startMedia({ wantVideo: true, wantAudio: !stream });
      return;
    }

    const nextCam = !cameraOn;
    videoTracks.forEach((track) => {
      track.enabled = nextCam;
    });
    setCameraOn(nextCam);
    broadcastMediaState({ is_video_on: nextCam });
  }

  function toggleMicrophone() {
    const stream = camStreamRef.current;
    const audioTracks = stream?.getAudioTracks() ?? [];
    if (!stream || audioTracks.length === 0) {
      void startMedia({ wantVideo: false, wantAudio: true });
      return;
    }

    const nextMic = !micOn;
    audioTracks.forEach((track) => {
      track.enabled = nextMic;
    });
    setMicOn(nextMic);
    broadcastMediaState({ is_muted: !nextMic });
  }

  async function toggleScreenShare() {
    if (isScreenSharing) {
      await stopScreenShare(true);
      return;
    }

    setMediaError("");
    setMediaNotice("");

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError("Screen sharing is not supported in this browser.");
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) {
        displayStream.getTracks().forEach((t) => t.stop());
        return;
      }

      screenStreamRef.current = displayStream;
      setLocalScreenStream(displayStream);
      setIsScreenSharing(true);

      screenTrack.onended = () => {
        void stopScreenShare(true);
      };

      for (const [peerId, connection] of peerConnectionsRef.current.entries()) {
        const videoSender =
          connection.getSenders().find((sender) => sender.track?.kind === "video") ??
          connection
            .getTransceivers()
            .find((t) => t.receiver.track?.kind === "video")?.sender;

        if (videoSender) {
          await videoSender.replaceTrack(screenTrack);
        } else {
          connection.addTrack(screenTrack, displayStream);
          await createOffer(peerId);
        }
      }

      broadcastMediaState({ is_screen_sharing: true, is_video_on: true });
    } catch (err) {
      if (err instanceof DOMException && (err.name === "AbortError" || err.name === "NotAllowedError")) {
        setMediaNotice("Screen sharing cancelled.");
      } else {
        setMediaError(
          err instanceof Error ? err.message : "Unable to start screen sharing."
        );
      }
    }
  }

  function handleSendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = chatInput.trim();
    if (!content) return;
    if (socketRef.current?.readyState !== WebSocket.OPEN) {
      setMediaError("Cannot send message while disconnected.");
      return;
    }
    sendSignal({ type: "chat", content });
    setChatInput("");
  }

  async function handleHostAction(
    action: "mute_all" | "remove_participant" | "end_meeting",
    targetParticipantId?: number
  ) {
    if (!meeting || !session || session.role !== "host") return;
    try {
      const res = await fetch(
        `${getApiUrl()}/api/meetings/${encodeURIComponent(meeting.meeting_id)}/host-action`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            actor_participant_id: session.participantId,
            target_participant_id: targetParticipantId ?? null,
          }),
        }
      );
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || "Host action failed.");
      }
      if (action === "mute_all") {
        setMediaNotice("Requested mute for all participants.");
      } else if (action === "end_meeting") {
        leavingRef.current = true;
        cleanupLocalResources();
        clearRoomSession(meeting.meeting_id);
        router.push("/");
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Unable to perform host action.");
    }
  }

  async function leaveRoom() {
    leavingRef.current = true;
    const currentMeetingId = meeting?.meeting_id ?? meetingId;
    const pid = session?.participantId;

    cleanupLocalResources();
    clearRoomSession(currentMeetingId);

    if (pid) {
      try {
        await fetch(
          `${getApiUrl()}/api/meetings/${encodeURIComponent(currentMeetingId)}/participants/${pid}/leave`,
          { method: "POST", keepalive: true }
        );
      } catch {
        // Ignore network error during exit
      }
    }

    router.push("/");
  }

  async function copyRoomValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel(""), 2000);
    } catch {
      setMediaNotice(`Copy: ${value}`);
    }
  }

  function openSideTab(tab: SidePanelTab) {
    if (panelOpen && panelTab === tab) {
      setPanelOpen(false);
    } else {
      setPanelTab(tab);
      setPanelOpen(true);
      if (tab === "chat") setUnreadChat(0);
    }
  }

  const remotePeerList = useMemo(() => Object.values(remotePeers), [remotePeers]);
  const sharingRemotePeer = useMemo(
    () => remotePeerList.find((p) => p.is_screen_sharing && p.stream) ?? null,
    [remotePeerList]
  );

  const activeDbParticipants = useMemo(
    () => meeting?.participants.filter((p) => !p.left_at) ?? [],
    [meeting]
  );

  const participantCount = Math.max(
    1,
    remotePeerList.length + 1,
    activeDbParticipants.length
  );

  // LOADING STATE
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#1A1A1E] text-white">
        <div className="text-center">
          <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-white/15 border-t-[#0E72ED]" />
          <p className="text-sm text-white/70">Loading Zoom Workplace room...</p>
        </div>
      </main>
    );
  }

  // ERROR OR REMOVED / ENDED SCREEN
  if (error || removedReason || !meeting) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#1A1A1E] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#232328] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex justify-center">
            <BrandLogo size={42} />
          </div>
          <h1 className="text-xl font-bold">
            {removedReason ? "Meeting Session Ended" : "Meeting Unavailable"}
          </h1>
          <p className="mt-2.5 text-sm text-white/65">
            {removedReason || error || "We could not find this meeting."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-[#0E72ED] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B5ED7]"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  // PRE-JOIN NAME ENTRY FOR DIRECT INVITE LINK VISITORS
  if (!session) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#1A1A1E] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#232328] p-6 shadow-2xl sm:p-7">
          <div className="flex items-center gap-3">
            <BrandLogo size={36} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#62A4FF]">
                Zoom Workplace Room
              </p>
              <h1 className="text-lg font-bold text-white">{meeting.title}</h1>
            </div>
          </div>

          <p className="mt-2 font-mono text-xs text-white/55">
            Meeting ID: {formatMeetingId(meeting.meeting_id)} · {meeting.duration_minutes} min
          </p>

          <form onSubmit={handlePrejoinSubmit} className="mt-6 space-y-4">
            {prejoinError && (
              <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
                {prejoinError}
              </p>
            )}
            <label className="block space-y-1.5 text-xs font-semibold text-white/80">
              <span>Your display name</span>
              <input
                required
                maxLength={100}
                value={prejoinName}
                onChange={(e) => setPrejoinName(e.target.value)}
                placeholder="Enter your name to join"
                className="w-full rounded-xl border border-white/15 bg-[#19191D] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-[#0E72ED]"
              />
            </label>

            <div className="flex items-center justify-between gap-3 pt-2">
              <Link
                href="/"
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/80 hover:bg-white/5"
              >
                Back to Dashboard
              </Link>
              <button
                type="submit"
                disabled={joiningRoom}
                className="rounded-xl bg-[#0E72ED] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B5ED7] disabled:opacity-50"
              >
                {joiningRoom ? "Joining..." : "Join Meeting"}
              </button>
            </div>
          </form>
        </div>
      </main>
    );
  }

  const inviteOriginLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/join/${meeting.meeting_id}`
      : meeting.invite_link;

  const isPresenting = Boolean((isScreenSharing && localScreenStream) || sharingRemotePeer);
  const totalTiles = remotePeerList.length + 1;

  return (
    <main className="flex h-screen flex-col overflow-hidden bg-[#18181C] text-white">
      {/* TOP HEADER */}
      <header className="relative z-30 flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-[#202026] px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <BrandLogo size={30} />
            <span className="hidden text-sm font-bold tracking-tight sm:inline">
              Zoom Workplace
            </span>
          </Link>

          <span className="hidden h-4 w-px bg-white/15 sm:block" />

          <button
            type="button"
            onClick={() => setShowInfoPopover((prev) => !prev)}
            title="Meeting info & invite"
            aria-label="Meeting information"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <RoomIcon name="info" size={15} />
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-xs font-semibold sm:text-sm">{meeting.title}</h1>
            <p className="truncate font-mono text-[10px] text-white/50">
              ID: {formatMeetingId(meeting.meeting_id)} · {formatClock(elapsedSeconds)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/80">
            <span
              className={`h-2 w-2 rounded-full ${
                connectionStatus === "Connected"
                  ? "bg-[#29B45A]"
                  : connectionStatus === "Reconnecting..." || connectionStatus === "Connecting..."
                  ? "bg-amber-400"
                  : "bg-red-400"
              }`}
            />
            <span className="hidden sm:inline">{connectionStatus}</span>
          </span>

          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold capitalize text-white/75">
            {meeting.status}
          </span>
        </div>

        {/* MEETING INFO POPOVER */}
        {showInfoPopover && (
          <div className="absolute top-14 left-3 z-40 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-white/15 bg-[#26262E] p-4 shadow-2xl sm:left-16">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-white">{meeting.title}</p>
                <p className="mt-0.5 text-[11px] text-white/55">
                  Share details to invite participants
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoPopover(false)}
                className="rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Close meeting info"
              >
                <RoomIcon name="close" size={14} />
              </button>
            </div>

            <div className="mt-3 space-y-2 rounded-xl bg-black/25 p-3 text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-white/45">
                  Meeting ID
                </p>
                <p className="font-mono text-white">
                  {formatMeetingId(meeting.meeting_id)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-white/45">
                  Invite Link
                </p>
                <p className="break-all text-[11px] text-white/80">{inviteOriginLink}</p>
              </div>
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void copyRoomValue(meeting.meeting_id, "id")}
                className="flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
              >
                {copiedLabel === "id" ? "Copied ID!" : "Copy ID"}
              </button>
              <button
                type="button"
                onClick={() => void copyRoomValue(inviteOriginLink, "link")}
                className="flex-1 rounded-lg bg-[#0E72ED] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
              >
                {copiedLabel === "link" ? "Copied Link!" : "Copy Invite"}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* MAIN STAGE + RIGHT PANEL */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* VIDEO / SCREEN-SHARE STAGE */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#18181C] p-3 sm:p-4">
          {isScreenSharing && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-2 text-xs text-emerald-200">
              <span>You are sharing your screen with the meeting.</span>
              <button
                type="button"
                onClick={() => void stopScreenShare(true)}
                className="rounded-lg bg-[#E02828] px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
              >
                Stop Sharing
              </button>
            </div>
          )}

          {/* VIDEO CANVAS */}
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
            {/* PRESENTATION SPOTLIGHT WHEN SCREEN SHARING */}
            {isPresenting && (
              <div className="relative min-h-[200px] flex-1 overflow-hidden rounded-xl border border-white/15 bg-black">
                {isScreenSharing && localScreenStream ? (
                  <StreamVideo stream={localScreenStream} muted contain />
                ) : sharingRemotePeer?.stream ? (
                  <StreamVideo stream={sharingRemotePeer.stream} contain />
                ) : null}

                <div className="absolute bottom-3 left-3 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
                  {isScreenSharing
                    ? `${session.displayName} (Screen)`
                    : `${sharingRemotePeer?.display_name ?? "Participant"} (Screen)`}
                </div>
              </div>
            )}

            {/* GALLERY / FILMSTRIP */}
            <div
              className={`grid min-h-0 gap-2.5 ${
                isPresenting
                  ? "h-36 shrink-0 grid-flow-col auto-cols-[minmax(180px,220px)] overflow-x-auto"
                  : `flex-1 overflow-y-auto ${
                      totalTiles === 1
                        ? "grid-cols-1"
                        : totalTiles === 2
                        ? "grid-cols-1 lg:grid-cols-2"
                        : totalTiles <= 4
                        ? "grid-cols-1 sm:grid-cols-2"
                        : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
                    }`
              }`}
            >
              {/* LOCAL TILE */}
              <div className="relative flex min-h-[140px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#26262C]">
                {cameraStarted && cameraOn && !isScreenSharing ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center p-4 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#0E72ED] text-xl font-bold text-white sm:h-20 sm:w-20 sm:text-2xl">
                      {getInitials(session.displayName)}
                    </div>
                    <p className="mt-2.5 text-sm font-semibold text-white">
                      {session.displayName}
                    </p>
                    <p className="mt-0.5 text-xs text-white/50">
                      {isScreenSharing
                        ? "Sharing screen"
                        : cameraStarted
                        ? "Camera is off"
                        : "Ready to start video"}
                    </p>
                  </div>
                )}

                <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-md bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs">
                  <span className={micOn ? "text-emerald-400" : "text-red-400"}>
                    <RoomIcon name={micOn ? "mic" : "micOff"} size={13} />
                  </span>
                  <span className="max-w-[160px] truncate">
                    {session.displayName} (You)
                  </span>
                  {session.role === "host" && (
                    <span className="rounded bg-[#0E72ED]/80 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                      Host
                    </span>
                  )}
                </div>

                {!cameraStarted && (
                  <button
                    type="button"
                    onClick={() => void startMedia({ wantVideo: true, wantAudio: true })}
                    disabled={startingMedia}
                    className="absolute right-2.5 bottom-2.5 rounded-lg bg-[#0E72ED] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B5ED7] disabled:opacity-50"
                  >
                    {startingMedia ? "Starting..." : "Start Video"}
                  </button>
                )}
              </div>

              {/* REMOTE PARTICIPANT TILES */}
              {remotePeerList.map((peer) => (
                <div
                  key={peer.peer_id}
                  className="relative flex min-h-[140px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#26262C]"
                >
                  {peer.stream && peer.is_video_on && !peer.is_screen_sharing ? (
                    <StreamVideo stream={peer.stream} />
                  ) : (
                    <>
                      {peer.stream && (
                        <div className="sr-only">
                          <StreamVideo stream={peer.stream} />
                        </div>
                      )}
                      <div className="flex flex-col items-center justify-center p-4 text-center">
                        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#3A3A44] text-xl font-bold text-white sm:h-20 sm:w-20 sm:text-2xl">
                          {getInitials(peer.display_name)}
                        </div>
                        <p className="mt-2.5 text-sm font-semibold text-white">
                          {peer.display_name}
                        </p>
                        <p className="mt-0.5 text-xs text-white/50">
                          {peer.is_screen_sharing ? "Sharing screen" : "Camera is off"}
                        </p>
                      </div>
                    </>
                  )}

                  <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-md bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs">
                    <span className={peer.is_muted ? "text-red-400" : "text-emerald-400"}>
                      <RoomIcon name={peer.is_muted ? "micOff" : "mic"} size={13} />
                    </span>
                    <span className="max-w-[160px] truncate">{peer.display_name}</span>
                    {peer.role === "host" && (
                      <span className="rounded bg-[#0E72ED]/80 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                        Host
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* STATUS / MEDIA ALERTS */}
          {(mediaError || mediaNotice) && (
            <div className="mt-2.5 flex flex-col gap-1.5">
              {mediaError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-lg border border-red-400/25 bg-red-500/15 px-3.5 py-2 text-xs text-red-200"
                >
                  <span>{mediaError}</span>
                  <button
                    type="button"
                    onClick={() => setMediaError("")}
                    aria-label="Dismiss error"
                    className="rounded p-0.5 hover:bg-white/10"
                  >
                    <RoomIcon name="close" size={14} />
                  </button>
                </div>
              )}
              {mediaNotice && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-400/25 bg-blue-500/15 px-3.5 py-2 text-xs text-blue-200">
                  <span>{mediaNotice}</span>
                  <button
                    type="button"
                    onClick={() => setMediaNotice("")}
                    aria-label="Dismiss notice"
                    className="rounded p-0.5 hover:bg-white/10"
                  >
                    <RoomIcon name="close" size={14} />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* RESPONSIVE PARTICIPANTS & CHAT SIDE PANEL (OVERLAY ON <MD, DOCKED ON MD+) */}
        {panelOpen && (
          <aside className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[340px] shrink-0 flex-col border-l border-white/10 bg-[#202026] shadow-2xl md:static md:w-[320px] md:shadow-none">
            {/* PANEL TABS HEADER */}
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 px-3">
              <div className="flex items-center gap-1 rounded-lg bg-black/25 p-1">
                <button
                  type="button"
                  onClick={() => setPanelTab("participants")}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    panelTab === "participants"
                      ? "bg-[#0E72ED] text-white"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  Participants ({participantCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPanelTab("chat");
                    setUnreadChat(0);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    panelTab === "chat"
                      ? "bg-[#0E72ED] text-white"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  Chat {chatMessages.length > 0 ? `(${chatMessages.length})` : ""}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="Close side panel"
                className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
              >
                <RoomIcon name="close" size={16} />
              </button>
            </div>

            {/* PARTICIPANTS TAB */}
            {panelTab === "participants" && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
                  {/* Local row */}
                  <div className="flex items-center gap-3 rounded-xl bg-white/5 p-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0E72ED] text-xs font-bold">
                      {getInitials(session.displayName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">
                        {session.displayName} (You)
                      </p>
                      <p className="text-[10px] capitalize text-white/50">
                        {session.role}
                      </p>
                    </div>
                    <span className={micOn ? "text-emerald-400" : "text-red-400"}>
                      <RoomIcon name={micOn ? "mic" : "micOff"} size={14} />
                    </span>
                  </div>

                  {/* Connected WebRTC peers */}
                  {remotePeerList.map((peer) => (
                    <div
                      key={peer.peer_id}
                      className="flex items-center gap-2.5 rounded-xl p-2.5 hover:bg-white/5"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3A3A44] text-xs font-bold">
                        {getInitials(peer.display_name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-white">
                          {peer.display_name}
                        </p>
                        <p className="text-[10px] capitalize text-white/50">
                          {peer.role}
                        </p>
                      </div>
                      <span className={peer.is_muted ? "text-red-400" : "text-emerald-400"}>
                        <RoomIcon name={peer.is_muted ? "micOff" : "mic"} size={14} />
                      </span>
                      {session.role === "host" &&
                        peer.role !== "host" &&
                        peer.participant_id && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleHostAction("remove_participant", peer.participant_id!)
                            }
                            className="rounded-md border border-red-400/30 px-2 py-1 text-[10px] font-semibold text-red-300 hover:bg-red-500/20"
                          >
                            Remove
                          </button>
                        )}
                    </div>
                  ))}

                  {remotePeerList.length === 0 && (
                    <p className="pt-4 text-center text-xs text-white/45">
                      No other participants have joined yet.
                    </p>
                  )}
                </div>

                {/* HOST CONTROLS FOOTER */}
                {session.role === "host" && (
                  <div className="space-y-2 border-t border-white/10 p-3.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/50">
                      <RoomIcon name="shield" size={12} />
                      <span>Host Controls</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleHostAction("mute_all")}
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
                      >
                        Mute All
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleHostAction("end_meeting")}
                        className="rounded-lg bg-[#E02828] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        End Meeting
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* CHAT TAB */}
            {panelTab === "chat" && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                  {chatMessages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center text-center text-xs text-white/45">
                      <RoomIcon name="chat" size={24} />
                      <p className="mt-2 font-medium text-white/65">No messages yet</p>
                      <p className="mt-0.5 text-[11px]">
                        Messages are visible only to participants in this meeting.
                      </p>
                    </div>
                  ) : (
                    chatMessages.map((msg) => {
                      const isMine =
                        (msg.peer_id && msg.peer_id === myPeerIdRef.current) ||
                        (!msg.peer_id && msg.sender_name === session.displayName);
                      return (
                        <div
                          key={`${msg.id}-${msg.created_at}`}
                          className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                        >
                          <div className="mb-1 flex items-center gap-1.5 text-[10px] text-white/50">
                            <span className="font-semibold text-white/75">
                              {isMine ? "You" : msg.sender_name}
                            </span>
                            {msg.sender_role === "host" && (
                              <span className="rounded bg-[#0E72ED]/40 px-1 py-0.2 text-[9px] text-blue-200">
                                Host
                              </span>
                            )}
                            <span>{formatMessageTime(msg.created_at)}</span>
                          </div>
                          <div
                            className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed break-words ${
                              isMine
                                ? "rounded-tr-sm bg-[#0E72ED] text-white"
                                : "rounded-tl-sm bg-[#2D2D36] text-white/95"
                            }`}
                          >
                            {msg.content}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="flex items-center gap-2 border-t border-white/10 p-3"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type a message..."
                    maxLength={2000}
                    className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#18181C] px-3 py-2 text-xs text-white outline-none placeholder:text-white/40 focus:border-[#0E72ED]"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim() || connectionStatus !== "Connected"}
                    aria-label="Send message"
                    className="inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl bg-[#0E72ED] text-white transition hover:bg-[#0B5ED7] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RoomIcon name="send" size={15} />
                  </button>
                </form>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* ZOOM-STYLE BOTTOM CONTROL BAR */}
      <footer className="relative z-30 flex min-h-[74px] shrink-0 items-center justify-between border-t border-white/10 bg-[#202026] px-2.5 sm:px-5">
        <div className="hidden min-w-[140px] items-center gap-2 text-xs text-white/55 lg:flex">
          <span className="font-mono">{formatMeetingId(meeting.meeting_id)}</span>
        </div>

        <div className="flex flex-1 items-center justify-center gap-1 sm:gap-2.5">
          <button
            type="button"
            onClick={toggleMicrophone}
            disabled={startingMedia}
            className={`flex min-w-[58px] flex-col items-center gap-1 rounded-xl px-2 py-2 transition hover:bg-white/10 disabled:opacity-45 sm:min-w-[68px] ${
              micOn ? "text-white" : "text-red-400"
            }`}
          >
            <RoomIcon name={micOn ? "mic" : "micOff"} size={20} />
            <span className="text-[10px] font-medium">{micOn ? "Mute" : "Unmute"}</span>
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            disabled={startingMedia}
            className={`flex min-w-[64px] flex-col items-center gap-1 rounded-xl px-2 py-2 transition hover:bg-white/10 disabled:opacity-45 sm:min-w-[74px] ${
              cameraOn ? "text-white" : "text-red-400"
            }`}
          >
            <RoomIcon name={cameraOn ? "video" : "videoOff"} size={20} />
            <span className="text-[10px] font-medium">
              {cameraOn ? "Stop Video" : "Start Video"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            className={`flex min-w-[68px] flex-col items-center gap-1 rounded-xl px-2 py-2 transition hover:bg-white/10 sm:min-w-[82px] ${
              isScreenSharing ? "text-emerald-400" : "text-white"
            }`}
          >
            <RoomIcon name={isScreenSharing ? "stopShare" : "share"} size={20} />
            <span className="text-[10px] font-medium">
              {isScreenSharing ? "Stop Sharing" : "Share Screen"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openSideTab("chat")}
            className={`relative flex min-w-[54px] flex-col items-center gap-1 rounded-xl px-2 py-2 transition hover:bg-white/10 sm:min-w-[64px] ${
              panelOpen && panelTab === "chat" ? "text-[#58A2FF]" : "text-white"
            }`}
          >
            <RoomIcon name="chat" size={20} />
            <span className="text-[10px] font-medium">Chat</span>
            {unreadChat > 0 && (
              <span className="absolute top-1.5 right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0E72ED] px-1 text-[9px] font-bold text-white">
                {unreadChat}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openSideTab("participants")}
            className={`flex min-w-[62px] flex-col items-center gap-1 rounded-xl px-2 py-2 transition hover:bg-white/10 sm:min-w-[76px] ${
              panelOpen && panelTab === "participants" ? "text-[#58A2FF]" : "text-white"
            }`}
          >
            <RoomIcon name="participants" size={20} />
            <span className="text-[10px] font-medium">
              Participants ({participantCount})
            </span>
          </button>
        </div>

        {/* LEAVE / END MEETING */}
        <div className="relative flex shrink-0 justify-end">
          {session.role === "host" ? (
            <>
              <button
                type="button"
                onClick={() => setShowLeaveMenu((prev) => !prev)}
                className="rounded-xl bg-[#E02828] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-700"
              >
                End / Leave
              </button>
              {showLeaveMenu && (
                <div className="absolute right-0 bottom-12 z-40 w-48 rounded-xl border border-white/15 bg-[#282830] p-1.5 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => void handleHostAction("end_meeting")}
                    className="w-full rounded-lg bg-[#E02828] px-3 py-2 text-left text-xs font-semibold text-white hover:bg-red-700"
                  >
                    End Meeting for All
                  </button>
                  <button
                    type="button"
                    onClick={() => void leaveRoom()}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-white/90 hover:bg-white/10"
                  >
                    Leave Meeting
                  </button>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => void leaveRoom()}
              className="rounded-xl bg-[#E02828] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-700"
            >
              Leave Meeting
            </button>
          )}
        </div>
      </footer>
    </main>
  );
}
