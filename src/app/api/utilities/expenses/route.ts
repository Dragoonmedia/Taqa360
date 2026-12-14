import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  utilAuth, isResponse, rowsOf, intOrNull, textOrNull, money, dateOrNull, computeAmounts, bad, fail, type UtilCtx,
} from "@/lib/utilities";
import { deleteObject, storageReady } from "@/lib/storage";

export const dynamic = "force-dynamic";

const SOURCES = ["petty_cash", "alkawthar", "direct"];
const MAX_ROWS = 5000;

// سجل المصروفات بفلاتر كاملة. المصروفات بتظهر لكل مستخدمي المرافق (حسب طلبك).
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.expenses" });
  if (isResponse(ctx)) return ctx;
  try {
    const sp = new URL(req.url).searchParams;
    const from = dateOrNull(sp.get("from"));
    const to = dateOrNull(sp.get("to"));
    const areaId = intOrNull(sp.get("area_id"));
    const siteId = intOrNull(sp.get("site_id"));
    const cc = intOrNull(sp.get("cost_center_id"));
    const recon = intOrNull(sp.get("reconciliation_id"));
    const meterId = intOrNull(sp.get("meter_id"));
    const source = SOURCES.includes(sp.get("source") || "") ? sp.get("source") : null;
    const type = textOrNull(sp.get("expense_type"), 120);
    const q = textOrNull(sp.get("q"), 120);
    const like = q ? `%${q.replace(/[%_]/g, "")}%` : null;

    const rows = rowsOf(
      await db.execute(sql`
        WITH RECURSIVE sub AS (
          SELECT id FROM areas WHERE id = ${areaId}
          UNION SELECT a.id FROM areas a JOIN sub ON a.parent_id = sub.id
        )
        SELECT e.id, e.source, e.reconciliation_id, e.cost_center_id, e.site_id, e.meter_id,
          COALESCE(s.area_id, e.area_id) AS area_id,
          to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date, e.expense_type, e.description, e.vendor, e.invoice_no,
          e.gross_amount::float AS gross_amount, e.tax_rate::float AS tax_rate, e.tax_amount::float AS tax_amount,
          e.markup_amount::float AS markup_amount, e.vat_amount::float AS vat_amount, e.net_amount::float AS net_amount,
          e.drive_link, e.notes, e.import_batch_id, e.created_by,
          s.name AS site_name, a.name AS area_name, c.name AS cost_center_name, r.recon_no, r.status AS recon_status,
          m.meter_number, m.meter_type,
          (SELECT COUNT(*)::int FROM attachments t WHERE t.entity_type = 'expense' AND t.entity_id = e.id) AS files_count
        FROM expenses e
        LEFT JOIN sites s ON s.id = e.site_id
        LEFT JOIN areas a ON a.id = COALESCE(s.area_id, e.area_id)
        LEFT JOIN cost_centers c ON c.id = e.cost_center_id
        LEFT JOIN reconciliations r ON r.id = e.reconciliation_id
        LEFT JOIN meters m ON m.id = e.meter_id
        WHERE COALESCE(e.tenant_id,'master') = ${ctx.tenant} AND e.is_deleted = 0
          AND (${from}::date IS NULL OR e.expense_date >= ${from}::date)
          AND (${to}::date IS NULL OR e.expense_date <= ${to}::date)
          AND (${areaId}::int IS NULL OR COALESCE(s.area_id, e.area_id) IN (SELECT id FROM sub))
          AND (${siteId}::int IS NULL OR e.site_id = ${siteId})
          AND (${cc}::int IS NULL OR e.cost_center_id = ${cc})
          AND (${recon}::int IS NULL OR e.reconciliation_id = ${recon})
          AND (${meterId}::int IS NULL OR e.meter_id = ${meterId})
          AND (${source}::text IS NULL OR e.source = ${source})
          AND (${type}::text IS NULL OR e.expense_type = ${type})
          AND (${like}::text IS NULL OR e.description ILIKE ${like} OR e.vendor ILIKE ${like} OR e.invoice_no ILIKE ${like})
        ORDER BY e.expense_date DESC NULLS LAST, e.id DESC
        LIMIT ${MAX_ROWS + 1}`)
    );
    const truncated = rows.length > MAX_ROWS;
    return NextResponse.json({ rows: truncated ? rows.slice(0, MAX_ROWS) : rows, truncated });
  } catch (e) {
    return fail(e);
  }
}

