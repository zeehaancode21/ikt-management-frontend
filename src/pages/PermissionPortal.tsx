import { RangeFilter, Segmented as StatusTabs, StaffUsageList, UsageMeter, ViewToggle, useViewPrefs, Records, RecordsSwitch, useRecordsView, type Layout, type Period } from "@/components/PortalUsage";
import { ExcelActions } from "@/components/ExcelActions";
import { Eye } from "lucide-react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { UsageAnalyticsChart } from "@/components/UsageAnalyticsChart";
import { useEffect, useState, useRef, FormEvent, useCallback, useId } from "react";
import { format } from "date-fns";
import { useNotifications } from "@/context/NotificationsContext";
import {
  Clock3,
  AlertCircle,
  RefreshCw,
  CalendarClock,
  CalendarCheck2,
  Timer,
  Users,
  UsersRound,
  ClipboardPenLine,
  CalendarX2,
  CalendarSearch,
  CalendarRange,
  Send,
  History,
  RotateCcw,
  User,
  Stethoscope,
  Briefcase,
  AlertTriangle,
  MoreHorizontal,
} from "lucide-react";
import api, { getErrorMessage } from "../lib/api";
import { useAuth } from "@/context/AuthContext";

import { ClockTimePicker } from "@/components/ClockTimePicker";
import { PageHeader } from "@/components/PageHeader";
import { Spinner, FullSpinner } from "@/components/Spinner";
import { StatusBadge } from "@/components/StatusBadge";
import { RejectReasonModal } from "@/components/RejectReasonModal";
import { TimingTag, TimingColumn, RequestStamp, formatStamp, getPermissionTiming, useNow } from "@/components/RequestTiming";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { toast } from "@/hooks/use-toast";
import "@/lib/portalFx"; // shared hover / entrance animations for Leave + Permission portals
import { ApplyBanner, ApplyStep, ChoiceGrid, CharMeter, LiveChip, type Choice } from "@/components/ApplyFormKit";

/* =========================================================
   TYPES
========================================================= */

interface Permission {
  id: string | number;
  employeeName?: string;
  permissionType: string;
  date: string;
  startTime: string;
  endTime: string;
  hours?: number | null;
  reason: string;
  status?: string;
  createdDate?: string;
  changeRequestedDate?: string | null;
  // Populated only while status === "REAPPROVAL_PENDING" — the employee's
  // proposed changes to an already-approved permission request. The fields
  // above still hold the original, currently-approved values until an
  // owner accepts the change.
  pendingDate?: string | null;
  pendingStartTime?: string | null;
  pendingEndTime?: string | null;
  pendingHours?: number | null;
  pendingPermissionType?: string | null;
  pendingReason?: string | null;
  rejectionReason?: string | null;
  changeRejectionReason?: string | null;
}

interface Quota {
  maxHoursPerDay: number;
  maxHoursPerMonth: number;
  maxRequestsPerMonth: number;
  // Hours requested this month (PENDING + APPROVED + REAPPROVAL_PENDING).
  // Informational only — does NOT drive the Half-Day/Full-Day Permission
  // classification, which is based on approvedHoursThisMonth instead.
  hoursUsedThisMonth: number;
  hoursRemainingThisMonth: number;
  requestsUsedThisMonth: number;
  requestsRemainingThisMonth: number;
  // Cumulative APPROVED permission hours this month — the exact figure the
  // 2h "Half-Day Permission" / 9h "Full-Day Permission" thresholds are
  // measured against. Only approved requests count.
  approvedHoursThisMonth: number;
  // Approved hours logged past maxHoursPerMonth this month (0 if under the
  // free allowance), and the leave (in days) that's been/will be
  // auto-opened on the Leave portal for it — 0.5 once surplusHoursThisMonth
  // > 0, 1.0 once approved monthly hours reach fullDayThresholdHours.
  surplusHoursThisMonth: number;
  surplusLeaveDays: number;
  fullDayThresholdHours: number;
}

// One row of the owner's "All Employees" overview — every employee's
// permission-hours usage/remaining for the current month, in one page.
interface EmployeeQuotaSummary {
  employeeName: string;
  quota: Quota;
}

/* ─── Constants ─────────────────────────────────────────── */

// ── FRONTEND QUOTA OVERRIDE ───────────────────────────────────────────
// Forces the monthly free-permission allowance to 2 hours on the client,
// regardless of what the backend returns. This keeps the UI consistent
// with the 2h business rule even before the backend config is updated.
// Remove this block (and the normalizeQuota calls below) once the backend
// itself returns maxHoursPerMonth: 2.
const HARDCODED_MAX_HOURS_PER_MONTH = 2;

const normalizeQuota = (q: Quota | null | undefined): Quota => {
  if (!q) return DEFAULT_QUOTA;
  const max = HARDCODED_MAX_HOURS_PER_MONTH;
  const used = Math.max(0, Math.min(q.hoursUsedThisMonth ?? 0, max));
  const approved = Math.max(0, Math.min(q.approvedHoursThisMonth ?? 0, max));
  return {
    ...q,
    maxHoursPerMonth: max,
    hoursUsedThisMonth: used,
    hoursRemainingThisMonth: Math.max(max - used, 0),
    approvedHoursThisMonth: approved,
  };
};

const DEFAULT_QUOTA: Quota = {
  maxHoursPerDay: 2,
  maxHoursPerMonth: 2,
  maxRequestsPerMonth: 12,
  hoursUsedThisMonth: 0,
  hoursRemainingThisMonth: 2,
  requestsUsedThisMonth: 0,
  requestsRemainingThisMonth: 12,
  approvedHoursThisMonth: 0,
  surplusHoursThisMonth: 0,
  surplusLeaveDays: 0,
  fullDayThresholdHours: 9,
};

const PERMISSION_TYPE_LABELS: Record<string, string> = {
  PERSONAL: "Personal",
  MEDICAL: "Medical",
  OFFICIAL: "Official",
  EMERGENCY: "Emergency",
  OTHER: "Other",
};

// One colour per type. Blue / indigo / sky are avoided on purpose: the theme colour
// picker (themeBrand.ts) repaints those, which made several types look the same.
const PERMISSION_TYPE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  PERSONAL: { bg: "bg-violet-50 dark:bg-violet-950/40", text: "text-violet-700 dark:text-violet-300", border: "border-violet-200 dark:border-violet-800" },
  MEDICAL: { bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-300", border: "border-emerald-200 dark:border-emerald-800" },
  OFFICIAL: { bg: "bg-cyan-50 dark:bg-cyan-950/40", text: "text-cyan-700 dark:text-cyan-300", border: "border-cyan-200 dark:border-cyan-800" },
  EMERGENCY: { bg: "bg-red-50 dark:bg-red-950/40", text: "text-red-700 dark:text-red-300", border: "border-red-200 dark:border-red-800" },
  OTHER: { bg: "bg-slate-100 dark:bg-slate-800/60", text: "text-slate-600 dark:text-slate-300", border: "border-slate-200 dark:border-slate-700" },
};

const getPermissionTypeColors = (type: string) =>
  PERMISSION_TYPE_COLORS[type] ?? { bg: "bg-muted", text: "text-foreground", border: "border-border" };

/* ─── Helpers ───────────────────────────────────────────── */

const fmtDate = (d?: string | null) => {
  if (!d) return "—";
  try {
    return format(new Date(d), "MMM d, yyyy");
  } catch {
    return d;
  }
};

// Backend times come back as "HH:mm:ss" — render as "h:mm a".
const fmtTime = (t?: string | null) => {
  if (!t) return "";
  try {
    const [h, m] = t.split(":").map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return format(d, "h:mm a");
  } catch {
    return t;
  }
};

