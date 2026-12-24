// Team leave calendar: a header button (beside "On leave today") that opens a
// month view. Shown only to the calendar owner; the server enforces the same.
import { useCallback, useEffect, useMemo, useState } from "react";
import { addMonths, eachDayOfInterval, endOfMonth, format, getDay, startOfMonth } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import api, { getErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { FullSpinner } from "@/components/Spinner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";

// Must match app.leave-calendar.username on the server (default "noor").
const LEAVE_CALENDAR_USERNAME = "noor";

type State = "APPROVED" | "PENDING" | "CHANGE_REQUESTED";

interface Entry {
  id: number;
  employeeName: string;
  leaveType: string | null;
  dateType: string | null;
  halfSession: string | null;
  hours: number | null;
  fromDate: string;
  toDate: string;
  state: State;
}

interface CalendarData {
  entries: Entry[];
  holidays: { date: string; name: string }[];
}

const STATE_LABEL: Record<State, string> = {
  APPROVED: "Approved",
  PENDING: "Pending",
  CHANGE_REQUESTED: "Change requested",
};

const STATE_STYLE: Record<State, string> = {
  APPROVED: "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  PENDING: "border-dashed border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  CHANGE_REQUESTED: "border-dashed border-violet-500/60 bg-violet-500/15 text-violet-800 dark:text-violet-300",
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const isWeekend = (d: Date) => getDay(d) === 0 || getDay(d) === 6;
const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

const duration = (e: Entry) => {
  if (e.dateType === "HALF_DAY") return e.halfSession === "SECOND_HALF" ? "2nd half" : "1st half";
  if (e.dateType === "SHORT_LEAVE") return `${e.hours ?? 0} hr`;
  return "Full day";
};

const dayText = (value: string) => format(new Date(`${value}T00:00:00`), "d MMM");
const rangeText = (e: Entry) =>
  e.fromDate === e.toDate ? dayText(e.fromDate) : `${dayText(e.fromDate)} – ${dayText(e.toDate)}`;

function LeaveCalendar({ onReview }: { onReview: () => void }) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(() => iso(new Date()));
  const [data, setData] = useState<CalendarData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const monthKey = format(month, "yyyy-MM");

  useEffect(() => {
    let cancelled = false; // ignore late answers when the month is changed quickly
    setData(null);
    setError(null);
    api
      .get<CalendarData>("/leaves/calendar", { params: { month: monthKey } })
      .then((res) => !cancelled && setData(res.data))
      .catch((err) => !cancelled && setError(getErrorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [monthKey, reload]);

  const goTo = useCallback((next: Date) => {
    const first = startOfMonth(next);
    const today = new Date();
    setMonth(first);
    setSelected(iso(format(first, "yyyy-MM") === format(today, "yyyy-MM") ? today : first));
  }, []);

  const days = useMemo(() => eachDayOfInterval({ start: month, end: endOfMonth(month) }), [month]);
  const holidays = useMemo(() => new Map((data?.holidays ?? []).map((h) => [h.date, h.name])), [data]);

  // Who is away on each WORKING day (weekends and holidays are not counted).
  const byDay = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const day of days) {
      const key = iso(day);
      if (isWeekend(day) || holidays.has(key)) continue;
      map.set(key, (data?.entries ?? []).filter((e) => e.fromDate <= key && e.toDate >= key));
    }
    return map;
  }, [data, days, holidays]);

  // For each undecided request: which colleagues are away on the same days.
  const toDecide = useMemo(
    () =>
      (data?.entries ?? [])
        .filter((e) => e.state !== "APPROVED")
        .sort((a, b) => a.fromDate.localeCompare(b.fromDate))
        .map((request) => {
          const others = new Map<string, State>();
          byDay.forEach((list, key) => {
            if (key < request.fromDate || key > request.toDate) return;
            list.forEach((o) => {
              if (o.employeeName === request.employeeName) return;
              if (others.get(o.employeeName) !== "APPROVED") others.set(o.employeeName, o.state);
            });
          });
          return { request, others: [...others] };
        }),
    [data, byDay]
  );

  const selectedList = byDay.get(selected) ?? [];
  const selectedDate = new Date(`${selected}T00:00:00`);
  const leadingBlanks = (getDay(month) + 6) % 7; // Monday-first grid

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" aria-label="Previous month" onClick={() => goTo(addMonths(month, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <h3 className="min-w-[9.5rem] text-center text-sm font-semibold" aria-live="polite">
            {format(month, "MMMM yyyy")}
          </h3>
          <Button variant="outline" size="sm" aria-label="Next month" onClick={() => goTo(addMonths(month, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => goTo(new Date())}>
            Today
          </Button>
          <Button variant="outline" size="sm" aria-label="Refresh" onClick={() => setReload((n) => n + 1)}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {(Object.keys(STATE_LABEL) as State[]).map((s) => (
            <span key={s} className={`rounded border px-2 py-0.5 ${STATE_STYLE[s]}`}>
              {STATE_LABEL[s]}
            </span>
          ))}
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/40 px-4 py-3 text-sm text-destructive">
          {error} Use the refresh button to try again.
        </p>
      ) : !data ? (
        <div className="flex justify-center py-8">
          <FullSpinner />
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border border-border">
            <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-[11px] font-semibold uppercase text-muted-foreground">
              {WEEKDAYS.map((d) => (
                <div key={d} className="py-2">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-px bg-border">
              {Array.from({ length: leadingBlanks }, (_, i) => (
                <div key={`blank-${i}`} className="bg-card" />
              ))}
              {days.map((day) => {
                const key = iso(day);
                const list = byDay.get(key) ?? [];
                const holiday = holidays.get(key);
                const off = isWeekend(day) || !!holiday;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelected(key)}
                    aria-pressed={selected === key}
                    aria-label={`${format(day, "d MMMM")}: ${holiday ?? (off ? "weekend" : `${list.length} on leave or requested`)}`}
                    className={`flex min-h-[64px] min-w-0 flex-col items-stretch justify-start gap-1 p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-[104px] sm:p-1.5 ${
                      off ? "bg-muted" : "bg-card hover:bg-muted/50"
                    } ${selected === key ? "ring-2 ring-inset ring-primary" : ""}`}
                  >
                    <span className={`self-start rounded-full px-1.5 text-xs font-semibold ${key === iso(new Date()) ? "bg-primary text-primary-foreground" : ""}`}>
                      {day.getDate()}
                    </span>
                    {holiday && <span className="truncate text-[10px] text-muted-foreground">{holiday}</span>}
                    {list.slice(0, 3).map((e) => (
                      <span key={`${e.id}-${e.state}`} className={`hidden truncate rounded border px-1 text-[11px] sm:block ${STATE_STYLE[e.state]}`}>
                        {e.employeeName}
                      </span>
                    ))}
                    {list.length > 3 && <span className="hidden text-[10px] text-muted-foreground sm:block">+{list.length - 3} more</span>}
                    {list.length > 0 && (
                      <span className="rounded bg-primary/15 text-center text-[11px] font-semibold sm:hidden">{list.length}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-lg border border-border p-3">
              <h4 className="mb-2 text-sm font-semibold">{format(selectedDate, "EEEE, d MMMM")}</h4>
              {selectedList.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {holidays.get(selected) ?? (isWeekend(selectedDate) ? "Weekend" : "No one is on leave.")}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {selectedList.map((e) => (
                    <li key={`${e.id}-${e.state}`} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{e.employeeName}</p>
                        <p className="text-xs text-muted-foreground">
                          {e.leaveType ? `${titleCase(e.leaveType)} · ` : ""}{duration(e)} · {rangeText(e)}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded border px-2 py-0.5 text-xs ${STATE_STYLE[e.state]}`}>{STATE_LABEL[e.state]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-border p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Awaiting your decision ({toDecide.length})</h4>
                {toDecide.length > 0 && (
                  <Button size="sm" variant="outline" onClick={onReview}>Review in Due</Button>
                )}
              </div>
              {toDecide.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pending requests for this month.</p>
              ) : (
                <ul className="max-h-72 divide-y divide-border overflow-y-auto">
                  {toDecide.map(({ request, others }) => (
                    <li key={`${request.id}-${request.state}`} className="py-2">
                      <p className="text-sm font-medium">
                        {request.employeeName}
                        <span className="font-normal text-muted-foreground"> · {rangeText(request)} · {duration(request)}</span>
                      </p>
                      <p className={`text-xs ${others.length ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                        {others.length
                          ? `Also away: ${others.map(([n, s]) => `${n} (${STATE_LABEL[s].toLowerCase()})`).join(", ")}`
                          : `No overlap with anyone in ${format(month, "MMMM")}.`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function LeaveCalendarButton({ onReview }: { onReview: () => void }) {
  const { name, role } = useAuth();
  const [open, setOpen] = useState(false);

  if (role !== "OWNER" || name?.trim().toLowerCase() !== LEAVE_CALENDAR_USERNAME) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-auto min-h-[46px] gap-2 rounded-full px-3 font-semibold sm:px-4" aria-label="Leave calendar">
          <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="hidden sm:inline">Leave calendar</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-5xl">
        <DialogHeader>
          <DialogTitle>Team leave calendar</DialogTitle>
          <DialogDescription>Who is away, by month, to help with approvals.</DialogDescription>
        </DialogHeader>
        {/* min-w-0 keeps the grid inside the dialog on narrow screens */}
        <div className="min-w-0">
          <LeaveCalendar
            onReview={() => {
              setOpen(false);
              onReview();
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}