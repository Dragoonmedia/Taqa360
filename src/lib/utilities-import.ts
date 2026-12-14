// قراءة ملفات الإكسل القديمة في المتصفح (الملف مبيترفعش للسيرفر — بس البيانات بعد المراجعة)
// الأنواع: شيت الاستعاضة (Petty Cash) — ملخص الكوثر — شيت Data (المواقع والعدادات)
// شيتات "فاتورة" و"شحن" بتتعرف بس هتتستورد في مرحلة القراءات.
import * as XLSX from "xlsx";

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];

export interface ParsedLine {
  expense_date: string | null;
  date_guessed?: boolean;
  site_name: string | null;
  area_name: string | null;
  expense_type: string | null;
  description: string | null;
  gross_amount: number;
  tax_amount: number;
  net_amount: number;
  markup_amount?: number;
  vat_amount?: number;
}

export interface ParsedRecon {
  sheet: string;
  recon_no: string | null;
  period_from: string | null;
  period_to: string | null;
  branch: string | null;
  cash_on_hand: number | null;
  lines: ParsedLine[];
}

export interface ParsedSite {
  name: string;
  area_name: string | null;
  meters: { meter_type: string; meter_number: string | null; billing_type: string }[];
}

export type ParsedPart =
  | { kind: "petty_cash"; sheet: string; recon: ParsedRecon }
  | { kind: "alkawthar"; sheet: string; lines: ParsedLine[]; title: string | null }
  | { kind: "sites"; sheet: string; sites: ParsedSite[] }
  | { kind: "later"; sheet: string; label: string };

/** تطبيع نص للمقارنة */
export function norm(s: unknown): string {
  return String(s ?? "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ً-ْـ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** نفس تطبيع السيرفر لأسماء المواقع (بيشيل كلمة "مقر" من الأول) */
export function normSite(s: unknown): string {
  return norm(s).replace(/^(مقر|موقع)\s+/, "");
}

const text = (v: Cell): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s ? s : null;
};

const num = (v: Cell): number | null => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** تاريخ إكسل (رقم مسلسل أو نص) → YYYY-MM-DD */
export function excelDate(v: Cell): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return null;
    return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export function readWorkbook(buf: ArrayBuffer): { name: string; grid: Grid }[] {
  const wb = XLSX.read(buf, { type: "array", cellDates: false, cellFormula: false, cellHTML: false });
  return wb.SheetNames.map((name) => ({
    name,
    grid: XLSX.utils.sheet_to_json<Cell[]>(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: true }) as Grid,
  }));
}

function findCell(grid: Grid, pred: (s: string) => boolean, maxRows = grid.length): [number, number] | null {
  for (let r = 0; r < Math.min(grid.length, maxRows); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const s = text(row[c]);
      if (s && pred(s)) return [r, c];
    }
  }
  return null;
}

function rightOf(grid: Grid, pos: [number, number] | null): Cell {
  if (!pos) return null;
  const row = grid[pos[0]] || [];
  for (let c = pos[1] + 1; c < row.length; c++) if (row[c] !== null && row[c] !== "") return row[c];
  return null;
}

function rowHas(row: Cell[], ...needles: string[]) {
  const cells = row.map((c) => norm(c));
  return needles.every((n) => cells.some((c) => c.includes(norm(n))));
}

function colOf(header: Cell[], ...names: string[]): number {
  const cells = header.map((c) => norm(c));
  for (const n of names) {
    const i = cells.findIndex((c) => c === norm(n));
    if (i >= 0) return i;
  }
  for (const n of names) {
    const i = cells.findIndex((c) => c && c.includes(norm(n)));
    if (i >= 0) return i;
  }
  return -1;
}