const formatHours = (n?: number | null) => {
  const rounded = Math.round((n || 0) * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
};

// Computes duration in hours (rounded to nearest 0.25h) between two
// "HH:mm" strings, purely for live preview in the form — the backend is
// the source of truth and recomputes this itself.
const previewHours = (start: string, end: string): number | null => {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const minutes = eh * 60 + em - (sh * 60 + sm);
  if (minutes <= 0) return null;
  return Math.round((minutes / 60) * 4) / 4;
};

// Option cards for the "Permission type" step of the Apply form.
const PERMISSION_CHOICES: Choice[] = [
  { value: "PERSONAL", label: "Personal", icon: User, tone: "#8b5cf6" },
  { value: "MEDICAL", label: "Medical", icon: Stethoscope, tone: "#10b981" },
  { value: "OFFICIAL", label: "Official", icon: Briefcase, tone: "#06b6d4" },
  { value: "EMERGENCY", label: "Emergency", icon: AlertTriangle, tone: "#ef4444" },
  { value: "OTHER", label: "Other", icon: MoreHorizontal, tone: "#64748b" },
];

// The apply form's day timeline shows 6 AM → 10 PM.
const TL_START = 6 * 60;
const TL_END = 22 * 60;
const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

// A permission request can only be changed ("reapproval") while it is
// APPROVED and its date hasn't arrived yet — mirrors the Leave Portal rule.
const canRequestChange = (p: Permission) => {
  if (p.status?.toUpperCase() !== "APPROVED") return false;
  if (!p.date) return false;
  const d = new Date(p.date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return d.getTime() > today.getTime();
};

/* Shared focus-visible ring for custom (non-shadcn) interactive elements,
   so keyboard users always get a clear indicator across the portal. */
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/* =========================================================
   SHARED: TAB BUTTON, EMPTY STATE, ERROR STATE
   Consolidated so the Pending / All Employees / Employee
   History tabs (and the history filter tabs) share identical
   markup, spacing, and ARIA semantics instead of three
   hand-rolled copies.
========================================================= */

const TabButton = ({
  active,
  onClick,
  icon: Icon,
  label,
  count,
  controls,
  fullWidthOnMobile = true,
}: {
  active: boolean;
  onClick: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  count?: number;
  controls?: string;
  fullWidthOnMobile?: boolean;
}) => (
  <button
    type="button"
    role="tab"
    aria-selected={active}
    aria-controls={controls}
    tabIndex={active ? 0 : -1}
    onClick={onClick}
    className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${FOCUS_RING} ${
      fullWidthOnMobile ? "flex-1 sm:flex-none" : ""
    } min-w-[76px] ${active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
  >
    {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
    <span>{label}</span>
    {typeof count === "number" && count > 0 && (
      <span
        className={`ml-0.5 min-w-[1.1rem] rounded-full px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none ${
          active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        }`}
      >
        {count}
      </span>
    )}
  </button>
);

const EmptyState = ({
  icon: Icon = CalendarSearch,
  message,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  message: string;
}) => (
  <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
    <Icon className="pfx-float h-8 w-8 opacity-30" aria-hidden="true" />
    <p className="text-sm">{message}</p>
  </div>
);

const ErrorState = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
    <div className="flex items-center gap-2">
      <AlertCircle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
    <button
      type="button"
      onClick={onRetry}
      className={`mt-2 flex items-center gap-1 rounded text-xs text-destructive hover:underline ${FOCUS_RING}`}
    >
      <RefreshCw className="h-3 w-3" aria-hidden="true" />
      Try again
    </button>
  </div>
);

/* =========================================================
   QUOTA SUMMARY
========================================================= */

const QuotaSummary = ({
  quota,
  label,
  hideLimits = false,
}: {
  quota: Quota;
  label?: string;
  /** Employee view: hide remaining-hours and the "/ 2h" and "/ 12 requests" limit figures. */
  hideLimits?: boolean;
}) => {
  const hasSurplus = quota.surplusHoursThisMonth > 0;
  const surplusNote = hasSurplus
    ? `${formatHours(quota.approvedHoursThisMonth)}h of approved permission this month is recorded as ${
        quota.surplusLeaveDays >= 1 ? "1 day" : "half a day"
      } of leave (see Leave Portal).${
        quota.surplusLeaveDays < 1
          ? ` It becomes a full day at ${formatHours(quota.fullDayThresholdHours)}h.`
          : ""
      }`
    : `Max ${formatHours(quota.maxHoursPerDay)}h/day`;

  return (
    <UsageMeter
      title={label || "Permission this month"}
      value={
        hideLimits
          ? `${formatHours(quota.hoursUsedThisMonth)} h`
          : `${formatHours(quota.hoursUsedThisMonth)} / ${formatHours(quota.maxHoursPerMonth)} h`
      }
      used={quota.hoursUsedThisMonth}
      limit={hideLimits ? undefined : quota.maxHoursPerMonth}
      tone={hasSurplus ? "warn" : "ok"}
      status={`${quota.requestsUsedThisMonth}${hideLimits ? "" : ` / ${quota.maxRequestsPerMonth}`} request${
        quota.requestsUsedThisMonth !== 1 ? "s" : ""
      }`}
      note={surplusNote}
    />
  );
};

/* =========================================================
   ALL-EMPLOYEES SUMMARY TABLE
   Shows every employee's permission hours used/remaining for the
   current month on a single page, so an owner doesn't have to select
   employees one at a time just to see where everyone stands.
========================================================= */

const STAFF_CSS = `
  @keyframes stf-in { from { opacity: 0; transform: translateY(16px) scale(.97); } to { opacity: 1; transform: none; } }
  @keyframes stf-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @keyframes stf-pop { 0% { transform: scale(.6) rotate(-12deg); } 60% { transform: scale(1.18) rotate(4deg); } 100% { transform: scale(1.08) rotate(0); } }
  @keyframes stf-peek { from { opacity: 0; transform: translateY(6px) scale(.96); } to { opacity: 1; transform: none; } }

  .stf-list { display: flex; flex-direction: column; gap: .5rem; perspective: 900px; }
  .stf-row {
    position: relative; display: grid; align-items: center; gap: .75rem 1rem; cursor: pointer;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1.2fr) auto auto;
    padding: .8rem 1rem; border-radius: .85rem; overflow: hidden;
    border: 1px solid hsl(var(--border)); background: hsl(var(--card));
    animation: stf-in .5s cubic-bezier(.2,.9,.25,1) backwards; animation-delay: calc(var(--i, 0) * 45ms);
    transition: transform .28s cubic-bezier(.3,1.4,.5,1), box-shadow .28s ease, border-color .28s ease, background-color .28s ease, opacity .28s ease, filter .28s ease;
    will-change: transform;
  }
  .stf-row::before {
    content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--stf-c, hsl(var(--primary)));
    transform: scaleY(.3); opacity: .6; transition: transform .3s cubic-bezier(.3,1.4,.5,1), opacity .3s;
  }
  .stf-row::after {
    content: ""; position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .3s ease;
    background: radial-gradient(260px circle at var(--mx, 50%) var(--my, 50%), color-mix(in srgb, var(--stf-c, #6366f1) 16%, transparent), transparent 70%);
  }
  .stf-row > * { position: relative; z-index: 1; }

  .stf-row:hover, .stf-row:focus-visible, .stf-row[data-open="true"] {
    transform: translateY(-4px) scale(1.018); z-index: 5; outline: none;
    border-color: var(--stf-c, hsl(var(--primary)));
    box-shadow: 0 18px 34px -16px color-mix(in srgb, var(--stf-c, #6366f1) 55%, transparent), 0 4px 10px -4px rgba(0,0,0,.12);
  }
  .stf-row:hover::before, .stf-row:focus-visible::before, .stf-row[data-open="true"]::before { transform: scaleY(1); opacity: 1; }
  .stf-row:hover::after, .stf-row:focus-visible::after { opacity: 1; }
  .stf-list:hover .stf-row:not(:hover):not([data-open="true"]) { opacity: .55; filter: saturate(.7); transform: scale(.992); }
  .stf-list:focus-within .stf-row:not(:focus-visible):not([data-open="true"]) { opacity: .75; }

  .stf-avatar { transition: transform .3s cubic-bezier(.3,1.4,.5,1), box-shadow .3s ease; }
  .stf-row:hover .stf-avatar, .stf-row:focus-visible .stf-avatar { animation: stf-pop .45s ease forwards; box-shadow: 0 0 0 4px color-mix(in srgb, var(--stf-c, #6366f1) 22%, transparent); }

  .stf-track { overflow: hidden; border-radius: 9999px; background: hsl(var(--muted)); transition: height .25s ease; height: 8px; }
  .stf-row:hover .stf-track { height: 11px; }
  .stf-fill { height: 100%; border-radius: inherit; transform-origin: left; animation: stf-fill 900ms cubic-bezier(.22,1,.36,1) backwards; animation-delay: calc(var(--i, 0) * 45ms + 250ms); transition: filter .3s; }
  .stf-row:hover .stf-fill { filter: brightness(1.12) saturate(1.2); }

  .stf-view { opacity: .75; transform: translateX(-4px); transition: opacity .25s ease, transform .25s ease, background-color .2s ease; }
  .stf-row:hover .stf-view, .stf-row:focus-visible .stf-view { opacity: 1; transform: none; }

  .stf-more { grid-column: 1 / -1; display: grid; grid-template-rows: 0fr; transition: grid-template-rows .35s cubic-bezier(.2,.9,.25,1), margin .35s ease; margin-top: -.75rem; }
  .stf-row:hover .stf-more, .stf-row:focus-visible .stf-more, .stf-row[data-open="true"] .stf-more { grid-template-rows: 1fr; margin-top: 0; }
  .stf-more > div { overflow: hidden; min-height: 0; }
  .stf-row:hover .stf-chip, .stf-row:focus-visible .stf-chip, .stf-row[data-open="true"] .stf-chip { animation: stf-peek .4s cubic-bezier(.2,.9,.25,1) backwards; animation-delay: calc(var(--k, 0) * 60ms + 80ms); }

  /* tile layout: the same records as cards, details always open */
  .stf-list.stf-tiles { display: grid; gap: .75rem; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); align-items: start; }
  .stf-tiles .stf-row { grid-template-columns: minmax(0, 1fr) auto auto; }
  .stf-tiles .stf-row .stf-bar { grid-column: 1 / -1; grid-row: 2; }
  .stf-tiles .stf-more { grid-template-rows: 1fr; margin-top: 0; }
  .stf-tiles .stf-chip + .stf-chip { margin-top: 0; }
  .stf-tiles .stf-more > div > div { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stf-list.stf-tiles:hover .stf-row:not(:hover) { opacity: 1; filter: none; transform: none; }
  @media (max-width: 720px) {
    .stf-row { grid-template-columns: minmax(0, 1fr) auto; }
    .stf-row .stf-bar { grid-column: 1 / -1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .stf-row, .stf-fill, .stf-avatar, .stf-chip { animation: none !important; transition: none !important; }
    .stf-row:hover { transform: none; }
  }
`;

const DetailStaffTable = ({
  summaries,
  onView,
  layout,
}: {
  layout: Layout;
  summaries: EmployeeQuotaSummary[];
  onView: (employeeName: string) => void;
}) => {
  // Tapping a record keeps its details open (touch devices have no hover).
  const [openName, setOpenName] = useState<string | null>(null);

  const spot = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <div>
      <style>{STAFF_CSS}</style>

      <div className={layout === "tile" ? "hidden" : "mb-2 hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_auto_auto] gap-4 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid"}>
        <span>Employee</span>
        <span>Hours used</span>
        <span className="w-[104px]">Status</span>
        <span className="w-[76px] text-right">Action</span>
      </div>

      <ul className={layout === "tile" ? "stf-list stf-tiles" : "stf-list"} role="list" aria-label="Permission hours used and remaining for every employee this month">
        {summaries.map(({ employeeName, quota }, i) => {
          const hasSurplus = quota.surplusLeaveDays > 0;
          const isTight = quota.hoursRemainingThisMonth <= 0 || quota.requestsRemainingThisMonth <= 0;
          const pct = Math.min((quota.hoursUsedThisMonth / (quota.maxHoursPerMonth || 1)) * 100, 100);
          const color = hasSurplus ? "#ef4444" : isTight ? "#f59e0b" : "#22c55e";
          const tone = hasSurplus
            ? "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400"
            : isTight
            ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400"
            : "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400";
          const open = openName === employeeName;
          return (
            <li
              key={employeeName}
              className="stf-row"
              data-open={open}
              tabIndex={0}
              aria-expanded={open}
              style={{ ["--i" as string]: i, ["--stf-c" as string]: color } as CSSProperties}
              onPointerMove={spot}
              onClick={() => setOpenName(open ? null : employeeName)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setOpenName(open ? null : employeeName);
                }
              }}
            >
              {/* employee */}
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="stf-avatar flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow"
                  style={{ background: `linear-gradient(135deg, ${color}, ${color}aa)` }}
                  aria-hidden="true"
                >
                  {employeeName[0]?.toUpperCase() ?? "?"}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{employeeName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatHours(quota.hoursRemainingThisMonth)}h left · {quota.requestsUsedThisMonth}/{quota.maxRequestsPerMonth} requests
                  </p>
                </div>
              </div>

              {/* usage bar */}
              <div className="stf-bar min-w-0">
                <div className="mb-1 flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-foreground">{formatHours(quota.hoursUsedThisMonth)} / {formatHours(quota.maxHoursPerMonth)}h</span>
                  <span className="tabular-nums text-muted-foreground">{Math.round(pct)}%</span>
                </div>
                <div className="stf-track" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${employeeName} permission hours used`}>
                  <div className="stf-fill" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${color}, ${color}bb)` }} />
                </div>
              </div>

              {/* status */}
              <span className={`inline-flex w-[104px] items-center justify-center rounded-full px-2 py-1 text-xs font-semibold ${tone}`}>
                {hasSurplus ? (quota.surplusLeaveDays >= 1 ? "⚠ Full-day" : "⚠ Half-day") : isTight ? "Limit reached" : "✓ On track"}
              </span>

              {/* action */}
              <div className="flex w-[76px] justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  className="stf-view btn-hover-scale h-8 text-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    onView(employeeName);
                  }}
                >
                  <Eye className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  View
                </Button>
              </div>

              {/* details drawer — slides open on hover / focus / tap */}
              <div className="stf-more">
                <div>
                  <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-3 sm:grid-cols-4">
                    {[
                      { k: "Hours used", v: `${formatHours(quota.hoursUsedThisMonth)} / ${formatHours(quota.maxHoursPerMonth)}h`, c: "text-foreground" },
                      { k: "Hours left", v: `${formatHours(quota.hoursRemainingThisMonth)}h`, c: quota.hoursRemainingThisMonth <= 0 ? "text-amber-600" : "text-green-600" },
                      { k: "Requests", v: `${quota.requestsUsedThisMonth} / ${quota.maxRequestsPerMonth}`, c: quota.requestsRemainingThisMonth <= 0 ? "text-amber-600" : "text-foreground" },
                      {
                        k: "Leave from surplus",
                        v: hasSurplus ? `${quota.surplusLeaveDays >= 1 ? "1 day" : "½ day"} (${formatHours(quota.surplusHoursThisMonth)}h)` : "None",
                        c: hasSurplus ? "text-red-600" : "text-muted-foreground",
                      },
                    ].map((d, k) => (
                      <div key={d.k} className="stf-chip rounded-lg bg-muted/60 px-3 py-2" style={{ ["--k" as string]: k } as CSSProperties}>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{d.k}</p>
                        <p className={`text-base font-extrabold tabular-nums leading-tight ${d.c}`}>{d.v}</p>
                      </div>
                    ))}
                  </div>
                  <p className="pb-1 pt-2 text-xs text-muted-foreground">Click <span className="font-semibold">View</span> to open {employeeName}'s full permission history.</p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const EmployeeSummaryTable = ({
  summaries,
  onView,
}: {
  summaries: EmployeeQuotaSummary[];
  onView: (employeeName: string) => void;
}) => (
  <StaffUsageList
    caption="Permission hours this month. Select a person to see their history."
    onView={onView}
    rows={summaries.map(({ employeeName, quota }) => {
      const surplus = quota.surplusLeaveDays > 0;
      const tight = quota.hoursRemainingThisMonth <= 0 || quota.requestsRemainingThisMonth <= 0;
      return {
        name: employeeName,
        used: quota.hoursUsedThisMonth,
        limit: quota.maxHoursPerMonth,
        value: `${formatHours(quota.hoursUsedThisMonth)} / ${formatHours(quota.maxHoursPerMonth)} h`,
        tone: surplus ? "over" : tight ? "warn" : "ok",
        status: surplus
          ? `${quota.surplusLeaveDays >= 1 ? "Full-day" : "Half-day"} leave added`
          : tight ? "Limit reached" : `${formatHours(quota.hoursRemainingThisMonth)} h left`,
      };
    })}
  />
);

