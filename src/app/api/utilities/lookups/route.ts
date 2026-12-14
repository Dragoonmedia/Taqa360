import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, bad, fail } from "@/lib/utilities";

export const dynamic = "force-dynamic";

const KINDS = ["expense_type", "site_type"];

export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req);
  if (isResponse(ctx)) return ctx;
  try {
    const kind = new URL(req.url).searchParams.get("kind") || "expense_type";
    if (!KINDS.includes(kind)) return bad("نوع غير معروف");
    // القايمة + أي نوع اتكتب في المصروفات ومش موجود فيها (من الاستيراد مثلاً)
    const rows = rowsOf(
      await db.execute(sql`SELECT id, value, sort_order FROM utility_lookups
        WHERE COALESCE(tenant_id,'master') = ${ctx.tenant} AND kind = ${kind}
        ORDER BY sort_order, value`)
    );
    if (kind === "expense_type") {
      const used = rowsOf(
        await db.execute(sql`SELECT DISTINCT expense_type AS value FROM expenses
          WHERE COALESCE(tenant_id,'master') = ${ctx.tenant} AND is_deleted = 0 AND expense_type IS NOT NULL`)
      );
      const have = new Set(rows.map((r: any) => r.value));
      for (const u of used as any[]) if (!have.has(u.value)) rows.push({ id: null, value: u.value, sort_order: 999 });
    }
    return NextResponse.json(rows);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const kind = KINDS.includes(body.kind) ? body.kind : null;
    const value = textOrNull(body.value, 120);
    if (!kind || !value) return bad("القيمة مطلوبة");
    await db.execute(sql`INSERT INTO utility_lookups (tenant_id, kind, value, sort_order)
      VALUES (${ctx.tenant}, ${kind}, ${value}, ${Number(body.sort_order) || 50}) ON CONFLICT DO NOTHING`);
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const id = intOrNull(new URL(req.url).searchParams.get("id"));
    if (!id) return bad("رقم القيمة مطلوب");
    await db.execute(sql`DELETE FROM utility_lookups WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
