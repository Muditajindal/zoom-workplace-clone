export interface RoomSession {
  participantId: number;
  displayName: string;
  role: "host" | "participant";
}

export function getApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, "");
  if (configured) return configured;
  if (typeof window === "undefined") return "http://localhost:8000";
  return `http://${window.location.hostname}:8000`;
}

export function getWsUrl(): string {
  const configuredWs = process.env.NEXT_PUBLIC_WS_URL?.trim().replace(/\/$/, "");
  if (configuredWs) return configuredWs;

  const configuredApi = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, "");
  if (configuredApi) {
    if (configuredApi.startsWith("https://")) {
      return configuredApi.replace("https://", "wss://");
    }
    if (configuredApi.startsWith("http://")) {
      return configuredApi.replace("http://", "ws://");
    }
  }

  if (typeof window === "undefined") return "ws://localhost:8000";
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.hostname}:8000`;
}

export function getIceServers(): RTCConfiguration {
  const servers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

  const jsonEnv = process.env.NEXT_PUBLIC_ICE_SERVERS?.trim();
  if (jsonEnv) {
    try {
      const parsed = JSON.parse(jsonEnv);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return { iceServers: parsed as RTCIceServer[] };
      }
    } catch {
      // Ignore malformed JSON and fall back to defaults
    }
  }

  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL?.trim();
  if (turnUrl) {
    const turnServer: RTCIceServer = { urls: turnUrl };
    if (process.env.NEXT_PUBLIC_TURN_USERNAME) {
      turnServer.username = process.env.NEXT_PUBLIC_TURN_USERNAME;
    }
    if (process.env.NEXT_PUBLIC_TURN_CREDENTIAL) {
      turnServer.credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;
    }
    servers.push(turnServer);
  }

  return { iceServers: servers };
}

export function formatMeetingId(id: string): string {
  const digits = id.replace(/\D/g, "");
  if (digits.length === 11) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return id;
}

export function extractMeetingId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const segments = parsed.pathname.split("/").filter(Boolean);
      if (segments.length === 0) return "";
      const lastSegment = segments[segments.length - 1];
      if (lastSegment.toLowerCase() === "join") return "";
      candidate = lastSegment;
    } catch {
      return "";
    }
  } else if (trimmed.includes("/")) {
    const withoutQuery = trimmed.split(/[?#]/)[0];
    const segments = withoutQuery.split("/").filter(Boolean);
    if (segments.length === 0) return "";
    const lastSegment = segments[segments.length - 1];
    if (lastSegment.toLowerCase() === "join") return "";
    candidate = lastSegment;
  }

  return candidate.replace(/[\s-]+/g, "");
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CM";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SESSION_KEY_PREFIX = "connectmeet_room_";

export function saveRoomSession(meetingId: string, session: RoomSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${SESSION_KEY_PREFIX}${meetingId}`,
      JSON.stringify(session)
    );
  } catch {
    // Ignore storage quota issues
  }
}

export function getRoomSession(meetingId: string): RoomSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${SESSION_KEY_PREFIX}${meetingId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomSession>;
    if (
      typeof parsed.participantId === "number" &&
      typeof parsed.displayName === "string" &&
      (parsed.role === "host" || parsed.role === "participant")
    ) {
      return parsed as RoomSession;
    }
  } catch {
    // Ignore malformed session entry
  }
  return null;
}

export function clearRoomSession(meetingId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${meetingId}`);
  } catch {
    // Ignore
  }
}
