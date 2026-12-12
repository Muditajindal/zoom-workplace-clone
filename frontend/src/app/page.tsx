"use client";

import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  extractMeetingId,
  formatMeetingId,
  getApiUrl,
  getInitials,
  saveRoomSession,
} from "@/lib/config";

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
};

type ActiveModal =
  | "instant"
  | "join"
  | "schedule"
  | "edit"
  | "settings"
  | "profile"
  | null;
type NavTab = "home" | "meetings";

const inputClass =
  "w-full rounded-lg border border-[#D4D9E2] bg-white px-3.5 py-2 text-sm text-[#232333] outline-none transition placeholder:text-[#98A0AD] focus:border-[#0E72ED] focus:ring-3 focus:ring-[#0E72ED]/15";

function parseUtcDate(value: string): Date {
  const hasTimezone = /Z$|[+-]\d{2}:\d{2}$/.test(value);
  return new Date(hasTimezone ? value : `${value}Z`);
}

function toLocalDateTimeInput(value: string | null): string {
  if (!value) return "";
  const d = parseUtcDate(value);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function formatDate(value: string | null): string {
  if (!value) return "Instant meeting";
  return parseUtcDate(value).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatTimeRange(value: string | null, durationMinutes: number): string {
  if (!value) return "Anytime";
  const start = parseUtcDate(value);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const opts: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  return `${start.toLocaleTimeString([], opts)} – ${end.toLocaleTimeString([], opts)}`;
}

function formatDayBadge(value: string | null): { top: string; bottom: string } {
  if (!value) return { top: "NOW", bottom: "--" };
  const start = parseUtcDate(value);
  return {
    top: start.toLocaleDateString([], { month: "short" }).toUpperCase(),
    bottom: String(start.getDate()),
  };
}

function formatScheduleLabel(value: string | null, durationMinutes: number): string {
  if (!value) return "Anytime";
  const start = parseUtcDate(value);
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  let dayLabel: string;
  if (start.toDateString() === today.toDateString()) {
    dayLabel = "Today";
  } else if (start.toDateString() === tomorrow.toDateString()) {
    dayLabel = "Tomorrow";
  } else {
    dayLabel = start.toLocaleDateString([], { day: "numeric", month: "short" });
  }

  return `${dayLabel} · ${formatTimeRange(value, durationMinutes)}`;
}

function BrandLogo({ size = 32 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#0E72ED] text-white shadow-xs"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="currentColor">
        <path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h8a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 14 19H6a2.5 2.5 0 0 1-2.5-2.5v-9Zm14.2 1.85 3.45-2.3A.9.9 0 0 1 22.5 7.8v8.4a.9.9 0 0 1-1.35.75l-3.45-2.3V9.35Z" />
      </svg>
    </span>
  );
}

function Icon({ name, size = 19 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    home: (
      <>
        <path d="m3 10.5 9-7.5 9 7.5" />
        <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" />
      </>
    ),
    video: (
      <>
        <rect x="2.5" y="6" width="13.5" height="12" rx="2.5" />
        <path d="m16 10 5.5-3.2v10.4L16 14z" />
      </>
    ),
    joinBox: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="4" />
        <path d="M12 8v8M8 12h8" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
        <path d="M16 2.5v4M8 2.5v4M3 9.5h18" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3.2 2" />
      </>
    ),
    history: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5m4-1v5l3 2" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M5.6 9a7 7 0 0 1 11.5-2L20 12M4 12l2.9 5a7 7 0 0 0 11.5-2" />
      </>
    ),
    copy: (
      <>
        <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
        <path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
      </>
    ),
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </>
    ),
    trash: (
      <>
        <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6" />
      </>
    ),
    check: <path d="m5 12 4.2 4.2L19 6.5" />,
    close: <path d="m18 6-12 12M6 6l12 12" />,
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
      </>
    ),
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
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
      {paths[name] || paths.home}
    </svg>
  );
}

