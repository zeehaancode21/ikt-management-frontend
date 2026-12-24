// src/components/ExcelActions.tsx  (NEW FILE)
// "View" opens the filtered records as a sheet on screen; "Export" downloads them as .xlsx.
import { useState } from "react";
import { Download, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";

export interface SheetColumn {
  header: string;
  /** Column width in characters. */
  width: number;
  /** "date" values are "yyyy-MM-dd"; they become real Excel dates. */
  type?: "date" | "number";
}

export type SheetValue = string | number | null | undefined;

const showDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

const show = (value: SheetValue, column: SheetColumn) =>
  value === null || value === undefined || value === "" ? "" : column.type === "date" ? showDate(String(value)) : String(value);

/** Excel stores dates as days since 30 Dec 1899. */
const toSerial = (value: string) => {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
};

async function download(columns: SheetColumn[], rows: SheetValue[][], fileName: string, sheetName: string) {
  const XLSX = await import("xlsx"); // loaded only when someone clicks Export
  const data = rows.map((row) =>
    row.map((value, i) =>
      columns[i].type === "date" && value ? { t: "n", v: toSerial(String(value)), z: "dd mmm yyyy" } : value ?? ""
    )
  );
  const ws = XLSX.utils.aoa_to_sheet([columns.map((c) => c.header), ...data]);
  ws["!cols"] = columns.map((c) => ({ wch: c.width }));
  ws["!autofilter"] = { ref: ws["!ref"]! };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${fileName.replace(/[^\p{L}\p{N} ._-]+/gu, "_")}.xlsx`);
}

export function ExcelActions({
  columns, rows, fileName, sheetName,
}: {
  columns: SheetColumn[];
  rows: SheetValue[][];
  /** Without the .xlsx ending. */
  fileName: string;
  sheetName: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const empty = rows.length === 0;

  const save = async () => {
    setBusy(true);
    try {
      await download(columns, rows, fileName, sheetName);
    } catch {
      toast({ title: "Export failed", description: "The Excel file couldn't be created. Please try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex gap-2">
      <Button type="button" size="sm" variant="outline" disabled={empty} onClick={() => setOpen(true)}>
        <Table2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
        View sheet
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={empty || busy} onClick={save}>
        <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
        {busy ? "Exporting…" : "Export Excel"}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>{fileName}</DialogTitle>
            <DialogDescription>{rows.length} record{rows.length !== 1 ? "s" : ""}, matching your current filter.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] overflow-auto border border-border">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th scope="col" className="border border-border px-2 py-1.5 text-xs text-muted-foreground">#</th>
                  {columns.map((c) => (
                    <th key={c.header} scope="col" className="whitespace-nowrap border border-border px-3 py-1.5 text-left font-semibold">{c.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r} className="even:bg-muted/30">
                    <td className="border border-border px-2 py-1.5 text-center text-xs text-muted-foreground">{r + 1}</td>
                    {row.map((value, i) => (
                      <td
                        key={i}
                        className={`border border-border px-3 py-1.5 align-top ${
                          columns[i].type === "number" ? "text-right tabular-nums" : columns[i].width > 30 ? "min-w-[14rem] break-words" : "whitespace-nowrap"
                        }`}
                      >
                        {show(value, columns[i])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <Button type="button" size="sm" disabled={busy} onClick={save}>
              <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {busy ? "Exporting…" : "Export Excel"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}