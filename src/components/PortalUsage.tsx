// src/components/PortalUsage.tsx  (NEW FILE)
// Filters and usage tracking shared by the Leave and Permission portals.
import { useId, useState, type ReactNode } from "react";
import { motion, MotionConfig } from "framer-motion";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export type Period = "month" | "year";
export type Tone = "ok" | "warn" | "over";

const BAR: Record<Tone, string> = { ok: "bg-emerald-500", warn: "bg-amber-500", over: "bg-red-500" };
const TEXT: Record<Tone, string> = {
  ok: "text-muted-foreground",
  warn: "text-amber-600 dark:text-amber-400",
  over: "text-red-600 dark:text-red-400",
};
const RING = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
const ease = [0.22, 1, 0.36, 1] as const;

/* ── Segmented control with a sliding highlight ─────────────────────── */
export function Segmented<T extends string>({
  label, value, options, onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <MotionConfig reducedMotion="user">
      <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-muted/60 p-0.5">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={`relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${RING} ${
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {active && (
                <motion.span
                  layoutId={id}
                  className="absolute inset-0 rounded-md bg-background shadow-sm"
                  transition={{ duration: 0.25, ease }}
                />
              )}
              <span className="relative">
                {o.label}
                {!!o.count && <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{o.count}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </MotionConfig>
  );
}

/* ── Month / Year / All, with previous and next arrows ──────────────── */
const shiftMonth = (month: string, step: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + step, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });

export function RangeFilter({
  showAll, onShowAll, period, onPeriodChange, month, onMonthChange, year, onYearChange,
}: {
  showAll: boolean;
  onShowAll: () => void;
  period: Period;
  /** Also switches "All" off. */
  onPeriodChange: (period: Period) => void;
  month: string;
  onMonthChange: (month: string) => void;
  year: string;
  onYearChange: (year: string) => void;
}) {
  const step = (n: number) =>
    period === "month" ? onMonthChange(shiftMonth(month, n)) : onYearChange(String(Number(year) + n));
  const reset = () => {
    const now = new Date();
    if (period === "month") onMonthChange(shiftMonth(`${now.getFullYear()}-${now.getMonth() + 1}`, 0));
    else onYearChange(String(now.getFullYear()));
  };
  const arrow = `grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-90 ${RING}`;
  const text = period === "month" ? monthName(month) : year;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented
        label="Time range"
        value={showAll ? "all" : period}
        options={[
          { value: "month", label: "Month" },
          { value: "year", label: "Year" },
          { value: "all", label: "All" },
        ]}
        onChange={(v) => (v === "all" ? onShowAll() : onPeriodChange(v))}
      />
      {!showAll && (
        <div className="flex items-center gap-1 rounded-lg border border-border p-0.5">
          <button type="button" className={arrow} onClick={() => step(-1)} aria-label={`Previous ${period}`}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={reset}
            title={`Back to this ${period}`}
            aria-live="polite"
            className={`min-w-[5.5rem] rounded-md text-center text-sm font-semibold tabular-nums ${RING}`}
          >
            <motion.span key={text} className="inline-block" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
              {text}
            </motion.span>
          </button>
          <button type="button" className={arrow} onClick={() => step(1)} aria-label={`Next ${period}`}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/* ── Thin animated bar ──────────────────────────────────────────────── */
const Bar = ({ used, limit, tone, label }: { used: number; limit: number; tone: Tone; label: string }) => {
  const pct = Math.min((used / (limit || 1)) * 100, 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <motion.div
        className={`h-full rounded-full ${BAR[tone]}`}
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.7, ease }}
      />
    </div>
  );
};

/* ── One usage card ─────────────────────────────────────────────────── */
export function UsageMeter({
  title, value, used, limit, tone = "ok", status, note,
}: {
  title: string;
  /** Large figure, e.g. "3 / 24 days". */
  value: string;
  used?: number;
  /** Leave out to show the figure without a bar. */
  limit?: number;
  tone?: Tone;
  status?: string;
  note?: string;
}) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        role="status"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease }}
        className="space-y-2 rounded-xl border border-border bg-card px-4 py-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
          {status && <p className={`text-xs font-semibold ${TEXT[tone]}`}>{status}</p>}
        </div>
        <p className="text-2xl font-semibold tabular-nums text-foreground">{value}</p>
        {limit !== undefined && <Bar used={used ?? 0} limit={limit} tone={tone} label={title} />}
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </motion.div>
    </MotionConfig>
  );
}

/* ── Owner: every employee's usage ──────────────────────────────────── */
export interface StaffRow {
  name: string;
  used: number;
  limit: number;
  value: string;
  status: string;
  tone: Tone;
}