/* =========================================================
   PERMISSION CARD
   Also renders the owner's approve/reject controls directly
   (previously these lived in a separate block outside the
   card with a `-mt-1` hack to pull them up against it — now
   they're a natural part of the card's own layout/spacing).
========================================================= */

const PermissionCard = ({
  p,
  showEmployee,
  onRequestChange,
  onCancelReapproval,
  cancelingId,
  onApprove,
  onReject,
  actingId,
  showTiming = false,
}: {
  p: Permission;
  showEmployee?: boolean;
  // Owner views only: show the "Time passed" tag / upcoming countdown column.
  showTiming?: boolean;
  onRequestChange?: (p: Permission) => void;
  onCancelReapproval?: (p: Permission) => void;
  cancelingId?: string | number | null;
  onApprove?: (p: Permission) => void;
  onReject?: (p: Permission) => void;
  actingId?: string | number | null;
}) => {
  const colors = getPermissionTypeColors(p.permissionType);
  const isReapproval = p.status?.toUpperCase() === "REAPPROVAL_PENDING";
  const isBusy = actingId === p.id;
  const isCanceling = cancelingId === p.id;
  const now = useNow(showTiming);
  const timing = showTiming ? getPermissionTiming(p, now) : null;
  const awaitingDecision = ["PENDING", "REAPPROVAL_PENDING"].includes((p.status || "").toUpperCase());

  return (
    <div className="leave-card pfx-card rounded-xl border border-border/60 bg-card p-4 shadow-sm" data-status={(p.status || "").toLowerCase()}>
      <span className="pfx-shine" aria-hidden="true" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
      <div className="min-w-0 flex-1">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {showEmployee && (
            <div
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400"
              aria-hidden="true"
            >
              {(p.employeeName || "?")[0]?.toUpperCase()}
            </div>
          )}
          {showEmployee && <span className="text-sm font-semibold text-foreground">{p.employeeName || "—"}</span>}
          <span className={`inline-flex flex-shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${colors.bg} ${colors.text} ${colors.border}`}>
            {PERMISSION_TYPE_LABELS[p.permissionType] ?? p.permissionType}
          </span>
          <TimingTag timing={timing} kind="permission" highlight={awaitingDecision} />
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <span className="pfx-badge-pop inline-flex items-center gap-1 rounded-lg bg-muted px-2.5 py-1 text-sm font-bold text-foreground">
            <Clock3 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            {formatHours(p.hours)}h
          </span>
          <StatusBadge status={p.status} />
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
          <CalendarClock className="pfx-icon h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className={isReapproval ? "text-muted-foreground line-through opacity-70" : ""}>{fmtDate(p.date)}</span>
          <span className="text-xs font-normal text-muted-foreground">
            {fmtTime(p.startTime)} – {fmtTime(p.endTime)}
          </span>
        </div>
                {p.reason && !isReapproval && (
          <p className="pl-5 text-xs leading-relaxed text-muted-foreground line-clamp-2" title={p.reason}>
            {p.reason}
          </p>
        )}
        <div className="pl-5">
          <RequestStamp value={p.createdDate} />
        </div>
        {p.status?.toUpperCase() === "REJECTED" && p.rejectionReason && (
          <p className="pl-5 text-xs leading-relaxed text-red-600 dark:text-red-400">
            <span className="font-semibold">Rejection reason:</span> {p.rejectionReason}
          </p>
        )}
        {p.status?.toUpperCase() === "APPROVED" && p.changeRejectionReason && (
          <p className="pl-5 text-xs leading-relaxed text-red-600 dark:text-red-400">
            <span className="font-semibold">Change request rejected:</span> {p.changeRejectionReason}
          </p>
        )}
      </div>

      {isReapproval && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="mb-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
            {showEmployee ? "Requested change" : "Reapproval requested — awaiting owner's decision"}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
            <span className="opacity-60 line-through">
              {fmtDate(p.date)} · {fmtTime(p.startTime)}–{fmtTime(p.endTime)}
            </span>
            <span aria-hidden="true">→</span>
            <span className="font-semibold">
              {fmtDate(p.pendingDate)} · {fmtTime(p.pendingStartTime)}–{fmtTime(p.pendingEndTime)} ({formatHours(p.pendingHours)}h)
            </span>
          </div>
          {p.pendingReason && p.pendingReason !== p.reason && (
            <p className="mt-1 text-xs text-amber-700 line-clamp-2 dark:text-amber-400">
              {showEmployee ? p.pendingReason : `New reason: ${p.pendingReason}`}
            </p>
          )}
          <div className="mt-1">
            <RequestStamp label="Change requested on" value={p.changeRequestedDate} />
          </div>
          {onCancelReapproval && (
            <Button size="sm" variant="outline" onClick={() => onCancelReapproval(p)} disabled={isCanceling} className="btn-hover-scale mt-2 h-7 text-xs">
              {isCanceling ? <Spinner className="mr-1 h-3 w-3" /> : null}
              Cancel request
            </Button>
          )}
        </div>
      )}

      {!isReapproval && onRequestChange && canRequestChange(p) && (
        <div className="mt-3">
          <Button size="sm" variant="outline" onClick={() => onRequestChange(p)} className="btn-hover-scale h-7 text-xs">
            Request change
          </Button>
        </div>
      )}

      {(onApprove || onReject) && (p.status?.toUpperCase() === "PENDING" || isReapproval) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {onApprove && (
            <Button size="sm" onClick={() => onApprove(p)} disabled={isBusy} className="btn-hover-scale h-7 flex-1 text-xs sm:flex-none">
              {isBusy ? <Spinner className="mr-1 h-3 w-3" /> : null}
              {isReapproval ? "Approve change" : "Approve"}
            </Button>
          )}
          {onReject && (
            <Button size="sm" variant="destructive" onClick={() => onReject(p)} disabled={isBusy} className="btn-hover-scale h-7 flex-1 text-xs sm:flex-none">
              {isBusy ? <Spinner className="mr-1 h-3 w-3" /> : null}
              {isReapproval ? "Reject change" : "Reject"}
            </Button>
          )}
        </div>
      )}
      </div>
      <TimingColumn timing={timing} kind="permission" now={now} />
      </div>
    </div>
  );
};

