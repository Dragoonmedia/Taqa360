import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, bad, fail } from "@/lib/utilities";

export const dynamic = "force-dynamic";

// مراكز التكلفة مع الأرصدة:
//   النقدية المحمّلة = مجموع النقدية اليدوي على المركز
//   تحت الاستعاضة   = صافي الاستعاضات اللي لسه متصرفتش (مفتوحة أو مرفوعة)
//   النقدية في اليد = المحمّلة − تحت الاستعاضة
// المصروفات المالية بتظهر للكل (حسب طلبك)، فمراكز التكلفة مش متقيدة بالمناطق في العرض.
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req);
  if (isResponse(ctx)) return ctx;
  try {
    const rows = rowsOf(
      await db.execute(sql`
        SELECT c.*, a.name AS area_name,
          COALESCE((SELECT SUM(amount) FROM cash_funds f WHERE f.cost_center_id = c.id), 0)::float AS funds_total,
          COALESCE((SELECT SUM(e.net_amount) FROM expenses e JOIN reconciliations r ON r.id = e.reconciliation_id
                    WHERE r.cost_center_id = c.id AND r.status <> 'reimbursed' AND e.is_deleted = 0), 0)::float AS pending_total,
          COALESCE((SELECT SUM(e.net_amount) FROM expenses e WHERE e.cost_center_id = c.id AND e.is_deleted = 0), 0)::float AS spent_total,
          (SELECT COUNT(*)::int FROM reconciliations r WHERE r.cost_center_id = c.id) AS recon_count
        FROM cost_centers c LEFT JOIN areas a ON a.id = c.area_id
        WHERE COALESCE(c.tenant_id,'master') = ${ctx.tenant}
        ORDER BY c.is_active DESC, c.name`)
    );
    return NextResponse.json(
      rows.map((r: any) => ({ ...r, cash_in_hand: Math.round((r.funds_total - r.pending_total) * 100) / 100 }))
    );
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.cost_centers", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const name = textOrNull(body.name, 150);
    if (!name) return bad("اسم مركز التكلفة مطلوب");
    const areaId = intOrNull(body.area_id);
    if (areaId && ctx.allowed !== null && !ctx.allowed.includes(areaId)) return bad("المنطقة خارج صلاحيتك", 403);
    const row = rowsOf(
      await db.execute(sql`INSERT INTO cost_centers (tenant_id, code, name, area_id, notes)
        VALUES (${ctx.tenant}, ${textOrNull(body.code, 50)}, ${name}, ${areaId}, ${textOrNull(body.notes, 1000)}) RETURNING *`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.cost_centers", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const id = intOrNull(body.id);
    const cur = id
      ? rowsOf(await db.execute(sql`SELECT * FROM cost_centers WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`))[0]
      : null;
    if (!cur) return bad("مركز التكلفة مش موجود", 404);
    const areaId = body.area_id === undefined ? cur.area_id : intOrNull(body.area_id);
    if (areaId && areaId !== cur.area_id && ctx.allowed !== null && !ctx.allowed.includes(areaId)) {
      return bad("المنطقة خارج صلاحيتك", 403);
    }
    await db.execute(sql`UPDATE cost_centers SET
        code = ${body.code === undefined ? cur.code : textOrNull(body.code, 50)},
        name = ${textOrNull(body.name, 150) || cur.name},
        area_id = ${areaId},
        notes = ${body.notes === undefined ? cur.notes : textOrNull(body.notes, 1000)},
        is_active = ${body.is_active === undefined ? cur.is_active : body.is_active ? 1 : 0}
      WHERE id = ${cur.id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.cost_centers", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const id = intOrNull(new URL(req.url).searchParams.get("id"));
    if (!id) return bad("رقم المركز مطلوب");
    const used = rowsOf(
      await db.execute(sql`SELECT
        (SELECT COUNT(*)::int FROM cash_funds WHERE cost_center_id = ${id}) AS funds,
        (SELECT COUNT(*)::int FROM reconciliations WHERE cost_center_id = ${id}) AS recons,
        (SELECT COUNT(*)::int FROM expenses WHERE cost_center_id = ${id} AND is_deleted = 0) AS expenses`)
    )[0];
    if (used.funds || used.recons || used.expenses) {
      return bad("المركز عليه نقدية أو استعاضات أو مصروفات. وقّفه بدل الحذف.");
    }
    await db.execute(sql`DELETE FROM cost_centers WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
