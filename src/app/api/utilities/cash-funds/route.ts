import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, money, dateOrNull, bad, fail } from "@/lib/utilities";

export const dynamic = "force-dynamic";

// النقدية المحمّلة على مراكز التكلفة (يدوي — أكتر من مبلغ لكل مركز)
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req);
  if (isResponse(ctx)) return ctx;
  try {
    const cc = intOrNull(new URL(req.url).searchParams.get("cost_center_id"));
    const rows = rowsOf(
      await db.execute(sql`SELECT f.*, f.amount::float AS amount, c.name AS cost_center_name
        FROM cash_funds f JOIN cost_centers c ON c.id = f.cost_center_id
        WHERE COALESCE(f.tenant_id,'master') = ${ctx.tenant} AND (${cc}::int IS NULL OR f.cost_center_id = ${cc})
        ORDER BY f.fund_date DESC NULLS LAST, f.id DESC`)
    );
    return NextResponse.json(rows);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.cost_centers", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const cc = intOrNull(body.cost_center_id);
    const amount = money(body.amount);
    if (!cc) return bad("اختار مركز التكلفة");
    if (amount === null || amount === 0) return bad("المبلغ مطلوب");
    const exists = rowsOf(
      await db.execute(sql`SELECT id FROM cost_centers WHERE id = ${cc} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!exists) return bad("مركز التكلفة مش موجود");
    const row = rowsOf(
      await db.execute(sql`INSERT INTO cash_funds (tenant_id, cost_center_id, fund_date, amount, reference, notes, created_by)
        VALUES (${ctx.tenant}, ${cc}, ${dateOrNull(body.fund_date) || new Date().toISOString().slice(0, 10)}, ${amount},
          ${textOrNull(body.reference, 120)}, ${textOrNull(body.notes, 1000)}, ${ctx.user.name || ctx.user.username})
        RETURNING *`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.cost_centers", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const id = intOrNull(new URL(req.url).searchParams.get("id"));
    if (!id) return bad("رقم القيد مطلوب");
    await db.execute(sql`DELETE FROM cash_funds WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
