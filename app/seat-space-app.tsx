"use client";
/* eslint-disable @next/next/no-img-element -- the office plan needs native intrinsic sizing inside a zoomable coordinate surface */

import {
  Accessibility,
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Bell,
  Building2,
  Cable,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  Heart,
  Info,
  LayoutDashboard,
  ListFilter,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mail,
  Map as MapIcon,
  MapPin,
  Menu,
  Monitor,
  Moon,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  UserCog,
  UserRoundSearch,
  Users,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ComponentType, FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

type Role = "employee" | "workplace_manager" | "admin";
type View = "dashboard" | "map" | "bookings" | "colleagues" | "notifications" | "admin-overview" | "admin-bookings" | "admin-seats" | "admin-people" | "analytics" | "policies" | "audit";

type Viewer = {
  id: string;
  name: string;
  email: string;
  role: Role;
  jobTitle: string;
  departmentId: string | null;
  department: string | null;
  team: string | null;
  avatarColour: string;
};

type Seat = {
  id: string;
  label: string;
  x: number;
  y: number;
  status: "available" | "booked" | "blocked" | "maintenance" | "unavailable" | "assigned";
  deskType: string;
  accessible: boolean;
  monitorCount: number;
  dockingStation: boolean;
  standingDesk: boolean;
  windowSeat: boolean;
  quietArea: boolean;
  favourite: boolean;
  notes: string;
  zoneId: string;
  zone: string;
  booking: null | { id: string; userId: string; name: string; avatarColour: string; period: string; startHour: number; endHour: number };
  block: null | { reason: string; startsOn: string; endsOn: string };
};

type Booking = {
  id: string;
  userId: string;
  seatId: string;
  bookingDate: string;
  startHour: number;
  endHour: number;
  period: string;
  status: string;
  createdBy: string;
  adminNote: string | null;
  createdAt: string;
  userName: string;
  email: string;
  seatLabel: string;
  zone: string;
  creatorName: string;
};

type Person = {
  id: string;
  name: string;
  email: string;
  role: Role;
  jobTitle: string;
  avatarColour: string;
  privacyMode: string;
  departmentId: string | null;
  department: string | null;
  team: string | null;
  disabledAt?: string | null;
  booking: null | { seatId?: string; seatLabel?: string; zone?: string; period?: string; private?: boolean };
};

type Analytics = {
  totalBookings: number;
  uniqueEmployees: number;
  bookedHours: number;
  reportingDays: number;
  peakDailyBookings: number;
  utilisation: number;
  averageDuration: number;
  noShowRate: number;
  cancellationRate: number;
  mostUsedZone: string;
  hourly: { hour: number; bookings: number }[];
  weekdays: { day: string; bookings: number }[];
  trend: { date: string; bookings: number }[];
  zoneUtilisation: { zone: string; bookings: number; share: number }[];
  departmentUsage: { department: string; bookings: number }[];
  seatRanking: { label: string; zone: string; bookings: number }[];
};

type AppData = {
  viewer: Viewer;
  today: string;
  selectedDate: string;
  selectedPeriod: { startHour: number; endHour: number };
  location: { id: string; name: string; city: string; timezone: string; building: string; address: string };
  floor: { id: string; name: string; level: number; floorPlanUrl: string; mapWidth: number; mapHeight: number };
  zones: { id: string; name: string; type: string }[];
  policy: { maxDurationHours: number; maxDaysAdvance: number; maxActiveBookings: number; openingHour: number; closingHour: number; cancellationDeadlineHours: number; allowWeekends: number; allowRecurring: number; updatedAt: string };
  seats: Seat[];
  bookings: Booking[];
  allBookings: Booking[];
  people: Person[];
  notifications: { id: string; type: string; title: string; message: string; readAt: string | null; createdAt: string }[];
  analytics: Analytics;
  audit: { id: string; action: string; entityType: string; entityId: string; reason: string | null; createdAt: string; actingUser: string; affectedUser: string | null }[];
  maintenance: { id: string; seatId: string; seatLabel: string; description: string; status: string; reportedBy: string; reporterName: string; createdAt: string }[];
  overview: { bookedNow: number; capacity: number; available: number; unavailable: number; occupancy: number };
};

type DevUser = Pick<Viewer, "id" | "name" | "email" | "role" | "jobTitle" | "avatarColour" | "department">;
type AuthConfig = { microsoft: boolean; saml: boolean; development: boolean };
type PeriodId = "full" | "morning" | "afternoon" | "custom";
type ReasonRequest = {
  title: string;
  description: string;
  label: string;
  placeholder?: string;
  confirmLabel: string;
  minLength?: number;
  submit: (reason: string) => Promise<boolean>;
};

const PERIODS: Record<Exclude<PeriodId, "custom">, { label: string; start: number; end: number }> = {
  full: { label: "Full day", start: 8, end: 18 },
  morning: { label: "Morning", start: 8, end: 13 },
  afternoon: { label: "Afternoon", start: 13, end: 18 },
};

const employeeNav: { id: View; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "map", label: "Book a seat", icon: MapIcon },
  { id: "bookings", label: "My bookings", icon: CalendarCheck },
  { id: "colleagues", label: "Colleagues", icon: Users },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "notifications", label: "Notifications", icon: Bell },
];

const adminNav: { id: View; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { id: "admin-overview", label: "Admin overview", icon: ShieldCheck },
  { id: "admin-bookings", label: "All bookings", icon: ClipboardList },
  { id: "admin-seats", label: "Seat management", icon: SlidersHorizontal },
  { id: "admin-people", label: "People & roles", icon: UserCog },
  { id: "policies", label: "Booking policies", icon: LockKeyhole },
  { id: "audit", label: "Audit log", icon: Activity },
];

const statusCopy: Record<Seat["status"], string> = {
  available: "Available",
  booked: "Booked",
  blocked: "Blocked",
  maintenance: "Maintenance",
  unavailable: "Unavailable",
  assigned: "Assigned",
};

function perthToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function nextBookableDate() {
  const today = perthToday();
  const date = new Date(`${today}T12:00:00+08:00`);
  if (date.getDay() === 6) date.setDate(date.getDate() + 2);
  if (date.getDay() === 0) date.setDate(date.getDate() + 1);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function readableDate(value: string, compact = false) {
  const date = new Date(`${value}T12:00:00+08:00`);
  return new Intl.DateTimeFormat("en-AU", compact ? { day: "numeric", month: "short" } : { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(date);
}

function readableDateTime(value: string) {
  return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(value.replace(" ", "T") + (value.includes("Z") ? "" : "Z")));
}

function timeLabel(hour: number) {
  if (hour === 12) return "12 pm";
  if (hour < 12) return `${hour} am`;
  return `${hour - 12} pm`;
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function initials(name: string) {
  return name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

function isManager(role: Role) {
  return role === "admin" || role === "workplace_manager";
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", ...options, headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "We couldn’t complete that request.");
  return body as T;
}

function Avatar({ name, colour, size = "md" }: { name: string; colour: string; size?: "sm" | "md" | "lg" }) {
  return <span className={`avatar avatar-${size}`} style={{ background: colour }} aria-hidden="true">{initials(name)}</span>;
}

function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

function EmptyState({ icon: Icon, title, copy, action }: { icon: ComponentType<{ size?: number }>; title: string; copy: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={23} /></span><h3>{title}</h3><p>{copy}</p>{action}</div>;
}

function MetricCard({ label, value, detail, icon: Icon, tone = "sage" }: { label: string; value: string | number; detail: string; icon: ComponentType<{ size?: number }>; tone?: string }) {
  return <article className="metric-card"><span className={`metric-icon metric-${tone}`}><Icon size={18} /></span><div><p>{label}</p><strong>{value}</strong><span>{detail}</span></div></article>;
}

function useDialogFocus(containerRef: React.RefObject<HTMLElement | null>, initialRef: React.RefObject<HTMLElement | null>, close: () => void, blocked: boolean) {
  const closeRef = useRef(close);
  const blockedRef = useRef(blocked);
  useEffect(() => { closeRef.current = close; blockedRef.current = blocked; }, [close, blocked]);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    initialRef.current?.focus();
    function keyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !blockedRef.current) { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const focusable = Array.from(containerRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? []);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", keyDown);
    return () => { document.removeEventListener("keydown", keyDown); previous?.focus(); };
  }, [containerRef, initialRef]);
}

function LoginScreen({ onLogin }: { onLogin: (user: DevUser) => void }) {
  const [users, setUsers] = useState<DevUser[]>([]);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const authError = new URLSearchParams(window.location.search).get("auth_error");
    if (authError) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    api<AuthConfig>("/api/auth/config").then(async (result) => {
      if (authError) setNotice(authError);
      setConfig(result);
      if (result.development) setUsers((await api<{ users: DevUser[] }>("/api/auth/dev")).users);
    }).catch((error: Error) => setNotice(error.message)).finally(() => setLoading(false));
  }, []);

  async function signIn(user: DevUser) {
    setPending(user.id);
    setNotice(null);
    try {
      await api("/api/auth/dev", { method: "POST", body: JSON.stringify({ userId: user.id }) });
      onLogin(user);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Sign-in failed.");
      setPending(null);
    }
  }

  return <main className="login-shell">
    <section className="login-story" aria-label="SeatSpace introduction">
      <div className="brand brand-light"><span className="brand-mark"><MapPin size={19} /></span><span>SeatSpace</span></div>
      <div className="login-story-copy"><Tag tone="mint">UWA workplace</Tag><h1>A better day on campus starts with the right seat.</h1><p>See who’s in, find the space you need, and reserve it in moments.</p></div>
      <div className="login-preview" aria-hidden="true">
        <div className="preview-header"><span>Level 2 · Today</span><span className="preview-live"><i /> Live</span></div>
        <div className="preview-plan">
          <img src="/office-floor.webp" alt="" />
          <span className="preview-pin pin-a"><Check size={11} /></span><span className="preview-pin pin-b"><Check size={11} /></span><span className="preview-pin pin-c"><Check size={11} /></span><span className="preview-pin pin-d"><Check size={11} /></span>
        </div>
        <div className="preview-foot"><span><i className="dot available" /> Live availability</span><span><Monitor size={13} /> 1 monitor per seat</span></div>
      </div>
      <p className="login-trust"><ShieldCheck size={16} /> Enterprise-ready identity, privacy and audit controls</p>
    </section>
    <section className="login-panel">
      <div className="login-card">
        <div className="mobile-brand brand"><span className="brand-mark"><MapPin size={19} /></span><span>SeatSpace</span></div>
        <p className="eyebrow">Welcome back</p><h2>Sign in to your workplace</h2><p className="muted">Use your UWA identity to continue.</p>
        <div className="sso-options" aria-label="UWA sign-in options">
          <a className={`microsoft-button ${config && !config.microsoft ? "disabled" : ""}`} href="/api/auth/microsoft/start" aria-disabled={config ? !config.microsoft : true} onClick={(event) => { if (!config?.microsoft) { event.preventDefault(); setNotice("Microsoft sign-in needs UWA tenant credentials before it can be used."); } }}><span className="microsoft-grid"><i /><i /><i /><i /></span>Continue with Microsoft</a>
          <a className={`saml-button ${config && !config.saml ? "disabled" : ""}`} href="/api/auth/saml/start" aria-disabled={config ? !config.saml : true} onClick={(event) => { if (!config?.saml) { event.preventDefault(); setNotice("SAML SSO needs UWA identity-provider metadata before it can be used."); } }}><ShieldCheck size={18} />Continue with SAML SSO</a>
        </div>
        {notice && <div className="inline-notice" role="status"><Info size={16} />{notice}</div>}
        {loading && <div className="login-loading"><LoaderCircle className="spin" size={20} /> Checking sign-in availability…</div>}
        {config?.development && <><div className="divider"><span>Local administrator access</span></div><div className="dev-accounts" aria-label="Development accounts">
          {users.map((user) => <button key={user.id} className="dev-account" onClick={() => signIn(user)} disabled={Boolean(pending)}><Avatar name={user.name} colour={user.avatarColour} /><span><strong>{user.name}</strong><small>{user.role === "admin" ? "Administrator" : user.jobTitle}</small></span>{pending === user.id ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />}</button>)}
        </div><p className="login-help"><LockKeyhole size={14} /> Local development mode · sessions expire after 8 hours</p></>}
      </div>
    </section>
  </main>;
}

function LoadingScreen() {
  return <main className="app-loading"><div className="loading-logo"><span className="brand-mark"><MapPin size={21} /></span><span>SeatSpace</span></div><div className="loading-pulse" /><p>Preparing your workplace…</p></main>;
}

function Sidebar({ view, setView, data, open, close, logout }: { view: View; setView: (view: View) => void; data: AppData; open: boolean; close: () => void; logout: () => void }) {
  const unread = data.notifications.filter((notification) => !notification.readAt).length;
  const navButton = (item: typeof employeeNav[number]) => {
    const Icon = item.icon;
    return <button key={item.id} className={`nav-item ${view === item.id ? "active" : ""}`} aria-current={view === item.id ? "page" : undefined} onClick={() => { setView(item.id); close(); }}><Icon size={18} strokeWidth={1.9} /><span>{item.label}</span>{item.id === "notifications" && unread > 0 && <b>{unread}</b>}</button>;
  };
  return <>
    {open && <button className="sidebar-scrim" aria-label="Close navigation" onClick={close} />}
    <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
      <div className="sidebar-brand brand"><span className="brand-mark"><MapPin size={19} /></span><span>SeatSpace</span><button className="mobile-close icon-button" onClick={close} aria-label="Close navigation"><X size={19} /></button></div>
      <nav aria-label="Main navigation"><p className="nav-label">Workspace</p>{employeeNav.map(navButton)}{isManager(data.viewer.role) && <><p className="nav-label admin-label">Administration</p>{adminNav.filter((item) => data.viewer.role === "admin" || !["admin-people", "policies"].includes(item.id)).map(navButton)}</>}</nav>
      <div className="sidebar-foot">
        <button className="profile-card" onClick={() => setView("dashboard")}><Avatar name={data.viewer.name} colour={data.viewer.avatarColour} /><span><strong>{data.viewer.name}</strong><small>{data.viewer.role === "admin" ? "Administrator" : data.viewer.jobTitle}</small></span><ChevronRight size={16} /></button>
        <button className="signout-button" onClick={logout}><LogOut size={16} />Sign out</button>
      </div>
    </aside>
  </>;
}

function Topbar({ title, data, onMenu, theme, toggleTheme, globalSearch, setGlobalSearch, navigateToPerson, openNotifications }: { title: string; data: AppData; onMenu: () => void; theme: "light" | "dark"; toggleTheme: () => void; globalSearch: string; setGlobalSearch: (value: string) => void; navigateToPerson: (person: Person) => void; openNotifications: () => void }) {
  const matchingPeople = globalSearch.trim().length > 1 ? data.people.filter((person) => `${person.name} ${person.email} ${person.department}`.toLowerCase().includes(globalSearch.toLowerCase())).slice(0, 5) : [];
  return <header className="topbar"><div className="topbar-title"><button className="mobile-menu icon-button" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button><div><p>{data.location.name}</p><h1>{title}</h1></div></div>
    <div className="topbar-actions"><div className="global-search"><Search size={17} /><input value={globalSearch} onChange={(event) => setGlobalSearch(event.target.value)} placeholder="Find a colleague…" aria-label="Find a colleague" />{globalSearch && <button onClick={() => setGlobalSearch("")} aria-label="Clear search"><X size={14} /></button>}{matchingPeople.length > 0 && <div className="search-results">{matchingPeople.map((person) => <button key={person.id} onClick={() => { navigateToPerson(person); setGlobalSearch(""); }}><Avatar name={person.name} colour={person.avatarColour} size="sm" /><span><strong>{person.name}</strong><small>{person.department}</small></span><ChevronRight size={15} /></button>)}</div>}</div>
      <button className="icon-button" onClick={toggleTheme} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button>
      <button className="notification-button icon-button" onClick={openNotifications} aria-label={`${data.notifications.filter((notification) => !notification.readAt).length} unread notifications`}><Bell size={18} />{data.notifications.some((notification) => !notification.readAt) && <i />}</button>
      <Avatar name={data.viewer.name} colour={data.viewer.avatarColour} size="sm" />
    </div>
  </header>;
}

function Dashboard({ data, setView, selectSeat }: { data: AppData; setView: (view: View) => void; selectSeat: (id: string) => void }) {
  const upcoming = data.bookings.filter((booking) => booking.status === "confirmed" && booking.bookingDate >= data.today).sort((a, b) => `${a.bookingDate}-${a.startHour}`.localeCompare(`${b.bookingDate}-${b.startHour}`));
  const next = upcoming[0];
  const colleagues = data.people.filter((person) => person.id !== data.viewer.id && person.booking && !person.booking.private).slice(0, 5);
  const favourites = data.seats.filter((seat) => seat.favourite).slice(0, 3);
  const suggested = data.seats.filter((seat) => seat.status === "available").slice(0, 3);
  return <div className="page-stack">
    <section className="welcome-row"><div><p className="eyebrow">{readableDate(data.selectedDate)}</p><h2>{greeting()}, {data.viewer.name.split(" ")[0]}.</h2><p>{data.floor.name} has <strong>{data.overview.available} seats available</strong> for your selected time.</p></div><button className="primary-button" onClick={() => setView("map")}><Plus size={17} />Book a seat</button></section>
    <section className="dashboard-grid">
      <article className="next-booking panel">
        <div className="panel-heading"><div><p className="eyebrow">Next booking</p><h3>{next ? `${readableDate(next.bookingDate, true)} · ${next.period}` : "Nothing booked yet"}</h3></div>{next && <Tag tone="success"><CheckCircle2 size={13} /> Confirmed</Tag>}</div>
        {next ? <><div className="booking-hero"><span className="seat-tile"><strong>{next.seatLabel}</strong><small>{data.floor.name}</small></span><div><h4>{next.zone}</h4><p><Clock3 size={15} />{timeLabel(next.startHour)} – {timeLabel(next.endHour)}</p><p><Building2 size={15} />{data.location.building} · {data.location.name}</p></div></div><div className="panel-actions"><button className="secondary-button" onClick={() => { selectSeat(next.seatId); setView("map"); }}><MapIcon size={16} />View on map</button><button className="text-button" onClick={() => setView("bookings")}>Manage booking <ChevronRight size={15} /></button></div></> : <EmptyState icon={CalendarDays} title="Your week is open" copy="Choose a seat near your team or in a quiet zone." action={<button className="secondary-button" onClick={() => setView("map")}>Browse the floor</button>} />}
      </article>
      <article className="occupancy-card panel"><div className="panel-heading"><div><p className="eyebrow">Office pulse</p><h3>{readableDate(data.selectedDate, true)} on {data.floor.name}</h3></div><span className="live-pill"><i /> Current</span></div><div className="occupancy-gauge" style={{ "--occupancy": `${data.overview.occupancy}%` } as React.CSSProperties}><div><strong>{data.overview.occupancy}%</strong><span>occupied</span></div></div><div className="capacity-row"><span><i className="dot booked" />{data.overview.bookedNow} booked</span><span><i className="dot available" />{data.overview.available} free</span><span><i className="dot unavailable" />{data.overview.unavailable} offline</span></div></article>
    </section>
    <section className="content-grid two-one">
      <article className="panel"><div className="panel-heading"><div><p className="eyebrow">Working nearby</p><h3>Colleagues in the office</h3></div><button className="text-button" onClick={() => setView("colleagues")}>View all <ChevronRight size={15} /></button></div>{colleagues.length ? <div className="people-strip">{colleagues.map((person) => <button key={person.id} onClick={() => { if (person.booking?.seatId) { selectSeat(person.booking.seatId); setView("map"); } }}><Avatar name={person.name} colour={person.avatarColour} /><strong>{person.name.split(" ")[0]}</strong><small>{person.booking?.seatLabel}</small></button>)}</div> : <p className="muted roomy">No visible colleague bookings for this period.</p>}</article>
      <article className="panel"><div className="panel-heading"><div><p className="eyebrow">For you</p><h3>Suggested seats</h3></div><Sparkles size={17} className="accent-icon" /></div><div className="suggested-list">{[...favourites, ...suggested].filter((seat, index, array) => array.findIndex((candidate) => candidate.id === seat.id) === index).slice(0, 3).map((seat) => <button key={seat.id} onClick={() => { selectSeat(seat.id); setView("map"); }}><span className="mini-seat">{seat.label.replace("S-", "")}</span><span><strong>{seat.label}</strong><small>{seat.zone} · {seat.monitorCount} monitor{seat.monitorCount > 1 ? "s" : ""}</small></span>{seat.favourite ? <Heart size={15} fill="currentColor" /> : <ChevronRight size={15} />}</button>)}</div></article>
    </section>
  </div>;
}

type SeatFilters = { availableOnly: boolean; accessible: boolean; standing: boolean; dock: boolean; quiet: boolean; zone: string };

function FloorMap({ data, selectedSeatId, setSelectedSeatId, openBooking, toggleFavourite, reportSeat, selectedDate, setSelectedDate, periodId, setPeriodId, customHours, setCustomHours, bookingFor, setBookingFor, adminMode }: {
  data: AppData; selectedSeatId: string | null; setSelectedSeatId: (id: string | null) => void; openBooking: (seat: Seat, editing?: Booking) => void; toggleFavourite: (seat: Seat) => void; reportSeat: (seat: Seat) => void;
  selectedDate: string; setSelectedDate: (date: string) => void; periodId: PeriodId; setPeriodId: (id: PeriodId) => void; customHours: [number, number]; setCustomHours: (hours: [number, number]) => void;
  bookingFor: string; setBookingFor: (id: string) => void; adminMode?: boolean;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [filters, setFilters] = useState<SeatFilters>({ availableOnly: false, accessible: false, standing: false, dock: false, quiet: false, zone: "all" });
  const mapRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null);
  const selected = data.seats.find((seat) => seat.id === selectedSeatId) ?? null;
  const period = periodId === "custom" ? { label: "Custom", start: customHours[0], end: customHours[1] } : PERIODS[periodId];
  const visibleSeats = data.seats.filter((seat) => (!filters.availableOnly || seat.status === "available") && (!filters.accessible || seat.accessible) && (!filters.standing || seat.standingDesk) && (!filters.dock || seat.dockingStation) && (!filters.quiet || seat.quietArea) && (filters.zone === "all" || seat.zoneId === filters.zone));
  const activeFilterCount = [filters.availableOnly, filters.accessible, filters.standing, filters.dock, filters.quiet, filters.zone !== "all"].filter(Boolean).length;
  const selectedPerson = data.people.find((person) => person.id === bookingFor);

  function zoomBy(amount: number) {
    setZoom((current) => Math.min(2.2, Math.max(0.75, Number((current + amount).toFixed(2)))));
  }

  function mapKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomBy(0.15); }
    if (event.key === "-") { event.preventDefault(); zoomBy(-0.15); }
    const step = 60;
    if (event.key === "ArrowRight") mapRef.current?.scrollBy({ left: step, behavior: "smooth" });
    if (event.key === "ArrowLeft") mapRef.current?.scrollBy({ left: -step, behavior: "smooth" });
    if (event.key === "ArrowDown") mapRef.current?.scrollBy({ top: step, behavior: "smooth" });
    if (event.key === "ArrowUp") mapRef.current?.scrollBy({ top: -step, behavior: "smooth" });
  }

  function startPan(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    const map = mapRef.current;
    if (!map) return;
    panRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: map.scrollLeft, top: map.scrollTop };
    map.setPointerCapture(event.pointerId);
    map.classList.add("dragging");
    event.preventDefault();
  }

  function movePan(event: React.PointerEvent<HTMLDivElement>) {
    const pan = panRef.current;
    const map = mapRef.current;
    if (!pan || !map || pan.pointerId !== event.pointerId) return;
    map.scrollLeft = pan.left - (event.clientX - pan.x);
    map.scrollTop = pan.top - (event.clientY - pan.y);
  }

  function endPan(event: React.PointerEvent<HTMLDivElement>) {
    if (panRef.current?.pointerId !== event.pointerId) return;
    panRef.current = null;
    mapRef.current?.classList.remove("dragging");
  }

  return <div className="map-page">
    <section className="map-toolbar panel">
      <div className="field-group location-field"><label>Office</label><div className="select-like"><Building2 size={16} /><span><strong>{data.location.name}</strong><small>{data.location.building}</small></span></div></div>
      <div className="field-group floor-field"><label>Floor</label><div className="select-like"><span><strong>{data.floor.name}</strong><small>{data.overview.capacity} seats</small></span></div></div>
      <div className="field-group"><label htmlFor="booking-date">Date</label><div className="input-icon"><CalendarDays size={16} /><input id="booking-date" type="date" min={data.today} value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} /></div></div>
      <div className="field-group period-field"><label htmlFor="booking-period">Time</label><div className="input-icon"><Clock3 size={16} /><select id="booking-period" value={periodId} onChange={(event) => setPeriodId(event.target.value as PeriodId)}><option value="full">Full day · 8–6</option><option value="morning">Morning · 8–1</option><option value="afternoon">Afternoon · 1–6</option><option value="custom">Custom hours</option></select></div></div>
      <button className={`filter-button ${activeFilterCount ? "has-filter" : ""}`} onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen}><ListFilter size={17} />Filters{activeFilterCount > 0 && <b>{activeFilterCount}</b>}</button>
      {filtersOpen && <div className="filter-popover"><div className="popover-heading"><strong>Seat filters</strong><button className="icon-button" onClick={() => setFiltersOpen(false)} aria-label="Close filters"><X size={16} /></button></div><label className="check-row"><input type="checkbox" checked={filters.availableOnly} onChange={(event) => setFilters({ ...filters, availableOnly: event.target.checked })} /><span><Check size={12} />Available only</span></label><label className="check-row"><input type="checkbox" checked={filters.accessible} onChange={(event) => setFilters({ ...filters, accessible: event.target.checked })} /><span><Accessibility size={14} />Accessible</span></label><label className="check-row"><input type="checkbox" checked={filters.standing} onChange={(event) => setFilters({ ...filters, standing: event.target.checked })} /><span><ArrowUpDown size={14} />Sit–stand desk</span></label><label className="check-row"><input type="checkbox" checked={filters.dock} onChange={(event) => setFilters({ ...filters, dock: event.target.checked })} /><span><Cable size={14} />USB-C dock</span></label><label className="check-row"><input type="checkbox" checked={filters.quiet} onChange={(event) => setFilters({ ...filters, quiet: event.target.checked })} /><span><ShieldCheck size={14} />Quiet area</span></label><label className="filter-select">Zone<select value={filters.zone} onChange={(event) => setFilters({ ...filters, zone: event.target.value })}><option value="all">All zones</option>{data.zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</select></label><button className="text-button reset-filter" onClick={() => setFilters({ availableOnly: false, accessible: false, standing: false, dock: false, quiet: false, zone: "all" })}>Reset all</button></div>}
    </section>
    {periodId === "custom" && <section className="custom-time panel"><span><Clock3 size={16} />Custom booking hours</span><label>From<select value={customHours[0]} onChange={(event) => setCustomHours([Number(event.target.value), Math.max(Number(event.target.value) + 1, customHours[1])])}>{Array.from({ length: 10 }, (_, index) => index + 8).map((hour) => <option key={hour} value={hour}>{timeLabel(hour)}</option>)}</select></label><label>To<select value={customHours[1]} onChange={(event) => setCustomHours([Math.min(customHours[0], Number(event.target.value) - 1), Number(event.target.value)])}>{Array.from({ length: 10 }, (_, index) => index + 9).map((hour) => <option key={hour} value={hour}>{timeLabel(hour)}</option>)}</select></label></section>}
    {adminMode && <section className="booking-for-banner"><span className="admin-badge"><UserCog size={16} /></span><div><strong>Book on behalf of</strong><p>The employee will be notified and the action will be audited.</p></div><select value={bookingFor} onChange={(event) => setBookingFor(event.target.value)} aria-label="Employee to book for">{data.people.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.department}</option>)}</select>{selectedPerson && <Avatar name={selectedPerson.name} colour={selectedPerson.avatarColour} size="sm" />}</section>}
    <section className={`map-workspace ${selected ? "with-details" : ""}`}>
      <div className="map-card panel"><div className="map-card-header"><div><p className="eyebrow">{data.location.building} · {data.floor.name}</p><h2>{visibleSeats.filter((seat) => seat.status === "available").length} seats available <span>for {period.label.toLowerCase()}</span></h2></div><div className="map-controls"><button className="icon-button" onClick={() => zoomBy(-0.15)} aria-label="Zoom out"><ZoomOut size={17} /></button><span>{Math.round(zoom * 100)}%</span><button className="icon-button" onClick={() => zoomBy(0.15)} aria-label="Zoom in"><ZoomIn size={17} /></button></div></div>
        <div className="map-scroll" ref={mapRef} tabIndex={0} onKeyDown={mapKeyDown} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} aria-label={`Interactive ${data.floor.name} seat map. Use arrow keys to pan and plus or minus to zoom.`}>
          <div className="map-canvas" style={{ width: `${Math.max(100, zoom * 100)}%` }}><img src={data.floor.floorPlanUrl} alt={`Top-down office floor plan for ${data.floor.name}`} draggable={false} />
            <div className="seat-layer">{visibleSeats.map((seat) => <button key={seat.id} className={`seat-marker status-${seat.status} ${selectedSeatId === seat.id ? "selected" : ""}`} style={{ left: `${seat.x}%`, top: `${seat.y}%` }} onClick={() => setSelectedSeatId(seat.id)} aria-label={`${seat.label}, ${seat.zone}, ${statusCopy[seat.status]}${seat.booking ? `, booked by ${seat.booking.name}` : ""}`} aria-pressed={selectedSeatId === seat.id}>
              {seat.status === "available" ? <span>{seat.label.slice(-2)}</span> : seat.status === "booked" && seat.booking?.name !== "Reserved" ? <span className="marker-initials" style={{ background: seat.booking?.avatarColour }}>{initials(seat.booking?.name ?? "R")}</span> : seat.status === "maintenance" ? <Wrench size={11} /> : seat.status === "blocked" ? <X size={12} /> : <LockKeyhole size={10} />}
            </button>)}</div>
          </div>
        </div>
        <div className="map-legend"><span><i className="legend-dot available" />Available</span><span><i className="legend-dot selected" />Selected</span><span><i className="legend-dot booked" />Booked</span><span><i className="legend-dot maintenance" />Maintenance</span><span><i className="legend-dot blocked" />Blocked</span><small>Drag or scroll to pan · +/- to zoom</small></div>
      </div>
      {selected && <aside className="seat-details panel"><div className="seat-details-head"><div><Tag tone={selected.status === "available" ? "success" : selected.status === "booked" ? "blue" : "warning"}>{statusCopy[selected.status]}</Tag><h2>{selected.label}</h2><p>{selected.zone} · {data.floor.name}</p></div><button className="icon-button" onClick={() => setSelectedSeatId(null)} aria-label="Close seat details"><X size={18} /></button></div>
        <div className="seat-mini-map"><img src={data.floor.floorPlanUrl} alt="" /><span style={{ left: `${selected.x}%`, top: `${selected.y}%` }}><MapPin size={13} /></span></div>
        {selected.booking && <div className="booked-person"><Avatar name={selected.booking.name} colour={selected.booking.avatarColour} /><div><strong>{selected.booking.name}</strong><span>{selected.booking.period} · {timeLabel(selected.booking.startHour)}–{timeLabel(selected.booking.endHour)}</span></div></div>}
        {selected.block && <div className="seat-warning"><AlertTriangle size={17} /><div><strong>Temporarily blocked</strong><p>{selected.block.reason}</p></div></div>}
        <div className="amenity-grid"><span><Monitor size={16} /><strong>{selected.monitorCount}</strong><small>Monitor{selected.monitorCount > 1 ? "s" : ""}</small></span><span><Cable size={16} /><strong>{selected.dockingStation ? "USB-C" : "—"}</strong><small>Dock</small></span><span><ArrowUpDown size={16} /><strong>{selected.standingDesk ? "Yes" : "No"}</strong><small>Sit–stand</small></span><span><Accessibility size={16} /><strong>{selected.accessible ? "Yes" : "No"}</strong><small>Accessible</small></span></div>
        <p className="seat-note">{selected.notes}</p>
        <div className="seat-detail-actions"><button className="primary-button full-button" disabled={selected.status !== "available"} onClick={() => openBooking(selected)}>{selected.status === "available" ? <><CalendarCheck size={17} />Review booking</> : "Not available for this time"}</button><button className={`secondary-button favourite-button ${selected.favourite ? "favourited" : ""}`} onClick={() => toggleFavourite(selected)}><Heart size={16} fill={selected.favourite ? "currentColor" : "none"} />{selected.favourite ? "Favourite" : "Save favourite"}</button><button className="text-button report-button" onClick={() => reportSeat(selected)}><Wrench size={14} />Report a problem</button></div>
      </aside>}
    </section>
  </div>;
}

