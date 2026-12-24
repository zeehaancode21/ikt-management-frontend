// src/pages/AnnualRecord.tsx  (NEW FILE)
// Owner only: one employee's leave and permission record for a whole year.
import { useCallback, useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import api from "@/lib/api";
import { FullSpinner } from "@/components/Spinner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface Leave {
  id: number;
  fromDate: string;
  toDate?: string;
  dateType?: string;
  halfSession?: string;
  hours?: number;
  leaveType?: string;
  status: string;
  days?: number;
  reason?: string;
  surplusPermission?: boolean;
}

interface Permission {
  id: number;
  date: string;
  startTime?: string;
  endTime?: string;
  hours?: number;
  permissionType?: string;
  status: string;
  reason?: string;
}

interface Row {
  key: string;
  kind: "Leave" | "Permission";
  date: string;
  period: string;
  type: string;
  amount: string;
  status: string;
  reason: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A leave/permission with a change request waiting is still approved on its original dates.
const isApproved = (s: string) => s === "APPROVED" || s === "REAPPROVAL_PENDING";

const num = (n: number) => String(Math.round(n * 100) / 100);
const words = (s?: string) =>
  s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : "";
const shortDate = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const sum = <T,>(list: T[], pick: (x: T) => number | undefined) =>
  list.reduce((total, x) => total + (pick(x) || 0), 0);

const statusClass = (s: string) =>
  s === "APPROVED"
    ? "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400"
    : s === "REJECTED"
    ? "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400"
    : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400";

const toRows = (leaves: Leave[], permissions: Permission[]): Row[] =>
  [
    ...leaves.map((l): Row => ({
      key: `L${l.id}`,
      kind: "Leave",
      date: l.fromDate,
      period:
        l.toDate && l.toDate !== l.fromDate
          ? `${shortDate(l.fromDate)} – ${shortDate(l.toDate)}`
          : shortDate(l.fromDate),
      type:
        (l.surplusPermission ? "From permission hours" : words(l.leaveType) || "Leave") +
        (l.dateType === "HALF_DAY" ? " (half day)" : ""),
      amount: l.dateType === "SHORT_LEAVE" && l.hours ? `${num(l.hours)} h` : `${num(l.days || 0)} d`,
      status: l.status,
      reason: l.reason || "",
    })),
    ...permissions.map((p): Row => ({
      key: `P${p.id}`,
      kind: "Permission",
      date: p.date,
      period:
        shortDate(p.date) +
        (p.startTime && p.endTime ? `, ${p.startTime.slice(0, 5)}–${p.endTime.slice(0, 5)}` : ""),
      type: words(p.permissionType) || "Permission",
      amount: `${num(p.hours || 0)} h`,
      status: p.status,
      reason: p.reason || "",
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

const downloadCsv = (fileName: string, rows: Row[]) => {
  // The leading quote stops spreadsheet apps running a reason like "=1+1" as a formula.
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const lines = [
    ["Date", "Record", "Period", "Type", "Duration", "Status", "Reason"],
    ...rows.map((r) => [r.date, r.kind, r.period, r.type, r.amount, words(r.status), r.reason]),
  ];
  const blob = new Blob(["\ufeff" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
};

const Tile = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="rounded-lg border border-border bg-muted/30 px-4 py-3">
    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
    <p className="text-2xl font-bold tabular-nums text-foreground">{value}</p>
    {note && <p className="text-xs text-muted-foreground">{note}</p>}
  </div>
);

const AnnualRecord = () => {
  const thisYear = new Date().getFullYear();
  const [names, setNames] = useState<string[]>([]);
  const [employee, setEmployee] = useState("");
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState<number | null>(null);
  const [kind, setKind] = useState<"All" | "Leave" | "Permission">("All");
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [limit, setLimit] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Ignores a slow reply for an employee who is no longer selected.
  const latest = useRef(0);

  useEffect(() => {
    api
      .get<string[]>("/employees/name")
      .then(({ data }) => setNames([...data].sort((a, b) => a.localeCompare(b))))
      .catch(() => setError("Couldn't load the employee list. Refresh the page to try again."));
  }, []);

  const load = useCallback(async (name: string) => {
    const request = ++latest.current;
    setLoading(true);
    setError("");
    try {
      const params = { employeeName: name };
      const [l, p, q] = await Promise.all([
        api.get<Leave[]>("/leaves/employee", { params }),
        api.get<Permission[]>("/permissions/employee", { params }),
        api.get<{ leaveLimit: number }>("/leaves/leave-limit", { params }),
      ]);
      if (request !== latest.current) return;
      setLeaves(l.data);
      setPermissions(p.data);
      setLimit(q.data.leaveLimit);
    } catch {
      if (request === latest.current) setError(`Couldn't load records for ${name}.`);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, []);

  const select = (name: string) => {
    setEmployee(name);
    setMonth(null);
    load(name);
  };

  const years = Array.from(
    new Set([
      thisYear,
      ...leaves.map((l) => Number(l.fromDate?.slice(0, 4))),
      ...permissions.map((p) => Number(p.date?.slice(0, 4))),
    ])
  )
    .filter(Boolean)
    .sort((a, b) => b - a);

  const yearLeaves = leaves.filter((l) => l.fromDate?.startsWith(`${year}-`));
  const yearPermissions = permissions.filter((p) => p.date?.startsWith(`${year}-`));
  const okLeaves = yearLeaves.filter((l) => isApproved(l.status));
  const okPermissions = yearPermissions.filter((p) => isApproved(p.status));

  const taken = sum(okLeaves, (l) => l.days);
  const pending = [...yearLeaves, ...yearPermissions].filter(
    (r) => r.status === "PENDING" || r.status === "REAPPROVAL_PENDING"
  ).length;

  // A leave that runs into the next month is counted in the month it starts.
  const monthly = MONTHS.map((label, i) => {
    const mm = `${year}-${String(i + 1).padStart(2, "0")}`;
    const ml = okLeaves.filter((l) => l.fromDate.startsWith(mm));
    const mp = okPermissions.filter((p) => p.date.startsWith(mm));
    const of = (t: string) => sum(ml.filter((l) => l.leaveType === t), (l) => l.days);
    return {
      label,
      values: [of("CASUAL"), of("SICK"), of("EARNED"), sum(ml, (l) => l.days), mp.length, sum(mp, (p) => p.hours)],
    };
  });
  const totals = monthly[0].values.map((_, c) => sum(monthly, (m) => m.values[c]));

  const rows = toRows(yearLeaves, yearPermissions).filter(
    (r) =>
      (kind === "All" || r.kind === kind) &&
      (month === null || Number(r.date.slice(5, 7)) === month + 1)
  );

  return (
    <section className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-full max-w-xs space-y-2">
          <Label htmlFor="annual-employee">Employee</Label>
          <Select value={employee} onValueChange={select}>
            <SelectTrigger id="annual-employee">
              <SelectValue placeholder="Choose an employee" />
            </SelectTrigger>
            <SelectContent>
              {names.map((n) => (
                <SelectItem key={n} value={n}>{n}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-32 space-y-2">
          <Label htmlFor="annual-year">Year</Label>
          <Select value={String(year)} onValueChange={(v) => { setYear(Number(v)); setMonth(null); }}>
            <SelectTrigger id="annual-year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {employee && !loading && !error && (
          <Button
            variant="outline"
            onClick={() => downloadCsv(`${employee}-${year}.csv`, toRows(yearLeaves, yearPermissions))}
          >
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            Download year
          </Button>
        )}
      </div>

      {error ? (
        <div role="alert" className="space-y-2 text-sm text-red-600">
          <p>{error}</p>
          {employee && <Button size="sm" variant="outline" onClick={() => load(employee)}>Retry</Button>}
        </div>
      ) : !employee ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Choose an employee to see their yearly record.
        </p>
      ) : loading ? (
        <div className="flex justify-center py-8"><FullSpinner /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Leave taken" value={`${num(taken)} d`} note={year === thisYear && limit !== null ? `of ${limit} d a year` : undefined} />
            {year === thisYear && limit !== null && (
              <Tile label={taken > limit ? "Over limit" : "Leave left"} value={`${num(Math.abs(limit - taken))} d`} />
            )}
            <Tile label="Permission used" value={`${num(totals[5])} h`} note={`${totals[4]} approved requests`} />
            <Tile label="Awaiting decision" value={String(pending)} />
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[560px] text-sm">
              <caption className="px-3 py-2 text-left text-xs text-muted-foreground">
                Approved only. Select a month to list just its records.
              </caption>
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  {["Month", "Casual", "Sick", "Earned", "Leave days", "Permissions", "Hours"].map((h, i) => (
                    <th key={h} scope="col" className={`px-3 py-2 ${i ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthly.map((m, i) => (
                  <tr key={m.label} className={`border-t border-border ${month === i ? "bg-primary/10" : ""}`}>
                    <th scope="row" className="px-3 py-1.5 text-left">
                      <button
                        type="button"
                        aria-pressed={month === i}
                        className="font-medium underline-offset-2 hover:underline"
                        onClick={() => setMonth(month === i ? null : i)}
                      >
                        {m.label}
                      </button>
                    </th>
                    {m.values.map((v, c) => (
                      <td key={c} className="px-3 py-1.5 text-right tabular-nums">{v ? num(v) : "–"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-border font-bold">
                <tr>
                  <th scope="row" className="px-3 py-2 text-left">Total</th>
                  {totals.map((v, c) => (
                    <td key={c} className="px-3 py-2 text-right tabular-nums">{num(v)}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {(["All", "Leave", "Permission"] as const).map((k) => (
                <Button key={k} size="sm" variant={kind === k ? "default" : "outline"} aria-pressed={kind === k} onClick={() => setKind(k)}>
                  {k}
                </Button>
              ))}
              <span className="text-sm text-muted-foreground">
                {rows.length} records · {month === null ? "whole year" : MONTHS[month]} {year}
              </span>
            </div>
            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No records for this selection.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {rows.map((r) => (
                  <li key={r.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
                    <span className="w-44 font-medium">{r.period}</span>
                    <span className="min-w-0 flex-1">
                      {r.kind} · {r.type} · {r.amount}
                      {r.reason && <span className="block break-words text-xs text-muted-foreground">{r.reason}</span>}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusClass(r.status)}`}>
                      {words(r.status)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
};

export default AnnualRecord;