/* =========================================================
   Shared inline styles (focus rings, reduced-motion, hover
   scale). Kept intentionally minimal here — this portal reuses
   most classes shadcn/Tailwind already ship, but a couple of
   small custom utility classes make hover/press feedback and
   the scrollbar consistent with the rest of the app.

   `.date-input-mobile-safe` is scoped to the employee-facing
   `type="date"` fields only (Apply form + "Request change"
   modal) and only kicks in below the `sm` breakpoint. It pins
   both width AND height so the native date input can't render
   its own oversized control frame — a known iOS Safari quirk
   where `type="date"` ignores CSS width alone and blows up in
   height when unconstrained, which is what pushed the field way
   taller than every other input on the form. Everything else
   (desktop/tablet sizing, the Owner view's month pickers, etc.)
   is untouched.
========================================================= */

const portalStyles = `
  .btn-hover-scale { transition: transform 0.15s cubic-bezier(0.4,0,0.2,1); }
  .btn-hover-scale:hover { transform: scale(1.03); }
  .btn-hover-scale:active { transform: scale(0.97); }
  .leave-card { transition: box-shadow 0.2s ease, border-color 0.2s ease; }
  .leave-card:hover { box-shadow: 0 6px 16px -6px rgba(0,0,0,.10); }
  .custom-scrollbar::-webkit-scrollbar { height: 6px; width: 6px; }
  .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
  .custom-scrollbar::-webkit-scrollbar-thumb { background: hsl(var(--border)); border-radius: 3px; }
  .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: hsl(var(--muted-foreground) / 0.4); }
  @media (prefers-reduced-motion: reduce) {
    .btn-hover-scale, .leave-card { transition: none !important; }
  }
  @media (max-width: 639px) {
    .date-input-mobile-safe {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
      height: 2.75rem !important;
      min-height: 2.75rem !important;
      max-height: 2.75rem !important;
      line-height: 2.75rem !important;
      overflow: hidden !important;
      -webkit-appearance: none !important;
      -moz-appearance: none !important;
      appearance: none !important;
    }
    .date-input-mobile-safe::-webkit-date-and-time-value {
      height: 2.75rem !important;
      line-height: 2.75rem !important;
      text-align: left;
    }
    .date-input-mobile-safe::-webkit-calendar-picker-indicator {
      margin-left: 0.25rem;
    }
  }
`;

if (typeof document !== "undefined") {
  const styleId = "permission-portal-styles";
  const existing = document.getElementById(styleId);
  if (existing) {
    existing.textContent = portalStyles;
  } else {
    const s = document.createElement("style");
    s.id = styleId;
    s.textContent = portalStyles;
    document.head.appendChild(s);
  }
}

// Excel sheet of whatever the filter is currently showing.
const words = (value?: string | null) =>
  value ? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ") : "";

const permissionSheet = (records: Permission[]) => ({
  sheetName: "Permission",
  columns: [
    { header: "Employee", width: 22 },
    { header: "Date", width: 14, type: "date" as const },
    { header: "From", width: 9 },
    { header: "To", width: 9 },
    { header: "Permission type", width: 18 },
    { header: "Hours", width: 8, type: "number" as const },
    { header: "Status", width: 20 },
    { header: "Reason", width: 50 },
    { header: "Owner's note", width: 40 },
    { header: "Applied on", width: 24 },
    { header: "Change requested on", width: 24 },
  ],
  rows: [...records]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => [
      p.employeeName,
      p.date,
      p.startTime?.slice(0, 5),
      p.endTime?.slice(0, 5),
      PERMISSION_TYPE_LABELS[p.permissionType] ?? words(p.permissionType),
      p.hours ?? 0,
      words(p.status?.toUpperCase()),
      p.reason,
      p.rejectionReason || p.changeRejectionReason,
      formatStamp(p.createdDate),
      formatStamp(p.changeRequestedDate),
    ]),
});

// One line of the compact list view.
const permissionRow = (p: Permission) => ({
  date: format(new Date(`${p.date.slice(0, 10)}T00:00:00`), "dd MMM yyyy"),
  type: [
    PERMISSION_TYPE_LABELS[p.permissionType ?? ""] ?? "Permission",
    p.startTime && p.endTime ? `${p.startTime.slice(0, 5)}–${p.endTime.slice(0, 5)}` : "",
  ].filter(Boolean).join(" · "),
  amount: `${formatHours(p.hours ?? 0)} h`,
  status: p.status?.toUpperCase() ?? "",
  reason: p.reason,
  applied: formatStamp(p.createdDate),
});

/* =========================================================
   EMPLOYEE VIEW
========================================================= */