function BookingDialog({ data, seat, bookingFor, date, periodId, customHours, editing, close, confirm, pending }: { data: AppData; seat: Seat; bookingFor: string; date: string; periodId: PeriodId; customHours: [number, number]; editing?: Booking; close: () => void; confirm: (note: string) => void; pending: boolean }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const [note, setNote] = useState(editing?.adminNote ?? "");
  const period = periodId === "custom" ? { label: `${timeLabel(customHours[0])}–${timeLabel(customHours[1])}`, start: customHours[0], end: customHours[1] } : PERIODS[periodId];
  const person = data.people.find((candidate) => candidate.id === (editing?.userId ?? bookingFor)) ?? data.viewer;
  useDialogFocus(dialogRef, closeRef, close, pending);
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target && !pending) close(); }}><section ref={dialogRef} className="modal-card booking-dialog" role="dialog" aria-modal="true" aria-labelledby="booking-dialog-title"><header><div><p className="eyebrow">{editing ? "Modify reservation" : "Review reservation"}</p><h2 id="booking-dialog-title">{seat.label} · {seat.zone}</h2></div><button ref={closeRef} className="icon-button" onClick={close} disabled={pending} aria-label="Close"><X size={19} /></button></header>
    <div className="booking-summary-map"><img src={data.floor.floorPlanUrl} alt="Office plan preview" /><span style={{ left: `${seat.x}%`, top: `${seat.y}%` }}><MapPin size={15} /></span></div>
    <dl className="review-list"><div><dt><Building2 size={16} />Location</dt><dd>{data.location.name}<small>{data.location.building} · {data.floor.name}</small></dd></div><div><dt><CalendarDays size={16} />Date</dt><dd>{readableDate(date)}</dd></div><div><dt><Clock3 size={16} />Time</dt><dd>{period.label}<small>{timeLabel(period.start)} – {timeLabel(period.end)}</small></dd></div>{person.id !== data.viewer.id && <div><dt><UserCog size={16} />Booking for</dt><dd>{person.name}<small>{person.email}</small></dd></div>}</dl>
    {person.id !== data.viewer.id && <label className="dialog-field">Administrative note <span>Optional · visible in the booking record</span><textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="Add context for this employee…" /></label>}
    <div className="policy-note"><ShieldCheck size={17} /><p>Protected by UWA’s booking policy. Confirmation is recorded in the audit log.</p></div>
    <footer><button className="secondary-button" onClick={close} disabled={pending}>Back</button><button className="primary-button" onClick={() => confirm(note)} disabled={pending}>{pending ? <><LoaderCircle className="spin" size={17} />Confirming…</> : <><Check size={17} />{editing ? "Save changes" : "Confirm booking"}</>}</button></footer>
  </section></div>;
}