// ═════════════ الاستعاضة ═════════════
function parsePettyCash(sheet: string, grid: Grid): ParsedRecon | null {
  const hRow = grid.findIndex((row) => row && rowHas(row, "البيان") && (rowHas(row, "اجمالي التكلفه") || rowHas(row, "اجمالى التكلفه")));
  if (hRow < 0) return null;
  const h = grid[hRow];
  const col = {
    date: colOf(h, "التاريخ"),
    site: colOf(h, "المقر"),
    area: colOf(h, "المنطقة"),
    type: colOf(h, "المصروف"),
    desc: colOf(h, "البيان / الوصف", "البيان"),
    gross: colOf(h, "أجمالى التكلفة", "إجمالي التكلفة", "اجمالي التكلفة"),
    tax: colOf(h, "خصم الضريبة"),
    net: colOf(h, "صافى التكلفة", "صافي التكلفة"),
  };
  const noPos = findCell(grid, (s) => /^NO\s*:/i.test(s), hRow + 1);
  const noCell = noPos ? text(grid[noPos[0]][noPos[1]]) : null;
  const reconNo = noCell ? noCell.replace(/^NO\s*:\s*/i, "").trim() || text(rightOf(grid, noPos)) : null;
  const from = excelDate(rightOf(grid, findCell(grid, (s) => s.toUpperCase() === "FROM", hRow + 1)));
  const to = excelDate(rightOf(grid, findCell(grid, (s) => s.toUpperCase() === "TO", hRow + 1)));
  const branch = text(rightOf(grid, findCell(grid, (s) => /^branch\s*:?$/i.test(s), hRow + 1)));

  const lines: ParsedLine[] = [];
  let cash: number | null = null;
  let lastDate: string | null = null;
  for (let r = hRow + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const joined = row.map((c) => String(c ?? "")).join(" ").toUpperCase();
    if (joined.includes("CASH ON HAND")) {
      const c = row.findIndex((v) => String(v ?? "").trim().toUpperCase() === "CASH ON HAND");
      for (let k = c + 1; c >= 0 && k < row.length; k++) {
        const n = num(row[k]);
        if (n !== null) { cash = n; break; }
      }
      continue;
    }
    if (joined.includes("FINAL BALANCE")) continue;
    if (joined.includes("DIFFERENCE")) break;
    const desc = col.desc >= 0 ? text(row[col.desc]) : null;
    const site = col.site >= 0 ? text(row[col.site]) : null;
    const gross = col.gross >= 0 ? num(row[col.gross]) : null;
    const date = col.date >= 0 ? excelDate(row[col.date]) : null;
    const type = col.type >= 0 ? text(row[col.type]) : null;
    // صف الإجمالي: رقم من غير بيان ولا تاريخ ولا مقر
    if (gross !== null && !desc && !date && !site && !type) continue;
    if ((gross === null || gross === 0) && !desc) continue;
    const tax = col.tax >= 0 ? num(row[col.tax]) ?? 0 : 0;
    const netCell = col.net >= 0 ? num(row[col.net]) : null;
    const g = gross ?? 0;
    const line: ParsedLine = {
      expense_date: date || lastDate || to || from,
      date_guessed: !date,
      site_name: site,
      area_name: col.area >= 0 ? text(row[col.area]) : null,
      expense_type: type,
      description: desc,
      gross_amount: round2(g),
      tax_amount: round2(tax),
      net_amount: round2(netCell ?? g - tax),
    };
    if (date) lastDate = date;
    lines.push(line);
  }
  return { sheet, recon_no: reconNo, period_from: from, period_to: to, branch, cash_on_hand: cash, lines };
}

// ═════════════ ملخص الكوثر ═════════════
function parseAlkawthar(sheet: string, grid: Grid): { lines: ParsedLine[]; title: string | null } | null {
  const hRow = grid.findIndex((row) => row && rowHas(row, "التكلفه الفعليه"));
  if (hRow < 0) return null;
  const h = grid[hRow];
  const col = {
    date: colOf(h, "التاريخ"),
    type: colOf(h, "نوع المصروف", "المصروف"),
    desc: colOf(h, "البيان / الوصف", "البيان"),
    gross: colOf(h, "التكلفة الفعلية"),
    plus: h.findIndex((c) => /cost\s*\+/i.test(String(c ?? ""))),
    net: colOf(h, "صافى التكلفة", "صافي التكلفة"),
  };
  const titlePos = findCell(grid, (s) => s.includes("الكوثر"), hRow + 1);
  const title = titlePos ? text(grid[titlePos[0]][titlePos[1]]) : null;
  const lines: ParsedLine[] = [];
  for (let r = hRow + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const gross = col.gross >= 0 ? num(row[col.gross]) : null;
    const desc = col.desc >= 0 ? text(row[col.desc]) : null;
    const date = col.date >= 0 ? excelDate(row[col.date]) : null;
    const type = col.type >= 0 ? text(row[col.type]) : null;
    if (!gross) continue;
    if (!desc && !date && !type) continue; // صف الإجمالي
    const plus = col.plus >= 0 ? num(row[col.plus]) : null;
    const net = col.net >= 0 ? num(row[col.net]) : null;
    const markup = plus !== null ? round2(plus - gross) : 0;
    const vat = net !== null && plus !== null ? round2(net - plus) : 0;
    lines.push({
      expense_date: date,
      date_guessed: !date,
      site_name: null,
      area_name: null,
      expense_type: type,
      description: desc,
      gross_amount: round2(gross),
      tax_amount: 0,
      markup_amount: markup,
      vat_amount: vat,
      net_amount: round2(net ?? gross + markup + vat),
    });
  }
  return { lines, title };
}