const EmployeeView = () => {
  const { name } = useAuth();
  const historyPanelId = useId();

  // Toggle between "Apply" (form) and "History" (view) modes
  const [employeeMode, setEmployeeMode] = useState<"apply" | "history">("apply");

  const [permissionType, setPermissionType] = useState("PERSONAL");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [historyTab, setHistoryTab] = useState<"pending" | "all" | "approved" | "rejected">("pending");
  // "All" / "Filter" toggle for the employee's own permission history.
  // "filter" (the default) keeps the existing month picker + status tabs.
  // "all" drops every filter and groups the complete history into
  // Pending/Reapproval/Approved/Rejected sections instead.
  const [historyViewMode, setHistoryViewMode] = useState<"filter" | "all">("filter");
  // "yyyy-MM", defaults to the current month
  const [historyMonth, setHistoryMonth] = useState<string>(() => format(new Date(), "yyyy-MM"));
  const view = useViewPrefs("permission");
  const [recordsMode, setRecordsMode] = useRecordsView("permission");
  const [historyPeriod, setHistoryPeriod] = useState<Period>("month");
  const [historyYear, setHistoryYear] = useState<string>(() => format(new Date(), "yyyy"));

  const [quota, setQuota] = useState<Quota>(DEFAULT_QUOTA);

  // ── Reapproval (change-request) modal state ──────────────────────────
  const [reapprovalTarget, setReapprovalTarget] = useState<Permission | null>(null);
  const [rePermissionType, setRePermissionType] = useState("PERSONAL");
  const [reDate, setReDate] = useState("");
  const [reStartTime, setReStartTime] = useState("");
  const [reEndTime, setReEndTime] = useState("");
  const [reReason, setReReason] = useState("");
  const [reSubmitting, setReSubmitting] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | number | null>(null);

  const initialLoadDoneRef = useRef(false);
  const loadingLockRef = useRef(false);
  const modalCloseButtonRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    if (!name) return;
    if (loadingLockRef.current) return;
    loadingLockRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<Permission[]>("/permissions/employee", {
        params: { employeeName: name },
      });
      setPermissions(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      loadingLockRef.current = false;
    }
  }, [name]);

  useEffect(() => {
    if (!initialLoadDoneRef.current) {
      initialLoadDoneRef.current = true;
      load();
    }
  }, [load]);

  const fetchQuota = useCallback(async () => {
    if (!name) return;
    try {
      const { data } = await api.get<Quota>("/permissions/quota", {
        params: { employeeName: name },
        headers: { "Cache-Control": "no-cache" },
      });
      setQuota(normalizeQuota(data));
    } catch {
      // Non-fatal — keep showing whatever quota we already have.
    }
  }, [name]);

  useEffect(() => {
    fetchQuota();
  }, [fetchQuota]);

  useEffect(() => {
    const onFocus = () => fetchQuota();
    const onVisibility = () => {
      if (document.visibilityState === "visible") fetchQuota();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchQuota]);

  const resetForm = () => {
    setPermissionType("PERSONAL");
    setDate("");
    setStartTime("");
    setEndTime("");
    setReason("");
  };

  const validateForm = (): string | null => {
    if (!name) return "User name is required. Please log in again.";
    if (!date) return "Please select a date.";
    if (!startTime || !endTime) return "Please select both a start and end time.";
    if (startTime >= endTime) return "End time must be after start time.";
    const hrs = previewHours(startTime, endTime);
    if (hrs === null || hrs <= 0) return "Please select a valid time window.";
    if (!reason.trim()) return "Please provide a reason for your permission request.";
    if (reason.trim().length < 10) return "Reason must be at least 10 characters.";
    return null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      toast({ title: "Validation error", description: validationError, variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      await api.post<Permission>("/permissions/request", {
        permissionType,
        date,
        startTime,
        endTime,
        reason: reason.trim(),
      });
      toast({
        title: "Permission requested",
        description: "Your permission request has been submitted successfully.",
        className: "border-green-500 bg-green-500 text-white",
      });
      resetForm();
      await Promise.all([load(), fetchQuota()]);
    } catch (err) {
      toast({ title: "Couldn't submit request", description: getErrorMessage(err) || "An unexpected error occurred.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  // ── Reapproval handlers ───────────────────────────────────────────────
  const openReapproval = (p: Permission) => {
    setReapprovalTarget(p);
    setRePermissionType(p.permissionType || "PERSONAL");
    setReDate(p.date ? p.date.slice(0, 10) : "");
    setReStartTime(p.startTime ? p.startTime.slice(0, 5) : "");
    setReEndTime(p.endTime ? p.endTime.slice(0, 5) : "");
    setReReason(p.reason || "");
  };

  const closeReapproval = () => {
    if (reSubmitting) return;
    setReapprovalTarget(null);
  };

  // Focus the close button on open and support Escape-to-close, matching
  // standard accessible-dialog behavior.
  useEffect(() => {
    if (!reapprovalTarget) return;
    modalCloseButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeReapproval();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reapprovalTarget]);

  const validateReapproval = (): string | null => {
    if (!reDate) return "Please select a date.";
    if (!reStartTime || !reEndTime) return "Please select both a start and end time.";
    if (reStartTime >= reEndTime) return "End time must be after start time.";
    if (!reReason.trim()) return "Please provide a reason for the change.";
    if (reReason.trim().length < 10) return "Reason must be at least 10 characters.";
    return null;
  };

  const submitReapproval = async (e: FormEvent) => {
    e.preventDefault();
    if (!reapprovalTarget) return;
    const validationError = validateReapproval();
    if (validationError) {
      toast({ title: "Validation error", description: validationError, variant: "destructive" });
      return;
    }
    setReSubmitting(true);
    try {
      await api.post<Permission>(`/permissions/${reapprovalTarget.id}/reapproval`, {
        permissionType: rePermissionType,
        date: reDate,
        startTime: reStartTime,
        endTime: reEndTime,
        reason: reReason.trim(),
      });
      toast({
        title: "Change requested",
        description: "Your reapproval request has been sent for the owner's review.",
        className: "border-green-500 bg-green-500 text-white",
      });
      setReapprovalTarget(null);
      await Promise.all([load(), fetchQuota()]);
    } catch (err) {
      toast({ title: "Couldn't request change", description: getErrorMessage(err) || "An unexpected error occurred.", variant: "destructive" });
    } finally {
      setReSubmitting(false);
    }
  };

  const cancelReapproval = async (p: Permission) => {
    setCancelingId(p.id);
    try {
      await api.delete(`/permissions/${p.id}/reapproval`);
      toast({ title: "Request withdrawn", description: "Your reapproval request has been cancelled." });
      await load();
    } catch (err) {
      toast({ title: "Couldn't cancel request", description: getErrorMessage(err) || "An unexpected error occurred.", variant: "destructive" });
    } finally {
      setCancelingId(null);
    }
  };

  // ── Permissions scoped to the selected month (or every permission, in "all" view mode) ──
  // "yyyy-MM" or "yyyy": record dates are matched by this prefix.
  const historyKey = historyPeriod === "month" ? historyMonth : historyYear;
  const historyLabel =
    historyPeriod === "month" && historyMonth ? format(new Date(`${historyMonth}-01`), "MMMM yyyy") : historyKey;
  const monthFilteredPermissions = historyViewMode === "all" ? permissions : permissions.filter((p) => p.date?.startsWith(historyKey));

  // ── Counts for tab badges ──────────────────────────────────────────────
  const pendingCount = monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "PENDING").length;
  const allCount = monthFilteredPermissions.length;
  const approvedCount = monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "APPROVED").length;
  const rejectedCount = monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "REJECTED").length;
  const reapprovalCount = monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "REAPPROVAL_PENDING").length;
  const livePreviewHours = previewHours(startTime, endTime);

  // Live feedback for the Apply form (timeline slot, over-limit warnings, progress ring).
  const overDay = livePreviewHours !== null && livePreviewHours > quota.maxHoursPerDay;
  const overMonth = livePreviewHours !== null && livePreviewHours > quota.hoursRemainingThisMonth;
  const limitTone: "good" | "warn" | "bad" = overDay ? "bad" : overMonth ? "warn" : "good";
  const timelineBox = (() => {
    if (!startTime || !endTime) return null;
    const s0 = toMinutes(startTime);
    const e0 = toMinutes(endTime);
    if (Number.isNaN(s0) || Number.isNaN(e0) || e0 <= s0) return null;
    const cs = Math.max(TL_START, Math.min(TL_END, s0));
    const ce = Math.max(TL_START, Math.min(TL_END, e0));
    const span = TL_END - TL_START;
    return { left: ((cs - TL_START) / span) * 100, width: Math.max(((ce - cs) / span) * 100, 1.5) };
  })();
  const applyProgress =
    ([!!permissionType, !!date, livePreviewHours !== null, reason.trim().length >= 10].filter(Boolean).length / 4) * 100;

  // ── Filtered permissions based on selected tab ────────────────────────
  const getFilteredPermissions = () => {
    switch (historyTab) {
      case "pending":
        return monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "PENDING");
      case "approved":
        return monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "APPROVED" || p.status?.toUpperCase() === "REAPPROVAL_PENDING");
      case "rejected":
        return monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "REJECTED");
      case "all":
      default:
        return monthFilteredPermissions;
    }
  };
  const filteredPermissions = getFilteredPermissions();
  const sortedPermissions = [...filteredPermissions].sort((a, b) => {
    try {
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    } catch {
      return 0;
    }
  });

  // ── "All" view grouping ───────────────────────────────────────────────
  // Same records, broken back out into the same status sections the
  // individual tabs show, all rendered together on one page.
  const groupedPermissions =
    historyViewMode === "all"
      ? (
          [
            { key: "pending", label: "Pending", icon: CalendarClock, items: monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "PENDING") },
            { key: "reapproval", label: "Reapproval pending", icon: CalendarClock, items: monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "REAPPROVAL_PENDING") },
            { key: "approved", label: "Approved", icon: CalendarCheck2, items: monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "APPROVED") },
            { key: "rejected", label: "Rejected", icon: CalendarX2, items: monthFilteredPermissions.filter((p) => p.status?.toUpperCase() === "REJECTED") },
            {
              key: "other",
              label: "Other",
              icon: CalendarRange,
              items: monthFilteredPermissions.filter((p) => {
                const s = p.status?.toUpperCase();
                return s !== "PENDING" && s !== "REAPPROVAL_PENDING" && s !== "APPROVED" && s !== "REJECTED";
              }),
            },
          ] as const
        ).filter((g) => g.items.length > 0)
      : [];

  return (
    <div className={`pfx-root ${employeeMode === "apply" ? "space-y-3" : "space-y-6"}`}>
      {/* MODE TOGGLE - Apply / History */}
      <div className="inline-flex gap-1 rounded-lg border border-border bg-muted/40 p-1">
        <button
          type="button"
          className={`permission-tab-btn ${employeeMode === "apply" ? "active" : ""}`}
          role="tab"
          aria-selected={employeeMode === "apply"}
          onClick={() => setEmployeeMode("apply")}
          style={{
            padding: "0.375rem 0.875rem",
            borderRadius: "0.5rem",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.375rem",
            fontSize: "0.875rem",
            fontWeight: "500",
            cursor: "pointer",
            border: "1px solid transparent",
            transition: "all 0.2s ease-in-out",
            backgroundColor: employeeMode === "apply" ? "hsl(var(--primary))" : "transparent",
            color: employeeMode === "apply" ? "hsl(var(--primary-foreground))" : "hsl(var(--foreground))",
          }}
        >
          <Send size={15} aria-hidden="true" />
          Apply
        </button>
        <button
          type="button"
          className={`permission-tab-btn ${employeeMode === "history" ? "active" : ""}`}
          role="tab"
          aria-selected={employeeMode === "history"}
          onClick={() => setEmployeeMode("history")}
          style={{
            padding: "0.375rem 0.875rem",
            borderRadius: "0.5rem",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.375rem",
            fontSize: "0.875rem",
            fontWeight: "500",
            cursor: "pointer",
            border: "1px solid transparent",
            transition: "all 0.2s ease-in-out",
            backgroundColor: employeeMode === "history" ? "hsl(var(--primary))" : "transparent",
            color: employeeMode === "history" ? "hsl(var(--primary-foreground))" : "hsl(var(--foreground))",
          }}
        >
          <History size={15} aria-hidden="true" />
          History
        </button>
      </div>

      {/* QUOTA SUMMARY - Show only in Apply mode */}
      {employeeMode === "apply" && <QuotaSummary quota={quota} label="Your permission quota" hideLimits />}

      {/* APPLY FORM - Show only in Apply mode. Intentionally NOT wrapped in
          any max-height/overflow-y-auto container — this section should
          size naturally to its content and never scroll on its own; only
          the History section (below) gets an internal scroll area.
          `w-full max-w-full` on the section, form, and date-field wrapper
          (mirroring the Leave Portal exactly) keeps the whole card
          constrained to the viewport width so the border stays fully
          visible without triggering a scrollbar. */}
      {employeeMode === "apply" && (
      <section
        className="pfx-apply pfx-section w-full max-w-full"
        style={{ ["--pfx-from" as string]: "#8b5cf6", ["--pfx-to" as string]: "#d946ef" }}
      >
        <div className="pfx-apply-body">
          <ApplyBanner
            icon={Timer}
            title="Request permission"
            subtitle="Need a few hours away? Pick a slot and we'll handle the rest."
            from="#8b5cf6"
            to="#d946ef"
            percent={applyProgress}
          >
            {PERMISSION_CHOICES.filter((c) => c.value === permissionType).map((c) => (
              <LiveChip key={`t-${c.value}`} icon={c.icon}>
                {c.label}
              </LiveChip>
            ))}
            {date && (
              <LiveChip key={`d-${date}`} icon={CalendarClock}>
                {fmtDate(date)}
              </LiveChip>
            )}
            {livePreviewHours !== null && (
              <LiveChip key={`h-${livePreviewHours}-${limitTone}`} icon={Clock3} tone={limitTone}>
                {formatHours(livePreviewHours)}h
                {overDay ? " · over daily max" : overMonth ? " · over monthly quota" : ""}
              </LiveChip>
            )}
          </ApplyBanner>

          <form onSubmit={handleSubmit} className="pfx-apply-form pfx-steps overflow-visible" noValidate>
            <ApplyStep n={1} title="What is it for?" done={!!permissionType}>
              <Label htmlFor="perm-type" className="sr-only">
                Permission type
              </Label>
              <div id="perm-type">
                <ChoiceGrid ariaLabel="Permission type" value={permissionType} onChange={setPermissionType} options={PERMISSION_CHOICES} columns={5} />
              </div>
            </ApplyStep>

            <ApplyStep n={2} title="When and for how long?" done={!!date && livePreviewHours !== null}>
              <div className="min-w-0 w-full max-w-full space-y-1">
                <Label htmlFor="perm-date">Date</Label>
                <Input
                  id="perm-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="date-input-mobile-safe box-border block w-full min-w-0 max-w-full"
                />
              </div>

              <div className="grid w-full max-w-full grid-cols-2 gap-2 sm:gap-3">
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="perm-start">Start time</Label>
                  <ClockTimePicker id="perm-start" required value={startTime} onChange={setStartTime} className="w-full min-w-0 dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
                </div>

                <div className="min-w-0 space-y-1">
                  <Label htmlFor="perm-end">End time</Label>
                  <ClockTimePicker id="perm-end" required value={endTime} onChange={setEndTime} className="w-full min-w-0 dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
                </div>
              </div>

              {/* Live day timeline: the chosen slot slides into place as you change the times */}
              <div className="pfx-timeline" role="img" aria-label="Your chosen time slot on a 6 AM to 10 PM day">
                <div className="pfx-timeline-ticks" aria-hidden="true">
                  {["6a", "9a", "12p", "3p", "6p", "10p"].map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
                {timelineBox && (
                  <span
                    className="pfx-timeline-fill"
                    data-bad={overDay || overMonth ? "true" : "false"}
                    style={{ left: `${timelineBox.left}%`, width: `${timelineBox.width}%` }}
                  />
                )}
              </div>
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {livePreviewHours !== null
                  ? `Duration: ${formatHours(livePreviewHours)}h · Max ${formatHours(quota.maxHoursPerDay)}h/day`
                  : `Pick a start and end time · Max ${formatHours(quota.maxHoursPerDay)}h/day`}
              </p>
            </ApplyStep>

            <ApplyStep n={3} title="Why do you need it?" done={reason.trim().length >= 10}>
              <Label htmlFor="perm-reason" className="sr-only">
                Reason
              </Label>
              <Textarea
                id="perm-reason"
                required
                rows={3}
                maxLength={500}
                minLength={10}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Please provide a detailed reason for your permission request..."
                aria-describedby="perm-reason-count"
                className="resize-none"
              />
              <CharMeter id="perm-reason-count" length={reason.length} min={10} max={500} />
            </ApplyStep>

            <div className="pfx-actions">
              <Button type="submit" disabled={submitting} className="pfx-go">
                {submitting ? (
                  <>
                    <Spinner className="mr-2 text-primary-foreground" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Send className="pfx-go-icon h-4 w-4" aria-hidden="true" />
                    Submit request
                  </>
                )}
              </Button>
              <Button type="button" variant="outline" onClick={resetForm} disabled={submitting} className="pfx-reset btn-hover-scale">
                <RotateCcw className="pfx-reset-icon mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
            </div>
          </form>
        </div>
      </section>
      )}

      {/* HISTORY - Show only in History mode */}
      {employeeMode === "history" && (
      <section className="pfx-section card-hover overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-base font-semibold leading-tight">Permission history</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span>
                {monthFilteredPermissions.length} request{monthFilteredPermissions.length !== 1 ? "s" : ""}
                {historyViewMode === "filter" ? ` in ${historyLabel}` : ""}
              </span>
            </p>
          </div>

          <RangeFilter
            showAll={historyViewMode === "all"}
            onShowAll={() => setHistoryViewMode("all")}
            period={historyPeriod}
            onPeriodChange={(p) => { setHistoryPeriod(p); setHistoryViewMode("filter"); }}
            month={historyMonth}
            onMonthChange={setHistoryMonth}
            year={historyYear}
            onYearChange={setHistoryYear}
          />
          {historyViewMode === "filter" && (
            <StatusTabs
              label="Status"
              value={historyTab}
              onChange={setHistoryTab}
              options={[
                { value: "all", label: "All", count: allCount },
                { value: "pending", label: "Pending", count: pendingCount },
                { value: "approved", label: "Approved", count: approvedCount },
                { value: "rejected", label: "Rejected", count: rejectedCount },
              ]}
            />
          )}
        </div>

        {/* Only this results area scrolls — the tabs/filters above stay put
            and only the list of permission cards scrolls internally once it
            grows past a viewport-relative max height. */}
        <div id={historyPanelId} role="tabpanel" className="p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
            {!loading && !error && (
              <ExcelActions
                {...permissionSheet(historyViewMode === "all" ? monthFilteredPermissions : sortedPermissions)}
                fileName={`Permission - ${historyViewMode === "all" ? "All records" : historyLabel}`}
              />
            )}
            <RecordsSwitch mode={recordsMode} onChange={setRecordsMode} />
          </div>
          <div className="custom-scrollbar pfx-scroll max-h-[65vh] overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-8">
                <FullSpinner />
              </div>
            ) : error ? (
              <ErrorState message={error} onRetry={load} />
            ) : historyViewMode === "all" ? (
              groupedPermissions.length === 0 ? (
                <EmptyState message="No permission requests found." />
              ) : (
                <div className="space-y-5">
                  {groupedPermissions.map((group) => (
                    <div key={group.key} className="space-y-2">
                      <div className="pfx-group-title flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <group.icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        <span>{group.label}</span>
                        <span className="ml-0.5 min-w-[1.1rem] rounded-full bg-muted px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-muted-foreground">
                          {group.items.length}
                        </span>
                      </div>
                      <Records
                        mode={recordsMode}
                        items={group.items}
                        row={permissionRow}
                        card={(p) => (
                          <PermissionCard key={p.id} p={p} onRequestChange={openReapproval} onCancelReapproval={cancelReapproval} cancelingId={cancelingId} />
                        )}
                      />
                    </div>
                  ))}
                </div>
              )
            ) : sortedPermissions.length === 0 ? (
              <EmptyState
                message={
                  historyTab === "pending"
                    ? `No pending permission requests in ${historyLabel}.`
                    : historyTab === "all"
                    ? `No permission requests in ${historyLabel}.`
                    : historyTab === "approved"
                    ? `No approved permissions in ${historyLabel}.`
                    : `No rejected permissions in ${historyLabel}.`
                }
              />
            ) : (
              <Records
                mode={recordsMode}
                items={sortedPermissions}
                row={permissionRow}
                card={(p) => (
                  <PermissionCard key={p.id} p={p} onRequestChange={openReapproval} onCancelReapproval={cancelReapproval} cancelingId={cancelingId} />
                )}
              />
            )}
          </div>
        </div>
      </section>
      )}

      {/* ── Reapproval (Request Change) Modal ─────────────────────────── */}
      {reapprovalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={closeReapproval} role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="perm-reapproval-title"
            className="pfx-modal custom-scrollbar max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 id="perm-reapproval-title" className="text-base font-semibold">
                  Request a change
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Propose new details for your approved permission. It'll go back to your manager for reapproval.
                </p>
              </div>
              <button
                ref={modalCloseButtonRef}
                type="button"
                onClick={closeReapproval}
                className={`rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground ${FOCUS_RING}`}
                aria-label="Close dialog"
              >
                ✕
              </button>
            </div>

            <div className="mb-4 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              Currently approved:{" "}
              <span className="font-medium text-foreground">
                {fmtDate(reapprovalTarget.date)} · {fmtTime(reapprovalTarget.startTime)}–{fmtTime(reapprovalTarget.endTime)}
              </span>
            </div>

            <form onSubmit={submitReapproval} className="grid gap-4 sm:grid-cols-2" noValidate>
              <div className="space-y-2">
                <Label htmlFor="re-perm-type">Permission type</Label>
                <Select value={rePermissionType} onValueChange={setRePermissionType}>
                  <SelectTrigger id="re-perm-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PERSONAL">Personal</SelectItem>
                    <SelectItem value="MEDICAL">Medical</SelectItem>
                    <SelectItem value="OFFICIAL">Official</SelectItem>
                    <SelectItem value="EMERGENCY">Emergency</SelectItem>
                    <SelectItem value="OTHER">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0 max-w-full space-y-2">
                <Label htmlFor="re-perm-date">New date</Label>
                <Input
                  id="re-perm-date"
                  type="date"
                  required
                  value={reDate}
                  onChange={(e) => setReDate(e.target.value)}
                  className="date-input-mobile-safe box-border w-full min-w-0 max-w-full"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="re-perm-start">New start time</Label>
                <ClockTimePicker id="re-perm-start" required value={reStartTime} onChange={setReStartTime} className="dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="re-perm-end">New end time</Label>
                <ClockTimePicker id="re-perm-end" required value={reEndTime} onChange={setReEndTime} className="dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="re-perm-reason">Reason for the change</Label>
                <Textarea
                  id="re-perm-reason"
                  required
                  rows={3}
                  maxLength={500}
                  minLength={10}
                  value={reReason}
                  onChange={(e) => setReReason(e.target.value)}
                  placeholder="Explain why you need to change your approved permission..."
                  aria-describedby="re-perm-reason-count"
                />
                <p id="re-perm-reason-count" className="text-right text-xs text-muted-foreground">
                  {reReason.length}/500 characters
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row">
                <Button type="submit" disabled={reSubmitting} className="btn-hover-scale">
                  {reSubmitting ? (
                    <>
                      <Spinner className="mr-2 text-primary-foreground" />
                      Submitting...
                    </>
                  ) : (
                    "Submit for reapproval"
                  )}
                </Button>
                <Button type="button" variant="outline" onClick={closeReapproval} disabled={reSubmitting} className="btn-hover-scale">
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================
   OWNER VIEW
========================================================= */

const OwnerView = () => {
  const [ownerTab, setOwnerTab] = useState<"pending" | "summary" | "employee">("pending");
  const ownerPanelId = useId();
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
    const [actingId, setActingId] = useState<string | number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Permission | null>(null);
  const [employeeNames, setEmployeeNames] = useState<string[]>([]);
  const [namesLoading, setNamesLoading] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("");
  const [empPermissions, setEmpPermissions] = useState<Permission[]>([]);
  const [empLoading, setEmpLoading] = useState(false);
  const [empError, setEmpError] = useState<string | null>(null);
  const [empQuota, setEmpQuota] = useState<Quota>(DEFAULT_QUOTA);
  // Pending / All / Approved / Rejected sub-filter within the selected
  // employee's history — mirrors the employee's own history tabs, but
  // scoped to the one employee the owner picked.
  const [empHistoryTab, setEmpHistoryTab] = useState<"pending" | "all" | "approved" | "rejected">("all");

  // "All" / "Filter" toggle for the Employee History tab. "filter" (the
  // default) keeps the existing month picker + Pending/All/Approved/Rejected
  // sub-tabs. "all" drops every filter and shows the employee's complete
  // permission history — the month picker, sub-tabs, and month-scoped
  // counts are hidden while this is active.
  const [empViewMode, setEmpViewMode] = useState<"filter" | "all">("filter");

  // ── Month filter for the Employee History tab ──────────────────────────
  // "yyyy-MM", defaults to the current month. Powers /permissions/employee-monthly
  // so an owner can see how many requests were approved/rejected/pending for
  // this employee in a specific month.
  const [empMonth, setEmpMonth] = useState<string>(() => format(new Date(), "yyyy-MM"));
  const view = useViewPrefs("permission");
  const [recordsMode, setRecordsMode] = useRecordsView("permission");
  const [empPeriod, setEmpPeriod] = useState<Period>("month");
  const [empYear, setEmpYear] = useState<string>(() => format(new Date(), "yyyy"));
  const [empMonthCounts, setEmpMonthCounts] = useState<{ approved: number; rejected: number; pending: number; approvedHours: number } | null>(null);
  const [empMonthLoading, setEmpMonthLoading] = useState(false);

  // ── All-employees summary tab ─────────────────────────────────────────
  const [summaries, setSummaries] = useState<EmployeeQuotaSummary[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const initialLoadDoneRef = useRef(false);
  const loadingLockRef = useRef(false);
  const empLoadingLockRef = useRef(false);
  const namesLoadedRef = useRef(false);
  const summaryLoadingLockRef = useRef(false);

  const load = useCallback(async () => {
    if (loadingLockRef.current) return;
    loadingLockRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<Permission[]>("/permissions/pending");
      setPermissions(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      loadingLockRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!initialLoadDoneRef.current) {
      initialLoadDoneRef.current = true;
      load();
    }
  }, [load]);

  const loadEmployeeNames = useCallback(async () => {
    if (namesLoadedRef.current) return;
    if (empLoadingLockRef.current) return;
    empLoadingLockRef.current = true;
    setNamesLoading(true);
    try {
      const { data } = await api.get<string[]>("/employees/name", { params: { roles: ["USER", "LEAD"] } });
      setEmployeeNames(data);
      namesLoadedRef.current = true;
    } catch {
      setEmployeeNames([]);
      toast({ title: "Couldn't load employees", description: "The employee list failed to load.", variant: "destructive" });
    } finally {
      setNamesLoading(false);
      empLoadingLockRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (ownerTab === "employee" && !namesLoadedRef.current) {
      loadEmployeeNames();
    }
  }, [ownerTab, loadEmployeeNames]);

  const loadSummaries = useCallback(async () => {
    if (summaryLoadingLockRef.current) return;
    summaryLoadingLockRef.current = true;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const { data } = await api.get<EmployeeQuotaSummary[]>("/permissions/summary", {
        headers: { "Cache-Control": "no-cache" },
      });
      setSummaries(data.map((s) => ({ ...s, quota: normalizeQuota(s.quota) })));
    } catch (err) {
      setSummaryError(getErrorMessage(err));
    } finally {
      setSummaryLoading(false);
      summaryLoadingLockRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (ownerTab === "summary") {
      loadSummaries();
    }
  }, [ownerTab, loadSummaries]);

  const loadEmpPermissions = useCallback(async (empName: string) => {
    if (!empName) return;
    if (empLoadingLockRef.current) return;
    empLoadingLockRef.current = true;
    setEmpLoading(true);
    setEmpError(null);
    setEmpPermissions([]);
    try {
      const [{ data }, quotaRes] = await Promise.all([
        api.get<Permission[]>("/permissions/employee", { params: { employeeName: empName } }),
        api.get<Quota>("/permissions/quota", { params: { employeeName: empName } }).catch(() => null),
      ]);
      setEmpPermissions(data);
      setEmpQuota(quotaRes ? normalizeQuota(quotaRes.data) : DEFAULT_QUOTA);
    } catch (err) {
      setEmpError(getErrorMessage(err));
    } finally {
      setEmpLoading(false);
      empLoadingLockRef.current = false;
    }
  }, []);

  const handleEmployeeSelect = useCallback(
    (empName: string) => {
      setSelectedEmployee(empName);
      setEmpHistoryTab("all");
      setEmpViewMode("filter");
      loadEmpPermissions(empName);
    },
    [loadEmpPermissions]
  );

  // Jumping from the summary table straight to an employee's full history.
  const viewEmployeeFromSummary = (empName: string) => {
    setOwnerTab("employee");
    loadEmployeeNames();
    handleEmployeeSelect(empName);
  };

  useEffect(() => {
    if (!selectedEmployee) return;
    const refetch = () => loadEmpPermissions(selectedEmployee);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refetch();
    };
    window.addEventListener("focus", refetch);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", refetch);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [selectedEmployee, loadEmpPermissions]);

  // ── Month-filtered approved/rejected/pending counts for the selected employee ──
  const loadEmpMonthCounts = useCallback(async (empName: string, month: string) => {
    if (!empName || !month) return;
    setEmpMonthLoading(true);
    try {
      const { data } = await api.get<{
        counts: { approved: number; rejected: number; pending: number; approvedHours: number };
      }>("/permissions/employee-monthly", { params: { employeeName: empName, month } });
      setEmpMonthCounts(data.counts);
    } catch {
      setEmpMonthCounts(null);
    } finally {
      setEmpMonthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedEmployee) return;
    loadEmpMonthCounts(selectedEmployee, empMonth);
  }, [selectedEmployee, empMonth, loadEmpMonthCounts]);

    const act = async (id: string | number, action: "APPROVED" | "REJECTED", reason?: string): Promise<boolean> => {
    setActingId(id);
    try {
      const trimmed = reason?.trim();
      await api.put(`/permissions/${id}/${action}`, action === "REJECTED" && trimmed ? { reason: trimmed } : undefined);
      toast({
        title: action === "APPROVED" ? "Permission approved" : "Permission rejected",
        description: action === "APPROVED" ? "The permission request has been approved successfully." : "The permission request has been rejected.",
        className: action === "APPROVED" ? "border-green-500 bg-green-500 text-white" : "border-red-500 bg-red-500 text-white",
      });
            await load();
      if (selectedEmployee) await loadEmpPermissions(selectedEmployee);
      return true;
    } catch (err) {
      toast({ title: "Action failed", description: getErrorMessage(err) || "An unexpected error occurred.", variant: "destructive" });
      return false;
    } finally {
      setActingId(null);
    }
  };

  const confirmReject = async (reason: string) => {
    if (!rejectTarget) return;
    const ok = await act(rejectTarget.id, "REJECTED", reason);
    if (ok) setRejectTarget(null);
  };

  // Month counts come from the server; year counts are worked out from the full history.
  const empKey = empPeriod === "month" ? empMonth : empYear;
  const yearRecords = empPermissions.filter((r) => r.date?.startsWith(empYear));
  const yearApproved = yearRecords.filter((r) => r.status?.toUpperCase() === "APPROVED");
  const yearCounts = {
    approved: yearApproved.length,
    rejected: yearRecords.filter((r) => r.status?.toUpperCase() === "REJECTED").length,
    pending: yearRecords.filter((r) => r.status?.toUpperCase() === "PENDING" || r.status?.toUpperCase() === "REAPPROVAL_PENDING").length,
    approvedHours: yearApproved.reduce((total, r) => total + (r.hours || 0), 0),
  };
  const periodCounts = empPeriod === "month" ? empMonthCounts : yearCounts;
  const periodLoading = empPeriod === "month" && empMonthLoading;

  // In "all" view mode every filter is dropped, so the month restriction
  // below is skipped and every permission request for the employee is shown.
  const empMonthFiltered = [...empPermissions]
    .filter((p) => empViewMode === "all" || p.date?.startsWith(empKey))
    .sort((a, b) => {
      try {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      } catch {
        return 0;
      }
    });

  // ── Pending / All / Approved / Rejected counts + filter, scoped to the
  // selected employee's month-filtered records (or all records, in "all"
  // view mode) ──
  const empPendingCount = empMonthFiltered.filter((p) => p.status?.toUpperCase() === "PENDING" || p.status?.toUpperCase() === "REAPPROVAL_PENDING").length;
  const empApprovedTabCount = empMonthFiltered.filter((p) => p.status?.toUpperCase() === "APPROVED").length;
  const empRejectedTabCount = empMonthFiltered.filter((p) => p.status?.toUpperCase() === "REJECTED").length;
  // The same Pending/All/Approved/Rejected segmented toggle (empHistoryTab)
  // drives the filter in both "All" and "Filter" view modes — "All" mode
  // just skips the month restriction above, it doesn't skip the status
  // filter, so the exact same toggle/state/logic is reused everywhere.
  const filteredEmpPermissions = empMonthFiltered.filter((p) => {
    const status = p.status?.toUpperCase();
    if (empHistoryTab === "pending") return status === "PENDING" || status === "REAPPROVAL_PENDING";
    if (empHistoryTab === "approved") return status === "APPROVED";
    if (empHistoryTab === "rejected") return status === "REJECTED";
    return true;
  });

  return (
    <section className="card-hover overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 sm:px-6">

        <div role="tablist" aria-label="Permission management sections" className="inline-flex w-full items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 sm:w-auto">
          <TabButton active={ownerTab === "pending"} onClick={() => setOwnerTab("pending")} label="Due" count={permissions.length} controls={ownerPanelId} />
          <TabButton active={ownerTab === "summary"} onClick={() => setOwnerTab("summary")} icon={UsersRound} label="Staff" controls={ownerPanelId} />
          <TabButton active={ownerTab === "employee"} onClick={() => setOwnerTab("employee")} icon={ClipboardPenLine} label="Tracking" controls={ownerPanelId} />
        </div>
        {ownerTab !== "pending" && <ViewToggle view={view} withLayout={ownerTab === "summary"} />}
      </div>

      <div id={ownerPanelId} role="tabpanel" className="p-4 sm:p-6">
        {/* ══ PENDING TAB ══ */}
        {ownerTab === "pending" && (
          <>
            {loading ? (
              <div className="flex justify-center py-8">
                <FullSpinner />
              </div>
            ) : error ? (
              <ErrorState message={error} onRetry={load} />
            ) : permissions.length === 0 ? (
              <EmptyState icon={CalendarClock} message="No pending permission requests." />
            ) : (
              <div className="space-y-3">
                {permissions.map((p) => (
                  <PermissionCard key={p.id} p={p} showEmployee showTiming onApprove={(perm) => act(perm.id, "APPROVED")} onReject={(perm) => setRejectTarget(perm)} actingId={actingId} />
                ))}
              </div>
            )}
          </>
        )}

        {/* ══ ALL EMPLOYEES SUMMARY TAB ══ */}
        {ownerTab === "summary" && (
          <>
            {summaryLoading ? (
              <div className="flex justify-center py-8">
                <FullSpinner />
              </div>
            ) : summaryError ? (
              <ErrorState message={summaryError} onRetry={loadSummaries} />
            ) : summaries.length === 0 ? (
              <EmptyState icon={Users} message="No employees found." />
            ) : (
              <>
                {view.detail ? (
                  <DetailStaffTable summaries={summaries} onView={viewEmployeeFromSummary} layout={view.layout} />
                ) : (
                  <EmployeeSummaryTable summaries={summaries} onView={viewEmployeeFromSummary} />
                )}
              </>
            )}
          </>
        )}

        {/* ══ EMPLOYEE HISTORY TAB ══ */}
        {ownerTab === "employee" && (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="w-full max-w-xs space-y-2">
                <Label htmlFor="perm-owner-employee-select">Select employee</Label>
                <Select value={selectedEmployee} onValueChange={handleEmployeeSelect} disabled={namesLoading}>
                  <SelectTrigger id="perm-owner-employee-select">
                    <SelectValue placeholder={namesLoading ? "Loading..." : "Choose an employee"} />
                  </SelectTrigger>
                  <SelectContent>
                    {employeeNames.map((n) => (
                      <SelectItem key={n} value={n}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
                <RangeFilter
                  showAll={empViewMode === "all"}
                  onShowAll={() => setEmpViewMode("all")}
                  period={empPeriod}
                  onPeriodChange={(p) => { setEmpPeriod(p); setEmpViewMode("filter"); }}
                  month={empMonth}
                  onMonthChange={setEmpMonth}
                  year={empYear}
                  onYearChange={setEmpYear}
                />
              </div>
              {selectedEmployee && (
                <StatusTabs
              label="Status"
              value={empHistoryTab}
              onChange={setEmpHistoryTab}
              options={[
                { value: "all", label: "All", count: empMonthFiltered.length },
                { value: "pending", label: "Pending", count: empPendingCount },
                { value: "approved", label: "Approved", count: empApprovedTabCount },
                { value: "rejected", label: "Rejected", count: empRejectedTabCount },
              ]}
            />
              )}
            </div>
            {!selectedEmployee ? (
              <EmptyState icon={CalendarClock} message="Select an employee above to view their permission history." />
            ) : empLoading ? (
              <div className="flex justify-center py-8">
                <FullSpinner />
              </div>
            ) : empError ? (
              <ErrorState message={empError} onRetry={() => loadEmpPermissions(selectedEmployee)} />
            ) : (
              <div className="space-y-4">
                {view.detail ? (
                  <div className="space-y-4">
                <QuotaSummary quota={empQuota} label={`${selectedEmployee}'s permission quota`} />

                {/* Animated permission usage analytics for the selected employee.
                    Re-mounts (and replays its entrance/gauge animation) whenever
                    a different employee is selected, via the animationKey prop. */}
                <UsageAnalyticsChart
                  title="Permission usage"
                  unitLabel="hrs"
                  allocated={empQuota.maxHoursPerMonth}
                  used={empQuota.hoursUsedThisMonth}
                  remaining={empQuota.hoursRemainingThisMonth}
                  approved={empApprovedTabCount}
                  pending={empPendingCount}
                  rejected={empRejectedTabCount}
                  isLoading={empLoading}
                  animationKey={selectedEmployee}
                />

                {empViewMode === "filter" && (
                  /* Approved / Rejected / Pending counts for the selected month or year —
                     only meaningful when scoped to a month, so this stays
                     Filter-mode only. */
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Approved Request</p>
                      <p className="text-lg font-bold text-green-600 dark:text-green-400">{periodLoading ? "…" : periodCounts?.approved ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Rejected Request</p>
                      <p className="text-lg font-bold text-red-600 dark:text-red-400">{periodLoading ? "…" : periodCounts?.rejected ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Pending Request</p>
                      <p className="text-lg font-bold text-amber-600 dark:text-amber-400">{periodLoading ? "…" : periodCounts?.pending ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Approved hours</p>
                      <p className="text-lg font-bold text-foreground">{periodLoading ? "…" : formatHours(periodCounts?.approvedHours ?? 0)}h</p>
                    </div>
                  </div>
                )}
                  </div>
                ) : (
                  <>
                <QuotaSummary key={selectedEmployee} quota={empQuota} label={`${selectedEmployee} · this month`} />
                {empViewMode === "filter" && (
                  <p className="text-xs text-muted-foreground">
                    {periodLoading ? "…" : formatHours(periodCounts?.approvedHours ?? 0)}h approved in {empKey}
                  </p>
                )}
                  </>
                )}
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <ExcelActions
                    {...permissionSheet(filteredEmpPermissions)}
                    fileName={`Permission - ${selectedEmployee} - ${empViewMode === "all" ? "All records" : empKey}`}
                  />
                  <RecordsSwitch mode={recordsMode} onChange={setRecordsMode} />
                </div>
                {/* Permission cards — filtered by the segmented toggle above,
                    scoped to the month in "Filter" mode or to every record
                    in "All" mode. */}
                {filteredEmpPermissions.length === 0 ? (
                  <EmptyState
                    message={`No ${empHistoryTab === "all" ? "" : empHistoryTab + " "}permission records found for ${selectedEmployee}${
                      empViewMode === "filter" ? ` in ${empKey}` : ""
                    }.`}
                  />
                ) : (
                  <Records
                    mode={recordsMode}
                    items={filteredEmpPermissions}
                    row={permissionRow}
                    card={(p) => (
                      <PermissionCard key={p.id} p={p} showTiming onApprove={(perm) => act(perm.id, "APPROVED")} onReject={(perm) => setRejectTarget(perm)} actingId={actingId} />
                    )}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </div>
          {rejectTarget && (
        <RejectReasonModal
          title={rejectTarget.status?.toUpperCase() === "REAPPROVAL_PENDING" ? "Reject change request" : "Reject permission request"}
          description={`${rejectTarget.employeeName || "Employee"} · ${fmtDate(rejectTarget.date)}`}
          confirmLabel={rejectTarget.status?.toUpperCase() === "REAPPROVAL_PENDING" ? "Reject change" : "Reject"}
          busy={actingId === rejectTarget.id}
          onCancel={() => setRejectTarget(null)}
          onConfirm={confirmReject}
        />
      )}
    </section>
  );
};

/* =========================================================
   MAIN PAGE
========================================================= */

// Local hook scoped to this file only — mirrors the `sm` (640px) Tailwind
// breakpoint so the header description can be hidden on small screens
// without widening PageHeader's `description` prop (which is typed as
// `string` and shared by other pages), keeping this change isolated to
// PermissionPortal only.
const usePageHeaderDescription = (fullText: string): string => {
  const [isSmallScreen, setIsSmallScreen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 639px)").matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(max-width: 639px)");
    const onChange = () => setIsSmallScreen(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isSmallScreen ? "" : fullText;
};

const PermissionPortal = ({ embedded = false }: { embedded?: boolean }) => {
  const { role } = useAuth();
  const { markModuleRead } = useNotifications();
  useEffect(() => {
    markModuleRead("permission");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fullDescription =
    role === "OWNER"
      ? "Review and act on employee permission requests."
      : "Request permission for short, hours-based time away and track your requests.";

  const description = usePageHeaderDescription(fullDescription);

  return (
    <>
      {!embedded && <PageHeader title="Permission Portal" description={description} />}
      <div className="pfx-root">{role === "OWNER" ? <OwnerView /> : <EmployeeView />}</div>
    </>
  );
};

export default PermissionPortal;