function ReasonDialog({ request, close }: { request: ReasonRequest; close: () => void }) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const minimum = request.minLength ?? 3;
  useDialogFocus(dialogRef, inputRef, close, pending);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = reason.trim();
    if (value.length < minimum) return;
    setPending(true);
    const succeeded = await request.submit(value).catch(() => false);
    setPending(false);
    if (succeeded) close();
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target && !pending) close(); }}><section ref={dialogRef} className="modal-card reason-dialog" role="dialog" aria-modal="true" aria-labelledby="reason-dialog-title" aria-describedby="reason-dialog-description"><header><div><p className="eyebrow">Confirm action</p><h2 id="reason-dialog-title">{request.title}</h2></div><button className="icon-button" onClick={close} disabled={pending} aria-label="Close"><X size={19} /></button></header><form onSubmit={submit}><p id="reason-dialog-description" className="muted">{request.description}</p><label className="dialog-field">{request.label}<span>Required · at least {minimum} characters</span><textarea ref={inputRef} value={reason} onChange={(event) => setReason(event.target.value)} minLength={minimum} maxLength={500} required placeholder={request.placeholder} /></label><footer><button type="button" className="secondary-button" onClick={close} disabled={pending}>Back</button><button className="primary-button" disabled={pending || reason.trim().length < minimum}>{pending ? <><LoaderCircle className="spin" size={17} />Working…</> : request.confirmLabel}</button></footer></form></section></div>;
}

