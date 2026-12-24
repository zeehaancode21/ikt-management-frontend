// src/components/PeriodPicker.tsx  (NEW FILE)
// Month / Year toggle used by the history filters on the Leave and Permission pages.
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type Period = "month" | "year";

interface PeriodPickerProps {
  id: string;
  period: Period;
  onPeriodChange: (period: Period) => void;
  /** "yyyy-MM" */
  month: string;
  onMonthChange: (month: string) => void;
  /** "yyyy" */
  year: string;
  onYearChange: (year: string) => void;
  /** Record dates ("yyyy-MM-dd"), used to list the years that have data. */
  dates: (string | undefined)[];
}

export const PeriodPicker = ({
  id, period, onPeriodChange, month, onMonthChange, year, onYearChange, dates,
}: PeriodPickerProps) => {
  const years = Array.from(
    new Set([String(new Date().getFullYear()), year, ...dates.map((d) => d?.slice(0, 4) ?? "")])
  )
    .filter(Boolean)
    .sort()
    .reverse();

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div role="group" aria-label="Filter by month or year" className="inline-flex gap-1 rounded-lg border border-border bg-muted/40 p-1">
        {(["month", "year"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={period === p}
            onClick={() => onPeriodChange(p)}
            className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
              period === p ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {p === "month" ? "Month" : "Year"}
          </button>
        ))}
      </div>

      <div className="w-[180px] space-y-1.5">
        <Label htmlFor={id} className="text-xs">{period === "month" ? "Month" : "Year"}</Label>
        {period === "month" ? (
          <Input id={id} type="month" value={month} onChange={(e) => onMonthChange(e.target.value)} className="h-9" />
        ) : (
          <Select value={year} onValueChange={onYearChange}>
            <SelectTrigger id={id} className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={y}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
};