function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="Zoom Workplace-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E6EE] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[#ECEFF4] px-5 py-4">
          <div>
            <h2 id="Zoom Workplace-modal-title" className="text-base font-bold text-[#232333]">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#6E7680]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[#6E7680] transition hover:bg-[#F2F4F8] hover:text-[#232333]"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export default function Home() {
  const router = useRouter();

  const [upcoming, setUpcoming] = useState<Meeting[]>([]);
  const [recent, setRecent] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [activeNav, setActiveNav] = useState<NavTab>("home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [scheduledBanner, setScheduledBanner] = useState<Meeting | null>(null);

  // Form states
  const [instantTitle, setInstantTitle] = useState("New Meeting");
  const [instantDescription, setInstantDescription] = useState("");

  const [meetingInput, setMeetingInput] = useState("");
  const [displayName, setDisplayName] = useState("Alex Rivera");

  const [scheduleTitle, setScheduleTitle] = useState("");
  const [scheduleDescription, setScheduleDescription] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleDuration, setScheduleDuration] = useState("30");

  // Edit meeting state
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editDuration, setEditDuration] = useState("30");

  // Profile / Settings state
  const [profileName, setProfileName] = useState("Alex Rivera");
  const [profileStatus, setProfileStatus] = useState("Available");
  const [autoMuteSetting, setAutoMuteSetting] = useState(false);
  const [hdVideoSetting, setHdVideoSetting] = useState(true);

  // Live clock
  const [now, setNow] = useState<Date | null>(null);
  const [minScheduleDate, setMinScheduleDate] = useState("");

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const apiUrl = getApiUrl();
      const [upcomingResponse, recentResponse] = await Promise.all([
        fetch(`${apiUrl}/api/meetings/upcoming`),
        fetch(`${apiUrl}/api/meetings/recent`),
      ]);

      if (!upcomingResponse.ok || !recentResponse.ok) {
        throw new Error("Could not load meetings from the backend.");
      }

      setUpcoming(await upcomingResponse.json());
      setRecent(await recentResponse.json());
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} Make sure the FastAPI backend is running on port 8000.`
          : "Unable to load meetings."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const current = new Date();
      setNow(current);
      setMinScheduleDate(
        new Date(current.getTime() - current.getTimezoneOffset() * 60_000)
          .toISOString()
          .slice(0, 16)
      );
    };

    const initTimer = window.setTimeout(() => {
      const savedName = window.localStorage.getItem("zoom_display_name");
      if (savedName) {
        setProfileName(savedName);
        setDisplayName(savedName);
      }
      updateClock();
      void loadMeetings();
    }, 0);

    const intervalTimer = window.setInterval(updateClock, 1000);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalTimer);
    };
  }, [loadMeetings]);

  const filteredUpcoming = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return upcoming;
    return upcoming.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.meeting_id.includes(q.replace(/\s+/g, "")) ||
        (m.description || "").toLowerCase().includes(q)
    );
  }, [upcoming, searchQuery]);

  const filteredRecent = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return recent;
    return recent.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.meeting_id.includes(q.replace(/\s+/g, "")) ||
        (m.description || "").toLowerCase().includes(q)
    );
  }, [recent, searchQuery]);

  const activeRecentCount = useMemo(
    () => recent.filter((m) => m.status === "active").length,
    [recent]
  );

  function openModal(modal: ActiveModal) {
    setModalError("");
    setNotice("");
    setMobileMenuOpen(false);
    if (modal === "join") {
      setDisplayName((prev) => prev || profileName);
    }
    setActiveModal(modal);
  }

  function openEditModal(meeting: Meeting) {
    setEditingMeeting(meeting);
    setEditTitle(meeting.title);
    setEditDescription(meeting.description || "");
    setEditDate(toLocalDateTimeInput(meeting.scheduled_at));
    setEditDuration(String(meeting.duration_minutes));
    openModal("edit");
  }

  function closeModal() {
    if (busy) return;
    setActiveModal(null);
    setModalError("");
  }

  async function registerAndEnterRoom(
    targetMeetingId: string,
    participantName: string,
    role: "host" | "participant"
  ) {
    const cleanId = extractMeetingId(targetMeetingId);
    if (!cleanId) {
      throw new Error("Please enter a valid Meeting ID or invite URL.");
    }
    const cleanName = participantName.trim() || profileName || "Alex Rivera";
    const res = await fetch(
      `${getApiUrl()}/api/meetings/${encodeURIComponent(cleanId)}/join`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: cleanName, role }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      id?: number;
      display_name?: string;
      role?: string;
      detail?: string;
    };
    if (!res.ok || typeof data.id !== "number") {
      throw new Error(data.detail || "Unable to join meeting.");
    }

    saveRoomSession(cleanId, {
      participantId: data.id,
      displayName: data.display_name || cleanName,
      role: data.role === "host" ? "host" : "participant",
    });
    setActiveModal(null);
    router.push(`/join/${encodeURIComponent(cleanId)}`);
  }

  async function handleInstantMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setModalError("");
    setNotice("");

    try {
      const response = await fetch(`${getApiUrl()}/api/meetings/instant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: instantTitle.trim() || "New Meeting",
          description: instantDescription.trim() || null,
          duration_minutes: 30,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || "Unable to create instant meeting.");
      }

      await registerAndEnterRoom(data.meeting_id, profileName, "host");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Meeting creation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setModalError("");
    setNotice("");

    try {
      const parsedId = extractMeetingId(meetingInput);
      const cleanName = displayName.trim();

      if (!parsedId) {
        throw new Error("Please enter a valid Meeting ID or invite URL.");
      }
      if (!cleanName) {
        throw new Error("Please enter your display name.");
      }

      await registerAndEnterRoom(parsedId, cleanName, "participant");
      window.localStorage.setItem("zoom_display_name", cleanName);
      setProfileName(cleanName);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Unable to join meeting.");
    } finally {
      setBusy(false);
    }
  }

  async function handleScheduleMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setModalError("");
    setNotice("");

    try {
      const localDate = new Date(scheduleDate);
      if (Number.isNaN(localDate.getTime())) {
        throw new Error("Please select a valid date and time.");
      }

      const response = await fetch(`${getApiUrl()}/api/meetings/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: scheduleTitle.trim(),
          description: scheduleDescription.trim() || null,
          duration_minutes: Number(scheduleDuration),
          scheduled_at: localDate.toISOString(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to schedule meeting.");
      }

      setScheduledBanner(data);
      setActiveModal(null);
      setScheduleTitle("");
      setScheduleDescription("");
      setScheduleDate("");
      setScheduleDuration("30");
      setNotice(`Scheduled "${data.title}" (ID: ${formatMeetingId(data.meeting_id)}).`);
      await loadMeetings();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Scheduling failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEditMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMeeting) return;
    setBusy(true);
    setModalError("");

    try {
      const payload: Record<string, unknown> = {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        duration_minutes: Number(editDuration),
      };
      if (editDate) {
        const localDate = new Date(editDate);
        if (Number.isNaN(localDate.getTime())) {
          throw new Error("Please enter a valid date and time.");
        }
        payload.scheduled_at = localDate.toISOString();
      }

      const res = await fetch(
        `${getApiUrl()}/api/meetings/${encodeURIComponent(editingMeeting.meeting_id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Unable to update meeting.");
      }

      setActiveModal(null);
      setEditingMeeting(null);
      setNotice(`Updated "${data.title}".`);
      await loadMeetings();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMeeting(meeting: Meeting) {
    if (confirmDeleteId !== meeting.meeting_id) {
      setConfirmDeleteId(meeting.meeting_id);
      return;
    }

    try {
      setError("");
      const res = await fetch(
        `${getApiUrl()}/api/meetings/${encodeURIComponent(meeting.meeting_id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || "Unable to delete meeting.");
      }
      setConfirmDeleteId(null);
      setNotice(`Deleted "${meeting.title}".`);
      await loadMeetings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = profileName.trim() || "Alex Rivera";
    setProfileName(clean);
    setDisplayName(clean);
    window.localStorage.setItem("zoom_display_name", clean);
    setActiveModal(null);
    setNotice("Workspace preferences saved.");
  }

  async function copyInviteLink(meeting: Meeting) {
    const originLink =
      typeof window !== "undefined"
        ? `${window.location.origin}/join/${meeting.meeting_id}`
        : meeting.invite_link;
    try {
      await navigator.clipboard.writeText(originLink);
      setCopiedId(meeting.id);
      setNotice(`Invite link copied for "${meeting.title}".`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === meeting.id ? null : prev));
      }, 2000);
    } catch {
      setNotice(`Copy invite link: ${originLink}`);
    }
  }

  async function enterMeetingRoom(targetMeetingId: string) {
    try {
      setError("");
      await registerAndEnterRoom(targetMeetingId, profileName, "host");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to join meeting.");
    }
  }

  const timeString = now
    ? now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "--:--";
  const dateString = now
    ? now.toLocaleDateString([], {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "Loading date...";
  const todayBadge = now
    ? now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })
    : "Today";
  const nextMeeting = upcoming[0] ?? null;

  const primaryNavItems = [
    {
      id: "home",
      label: "Home",
      icon: "home",
      active: activeNav === "home",
      onClick: () => {
        setActiveNav("home");
        setMobileMenuOpen(false);
      },
    },
    {
      id: "meetings",
      label: "Meetings",
      icon: "calendar",
      active: activeNav === "meetings",
      onClick: () => {
        setActiveNav("meetings");
        setMobileMenuOpen(false);
      },
    },
    {
      id: "join",
      label: "Join",
      icon: "joinBox",
      active: false,
      onClick: () => openModal("join"),
    },
    {
      id: "schedule",
      label: "Schedule",
      icon: "clock",
      active: false,
      onClick: () => openModal("schedule"),
    },
  ];

  const actionRow = [
    {
      key: "instant",
      label: "New Meeting",
      icon: "video",
      tileClass:
        "bg-[#FF742E] hover:bg-[#EA631F] shadow-[0_8px_18px_rgba(255,116,46,0.28)]",
      onClick: () => openModal("instant"),
    },
    {
      key: "join",
      label: "Join Meeting",
      icon: "joinBox",
      tileClass:
        "bg-[#0E72ED] hover:bg-[#0B5ED7] shadow-[0_8px_18px_rgba(14,114,237,0.24)]",
      onClick: () => openModal("join"),
    },
    {
      key: "schedule",
      label: "Schedule",
      icon: "calendar",
      tileClass:
        "bg-[#0E72ED] hover:bg-[#0B5ED7] shadow-[0_8px_18px_rgba(14,114,237,0.24)]",
      onClick: () => openModal("schedule"),
    },
  ];

  return (
    <main className="min-h-screen bg-[#F4F6F9] pb-18 text-[#232333] lg:pb-0">
      <div className="min-h-screen lg:pl-[92px]">
        {/* COMPACT ZOOM-STYLE LEFT RAIL */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[92px] flex-col border-r border-[#E2E6EE] bg-[#F2F4F7] lg:flex">
          <div className="flex flex-col items-center border-b border-[#E2E6EE] px-2 py-3">
            <BrandLogo size={32} />
            <span className="mt-1.5 text-[10px] font-bold tracking-tight text-[#232333]">
              Zoom Workplace
            </span>
          </div>

          <nav
            className="flex flex-1 flex-col items-center gap-1.5 px-2 py-3"
            aria-label="Primary navigation"
          >
            {primaryNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2.5 text-[11px] transition ${
                  item.active
                    ? "bg-[#E4EEFF] font-semibold text-[#0E72ED]"
                    : "font-medium text-[#4F5665] hover:bg-[#E7EBEF] hover:text-[#232333]"
                }`}
              >
                <Icon name={item.icon} size={19} />
                <span className="leading-none">{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="border-t border-[#E2E6EE] px-2 pt-2.5 pb-16">
            <button
              type="button"
              onClick={() => openModal("settings")}
              className="flex w-full flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2.5 text-[11px] font-medium text-[#4F5665] transition hover:bg-[#E7EBEF] hover:text-[#232333]"
            >
              <Icon name="settings" size={19} />
              <span className="leading-none">Settings</span>
            </button>
          </div>
        </aside>

        {/* MOBILE DRAWER NAVIGATION */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/40 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <aside
              className="flex h-full w-68 flex-col bg-[#F2F4F7] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex h-14 items-center justify-between border-b border-[#E2E6EE] bg-white px-4">
                <div className="flex items-center gap-2.5">
                  <BrandLogo size={30} />
                  <span className="text-sm font-bold text-[#232333]">Zoom Workplace</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-[#6E7680] hover:bg-[#F2F4F8]"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>

              <nav className="flex-1 space-y-1 p-3" aria-label="Mobile navigation">
                {primaryNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className={`flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm transition ${
                      item.active
                        ? "bg-[#E4EEFF] font-semibold text-[#0E72ED]"
                        : "font-medium text-[#4F5665] hover:bg-[#E7EBEF]"
                    }`}
                  >
                    <Icon name={item.icon} size={18} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>

              <div className="border-t border-[#E2E6EE] px-3 pt-3 pb-16">
                <button
                  type="button"
                  onClick={() => openModal("settings")}
                  className="mb-2 flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-[#4F5665] hover:bg-[#E7EBEF]"
                >
                  <Icon name="settings" size={18} />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => openModal("profile")}
                  className="flex w-full items-center gap-3 rounded-xl bg-white p-2.5 text-left shadow-2xs"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0E72ED] text-xs font-bold text-white">
                    {getInitials(profileName)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#232333]">{profileName}</p>
                    <p className="text-[11px] text-[#6E7680]">{profileStatus}</p>
                  </div>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* TOP BAR */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#E2E6EE] bg-white px-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-1.5 text-[#4F5665] hover:bg-[#F3F5F8] lg:hidden"
            >
              <Icon name="menu" size={20} />
            </button>

            <div className="flex items-center gap-2 lg:hidden">
              <BrandLogo size={28} />
              <span className="text-sm font-bold text-[#232333]">Zoom Workplace</span>
            </div>

            <div className="relative hidden w-full max-w-xs sm:block">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#8A92A0]">
                <Icon name="search" size={15} />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search meetings or IDs..."
                aria-label="Search meetings"
                className="h-8.5 w-full rounded-lg border border-[#E2E6EE] bg-[#F5F7FA] pr-3 pl-8.5 text-xs text-[#232333] outline-none transition placeholder:text-[#8A92A0] focus:border-[#0E72ED] focus:bg-white"
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void loadMeetings()}
              disabled={loading}
              title="Refresh meetings"
              aria-label="Refresh meetings"
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[#E2E6EE] bg-white px-2.5 text-xs font-medium text-[#4F5665] transition hover:bg-[#F5F7FA] disabled:opacity-50"
            >
              <Icon name="refresh" size={14} />
              <span className="hidden sm:inline">{loading ? "Syncing" : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={() => openModal("settings")}
              title="Settings"
              aria-label="Open settings"
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-[#E2E6EE] bg-white text-[#4F5665] transition hover:bg-[#F5F7FA] hover:text-[#232333]"
            >
              <Icon name="settings" size={16} />
            </button>

            <button
              type="button"
              onClick={() => openModal("profile")}
              aria-label="Open profile"
              className="flex h-8.5 items-center gap-2 rounded-full border border-[#E2E6EE] bg-white py-1 pr-2.5 pl-1 transition hover:bg-[#F5F7FA]"
            >
              <span className="relative flex h-6.5 w-6.5 items-center justify-center rounded-full bg-[#0E72ED] text-[10px] font-bold text-white">
                {getInitials(profileName)}
                <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#29B45A]" />
              </span>
              <span className="hidden text-xs font-semibold text-[#232333] md:inline">
                {profileName}
              </span>
            </button>
          </div>
        </header>

        {/* MAIN WORKSPACE CONTAINER */}
        <div className="mx-auto max-w-[1320px] px-4 py-5 sm:px-6">
          {/* MOBILE SEARCH */}
          <div className="mb-4 sm:hidden">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#8A92A0]">
                <Icon name="search" size={15} />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search meetings or IDs..."
                aria-label="Search meetings"
                className="h-9 w-full rounded-lg border border-[#E2E6EE] bg-white pr-3 pl-8.5 text-sm text-[#232333] outline-none focus:border-[#0E72ED]"
              />
            </div>
          </div>

          {/* ALERTS */}
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 sm:text-sm"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError("")}
                className="rounded p-1 hover:bg-red-100"
                aria-label="Dismiss error"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          )}

          {notice && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#BFD9FC] bg-[#EEF5FF] px-4 py-2.5 text-xs text-[#0A53B0] sm:text-sm">
              <div className="flex items-center gap-2">
                <Icon name="check" size={16} />
                <span className="break-all">{notice}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice("")}
                className="rounded p-1 hover:bg-[#dcebff]"
                aria-label="Dismiss notice"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          )}

          {scheduledBanner && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3.5 shadow-2xs">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Meeting Scheduled
                </p>
                <h2 className="mt-0.5 text-sm font-bold text-[#232333]">
                  {scheduledBanner.title}
                </h2>
                <p className="mt-0.5 text-xs text-[#6E7680]">
                  ID: {formatMeetingId(scheduledBanner.meeting_id)} ·{" "}
                  {formatDate(scheduledBanner.scheduled_at)} ({scheduledBanner.duration_minutes} min)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyInviteLink(scheduledBanner)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D9E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#232333] hover:bg-[#F5F7FA]"
                >
                  <Icon name="copy" size={14} />
                  {copiedId === scheduledBanner.id ? "Copied" : "Copy Invite"}
                </button>
                <button
                  type="button"
                  onClick={() => void enterMeetingRoom(scheduledBanner.meeting_id)}
                  className="rounded-lg bg-[#0E72ED] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
                >
                  Join
                </button>
                <button
                  type="button"
                  onClick={() => setScheduledBanner(null)}
                  aria-label="Dismiss scheduled banner"
                  className="rounded-lg p-1 text-[#6E7680] hover:bg-[#F3F5F8]"
                >
                  <Icon name="close" size={15} />
                </button>
              </div>
            </div>
          )}

          {/* TWO-COLUMN DESKTOP WORKPLACE GRID */}
          <div className="grid items-start gap-5 lg:grid-cols-12">
            {/* LEFT / MAIN COLUMN */}
            <div className="space-y-5 lg:col-span-8">
              {/* HOME CLOCK + HORIZONTAL ACTION ROW */}
              {activeNav === "home" && (
                <section className="overflow-hidden rounded-2xl border border-[#E2E6EE] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.04)]">
                  <div className="relative overflow-hidden bg-gradient-to-r from-[#182746] via-[#213866] to-[#0E57BD] px-5 py-5 text-white sm:px-6">
                    <div className="absolute -top-10 -right-6 h-32 w-32 rounded-full bg-white/10" />
                    <div className="absolute right-20 -bottom-12 h-24 w-24 rounded-full bg-[#0E72ED]/40" />

                    <div className="relative flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <p className="text-3xl font-bold tracking-tight tabular-nums sm:text-[38px]">
                          {now ? timeString : "--:--"}
                        </p>
                        <p className="mt-1 text-xs text-white/85 sm:text-sm">{dateString}</p>
                      </div>

                      <div className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs text-white/95 backdrop-blur-xs">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#4ADE80]" />
                        <span className="truncate">
                          {nextMeeting
                            ? `Next: ${nextMeeting.title}`
                            : "No upcoming meetings scheduled"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* HORIZONTAL MEETING ACTIONS ROW */}
                  <div className="px-5 py-5 sm:px-6">
                    <div className="mx-auto flex max-w-md items-start justify-around gap-4 sm:gap-8">
                      {actionRow.map((action) => (
                        <button
                          key={action.key}
                          type="button"
                          onClick={action.onClick}
                          className="group flex flex-col items-center text-center focus:outline-none"
                        >
                          <span
                            className={`flex h-[62px] w-[62px] items-center justify-center rounded-[18px] text-white transition duration-150 group-hover:-translate-y-0.5 group-active:scale-95 sm:h-[68px] sm:w-[68px] ${action.tileClass}`}
                          >
                            <Icon name={action.icon} size={27} />
                          </span>
                          <span className="mt-2.5 text-xs font-semibold text-[#232333] sm:text-[13px]">
                            {action.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* MEETINGS TAB HEADER */}
              {activeNav === "meetings" && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E6EE] bg-white px-5 py-4 shadow-[0_1px_3px_rgba(16,24,40,0.03)]">
                  <div>
                    <h1 className="text-lg font-bold text-[#232333]">Meetings & Schedule</h1>
                    <p className="mt-0.5 text-xs text-[#6E7680]">
                      Manage upcoming calendar meetings and recent room history
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openModal("instant")}
                      className="rounded-lg bg-[#FF742E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#EA631F]"
                    >
                      New Meeting
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal("schedule")}
                      className="rounded-lg bg-[#0E72ED] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
                    >
                      + Schedule
                    </button>
                  </div>
                </div>
              )}

              {/* CALENDAR-STYLE UPCOMING SCHEDULE */}
              <section
                id="meetings"
                className="overflow-hidden rounded-2xl border border-[#E2E6EE] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.03)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEFF4] px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg bg-[#EAF3FF] px-2.5 py-1 text-xs font-bold text-[#0E72ED]">
                      {todayBadge}
                    </span>
                    <div>
                      <h2 className="text-sm font-bold text-[#232333]">
                        Upcoming Schedule
                      </h2>
                      <p className="text-[11px] text-[#6E7680]">
                        {filteredUpcoming.length} scheduled meeting
                        {filteredUpcoming.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModal("schedule")}
                    className="rounded-lg border border-[#D4D9E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#232333] transition hover:border-[#0E72ED] hover:text-[#0E72ED]"
                  >
                    + Schedule
                  </button>
                </div>

                <div className="p-4 sm:p-5">
                  {loading ? (
                    <p className="py-8 text-center text-xs text-[#6E7680]">
                      Loading upcoming schedule...
                    </p>
                  ) : filteredUpcoming.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#D8DDE6] bg-[#FAFBFD] px-4 py-8 text-center">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#EAF3FF] text-[#0E72ED]">
                        <Icon name="calendar" size={19} />
                      </div>
                      <p className="mt-3 text-sm font-semibold text-[#232333]">
                        No upcoming meetings
                      </p>
                      <p className="mt-1 text-xs text-[#6E7680]">
                        {searchQuery
                          ? "No scheduled meetings match your search."
                          : "Your scheduled calendar meetings will appear here."}
                      </p>
                      <button
                        type="button"
                        onClick={() => openModal("schedule")}
                        className="mt-3.5 rounded-lg bg-[#0E72ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
                      >
                        Schedule Meeting
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredUpcoming.map((meeting) => {
                        const badge = formatDayBadge(meeting.scheduled_at);
                        return (
                          <article
                            key={meeting.id}
                            className="flex flex-col gap-3 rounded-xl border border-[#ECEFF4] bg-[#FCFDFE] p-3.5 transition hover:border-[#BFD9FC] hover:bg-white sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-[#DCE6F7] bg-[#F2F7FF] text-[#0E72ED]">
                                <span className="text-[9px] font-bold leading-none">
                                  {badge.top}
                                </span>
                                <span className="mt-0.5 text-sm font-bold leading-none">
                                  {badge.bottom}
                                </span>
                              </div>

                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="truncate text-sm font-bold text-[#232333]">
                                    {meeting.title}
                                  </h3>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                      meeting.status === "active"
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-[#EAF3FF] text-[#0E72ED]"
                                    }`}
                                  >
                                    {meeting.status === "active" ? "Live" : "Scheduled"}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-[#4F5665]">
                                  {formatScheduleLabel(
                                    meeting.scheduled_at,
                                    meeting.duration_minutes
                                  )}{" "}
                                  · {meeting.duration_minutes} min
                                </p>
                                {meeting.description && (
                                  <p className="mt-1 line-clamp-1 text-xs text-[#6E7680]">
                                    {meeting.description}
                                  </p>
                                )}
                                <p className="mt-1 font-mono text-[11px] text-[#6E7680]">
                                  ID: {formatMeetingId(meeting.meeting_id)}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:pl-2">
                              <button
                                type="button"
                                onClick={() => void enterMeetingRoom(meeting.meeting_id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0E72ED] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B5ED7]"
                              >
                                Join
                              </button>
                              <button
                                type="button"
                                onClick={() => void copyInviteLink(meeting)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#D4D9E2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#3A4150] transition hover:bg-[#F5F7FA]"
                              >
                                <Icon
                                  name={copiedId === meeting.id ? "check" : "copy"}
                                  size={13}
                                />
                                {copiedId === meeting.id ? "Copied!" : "Copy Invite"}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(meeting)}
                                title="Edit meeting"
                                aria-label={`Edit ${meeting.title}`}
                                className="inline-flex items-center justify-center rounded-lg border border-[#D4D9E2] bg-white p-1.5 text-[#4F5665] transition hover:border-[#0E72ED] hover:text-[#0E72ED]"
                              >
                                <Icon name="edit" size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteMeeting(meeting)}
                                title="Delete meeting"
                                aria-label={`Delete ${meeting.title}`}
                                className={`inline-flex items-center justify-center rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                                  confirmDeleteId === meeting.meeting_id
                                    ? "border-red-300 bg-red-50 text-red-700"
                                    : "border-[#D4D9E2] bg-white text-[#6E7680] hover:border-red-200 hover:text-red-600"
                                }`}
                              >
                                {confirmDeleteId === meeting.meeting_id ? (
                                  "Confirm?"
                                ) : (
                                  <Icon name="trash" size={14} />
                                )}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* RECENT MEETINGS */}
              <section className="overflow-hidden rounded-2xl border border-[#E2E6EE] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.03)]">
                <div className="flex items-center justify-between border-b border-[#ECEFF4] px-5 py-3.5">
                  <div>
                    <h2 className="text-sm font-bold text-[#232333]">Recent Meetings</h2>
                    <p className="text-[11px] text-[#6E7680]">
                      Past and active meeting records
                    </p>
                  </div>
                  <span className="rounded-full bg-[#F1F3F6] px-2.5 py-0.5 text-xs font-bold text-[#4F5665]">
                    {filteredRecent.length}
                  </span>
                </div>

                <div className="p-4 sm:p-5">
                  {loading ? (
                    <p className="py-8 text-center text-xs text-[#6E7680]">
                      Loading recent meetings...
                    </p>
                  ) : filteredRecent.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#D8DDE6] bg-[#FAFBFD] px-4 py-8 text-center">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F3F6] text-[#6E7680]">
                        <Icon name="history" size={19} />
                      </div>
                      <p className="mt-3 text-sm font-semibold text-[#232333]">
                        No recent meetings
                      </p>
                      <p className="mt-1 text-xs text-[#6E7680]">
                        Your meeting history will appear here.
                      </p>
                    </div>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {filteredRecent.map((meeting) => (
                        <article
                          key={meeting.id}
                          className="flex flex-col justify-between rounded-xl border border-[#ECEFF4] bg-[#FCFDFE] p-3.5 transition hover:border-[#BFD9FC] hover:bg-white"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="truncate text-sm font-bold text-[#232333]">
                                {meeting.title}
                              </h3>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                  meeting.status === "active"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : meeting.status === "scheduled"
                                    ? "bg-[#EAF3FF] text-[#0E72ED]"
                                    : "bg-[#F1F3F6] text-[#5F6775]"
                                }`}
                              >
                                {meeting.status}
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs text-[#6E7680]">
                              Created: {formatDate(meeting.created_at)}
                            </p>
                            <p className="mt-1 font-mono text-[11px] text-[#6E7680]">
                              ID: {formatMeetingId(meeting.meeting_id)}
                            </p>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F0F2F6] pt-2.5">
                            {meeting.status !== "ended" ? (
                              <button
                                type="button"
                                onClick={() => void enterMeetingRoom(meeting.meeting_id)}
                                className="rounded-lg border border-[#D4D9E2] bg-white px-2.5 py-1 text-xs font-semibold text-[#232333] transition hover:border-[#0E72ED] hover:text-[#0E72ED]"
                              >
                                Open Room
                              </button>
                            ) : (
                              <span className="rounded-lg bg-[#F1F3F6] px-2.5 py-1 text-xs font-medium text-[#6E7680]">
                                Ended
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void copyInviteLink(meeting)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4D9E2] bg-white px-2.5 py-1 text-xs font-semibold text-[#4F5665] transition hover:bg-[#F5F7FA]"
                            >
                              <Icon
                                name={copiedId === meeting.id ? "check" : "copy"}
                                size={12}
                              />
                              {copiedId === meeting.id ? "Copied!" : "Copy Invite"}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* RIGHT-SIDE WORKSPACE COMPANION PANEL */}
            <aside className="space-y-4 lg:col-span-4">
              <div className="overflow-hidden rounded-2xl border border-[#E2E6EE] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.04)]">
                <div className="flex items-center justify-between border-b border-[#ECEFF4] bg-[#FAFBFD] px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0E72ED]" />
                    <h2 className="text-sm font-bold text-[#232333]">
                      Schedule Companion
                    </h2>
                  </div>
                  <span className="text-[11px] font-medium text-[#6E7680]">
                    {todayBadge}
                  </span>
                </div>

                <div className="space-y-4 p-4 sm:p-5">
                  {/* NEXT UP HIGHLIGHT */}
                  <div>
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#6E7680]">
                      Next Meeting
                    </p>
                    {loading ? (
                      <p className="rounded-xl border border-[#ECEFF4] p-4 text-xs text-[#6E7680]">
                        Checking schedule...
                      </p>
                    ) : nextMeeting ? (
                      <div className="rounded-xl border border-[#D7E6FD] bg-[#F5F9FF] p-4">
                        <p className="text-sm font-bold text-[#232333]">
                          {nextMeeting.title}
                        </p>
                        <p className="mt-1 text-xs font-medium text-[#0E72ED]">
                          {formatScheduleLabel(
                            nextMeeting.scheduled_at,
                            nextMeeting.duration_minutes
                          )}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-[#5F6775]">
                          ID: {formatMeetingId(nextMeeting.meeting_id)}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void enterMeetingRoom(nextMeeting.meeting_id)}
                            className="rounded-lg bg-[#0E72ED] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
                          >
                            Join
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyInviteLink(nextMeeting)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#C9DCF8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#232333] hover:bg-[#F5F7FA]"
                          >
                            <Icon
                              name={copiedId === nextMeeting.id ? "check" : "copy"}
                              size={12}
                            />
                            {copiedId === nextMeeting.id ? "Copied" : "Copy Invite"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-[#D8DDE6] bg-[#FAFBFD] p-4 text-center">
                        <p className="text-xs font-semibold text-[#232333]">
                          Clear schedule ahead
                        </p>
                        <p className="mt-1 text-[11px] text-[#6E7680]">
                          Start an instant room or schedule a meeting.
                        </p>
                        <div className="mt-3 flex justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => openModal("instant")}
                            className="rounded-lg bg-[#FF742E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#EA631F]"
                          >
                            New Meeting
                          </button>
                          <button
                            type="button"
                            onClick={() => openModal("schedule")}
                            className="rounded-lg border border-[#D4D9E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#232333] hover:bg-[#F5F7FA]"
                          >
                            Schedule
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* WORKSPACE SUMMARY COUNTS */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-[#ECEFF4] bg-[#FAFBFD] p-2.5 text-center">
                      <p className="text-base font-bold text-[#0E72ED]">{upcoming.length}</p>
                      <p className="text-[10px] font-medium text-[#6E7680]">Upcoming</p>
                    </div>
                    <div className="rounded-xl border border-[#ECEFF4] bg-[#FAFBFD] p-2.5 text-center">
                      <p className="text-base font-bold text-emerald-600">
                        {activeRecentCount}
                      </p>
                      <p className="text-[10px] font-medium text-[#6E7680]">Active</p>
                    </div>
                    <div className="rounded-xl border border-[#ECEFF4] bg-[#FAFBFD] p-2.5 text-center">
                      <p className="text-base font-bold text-[#232333]">{recent.length}</p>
                      <p className="text-[10px] font-medium text-[#6E7680]">Recent</p>
                    </div>
                  </div>

                  {/* UPCOMING QUEUE SNAPSHOT */}
                  {filteredUpcoming.length > 1 && (
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#6E7680]">
                          Later on Calendar
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveNav("meetings")}
                          className="text-[11px] font-semibold text-[#0E72ED] hover:underline"
                        >
                          View all
                        </button>
                      </div>
                      <div className="space-y-2">
                        {filteredUpcoming.slice(1, 4).map((meeting) => (
                          <div
                            key={meeting.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#ECEFF4] px-3 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-[#232333]">
                                {meeting.title}
                              </p>
                              <p className="truncate text-[11px] text-[#6E7680]">
                                {formatScheduleLabel(
                                  meeting.scheduled_at,
                                  meeting.duration_minutes
                                )}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void enterMeetingRoom(meeting.meeting_id)}
                              className="shrink-0 rounded-md border border-[#D4D9E2] px-2.5 py-1 text-[11px] font-semibold text-[#0E72ED] hover:bg-[#EAF3FF]"
                            >
                              Join
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* QUICK PREFERENCES SUMMARY */}
                  <div className="border-t border-[#ECEFF4] pt-3.5">
                    <div className="flex items-center justify-between">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0E72ED] text-[11px] font-bold text-white">
                          {getInitials(profileName)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#232333]">
                            {profileName}
                          </p>
                          <p className="text-[11px] text-[#6E7680]">{profileStatus}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openModal("settings")}
                        className="rounded-lg border border-[#E2E6EE] px-2.5 py-1 text-[11px] font-semibold text-[#4F5665] hover:bg-[#F5F7FA]"
                      >
                        Preferences
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* MOBILE STICKY BOTTOM NAV */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#E2E6EE] bg-white px-1 py-1.5 lg:hidden"
        aria-label="Mobile quick actions"
      >
        <button
          type="button"
          onClick={() => setActiveNav("home")}
          className={`flex flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium ${
            activeNav === "home" ? "text-[#0E72ED]" : "text-[#5F6775]"
          }`}
        >
          <Icon name="home" size={18} />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={() => openModal("instant")}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium text-[#FF742E]"
        >
          <Icon name="video" size={18} />
          <span>New</span>
        </button>
        <button
          type="button"
          onClick={() => openModal("join")}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium text-[#5F6775]"
        >
          <Icon name="joinBox" size={18} />
          <span>Join</span>
        </button>
        <button
          type="button"
          onClick={() => openModal("schedule")}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium text-[#5F6775]"
        >
          <Icon name="calendar" size={18} />
          <span>Schedule</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveNav("meetings")}
          className={`flex flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium ${
            activeNav === "meetings" ? "text-[#0E72ED]" : "text-[#5F6775]"
          }`}
        >
          <Icon name="clock" size={18} />
          <span>Meetings</span>
        </button>
      </nav>

      {/* MODAL: NEW INSTANT MEETING */}
      <Modal
        open={activeModal === "instant"}
        title="New Meeting"
        subtitle="Create an instant meeting and enter the room right away"
        onClose={closeModal}
      >
        <form onSubmit={handleInstantMeeting} className="space-y-4">
          {modalError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {modalError}
            </p>
          )}
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Meeting topic</span>
            <input
              required
              maxLength={150}
              value={instantTitle}
              onChange={(e) => setInstantTitle(e.target.value)}
              className={inputClass}
              placeholder="New Meeting"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Description (optional)</span>
            <textarea
              rows={3}
              value={instantDescription}
              onChange={(e) => setInstantDescription(e.target.value)}
              className={inputClass}
              placeholder="Quick sync or agenda notes"
            />
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg border border-[#D4D9E2] px-4 py-2 text-xs font-semibold text-[#4F5665] hover:bg-[#F5F7FA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#FF742E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#EA631F] disabled:opacity-50"
            >
              {busy ? "Starting..." : "Start Meeting"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: JOIN MEETING */}
      <Modal
        open={activeModal === "join"}
        title="Join Meeting"
        subtitle="Enter a Meeting ID (with or without spaces) or full invite URL"
        onClose={closeModal}
      >
        <form onSubmit={handleJoinMeeting} className="space-y-4">
          {modalError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {modalError}
            </p>
          )}
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Meeting ID or Invite Link</span>
            <input
              required
              value={meetingInput}
              onChange={(e) => setMeetingInput(e.target.value)}
              className={inputClass}
              placeholder="e.g. 485 2946 4163 or http://localhost:3000/join/..."
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Your display name</span>
            <input
              required
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={inputClass}
              placeholder="Enter your name"
            />
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg border border-[#D4D9E2] px-4 py-2 text-xs font-semibold text-[#4F5665] hover:bg-[#F5F7FA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#0E72ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7] disabled:opacity-50"
            >
              {busy ? "Joining..." : "Join Meeting"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: SCHEDULE MEETING */}
      <Modal
        open={activeModal === "schedule"}
        title="Schedule Meeting"
        subtitle="Set topic, date, time, and duration to save to your calendar"
        onClose={closeModal}
      >
        <form onSubmit={handleScheduleMeeting} className="space-y-4">
          {modalError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {modalError}
            </p>
          )}
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Topic</span>
            <input
              required
              maxLength={150}
              value={scheduleTitle}
              onChange={(e) => setScheduleTitle(e.target.value)}
              className={inputClass}
              placeholder="Weekly Team Sync"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Description (optional)</span>
            <textarea
              rows={2}
              value={scheduleDescription}
              onChange={(e) => setScheduleDescription(e.target.value)}
              className={inputClass}
              placeholder="Agenda or meeting notes"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
              <span>Date & Time</span>
              <input
                required
                type="datetime-local"
                min={now ? minScheduleDate : undefined}
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
              <span>Duration</span>
              <select
                value={scheduleDuration}
                onChange={(e) => setScheduleDuration(e.target.value)}
                className={inputClass}
              >
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
                <option value="45">45 minutes</option>
                <option value="60">1 hour</option>
                <option value="90">1 hour 30 minutes</option>
                <option value="120">2 hours</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg border border-[#D4D9E2] px-4 py-2 text-xs font-semibold text-[#4F5665] hover:bg-[#F5F7FA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#0E72ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7] disabled:opacity-50"
            >
              {busy ? "Saving..." : "Save Meeting"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: EDIT SCHEDULED MEETING */}
      <Modal
        open={activeModal === "edit"}
        title="Edit Scheduled Meeting"
        subtitle="Update meeting topic, description, time, or duration"
        onClose={closeModal}
      >
        <form onSubmit={handleEditMeeting} className="space-y-4">
          {modalError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {modalError}
            </p>
          )}
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Topic</span>
            <input
              required
              maxLength={150}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Description (optional)</span>
            <textarea
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className={inputClass}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
              <span>Date & Time</span>
              <input
                type="datetime-local"
                min={now ? minScheduleDate : undefined}
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
              <span>Duration</span>
              <select
                value={editDuration}
                onChange={(e) => setEditDuration(e.target.value)}
                className={inputClass}
              >
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
                <option value="45">45 minutes</option>
                <option value="60">1 hour</option>
                <option value="90">1 hour 30 minutes</option>
                <option value="120">2 hours</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg border border-[#D4D9E2] px-4 py-2 text-xs font-semibold text-[#4F5665] hover:bg-[#F5F7FA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#0E72ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7] disabled:opacity-50"
            >
              {busy ? "Saving..." : "Update Meeting"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: SETTINGS */}
      <Modal
        open={activeModal === "settings"}
        title="Settings"
        subtitle="Audio, video, and default workspace preferences"
        onClose={closeModal}
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Default display name</span>
            <input
              required
              maxLength={100}
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-[#ECEFF4] p-3 text-xs">
            <span className="font-medium text-[#232333]">Mute microphone when joining</span>
            <input
              type="checkbox"
              checked={autoMuteSetting}
              onChange={(e) => setAutoMuteSetting(e.target.checked)}
              className="h-4 w-4 accent-[#0E72ED]"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-[#ECEFF4] p-3 text-xs">
            <span className="font-medium text-[#232333]">Enable HD video when available</span>
            <input
              type="checkbox"
              checked={hdVideoSetting}
              onChange={(e) => setHdVideoSetting(e.target.checked)}
              className="h-4 w-4 accent-[#0E72ED]"
            />
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg border border-[#D4D9E2] px-4 py-2 text-xs font-semibold text-[#4F5665] hover:bg-[#F5F7FA]"
            >
              Close
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0E72ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
            >
              Save Preferences
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: PROFILE */}
      <Modal
        open={activeModal === "profile"}
        title="Profile"
        subtitle="Default Zoom Workplace account"
        onClose={closeModal}
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3.5 rounded-xl bg-[#F5F7FA] p-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0E72ED] text-sm font-bold text-white">
              {getInitials(profileName)}
            </div>
            <div>
              <p className="text-sm font-bold text-[#232333]">{profileName}</p>
              <p className="text-xs text-[#6E7680]">Zoom Workplace User · {profileStatus}</p>
            </div>
          </div>

          <label className="block space-y-1.5 text-xs font-semibold text-[#3A4150]">
            <span>Availability status</span>
            <select
              value={profileStatus}
              onChange={(e) => setProfileStatus(e.target.value)}
              className={inputClass}
            >
              <option value="Available">Available</option>
              <option value="In a meeting">In a meeting</option>
              <option value="Do not disturb">Do not disturb</option>
              <option value="Away">Away</option>
            </select>
          </label>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => openModal("settings")}
              className="text-xs font-semibold text-[#0E72ED] hover:underline"
            >
              Open Settings
            </button>
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg bg-[#0E72ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5ED7]"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