export function StaffUsageList({
  rows, caption, onView,
}: {
  rows: StaffRow[];
  caption: string;
  onView: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"name" | "used">("name");
  const shown = rows
    .filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (sort === "used" ? b.used - a.used : a.name.localeCompare(b.name)));

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search employee" aria-label="Search employee" className="h-9 pl-9" />
          </div>
          <Segmented
            label="Sort by"
            value={sort}
            options={[{ value: "name", label: "Name" }, { value: "used", label: "Most used" }]}
            onChange={setSort}
          />
        </div>
        <p className="text-xs text-muted-foreground">{caption}</p>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No employee matches “{query}”.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {shown.map((r, i) => (
              <motion.li
                key={r.name}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(i, 12) * 0.03 }}
              >
                <button
                  type="button"
                  onClick={() => onView(r.name)}
                  className={`group grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-inset sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_8rem_auto] ${RING}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{r.name}</span>
                    <span className={`block text-xs ${TEXT[r.tone]}`}>{r.status}</span>
                  </span>
                  <span className="order-last col-span-3 sm:order-none sm:col-span-1">
                    <Bar used={r.used} limit={r.limit} tone={r.tone} label={`${r.name} usage`} />
                  </span>
                  <span className="text-right text-sm tabular-nums text-foreground">{r.value}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </button>
              </motion.li>
            ))}
          </ul>
        )}
      </div>
    </MotionConfig>
  );
}

/* ── Detail switch, with Tile / List while it is on ─────────────────── */
export type Layout = "list" | "tile";

const readPrefs = (key: string): { detail: boolean; layout: Layout } => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return { detail: saved.detail === true, layout: saved.layout === "tile" ? "tile" : "list" };
  } catch {
    return { detail: false, layout: "list" };
  }
};

/** Remembers the viewer's choice in this browser. */
export function useViewPrefs(portal: "leave" | "permission") {
  const key = `${portal}-view`;
  const [prefs, setPrefs] = useState(() => readPrefs(key));
  const update = (change: Partial<typeof prefs>) => {
    const next = { ...prefs, ...change };
    setPrefs(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* storage blocked: the choice lasts until the page is closed */
    }
  };
  return {
    ...prefs,
    setDetail: (detail: boolean) => update({ detail }),
    setLayout: (layout: Layout) => update({ layout }),
  };
}

export function ViewToggle({
  view, withLayout,
}: {
  view: ReturnType<typeof useViewPrefs>;
  /** Show the List / Tile choice for the staff records. */
  withLayout?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={view.detail}
        onClick={() => view.setDetail(!view.detail)}
        className={`flex items-center gap-2 rounded-md text-sm font-medium ${RING}`}
      >
        <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${view.detail ? "bg-primary" : "bg-muted-foreground/30"}`}>
          <span className={`h-4 w-4 rounded-full bg-background shadow transition-transform duration-200 ${view.detail ? "translate-x-4" : ""}`} />
        </span>
        Detail
      </button>
      {view.detail && withLayout && (
        <Segmented
          label="Detail layout"
          value={view.layout}
          options={[{ value: "list", label: "List" }, { value: "tile", label: "Tile" }]}
          onChange={view.setLayout}
        />
      )}
    </div>
  );
}

/* ── History records as tiles (full cards) or as a compact list ─────── */
export function useRecordsView(portal: "leave" | "permission") {
  const key = `${portal}-records`;
  const [mode, setMode] = useState<Layout>(() => {
    try {
      return localStorage.getItem(key) === "list" ? "list" : "tile";
    } catch {
      return "tile";
    }
  });
  const change = (next: Layout) => {
    setMode(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      /* storage blocked: the choice lasts until the page is closed */
    }
  };
  return [mode, change] as const;
}

export function RecordsSwitch({ mode, onChange }: { mode: Layout; onChange: (mode: Layout) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground">View as</span>
      <Segmented
        label="View records as"
        value={mode}
        options={[{ value: "tile", label: "Tile" }, { value: "list", label: "List" }]}
        onChange={onChange}
      />
    </div>
  );
}

export interface RecordRow {
  date: string;
  type: string;
  amount: string;
  status: string;
  reason?: string;
  /** Formatted date + time the request was submitted. */
  applied?: string;
}

const statusTone = (status: string) =>
  status === "APPROVED"
    ? "text-emerald-600 dark:text-emerald-400"
    : status === "REJECTED"
    ? "text-red-600 dark:text-red-400"
    : "text-amber-600 dark:text-amber-400";

const COLUMNS = "sm:grid-cols-[11rem_minmax(0,1fr)_5rem_9rem_1rem]";

export function Records<T extends { id: string | number }>({
  mode, items, row, card,
}: {
  mode: Layout;
  items: T[];
  row: (item: T) => RecordRow;
  /** The full card, with its actions. */
  card: (item: T, index: number) => ReactNode;
}) {
  const [openId, setOpenId] = useState<T["id"] | null>(null);

  if (mode === "tile") {
    return <div className="grid items-start gap-3 lg:grid-cols-2">{items.map(card)}</div>;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className={`hidden gap-3 bg-muted/50 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid ${COLUMNS}`} aria-hidden="true">
        <span>Date</span>
        <span>Type and reason</span>
        <span className="text-right">Duration</span>
        <span>Status</span>
      </div>
      <ul className="divide-y divide-border">
        {items.map((item, index) => {
          const r = row(item);
          const open = openId === item.id;
          const status = r.status.charAt(0) + r.status.slice(1).toLowerCase().replace(/_/g, " ");
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : item.id)}
                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:ring-inset ${COLUMNS} ${RING}`}
              >
                <span className="font-medium tabular-nums">{r.date}</span>
                <span className="min-w-0">
                  <span className="block truncate">{r.type}</span>
                  {r.reason && <span className="block truncate text-xs text-muted-foreground">{r.reason}</span>}
                  {r.applied && <span className="block text-[11px] text-muted-foreground">Applied on {r.applied}</span>}
                </span>
                <span className="text-right tabular-nums">{r.amount}</span>
                <span className={`text-xs font-semibold ${statusTone(r.status)}`}>{status}</span>
                <ChevronRight className={`hidden h-4 w-4 text-muted-foreground transition-transform sm:block ${open ? "rotate-90" : ""}`} aria-hidden="true" />
              </button>
              {open && <div className="border-t border-border bg-muted/20 p-3">{card(item, index)}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}