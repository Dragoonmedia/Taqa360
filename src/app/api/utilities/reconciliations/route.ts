import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, money, dateOrNull, bad, fail } from "@/lib/utilities";

export const dynamic = "force-dynamic";

// قايمة الاستعاضات مع إجماليات البنود
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.reconciliations" });
  if (isResponse(ctx)) return ctx;
  try {
    const sp = new URL(req.url).searchParams;
    const cc = intOrNull(sp.get("cost_center_id"));
    const status = textOrNull(sp.get("status"), 20);
    const year = intOrNull(sp.get("year"));
    const rows = rowsOf(
      await db.execute(sql`
        SELECT r.*, r.cash_on_hand::float AS cash_on_hand, c.name AS cost_center_name,
          COALESCE(t.gross, 0)::float AS total_gross, COALESCE(t.tax, 0)::float AS total_tax,
          COALESCE(t.net, 0)::float AS total_net, COALESCE(t.lines, 0)::int AS lines_count
        FROM reconciliations r
        JOIN cost_centers c ON c.id = r.cost_center_id
        LEFT JOIN (
          SELECT reconciliation_id, SUM(gross_amount) gross, SUM(tax_amount) tax, SUM(net_amount) net, COUNT(*) lines
          FROM expenses WHERE is_deleted = 0 AND reconciliation_id IS NOT NULL GROUP BY reconciliation_id
        ) t ON t.reconciliation_id = r.id
        WHERE COALESCE(r.tenant_id,'master') = ${ctx.tenant}
          AND (${cc}::int IS NULL OR r.cost_center_id = ${cc})
          AND (${status}::text IS NULL OR r.status = ${status})
          AND (${year}::int IS NULL OR EXTRACT(YEAR FROM COALESCE(r.period_to, r.period_from, r.created_at)) = ${year})
        ORDER BY COALESCE(r.period_to, r.period_from) DESC NULLS LAST, r.id DESC`)
    );
    return NextResponse.json(
      rows.map((r: any) => ({
        ...r,
        difference: r.cash_on_hand === null ? null : Math.round((r.cash_on_hand - r.total_net) * 100) / 100,
      }))
    );
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.reconciliations", write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const cc = intOrNull(body.cost_center_id);
    if (!cc) return bad("كل استعاضة لازم تكون على مركز تكلفة");
    const center = rowsOf(
      await db.execute(sql`SELECT c.id,
          COALESCE((SELECT SUM(amount) FROM cash_funds f WHERE f.cost_center_id = c.id), 0)::float AS funds_total,
          (SELECT recon_no FROM reconciliations r WHERE r.cost_center_id = c.id AND r.recon_no ~ '^[0-9]+$'
            ORDER BY r.recon_no::int DESC LIMIT 1) AS last_no
        FROM cost_centers c WHERE c.id = ${cc} AND COALESCE(c.tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!center) return bad("مركز التكلفة مش موجود");
    const reconNo = textOrNull(body.recon_no, 30) || String((Number(center.last_no) || 0) + 1);
    const dup = rowsOf(
      await db.execute(sql`SELECT id FROM reconciliations WHERE cost_center_id = ${cc} AND recon_no = ${reconNo}`)
    )[0];
    if (dup) return bad(`استعاضة رقم ${reconNo} موجودة بالفعل على نفس المركز`);
    const cash = money(body.cash_on_hand) ?? center.funds_total;
    const row = rowsOf(
      await db.execute(sql`INSERT INTO reconciliations
          (tenant_id, cost_center_id, recon_no, period_from, period_to, branch, cash_on_hand, status, notes, created_by)
        VALUES (${ctx.tenant}, ${cc}, ${reconNo}, ${dateOrNull(body.period_from)}, ${dateOrNull(body.period_to)},
          ${textOrNull(body.branch, 120)}, ${cash}, 'open', ${textOrNull(body.notes, 1000)}, ${ctx.user.name || ctx.user.username})
        RETURNING *`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
