import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, money, dateOrNull, bad, fail } from "@/lib/utilities";
import { deleteObject, storageReady } from "@/lib/storage";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const STATUSES = ["open", "submitted", "reimbursed"];

async function load(tenant: string, id: number | null) {
  if (!id) return null;
  return rowsOf(
    await db.execute(sql`SELECT r.*, r.cash_on_hand::float AS cash_on_hand, c.name AS cost_center_name, c.code AS cost_center_code
      FROM reconciliations r JOIN cost_centers c ON c.id = r.cost_center_id
      WHERE r.id = ${id} AND COALESCE(r.tenant_id,'master') = ${tenant}`)
  )[0];
}

// استعاضة واحدة بكل بنودها (للعرض والطباعة)
export async function GET(req: NextRequest, { params }: Ctx) {
  const ctx = await utilAuth(req, { page: "utilities.reconciliations" });
  if (isResponse(ctx)) return ctx;
  try {
    const recon = await load(ctx.tenant, intOrNull((await params).id));
    if (!recon) return bad("الاستعاضة مش موجودة", 404);
    const lines = rowsOf(
      await db.execute(sql`SELECT e.*, e.gross_amount::float AS gross_amount, e.tax_amount::float AS tax_amount,
          e.tax_rate::float AS tax_rate, e.markup_amount::float AS markup_amount, e.vat_amount::float AS vat_amount,
          e.net_amount::float AS net_amount, s.name AS site_name, a.name AS area_name,
          (SELECT COUNT(*)::int FROM attachments t WHERE t.entity_type = 'expense' AND t.entity_id = e.id) AS files_count
        FROM expenses e
        LEFT JOIN sites s ON s.id = e.site_id
        LEFT JOIN areas a ON a.id = COALESCE(s.area_id, e.area_id)
        WHERE e.reconciliation_id = ${recon.id} AND e.is_deleted = 0
        ORDER BY e.expense_date NULLS LAST, e.id`)
    );
    const totals = lines.reduce(
      (t: any, l: any) => ({
        gross: t.gross + (l.gross_amount || 0),
        tax: t.tax + (l.tax_amount || 0),
        net: t.net + (l.net_amount || 0),
      }),
      { gross: 0, tax: 0, net: 0 }
    );
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return NextResponse.json({
      ...recon,
      lines,
      total_gross: r2(totals.gross),
      total_tax: r2(totals.tax),
      total_net: r2(totals.net),
      difference: recon.cash_on_hand === null ? null : r2(recon.cash_on_hand - totals.net),
    });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const ctx = await utilAuth(req, { page: "utilities.reconciliations", write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const cur = await load(ctx.tenant, intOrNull((await params).id));
    if (!cur) return bad("الاستعاضة مش موجودة", 404);
    const body = await req.json().catch(() => ({}));
    const status = STATUSES.includes(body.status) ? body.status : cur.status;
    // الاستعاضة المصروفة مقفولة: التعديل الوحيد المسموح هو إرجاعها لحالة تانية
    if (cur.status === "reimbursed" && status === "reimbursed" && Object.keys(body).some((k) => k !== "status")) {
      return bad("الاستعاضة اتصرفت ومقفولة. رجّعها لحالة (مرفوعة) الأول لو محتاج تعدّل.");
    }
    const reconNo = body.recon_no === undefined ? cur.recon_no : textOrNull(body.recon_no, 30) || cur.recon_no;
    if (reconNo !== cur.recon_no) {
      const dup = rowsOf(
        await db.execute(sql`SELECT id FROM reconciliations WHERE cost_center_id = ${cur.cost_center_id} AND recon_no = ${reconNo} AND id <> ${cur.id}`)
      )[0];
      if (dup) return bad(`استعاضة رقم ${reconNo} موجودة بالفعل على نفس المركز`);
    }
    const reimbursedAt =
      status === "reimbursed" ? dateOrNull(body.reimbursed_at) || cur.reimbursed_at || new Date().toISOString().slice(0, 10) : null;
    await db.execute(sql`UPDATE reconciliations SET
        recon_no = ${reconNo},
        period_from = ${body.period_from === undefined ? cur.period_from : dateOrNull(body.period_from)},
        period_to = ${body.period_to === undefined ? cur.period_to : dateOrNull(body.period_to)},
        branch = ${body.branch === undefined ? cur.branch : textOrNull(body.branch, 120)},
        cash_on_hand = ${body.cash_on_hand === undefined ? cur.cash_on_hand : money(body.cash_on_hand)},
        notes = ${body.notes === undefined ? cur.notes : textOrNull(body.notes, 1000)},
        status = ${status},
        reimbursed_at = ${reimbursedAt}
      WHERE id = ${cur.id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const ctx = await utilAuth(req, { page: "utilities.reconciliations", write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const cur = await load(ctx.tenant, intOrNull((await params).id));
    if (!cur) return bad("الاستعاضة مش موجودة", 404);
    if (cur.status === "reimbursed") return bad("مينفعش تحذف استعاضة اتصرفت");
    // نشيل صور البنود من التخزين الأول
    const files = rowsOf(
      await db.execute(sql`SELECT t.id, t.object_key FROM attachments t
        WHERE (t.entity_type = 'reconciliation' AND t.entity_id = ${cur.id})
           OR (t.entity_type = 'expense' AND t.entity_id IN (SELECT id FROM expenses WHERE reconciliation_id = ${cur.id}))`)
    );
    if (files.length && storageReady()) {
      for (const f of files as any[]) await deleteObject(f.object_key).catch(() => null);
    }
    if (files.length) {
      await db.execute(sql`DELETE FROM attachments WHERE id = ANY(string_to_array(${files.map((f: any) => f.id).join(",")}, ',')::int[])`);
    }
    await db.execute(sql`DELETE FROM reconciliations WHERE id = ${cur.id}`); // البنود بتتمسح معاها (CASCADE)
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