function MyBookings({ data, setView, modify, cancel }: { data: AppData; setView: (view: View) => void; modify: (booking: Booking) => void; cancel: (booking: Booking) => void }) {
  const [tab, setTab] = useState<"upcoming" | "history">("upcoming");
  const [query, setQuery] = useState("");
  const bookings = data.bookings.filter((booking) => tab === "upcoming" ? booking.status === "confirmed" && booking.bookingDate >= data.today : booking.bookingDate < data.today || booking.status !== "confirmed").filter((booking) => `${booking.seatLabel} ${booking.zone} ${booking.status}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Personal schedule</p><h2>My bookings</h2><p>Manage upcoming reservations and revisit your booking history.</p></div><button className="primary-button" onClick={() => setView("map")}><Plus size={17} />New booking</button></section>
    <section className="panel data-panel"><div className="table-toolbar"><div className="tabs" role="tablist"><button role="tab" aria-selected={tab === "upcoming"} className={tab === "upcoming" ? "active" : ""} onClick={() => setTab("upcoming")}>Upcoming <span>{data.bookings.filter((booking) => booking.status === "confirmed" && booking.bookingDate >= data.today).length}</span></button><button role="tab" aria-selected={tab === "history"} className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>History</button></div><div className="table-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search bookings" aria-label="Search bookings" /></div></div>
      {bookings.length ? <div className="booking-list">{bookings.map((booking) => <article key={booking.id} className="booking-row"><div className="date-tile"><strong>{new Date(`${booking.bookingDate}T12:00:00`).getDate()}</strong><span>{new Intl.DateTimeFormat("en-AU", { month: "short" }).format(new Date(`${booking.bookingDate}T12:00:00`))}</span></div><div className="booking-main"><div><h3>{booking.seatLabel} <Tag tone={booking.status === "confirmed" ? "success" : booking.status === "cancelled" ? "neutral" : "blue"}>{booking.status}</Tag></h3><p>{booking.zone} · {data.floor.name}</p></div><div className="booking-meta"><span><Clock3 size={15} />{booking.period} · {timeLabel(booking.startHour)}–{timeLabel(booking.endHour)}</span><span><MapPin size={15} />{data.location.name}</span></div>{booking.createdBy !== booking.userId && <p className="admin-created"><UserCog size={14} />Created by {booking.creatorName}{booking.adminNote ? ` · “${booking.adminNote}”` : ""}</p>}</div>{booking.status === "confirmed" && booking.bookingDate >= data.today && <div className="row-actions"><button className="secondary-button" onClick={() => modify(booking)}><Pencil size={15} />Modify</button><button className="danger-text" onClick={() => cancel(booking)}><Trash2 size={15} />Cancel</button></div>}</article>)}</div> : <EmptyState icon={CalendarDays} title={tab === "upcoming" ? "No upcoming bookings" : "No booking history"} copy={query ? "Try a different search." : tab === "upcoming" ? "Reserve a seat when you’re ready to come in." : "Completed and cancelled bookings will appear here."} action={tab === "upcoming" && !query ? <button className="secondary-button" onClick={() => setView("map")}>Browse seats</button> : undefined} />}
    </section>
  </div>;
}

function Colleagues({ data, selectedDate, setSelectedDate, showOnMap }: { data: AppData; selectedDate: string; setSelectedDate: (date: string) => void; showOnMap: (person: Person) => void }) {
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const departments = [...new Set(data.people.map((person) => person.department).filter(Boolean))] as string[];
  const people = data.people.filter((person) => person.id !== data.viewer.id && (department === "all" || person.department === department) && `${person.name} ${person.email} ${person.jobTitle}`.toLowerCase().includes(query.toLowerCase()));
  const attending = people.filter((person) => person.booking).length;
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Team presence</p><h2>Find your people</h2><p>See who’s planning to be in and choose a seat nearby.</p></div><div className="input-icon date-control"><CalendarDays size={16} /><input type="date" min={data.today} value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} aria-label="Colleague attendance date" /></div></section>
    <section className="colleague-summary panel"><div><span className="summary-icon"><Users size={19} /></span><div><strong>{attending} colleagues</strong><p>have a visible reservation on {readableDate(selectedDate, true)}</p></div></div><div className="avatar-stack">{people.filter((person) => person.booking && !person.booking.private).slice(0, 6).map((person) => <Avatar key={person.id} name={person.name} colour={person.avatarColour} size="sm" />)}</div></section>
    <section className="panel data-panel"><div className="table-toolbar"><div className="table-search wide-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, title or email" aria-label="Search colleagues" /></div><select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Filter by department"><option value="all">All departments</option>{departments.map((item) => <option key={item}>{item}</option>)}</select></div>
      <div className="people-table">{people.map((person) => <article key={person.id}><Avatar name={person.name} colour={person.avatarColour} /><div className="person-identity"><strong>{person.name}</strong><span>{person.jobTitle}</span><small>{person.department} · {person.team}</small></div><div className={`presence ${person.booking ? person.booking.private ? "private" : "present" : "away"}`}>{person.booking ? person.booking.private ? <><LockKeyhole size={15} /><span><strong>Private booking</strong><small>Location hidden</small></span></> : <><span className="presence-seat">{person.booking.seatLabel?.replace("S-", "")}</span><span><strong>{person.booking.seatLabel}</strong><small>{person.booking.zone} · {person.booking.period}</small></span></> : <><span className="away-dot" /><span><strong>Not booked</strong><small>No visible reservation</small></span></>}</div><div className="person-actions">{person.booking?.seatId && <button className="secondary-button" onClick={() => showOnMap(person)}><MapIcon size={15} />View map</button>}<a className="icon-button" href={`mailto:${person.email}`} aria-label={`Email ${person.name}`}><Mail size={16} /></a></div></article>)}</div>
      {!people.length && <EmptyState icon={UserRoundSearch} title="No colleagues found" copy="Try broadening your search or department filter." />}
    </section>
  </div>;
}

function Notifications({ data, markRead }: { data: AppData; markRead: () => void }) {
  const iconFor = (type: string) => type.includes("booking") ? CalendarCheck : type === "announcement" ? Sparkles : Info;
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Updates</p><h2>Notifications</h2><p>Booking activity, reminders and workplace announcements.</p></div>{data.notifications.some((item) => !item.readAt) && <button className="secondary-button" onClick={markRead}><Check size={16} />Mark all as read</button>}</section>
    <section className="panel notification-list">{data.notifications.length ? data.notifications.map((notification) => { const Icon = iconFor(notification.type); return <article key={notification.id} className={!notification.readAt ? "unread" : ""}><span className="notification-icon"><Icon size={18} /></span><div><div><h3>{notification.title}</h3>{!notification.readAt && <i />}</div><p>{notification.message}</p><time>{readableDateTime(notification.createdAt)}</time></div></article>; }) : <EmptyState icon={Bell} title="You’re all caught up" copy="Booking confirmations and workplace notices will appear here." />}</section>
  </div>;
}

function AdminOverview({ data, setView, startAdminBooking }: { data: AppData; setView: (view: View) => void; startAdminBooking: () => void }) {
  const highDays = [...data.analytics.trend].filter((day) => day.bookings > 0).sort((a, b) => b.bookings - a.bookings).slice(0, 3);
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Workplace operations</p><h2>Admin overview</h2><p>Live capacity, demand and operational activity across {data.location.name}.</p></div>{data.viewer.role === "admin" && <button className="primary-button" onClick={startAdminBooking}><UserCog size={17} />Book for employee</button>}</section>
    <section className="metrics-grid"><MetricCard label="Bookings today" value={data.overview.bookedNow} detail={`${data.overview.occupancy}% of floor capacity`} icon={CalendarCheck} tone="coral" /><MetricCard label="Available now" value={data.overview.available} detail={`${data.overview.capacity} total seats`} icon={CheckCircle2} tone="sage" /><MetricCard label="Peak daily bookings" value={data.analytics.peakDailyBookings} detail="Trailing 90 days" icon={TrendingUp} tone="blue" /><MetricCard label="Seats offline" value={data.overview.unavailable} detail="Blocked or maintenance" icon={Wrench} tone="amber" /></section>
    <section className="admin-dashboard-grid"><article className="panel quick-actions"><div className="panel-heading"><div><p className="eyebrow">Quick actions</p><h3>Run the workplace</h3></div></div><div className="quick-action-grid">{data.viewer.role === "admin" && <button onClick={startAdminBooking}><span><UserCog size={18} /></span><strong>Book for employee</strong><small>Create an attributed reservation</small></button>}<button onClick={() => setView("admin-seats")}><span><Wrench size={18} /></span><strong>Block a seat</strong><small>Maintenance or events</small></button><button onClick={() => setView("admin-bookings")}><span><ClipboardList size={18} /></span><strong>All bookings</strong><small>Search and manage records</small></button><button onClick={() => setView("analytics")}><span><Download size={18} /></span><strong>Export analytics</strong><small>Download booking data</small></button></div></article>
      <article className="panel demand-card"><div className="panel-heading"><div><p className="eyebrow">Recent demand</p><h3>Highest booking days</h3></div><TrendingUp size={18} className="accent-icon" /></div>{highDays.length ? <div className="demand-list">{highDays.map((day, index) => <div key={day.date}><span className="rank">{index + 1}</span><span><strong>{readableDate(day.date)}</strong><small>{day.bookings} bookings</small></span><div className="demand-bar"><i style={{ width: `${(day.bookings / Math.max(1, data.analytics.peakDailyBookings)) * 100}%` }} /></div></div>)}</div> : <EmptyState icon={TrendingUp} title="No recent demand" copy="Booking activity will appear here automatically." />}</article>
    </section>
    <section className="content-grid two-one"><article className="panel"><div className="panel-heading"><div><p className="eyebrow">Recent activity</p><h3>Administrative audit trail</h3></div><button className="text-button" onClick={() => setView("audit")}>Full log <ChevronRight size={15} /></button></div>{data.audit.length ? <div className="activity-list">{data.audit.slice(0, 5).map((item) => <div key={item.id}><span className="activity-dot" /><div><p><strong>{item.actingUser}</strong> {item.action.replaceAll(".", " ")}</p><small>{item.entityType} · {readableDateTime(item.createdAt)}</small></div></div>)}</div> : <EmptyState icon={Activity} title="No administrative activity" copy="Audited changes will appear here." />}</article><article className="panel"><div className="panel-heading"><div><p className="eyebrow">Space signal</p><h3>Zone usage</h3></div></div>{data.analytics.zoneUtilisation.length ? <div className="zone-bars">{data.analytics.zoneUtilisation.slice(0, 4).map((zone) => <div key={zone.zone}><span><strong>{zone.zone}</strong><small>{zone.bookings}</small></span><div><i style={{ width: `${zone.share}%` }} /></div></div>)}</div> : <EmptyState icon={BarChart3} title="No zone activity" copy="Zone usage will populate after bookings are made." />}</article></section>
  </div>;
}

function AdminBookings({ data, cancel, startAdminBooking, runAction, requestReason }: { data: AppData; cancel: (booking: Booking) => void; startAdminBooking: () => void; runAction: (body: object) => Promise<boolean>; requestReason: (request: ReasonRequest) => void }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const rows = data.allBookings.filter((booking) => (status === "all" || booking.status === status) && `${booking.userName} ${booking.email} ${booking.seatLabel} ${booking.zone} ${booking.creatorName}`.toLowerCase().includes(query.toLowerCase()));
  function updateStatus(booking: Booking, nextStatus: "completed" | "no_show") {
    requestReason({ title: `Mark ${booking.seatLabel} ${nextStatus.replace("_", " ")}`, description: `${booking.userName} · ${readableDate(booking.bookingDate)} · ${booking.period}. This correction immediately changes workplace analytics.`, label: "Reason for classification", placeholder: nextStatus === "no_show" ? "Attendance check or employee confirmation" : "Attendance verified or correction", confirmLabel: nextStatus === "no_show" ? "Mark no-show" : "Mark completed", submit: (reason) => runAction({ action: "booking.status", bookingId: booking.id, status: nextStatus, reason }) });
  }
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Booking operations</p><h2>All bookings</h2><p>Search, review and manage reservations across the office.</p></div>{data.viewer.role === "admin" && <button className="primary-button" onClick={startAdminBooking}><Plus size={17} />Create booking</button>}</section>
    <section className="panel data-panel"><div className="table-toolbar"><div className="table-search wide-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Employee, email, seat, zone or creator" aria-label="Search all bookings" /></div><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter bookings by status"><option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No show</option></select><a className="secondary-button" href={`/api/export?from=2000-01-01&to=2999-12-31`}><Download size={15} />Export CSV</a></div>
      <div className="responsive-table"><table><thead><tr><th>Employee</th><th>Reservation</th><th>Date & time</th><th>Status</th><th>Created by</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{rows.slice(0, 100).map((booking) => <tr key={booking.id}><td><div className="table-person"><Avatar name={booking.userName} colour={data.people.find((person) => person.id === booking.userId)?.avatarColour ?? "#587D78"} size="sm" /><span><strong>{booking.userName}</strong><small>{booking.email}</small></span></div></td><td><strong>{booking.seatLabel}</strong><small>{booking.zone}</small></td><td><strong>{readableDate(booking.bookingDate, true)}</strong><small>{booking.period} · {timeLabel(booking.startHour)}–{timeLabel(booking.endHour)}</small></td><td><Tag tone={booking.status === "confirmed" ? "success" : booking.status === "cancelled" ? "neutral" : booking.status === "no_show" ? "warning" : "blue"}>{booking.status.replace("_", " ")}</Tag></td><td><strong>{booking.creatorName}</strong>{booking.createdBy !== booking.userId && <small>On behalf</small>}</td><td><div className="row-actions compact-actions">{["confirmed", "completed"].includes(booking.status) && booking.bookingDate <= data.today && <button className="secondary-button small-button" onClick={() => updateStatus(booking, "no_show")}>No-show</button>}{booking.status === "no_show" && <button className="secondary-button small-button" onClick={() => updateStatus(booking, "completed")}>Completed</button>}{booking.status === "confirmed" && data.viewer.role === "admin" && <button className="icon-button danger-icon" onClick={() => cancel(booking)} aria-label={`Cancel ${booking.userName}'s booking`}><Trash2 size={15} /></button>}</div></td></tr>)}</tbody></table></div>{!rows.length && <EmptyState icon={ClipboardList} title="No bookings match" copy="Try removing a search term or status filter." />}
    </section>
  </div>;
}

function SeatManagement({ data, runAction, requestReason, setSelectedSeatId, setView }: { data: AppData; runAction: (body: object) => Promise<boolean>; requestReason: (request: ReasonRequest) => void; setSelectedSeatId: (id: string) => void; setView: (view: View) => void }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [pending, setPending] = useState<string | null>(null);
  const rows = data.seats.filter((seat) => (status === "all" || seat.status === status) && `${seat.label} ${seat.zone} ${seat.deskType}`.toLowerCase().includes(query.toLowerCase()));
  function changeStatus(seat: Seat, nextStatus: string) {
    requestReason({ title: `Change ${seat.label} to ${statusCopy[nextStatus as Seat["status"]]}`, description: "This immediately changes whether employees can reserve the seat. Future booking conflicts are blocked by the server.", label: "Reason for change", placeholder: "Equipment issue, allocation change, or other context", confirmLabel: "Change status", submit: async (reason) => { setPending(seat.id); return runAction({ action: "seat.status", seatId: seat.id, status: nextStatus, reason }).finally(() => setPending(null)); } });
  }
  function changeBlock(seat: Seat) {
    const unblock = seat.status === "blocked";
    requestReason({ title: `${unblock ? "Unblock" : "Block"} ${seat.label}`, description: unblock ? `Remove the active block for ${readableDate(data.selectedDate)}.` : `Prevent bookings on ${readableDate(data.selectedDate)}. Existing confirmed bookings must be moved or cancelled first.`, label: unblock ? "Reason for unblocking" : "Reason for block", placeholder: unblock ? "Issue resolved or space reopened" : "Maintenance, event, or operational reason", confirmLabel: unblock ? "Unblock seat" : "Block seat", submit: async (reason) => { setPending(seat.id); return runAction(unblock ? { action: "seat.unblock", seatId: seat.id, date: data.selectedDate, reason } : { action: "seat.block", seatId: seat.id, startsOn: data.selectedDate, endsOn: data.selectedDate, reason }).finally(() => setPending(null)); } });
  }
  function resolveMaintenance(report: AppData["maintenance"][number]) {
    requestReason({ title: `Resolve ${report.seatLabel} report`, description: report.description, label: "Resolution note", placeholder: "Describe what was checked or repaired", confirmLabel: "Resolve report", submit: async (reason) => { setPending(report.id); return runAction({ action: "maintenance.resolve", reportId: report.id, reason }).finally(() => setPending(null)); } });
  }
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Floor operations</p><h2>Seat management</h2><p>Availability, maintenance, equipment and booking blocks.</p></div><button className="secondary-button" onClick={() => setView("map")}><MapIcon size={16} />Open floor map</button></section>
    <section className="metrics-grid compact-metrics"><MetricCard label="Total seats" value={data.overview.capacity} detail={`${data.floor.name} inventory`} icon={MapPin} /><MetricCard label="Available" value={data.seats.filter((seat) => seat.status === "available").length} detail="Ready to book" icon={CheckCircle2} /><MetricCard label="Maintenance" value={data.seats.filter((seat) => seat.status === "maintenance").length} detail="Requires attention" icon={Wrench} tone="amber" /><MetricCard label="Blocked" value={data.seats.filter((seat) => seat.status === "blocked").length} detail={`On ${readableDate(data.selectedDate, true)}`} icon={LockKeyhole} tone="coral" /></section>
    <section className="panel data-panel"><div className="table-toolbar"><div className="table-search wide-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search seat or zone" aria-label="Search seats" /></div><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter seats by status"><option value="all">All statuses</option>{Object.entries(statusCopy).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><div className="responsive-table"><table><thead><tr><th>Seat</th><th>Zone</th><th>Equipment</th><th>Status</th><th>Controls</th></tr></thead><tbody>{rows.slice(0, 100).map((seat) => <tr key={seat.id}><td><button className="seat-link" onClick={() => { setSelectedSeatId(seat.id); setView("map"); }}><span className="mini-seat">{seat.label.slice(-2)}</span><strong>{seat.label}</strong></button></td><td><strong>{seat.zone}</strong><small>{seat.deskType}</small></td><td><div className="equipment-tags"><Tag>{seat.monitorCount} monitor{seat.monitorCount > 1 ? "s" : ""}</Tag>{seat.dockingStation && <Tag>Dock</Tag>}{seat.standingDesk && <Tag>Standing</Tag>}{seat.accessible && <Tag>Accessible</Tag>}</div></td><td><Tag tone={seat.status === "available" ? "success" : seat.status === "booked" ? "blue" : "warning"}>{statusCopy[seat.status]}</Tag></td><td><div className="inline-controls"><select disabled={pending === seat.id || seat.status === "booked" || seat.status === "blocked"} value={["booked", "blocked"].includes(seat.status) ? "available" : seat.status} onChange={(event) => changeStatus(seat, event.target.value)} aria-label={`Status for ${seat.label}`}><option value="available">Available</option><option value="unavailable">Unavailable</option><option value="maintenance">Maintenance</option><option value="assigned">Assigned</option></select><button className="secondary-button small-button" disabled={pending === seat.id || seat.status === "booked"} onClick={() => changeBlock(seat)}>{pending === seat.id ? <LoaderCircle className="spin" size={14} /> : seat.status === "blocked" ? <CheckCircle2 size={14} /> : <LockKeyhole size={14} />}{seat.status === "blocked" ? "Unblock" : "Block"}</button></div></td></tr>)}</tbody></table></div></section>
    <section className="panel data-panel"><div className="panel-heading padded-heading"><div><p className="eyebrow">Reported issues</p><h3>Open maintenance reports</h3></div><Tag tone={data.maintenance.length ? "warning" : "success"}>{data.maintenance.length} open</Tag></div>{data.maintenance.length ? <div className="responsive-table"><table><thead><tr><th>Seat</th><th>Issue</th><th>Reported by</th><th>Received</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{data.maintenance.map((report) => <tr key={report.id}><td><strong>{report.seatLabel}</strong></td><td><span className="wrap-cell">{report.description}</span></td><td><strong>{report.reporterName}</strong></td><td>{readableDateTime(report.createdAt)}</td><td><button className="secondary-button small-button" disabled={pending === report.id} onClick={() => resolveMaintenance(report)}>{pending === report.id ? <LoaderCircle className="spin" size={14} /> : <Check size={14} />}Resolve</button></td></tr>)}</tbody></table></div> : <EmptyState icon={CheckCircle2} title="No open maintenance reports" copy="New employee reports will appear here." />}</section>
  </div>;
}

function PeopleAdmin({ data, runAction, requestReason }: { data: AppData; runAction: (body: object) => Promise<boolean>; requestReason: (request: ReasonRequest) => void }) {
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const people = data.people.filter((person) => `${person.name} ${person.email} ${person.department} ${person.role}`.toLowerCase().includes(query.toLowerCase()));
  function setRole(person: Person, role: Role) {
    if (role === person.role) return;
    requestReason({ title: `Change ${person.name}’s role`, description: `Assign the ${role.replace("_", " ")} role. This changes access immediately and is recorded in the audit log.`, label: "Reason for role change", confirmLabel: "Change role", submit: async (reason) => { setPending(person.id); return runAction({ action: "employee.role", userId: person.id, role, reason }).finally(() => setPending(null)); } });
  }
  function toggleDisabled(person: Person) {
    const disabled = !person.disabledAt;
    requestReason({ title: `${disabled ? "Disable" : "Enable"} ${person.name}`, description: disabled ? "This blocks future sign-ins immediately. Existing bookings remain visible for operational follow-up." : "This restores the account’s ability to sign in.", label: `Reason for ${disabled ? "disabling" : "enabling"}`, confirmLabel: disabled ? "Disable account" : "Enable account", submit: async (reason) => { setPending(person.id); return runAction({ action: "employee.disabled", userId: person.id, disabled, reason }).finally(() => setPending(null)); } });
  }
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Directory controls</p><h2>People & roles</h2><p>Manage UWA directory accounts and role assignments.</p></div><Tag tone="blue"><ShieldCheck size={14} />Microsoft + SAML</Tag></section><section className="panel data-panel"><div className="table-toolbar"><div className="table-search wide-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people, email or department" aria-label="Search people" /></div></div><div className="responsive-table"><table><thead><tr><th>Employee</th><th>Department</th><th>Role</th><th>Today</th><th>Account</th></tr></thead><tbody>{people.map((person) => <tr key={person.id}><td><div className="table-person"><Avatar name={person.name} colour={person.avatarColour} size="sm" /><span><strong>{person.name}</strong><small>{person.email}</small></span></div></td><td><strong>{person.department ?? "—"}</strong><small>{person.team ?? "No team assigned"}</small></td><td><select value={person.role} disabled={pending === person.id || person.id === data.viewer.id} onChange={(event) => setRole(person, event.target.value as Role)} aria-label={`Role for ${person.name}`}><option value="employee">Employee</option><option value="workplace_manager">Workplace manager</option><option value="admin">Administrator</option></select></td><td>{person.booking && !person.booking.private ? <Tag tone="success">{person.booking.seatLabel}</Tag> : <span className="muted">—</span>}</td><td><button className={person.disabledAt ? "secondary-button small-button" : "danger-text"} disabled={pending === person.id || person.id === data.viewer.id} onClick={() => toggleDisabled(person)}>{pending === person.id ? <LoaderCircle className="spin" size={14} /> : person.disabledAt ? "Enable" : "Disable"}</button></td></tr>)}</tbody></table></div></section></div>;
}

function AnalyticsView({ data }: { data: AppData }) {
  const hasData = data.analytics.totalBookings > 0;
  const maxHourly = Math.max(1, ...data.analytics.hourly.map((item) => item.bookings));
  const maxWeekday = Math.max(1, ...data.analytics.weekdays.map((item) => item.bookings));
  const maxTrend = Math.max(1, ...data.analytics.trend.map((item) => item.bookings));
  const noAnalytics = <EmptyState icon={BarChart3} title="No booking activity yet" copy="Charts will populate automatically as confirmed bookings enter the 90-day reporting window." />;
  return <div className="page-stack print-surface"><section className="page-intro"><div><p className="eyebrow">Space intelligence</p><h2>Workplace analytics</h2><p>Available to all UWA users and calculated from the trailing 90-day booking ledger.</p></div><div className="analytics-controls"><button className="secondary-button" onClick={() => window.print()}><ClipboardList size={15} />Print</button>{isManager(data.viewer.role) && <a className="primary-button" href={`/api/export?from=2000-01-01&to=${data.today}`}><Download size={15} />Export CSV</a>}</div></section>
    <section className="metrics-grid"><MetricCard label="Total bookings" value={data.analytics.totalBookings} detail="Last 90 calendar days" icon={CalendarCheck} tone="coral" /><MetricCard label="Unique employees" value={data.analytics.uniqueEmployees} detail={`${data.people.length} active profiles`} icon={Users} tone="sage" /><MetricCard label="Attended seat-hours" value={data.analytics.bookedHours} detail={`${data.analytics.averageDuration}h average duration`} icon={Clock3} tone="blue" /><MetricCard label="Seat-hour utilisation" value={`${data.analytics.utilisation}%`} detail={`${data.analytics.reportingDays} bookable days measured`} icon={Activity} tone="amber" /><MetricCard label="Peak daily bookings" value={data.analytics.peakDailyBookings} detail="Highest day in the reporting window" icon={TrendingUp} tone="coral" /><MetricCard label="No-show rate" value={`${data.analytics.noShowRate}%`} detail="Of completed attendance outcomes" icon={UserRoundSearch} tone="amber" /><MetricCard label="Cancellation rate" value={`${data.analytics.cancellationRate}%`} detail="Of all booking records" icon={X} tone="blue" /><MetricCard label="Most-used zone" value={data.analytics.mostUsedZone} detail="By booking count" icon={MapPin} tone="sage" /></section>
    <section className="analytics-grid"><article className="panel chart-card wide-chart"><div className="panel-heading"><div><p className="eyebrow">Demand shape</p><h3>Bookings by hour</h3></div><Tag tone="neutral">{data.location.name}</Tag></div>{hasData ? <div className="line-chart" role="img" aria-label={`Hourly booking usage. Peak is ${Math.max(...data.analytics.hourly.map((item) => item.bookings))} bookings.`}><div className="chart-gridlines"><i /><i /><i /><i /></div><div className="line-bars">{data.analytics.hourly.map((item) => <div key={item.hour} className="line-point"><i className={item.bookings ? undefined : "zero-bar"} style={{ height: item.bookings ? `${(item.bookings / maxHourly) * 88}%` : 0 }}><span>{item.bookings}</span></i><small>{timeLabel(item.hour).replace(" ", "")}</small></div>)}</div></div> : noAnalytics}</article>
      <article className="panel chart-card"><div className="panel-heading"><div><p className="eyebrow">Weekly rhythm</p><h3>Day of week</h3></div></div>{hasData ? <div className="bar-chart" role="img" aria-label="Bookings by weekday">{data.analytics.weekdays.map((item) => <div key={item.day}><span>{item.bookings}</span><i className={item.bookings ? undefined : "zero-bar"} style={{ height: item.bookings ? `${(item.bookings / maxWeekday) * 100}%` : 0 }} /><small>{item.day}</small></div>)}</div> : noAnalytics}</article>
      <article className="panel chart-card"><div className="panel-heading"><div><p className="eyebrow">Capacity</p><h3>Zone utilisation</h3></div></div>{data.analytics.zoneUtilisation.length ? <div className="zone-donuts">{data.analytics.zoneUtilisation.slice(0, 4).map((zone) => <div key={zone.zone}><span className="mini-donut" style={{ "--value": `${zone.share * 3.6}deg` } as React.CSSProperties}><i>{zone.share}%</i></span><span><strong>{zone.zone}</strong><small>{zone.bookings} bookings</small></span></div>)}</div> : noAnalytics}</article>
      <article className="panel chart-card trend-card"><div className="panel-heading"><div><p className="eyebrow">Recent trend</p><h3>14-day booking demand</h3></div><span className="trend-positive"><TrendingUp size={14} /> Live ledger</span></div>{hasData ? <div className="trend-chart" role="img" aria-label="Booking demand for the last 14 days">{data.analytics.trend.map((item) => <div key={item.date}><i className={item.bookings ? undefined : "zero-bar"} style={{ height: item.bookings ? `${(item.bookings / maxTrend) * 100}%` : 0 }} title={`${readableDate(item.date)}: ${item.bookings} bookings`} /><small>{new Date(`${item.date}T12:00:00`).getDate()}</small></div>)}</div> : noAnalytics}</article>
      <article className="panel chart-card ranking-card"><div className="panel-heading"><div><p className="eyebrow">Seat ranking</p><h3>Most used seats</h3></div></div>{data.analytics.seatRanking.length ? <div className="ranking-list">{data.analytics.seatRanking.slice(0, 6).map((seat, index) => <div key={seat.label}><span className="rank">{index + 1}</span><span><strong>{seat.label}</strong><small>{seat.zone}</small></span><b>{seat.bookings}</b></div>)}</div> : noAnalytics}</article>
      <article className="panel chart-card ranking-card"><div className="panel-heading"><div><p className="eyebrow">Teams</p><h3>Department demand</h3></div></div>{data.analytics.departmentUsage.length ? <div className="ranking-list">{data.analytics.departmentUsage.slice(0, 6).map((department, index) => <div key={department.department}><span className="rank">{index + 1}</span><span><strong>{department.department}</strong><small>Bookings in the last 90 days</small></span><b>{department.bookings}</b></div>)}</div> : noAnalytics}</article>
    </section>
    <details className="panel accessible-data"><summary>View accessible chart data</summary><div className="accessible-table-grid"><div className="responsive-table"><table><caption>Bookings by hour</caption><thead><tr><th>Hour</th><th>Bookings</th></tr></thead><tbody>{data.analytics.hourly.map((item) => <tr key={item.hour}><td>{timeLabel(item.hour)}</td><td>{item.bookings}</td></tr>)}</tbody></table></div><div className="responsive-table"><table><caption>Bookings by day</caption><thead><tr><th>Day</th><th>Bookings</th></tr></thead><tbody>{data.analytics.weekdays.map((item) => <tr key={item.day}><td>{item.day}</td><td>{item.bookings}</td></tr>)}</tbody></table></div><div className="responsive-table"><table><caption>Zone usage</caption><thead><tr><th>Zone</th><th>Bookings</th><th>Share</th></tr></thead><tbody>{data.analytics.zoneUtilisation.map((item) => <tr key={item.zone}><td>{item.zone}</td><td>{item.bookings}</td><td>{item.share}%</td></tr>)}</tbody></table></div><div className="responsive-table"><table><caption>Recent booking demand</caption><thead><tr><th>Date</th><th>Bookings</th></tr></thead><tbody>{data.analytics.trend.map((item) => <tr key={item.date}><td>{readableDate(item.date)}</td><td>{item.bookings}</td></tr>)}</tbody></table></div></div></details>
  </div>;
}

function PolicyView({ data, runAction }: { data: AppData; runAction: (body: object) => Promise<boolean> }) {
  const [form, setForm] = useState({ maxDaysAdvance: data.policy.maxDaysAdvance, maxActiveBookings: data.policy.maxActiveBookings, cancellationDeadlineHours: data.policy.cancellationDeadlineHours, allowWeekends: Boolean(data.policy.allowWeekends) });
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent) { event.preventDefault(); setPending(true); await runAction({ action: "policy.update", ...form }).finally(() => setPending(false)); }
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Organisation rules</p><h2>Booking policies</h2><p>Server-enforced limits for every employee and booking channel.</p></div><Tag tone="success"><ShieldCheck size={14} />Active policy</Tag></section><form className="policy-layout" onSubmit={submit}><section className="panel policy-form"><div className="panel-heading"><div><p className="eyebrow">Core limits</p><h3>Reservation guardrails</h3></div></div><div className="form-grid"><label>Booking window<span>How far ahead employees can reserve</span><div className="number-input"><input type="number" min="1" max="365" value={form.maxDaysAdvance} onChange={(event) => setForm({ ...form, maxDaysAdvance: Number(event.target.value) })} /><b>days</b></div></label><label>Maximum active bookings<span>Per employee at any one time</span><div className="number-input"><input type="number" min="1" max="60" value={form.maxActiveBookings} onChange={(event) => setForm({ ...form, maxActiveBookings: Number(event.target.value) })} /><b>bookings</b></div></label><label>Cancellation deadline<span>Minimum notice before start time</span><div className="number-input"><input type="number" min="0" max="72" value={form.cancellationDeadlineHours} onChange={(event) => setForm({ ...form, cancellationDeadlineHours: Number(event.target.value) })} /><b>hours</b></div></label><label>Office hours<span>Applied to every booking period</span><div className="static-input">{timeLabel(data.policy.openingHour)} – {timeLabel(data.policy.closingHour)}</div></label></div><label className="toggle-row"><span><strong>Weekend bookings</strong><small>Allow Saturday and Sunday reservations</small></span><input type="checkbox" checked={form.allowWeekends} onChange={(event) => setForm({ ...form, allowWeekends: event.target.checked })} /><i /></label><footer><p><Info size={15} />Changes are audited and take effect immediately.</p><button className="primary-button" disabled={pending}>{pending ? <><LoaderCircle className="spin" size={16} />Saving…</> : "Save policy"}</button></footer></section><aside className="panel policy-summary"><span className="summary-icon"><LockKeyhole size={20} /></span><h3>Policy coverage</h3><p>These rules are validated on the server for employee, administrator and future integration channels.</p><ul><li><Check size={14} />Race-safe hourly seat locks</li><li><Check size={14} />Employee schedule conflict checks</li><li><Check size={14} />Past date and opening-hour validation</li><li><Check size={14} />Administrator override audit trail</li><li><Check size={14} />Role-based write permissions</li></ul></aside></form></div>;
}