// ═════════════ شيت Data (المواقع والعدادات) ═════════════
const METER_HEADERS: [string, string][] = [
  ["الكهرباء", "electricity"],
  ["المياه", "water"],
  ["المياة", "water"],
  ["الغاز", "gas"],
  ["الانترنت", "internet"],
  ["التليفون", "phone"],
  ["الهاتف", "phone"],
];

function parseSites(grid: Grid): ParsedSite[] | null {
  const hRow = grid.findIndex((row) => row && rowHas(row, "اسم المقر"));
  if (hRow < 0) return null;
  const h = grid[hRow];
  const sub = grid[hRow + 1] || [];
  if (!sub.some((c) => norm(c).includes("رقم العداد"))) return null;
  const nameCol = colOf(h, "اسم المقر");
  const areaCol = colOf(h, "المنطقة");
  const groups: { type: string; col: number }[] = [];
  h.forEach((c, i) => {
    const s = norm(c);
    const m = METER_HEADERS.find(([label]) => s === norm(label));
    if (m) groups.push({ type: m[1], col: i });
  });
  // عمود "رقم العداد" لكل مجموعة: أول عمود من بداية المجموعة لحد المجموعة اللي بعدها
  const numCols = groups.map((g, gi) => {
    const end = gi + 1 < groups.length ? groups[gi + 1].col : Math.max(h.length, sub.length);
    for (let c = g.col; c < end; c++) if (norm(sub[c]).includes("رقم العداد")) return { type: g.type, col: c };
    return { type: g.type, col: g.col };
  });
  const sites: ParsedSite[] = [];
  for (let r = hRow + 2; r < grid.length; r++) {
    const row = grid[r] || [];
    const name = text(row[nameCol]);
    if (!name) continue;
    const meters: ParsedSite["meters"] = [];
    for (const nc of numCols) {
      const v = text(row[nc.col]);
      if (!v) continue;
      const nv = norm(v);
      if (nv.includes("لا يوجد") || nv === "-") continue;
      if (nv.includes("مطالبه")) meters.push({ meter_type: nc.type, meter_number: null, billing_type: "claim" });
      else meters.push({ meter_type: nc.type, meter_number: v.replace(/\.0$/, ""), billing_type: "postpaid" });
    }
    sites.push({ name, area_name: areaCol >= 0 ? text(row[areaCol]) : null, meters });
  }
  return sites;
}

/** يحلل الملف كله ويرجّع الأجزاء اللي اتعرف عليها */
export function detectParts(sheets: { name: string; grid: Grid }[]): ParsedPart[] {
  const parts: ParsedPart[] = [];
  for (const { name, grid } of sheets) {
    const head = grid.slice(0, 15).map((r) => (r || []).map((c) => String(c ?? "")).join(" ")).join(" ");
    const isKawthar = /الكوثر/.test(head) || /cost\s*\+\s*12/i.test(head);
    if (isKawthar) {
      const k = parseAlkawthar(name, grid);
      if (k && k.lines.length) parts.push({ kind: "alkawthar", sheet: name, lines: k.lines, title: k.title });
      continue;
    }
    if (/petty cash/i.test(head) || grid.some((r) => r && rowHas(r, "البيان") && rowHas(r, "خصم الضريبه"))) {
      const p = parsePettyCash(name, grid);
      if (p) {
        parts.push({ kind: "petty_cash", sheet: name, recon: p });
        continue;
      }
    }
    if (grid.slice(0, 5).some((r) => r && rowHas(r, "اسم المقر") && rowHas(r, "الشهر"))) {
      parts.push({ kind: "later", sheet: name, label: "فواتير شهرية بالقراءات" });
      continue;
    }
    if (grid.slice(0, 5).some((r) => r && rowHas(r, "التاريخ السابق"))) {
      parts.push({ kind: "later", sheet: name, label: "سجل شحن العدادات" });
      continue;
    }
    const sites = parseSites(grid);
    if (sites && sites.length) parts.push({ kind: "sites", sheet: name, sites });
  }
  return parts;
}

export async function sha256(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