/** يتأكد من الاستعاضة والموقع والعداد ويرجّع القيم المرتبطة */
async function resolveLinks(ctx: UtilCtx, body: any, cur: any = {}) {
  const reconId = body.reconciliation_id === undefined ? cur.reconciliation_id ?? null : intOrNull(body.reconciliation_id);
  let costCenterId = body.cost_center_id === undefined ? cur.cost_center_id ?? null : intOrNull(body.cost_center_id);
  let source = SOURCES.includes(body.source) ? body.source : cur.source || "direct";
  if (reconId) {
    const r = rowsOf(
      await db.execute(sql`SELECT id, cost_center_id, status FROM reconciliations
        WHERE id = ${reconId} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!r) return { error: "الاستعاضة مش موجودة" };
    if (r.status === "reimbursed") return { error: "الاستعاضة اتصرفت ومقفولة، مينفعش تضيف أو تعدّل بنودها" };
    costCenterId = r.cost_center_id; // البند بيورث مركز التكلفة من الاستعاضة
    source = "petty_cash";
  } else if (costCenterId) {
    const c = rowsOf(
      await db.execute(sql`SELECT id FROM cost_centers WHERE id = ${costCenterId} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!c) return { error: "مركز التكلفة مش موجود" };
  }

  const siteId = body.site_id === undefined ? cur.site_id ?? null : intOrNull(body.site_id);
  let areaId = body.area_id === undefined ? cur.area_id ?? null : intOrNull(body.area_id);
  if (siteId) {
    const s = rowsOf(
      await db.execute(sql`SELECT id, area_id FROM sites WHERE id = ${siteId} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!s) return { error: "الموقع مش موجود" };
    if (siteId !== cur.site_id && ctx.allowed !== null && !ctx.allowed.includes(s.area_id)) {
      return { error: "الموقع خارج صلاحيتك" };
    }
    areaId = s.area_id;
  }
  const meterId = body.meter_id === undefined ? cur.meter_id ?? null : intOrNull(body.meter_id);
  if (meterId) {
    const m = rowsOf(await db.execute(sql`SELECT id, site_id FROM meters WHERE id = ${meterId}`))[0];
    if (!m || (siteId && m.site_id !== siteId)) return { error: "العداد مش تابع للموقع المختار" };
  }
  return { reconId, costCenterId, source, siteId, areaId, meterId };
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const links = await resolveLinks(ctx, body);
    if ("error" in links) return bad(links.error as string);
    const a = computeAmounts(body);
    if (!a.gross && !textOrNull(body.description)) return bad("اكتب المبلغ أو البيان");
    const row = rowsOf(
      await db.execute(sql`INSERT INTO expenses
          (tenant_id, source, reconciliation_id, cost_center_id, site_id, area_id, meter_id, expense_date, expense_type,
           description, vendor, invoice_no, gross_amount, tax_rate, tax_amount, markup_amount, vat_amount, net_amount,
           drive_link, notes, created_by)
        VALUES (${ctx.tenant}, ${links.source}, ${links.reconId}, ${links.costCenterId}, ${links.siteId}, ${links.areaId},
          ${links.meterId}, ${dateOrNull(body.expense_date)}, ${textOrNull(body.expense_type, 120)},
          ${textOrNull(body.description, 1000)}, ${textOrNull(body.vendor, 150)}, ${textOrNull(body.invoice_no, 80)},
          ${a.gross}, ${a.taxRate}, ${a.tax}, ${a.markup}, ${a.vat}, ${a.net},
          ${textOrNull(body.drive_link, 500)}, ${textOrNull(body.notes, 1000)}, ${ctx.user.name || ctx.user.username})
        RETURNING id`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

async function loadExpense(ctx: UtilCtx, id: number | null) {
  if (!id) return null;
  return rowsOf(
    await db.execute(sql`SELECT e.*, r.status AS recon_status FROM expenses e
      LEFT JOIN reconciliations r ON r.id = e.reconciliation_id
      WHERE e.id = ${id} AND COALESCE(e.tenant_id,'master') = ${ctx.tenant} AND e.is_deleted = 0`)
  )[0];
}

export async function PUT(req: NextRequest) {
  const ctx = await utilAuth(req, { write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const cur = await loadExpense(ctx, intOrNull(body.id));
    if (!cur) return bad("البند مش موجود", 404);
    if (cur.recon_status === "reimbursed") return bad("البند تابع لاستعاضة اتصرفت ومقفولة");
    const links = await resolveLinks(ctx, body, cur);
    if ("error" in links) return bad(links.error as string);
    const merged = {
      gross_amount: body.gross_amount ?? cur.gross_amount,
      tax_rate: body.tax_rate === undefined ? cur.tax_rate : body.tax_rate,
      tax_amount: body.tax_amount === undefined ? cur.tax_amount : body.tax_amount,
      markup_amount: body.markup_amount ?? cur.markup_amount,
      vat_amount: body.vat_amount ?? cur.vat_amount,
      recalc_tax: body.recalc_tax,
    };
    const a = computeAmounts(merged);
    const pick = (k: string, max = 500) => (body[k] === undefined ? cur[k] : textOrNull(body[k], max));
    await db.execute(sql`UPDATE expenses SET
        source = ${links.source}, reconciliation_id = ${links.reconId}, cost_center_id = ${links.costCenterId},
        site_id = ${links.siteId}, area_id = ${links.areaId}, meter_id = ${links.meterId},
        expense_date = ${body.expense_date === undefined ? cur.expense_date : dateOrNull(body.expense_date)},
        expense_type = ${pick("expense_type", 120)}, description = ${pick("description", 1000)},
        vendor = ${pick("vendor", 150)}, invoice_no = ${pick("invoice_no", 80)},
        gross_amount = ${a.gross}, tax_rate = ${a.taxRate}, tax_amount = ${a.tax},
        markup_amount = ${a.markup}, vat_amount = ${a.vat}, net_amount = ${a.net},
        drive_link = ${pick("drive_link", 500)}, notes = ${pick("notes", 1000)}
      WHERE id = ${cur.id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const cur = await loadExpense(ctx, intOrNull(new URL(req.url).searchParams.get("id")));
    if (!cur) return bad("البند مش موجود", 404);
    if (cur.recon_status === "reimbursed") return bad("البند تابع لاستعاضة اتصرفت ومقفولة");
    const files = rowsOf(
      await db.execute(sql`SELECT id, object_key FROM attachments WHERE entity_type = 'expense' AND entity_id = ${cur.id}`)
    );
    if (files.length && storageReady()) {
      for (const f of files as any[]) await deleteObject(f.object_key).catch(() => null);
    }
    await db.execute(sql`DELETE FROM attachments WHERE entity_type = 'expense' AND entity_id = ${cur.id}`);
    await db.execute(sql`UPDATE expenses SET is_deleted = 1 WHERE id = ${cur.id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