function AuditView({ data }: { data: AppData }) {
  const [query, setQuery] = useState("");
  const rows = data.audit.filter((item) => `${item.actingUser} ${item.affectedUser} ${item.action} ${item.entityType} ${item.reason}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="page-stack"><section className="page-intro"><div><p className="eyebrow">Security & compliance</p><h2>Audit log</h2><p>Immutable records of booking, identity, policy and workplace changes.</p></div><Tag tone="blue"><LockKeyhole size={14} />Read only</Tag></section><section className="panel data-panel"><div className="table-toolbar"><div className="table-search wide-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Actor, action, entity or reason" aria-label="Search the audit log" /></div></div><div className="audit-list">{rows.map((item) => <article key={item.id}><span className="audit-icon"><Activity size={15} /></span><div><div><strong>{item.actingUser}</strong><Tag tone="neutral">{item.action.replaceAll(".", " ")}</Tag></div><p>{item.entityType} <code>{item.entityId.slice(0, 18)}</code>{item.affectedUser ? ` · affected ${item.affectedUser}` : ""}</p>{item.reason && <small>Reason: {item.reason}</small>}</div><time>{readableDateTime(item.createdAt)}</time></article>)}</div>{!rows.length && <EmptyState icon={Activity} title="No audit records match" copy="Try a broader search." />}</section></div>;
}

export default function SeatSpaceApp() {
  const [phase, setPhase] = useState<"loading" | "login" | "ready">("loading");
  const [data, setData] = useState<AppData | null>(null);
  const [view, setView] = useState<View>("dashboard");
  const [selectedDate, setSelectedDateState] = useState(nextBookableDate());
  const [periodId, setPeriodIdState] = useState<PeriodId>("full");
  const [customHours, setCustomHoursState] = useState<[number, number]>([10, 15]);
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [bookingFor, setBookingFor] = useState("");
  const [adminBookingMode, setAdminBookingMode] = useState(false);
  const [dialog, setDialog] = useState<{ seat: Seat; editing?: Booking } | null>(null);
  const [reasonRequest, setReasonRequest] = useState<ReasonRequest | null>(null);
  const [pendingBooking, setPendingBooking] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [globalSearch, setGlobalSearch] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadController = useRef<AbortController | null>(null);

  function periodValues(id = periodId, custom = customHours) {
    return id === "custom" ? { start: custom[0], end: custom[1] } : PERIODS[id].start !== undefined ? PERIODS[id] : PERIODS.full;
  }

  async function load(date = selectedDate, period = periodValues(), quiet = false) {
    if (!quiet && phase === "ready") setPhase("loading");
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    try {
      const result = await api<AppData>(`/api/bootstrap?date=${encodeURIComponent(date)}&start=${period.start}&end=${period.end}`, { signal: controller.signal });
      if (controller.signal.aborted || loadController.current !== controller) return null;
      setData(result); setPhase("ready");
      if (result.viewer.role !== "admin" || !bookingFor || !result.people.some((person) => person.id === bookingFor)) setBookingFor(result.viewer.id);
      return result;
    } catch (error) {
      if (controller.signal.aborted || loadController.current !== controller || (error instanceof DOMException && error.name === "AbortError")) return null;
      const message = error instanceof Error ? error.message : "";
      if (message.toLowerCase().includes("authentication")) { setData(null); setPhase("login"); }
      else { showToast(message || "SeatSpace could not load.", "error"); setPhase(data ? "ready" : "login"); }
      return null;
    }
  }

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("seatspace-theme") === "dark" ? "dark" : "light";
    // The saved device preference is intentionally applied after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(savedTheme); document.documentElement.dataset.theme = savedTheme;
    load(selectedDate, PERIODS.full);
    return () => loadController.current?.abort();
    // Initial session probe only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function showToast(message: string, tone: "success" | "error" = "success") {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, tone });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }

  function setSelectedDate(date: string) {
    if (!date) return;
    setSelectedDateState(date); setSelectedSeatId(null); load(date, periodValues(), true);
  }

  function setPeriodId(id: PeriodId) {
    setPeriodIdState(id); setSelectedSeatId(null); load(selectedDate, periodValues(id), true);
  }

  function setCustomHours(hours: [number, number]) {
    setCustomHoursState(hours); if (periodId === "custom") load(selectedDate, { start: hours[0], end: hours[1] }, true);
  }

  async function logout() {
    loadController.current?.abort();
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setData(null); setPhase("login"); setView("dashboard");
  }

  async function runAction(body: object) {
    try { const result = await api<{ message: string }>("/api/actions", { method: "POST", body: JSON.stringify(body) }); showToast(result.message); await load(selectedDate, periodValues(), true); return true; }
    catch (error) { showToast(error instanceof Error ? error.message : "Action failed.", "error"); return false; }
  }

  async function confirmBooking(note: string) {
    if (!dialog || !data) return;
    setPendingBooking(true);
    const period = periodValues();
    const editing = dialog.editing;
    try {
      const result = await api<{ message: string }>("/api/bookings", { method: editing ? "PATCH" : "POST", body: JSON.stringify({ ...(editing ? { id: editing.id } : {}), seatId: dialog.seat.id, userId: editing?.userId ?? bookingFor, date: selectedDate, startHour: period.start, endHour: period.end, adminNote: note || undefined }) });
      setDialog(null); setSelectedSeatId(dialog.seat.id); setAdminBookingMode(false); showToast(result.message); await load(selectedDate, period, true); if (editing) setView("bookings");
    } catch (error) { showToast(error instanceof Error ? error.message : "Booking failed.", "error"); }
    finally { setPendingBooking(false); }
  }

  function cancelBooking(booking: Booking) {
    setReasonRequest({ title: `Cancel ${booking.seatLabel}`, description: `${readableDate(booking.bookingDate)} · ${booking.period}. The seat will be released immediately, subject to the cancellation deadline.`, label: "Reason for cancellation", placeholder: "Plans changed, booking error, or administrator action", confirmLabel: "Cancel booking", submit: async (reason) => {
      try { const result = await api<{ message: string }>("/api/bookings", { method: "DELETE", body: JSON.stringify({ id: booking.id, reason }) }); showToast(result.message); await load(selectedDate, periodValues(), true); return true; }
      catch (error) { showToast(error instanceof Error ? error.message : "Cancellation failed.", "error"); return false; }
    } });
  }

  function modifyBooking(booking: Booking) {
    const periodKey = booking.startHour === 8 && booking.endHour === 18 ? "full" : booking.startHour === 8 && booking.endHour === 13 ? "morning" : booking.startHour === 13 && booking.endHour === 18 ? "afternoon" : "custom";
    setSelectedDateState(booking.bookingDate); setPeriodIdState(periodKey); if (periodKey === "custom") setCustomHoursState([booking.startHour, booking.endHour]); setBookingFor(booking.userId); setSelectedSeatId(booking.seatId); setView("map");
    load(booking.bookingDate, { start: booking.startHour, end: booking.endHour }, true).then((result) => { const seat = result?.seats.find((candidate) => candidate.id === booking.seatId); if (seat) setDialog({ seat: { ...seat, status: "available" }, editing: booking }); });
  }

  function startAdminBooking() {
    if (!data) return; setAdminBookingMode(true); setBookingFor(data.people.find((person) => person.role === "employee")?.id ?? data.viewer.id); setView("map");
  }

  function showPersonOnMap(person: Person) {
    if (person.booking?.seatId) { setSelectedSeatId(person.booking.seatId); setView("map"); }
  }

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light"; setTheme(next); document.documentElement.dataset.theme = next; window.localStorage.setItem("seatspace-theme", next);
  }

  if (phase === "loading") return <LoadingScreen />;
  if (phase === "login" || !data) return <LoginScreen onLogin={() => load(selectedDate, periodValues())} />;

  const titles: Record<View, string> = { dashboard: "Dashboard", map: adminBookingMode ? "Book for employee" : "Floor map", bookings: "My bookings", colleagues: "Colleagues", notifications: "Notifications", "admin-overview": "Admin overview", "admin-bookings": "All bookings", "admin-seats": "Seat management", "admin-people": "People & roles", analytics: "Analytics", policies: "Booking policies", audit: "Audit log" };
  let content: ReactNode;
  if (view === "dashboard") content = <Dashboard data={data} setView={setView} selectSeat={setSelectedSeatId} />;
  else if (view === "map") content = <FloorMap data={data} selectedSeatId={selectedSeatId} setSelectedSeatId={setSelectedSeatId} openBooking={(seat, editing) => setDialog({ seat, editing })} toggleFavourite={(seat) => { void runAction({ action: "favourite.toggle", seatId: seat.id }); }} reportSeat={(seat) => setReasonRequest({ title: `Report a problem with ${seat.label}`, description: "Tell the workplace team what needs attention. This does not automatically take the seat offline.", label: "Problem description", placeholder: "For example: the monitor has no power", confirmLabel: "Submit report", minLength: 5, submit: (description) => runAction({ action: "maintenance.report", seatId: seat.id, description }) })} selectedDate={selectedDate} setSelectedDate={setSelectedDate} periodId={periodId} setPeriodId={setPeriodId} customHours={customHours} setCustomHours={setCustomHours} bookingFor={bookingFor} setBookingFor={setBookingFor} adminMode={adminBookingMode} />;
  else if (view === "bookings") content = <MyBookings data={data} setView={setView} modify={modifyBooking} cancel={cancelBooking} />;
  else if (view === "colleagues") content = <Colleagues data={data} selectedDate={selectedDate} setSelectedDate={setSelectedDate} showOnMap={showPersonOnMap} />;
  else if (view === "notifications") content = <Notifications data={data} markRead={() => runAction({ action: "notifications.read" }).catch(() => undefined)} />;
  else if (view === "admin-overview") content = <AdminOverview data={data} setView={setView} startAdminBooking={startAdminBooking} />;
  else if (view === "admin-bookings") content = <AdminBookings data={data} cancel={cancelBooking} startAdminBooking={startAdminBooking} runAction={runAction} requestReason={setReasonRequest} />;
  else if (view === "admin-seats") content = <SeatManagement data={data} runAction={runAction} requestReason={setReasonRequest} setSelectedSeatId={setSelectedSeatId} setView={setView} />;
  else if (view === "admin-people") content = <PeopleAdmin data={data} runAction={runAction} requestReason={setReasonRequest} />;
  else if (view === "analytics") content = <AnalyticsView data={data} />;
  else if (view === "policies") content = <PolicyView data={data} runAction={runAction} />;
  else content = <AuditView data={data} />;

  return <div className="app-shell"><Sidebar view={view} setView={(next) => { setView(next); if (next !== "map") setAdminBookingMode(false); }} data={data} open={mobileNav} close={() => setMobileNav(false)} logout={logout} /><div className="app-main"><Topbar title={titles[view]} data={data} onMenu={() => setMobileNav(true)} theme={theme} toggleTheme={toggleTheme} globalSearch={globalSearch} setGlobalSearch={setGlobalSearch} openNotifications={() => setView("notifications")} navigateToPerson={(person) => { if (person.booking?.seatId) showPersonOnMap(person); else { setView("colleagues"); showToast(`${person.name} has no visible booking for this period.`, "error"); } }} /><main className="page-content">{content}</main></div>
    {dialog && <BookingDialog data={data} seat={dialog.seat} bookingFor={bookingFor} date={selectedDate} periodId={periodId} customHours={customHours} editing={dialog.editing} close={() => setDialog(null)} confirm={confirmBooking} pending={pendingBooking} />}
    {reasonRequest && <ReasonDialog request={reasonRequest} close={() => setReasonRequest(null)} />}
    {toast && <div className={`toast toast-${toast.tone}`} role="status">{toast.tone === "success" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss"><X size={15} /></button></div>}
  </div>;
}
