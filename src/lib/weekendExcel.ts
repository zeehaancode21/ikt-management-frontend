import { format, parseISO } from "date-fns";

/** The fields the weekend attendance screens display. */
export interface WeekendExcelRecord {
  employeeName: string;
  date: string; // yyyy-MM-dd
  checkInTime: string | null;
  checkOutTime: string | null;
  totalHours: number | null;
  status: "CHECKED_IN" | "CHECKED_OUT";
  client?: string | null;
  project?: string | null;
}

/** Excel stores date/time as days since 30 Dec 1899. Uses the date's local (on-screen) clock values. */
const toSerial = (d: Date) =>
  (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) -
    Date.UTC(1899, 11, 30)) /
  86_400_000;

type Cell = string | number | null | { t: "n"; v: number; z: string };

const dateCell = (d: Date, z: string): Cell => (Number.isNaN(d.getTime()) ? "" : { t: "n", v: toSerial(d), z });

/** Server times carry no zone and are UTC — same rule the screens use. */
const timeCell = (iso: string | null): Cell => {
  if (!iso) return null;
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(iso);
  return dateCell(parseISO(/T/.test(iso) && !hasZone ? `${iso}Z` : iso), "hh:mm AM/PM");
};

export async function downloadWeekendExcel(
  records: WeekendExcelRecord[],
  fileName: string,
  { withClientProject = false }: { withClientProject?: boolean } = {},
) {
  const XLSX = await import("xlsx"); // loaded only when someone clicks download

  const header = [
    "Employee", "Date", "Day", "Check In", "Check Out", "Hours",
    ...(withClientProject ? ["Client / Project"] : []),
    "Status",
  ];

  const rows: Cell[][] = records.map((r) => {
    const day = parseISO(r.date);
    return [
      r.employeeName,
      dateCell(day, "dd mmm yyyy"),
      Number.isNaN(day.getTime()) ? "" : format(day, "EEEE"),
      timeCell(r.checkInTime),
      timeCell(r.checkOutTime),
      r.totalHours === null || r.totalHours === undefined ? null : { t: "n", v: r.totalHours, z: "0.00" },
      ...(withClientProject ? [[r.client, r.project].filter(Boolean).join(" / ")] : []),
      r.status === "CHECKED_OUT" ? "Completed" : "In Progress",
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws["!cols"] = header.map((h) => ({ wch: h === "Employee" || h === "Client / Project" ? 28 : 14 }));
  ws["!autofilter"] = { ref: ws["!ref"]! };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Weekend Attendance");
  const safe = fileName.replace(/[^\p{L}\p{N} ._-]+/gu, "_");
  XLSX.writeFile(wb, `${safe}.xlsx`);
}