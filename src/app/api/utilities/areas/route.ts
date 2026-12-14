import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, bad, fail } from "@/lib/utilities";

export const dynamic = "force-dynamic";

const LEVELS = ["main", "sub", "city"];

// شجرة المناطق. المستخدم المتقيد بيشوف مناطقه + المناطق الأعلى منها (للعرض بس، accessible=false)
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req);
  if (isResponse(ctx)) return ctx;
  try {
    const all = rowsOf(
      await db.execute(sql`SELECT id, parent_id, name, level, sort_order, is_active,
        (SELECT COUNT(*)::int FROM sites s WHERE s.area_id = areas.id) AS sites_count
        FROM areas WHERE COALESCE(tenant_id,'master') = ${ctx.tenant} ORDER BY sort_order, name`)
    );
    if (ctx.allowed === null) return NextResponse.json(all.map((a) => ({ ...a, accessible: true })));
    const byId = new Map(all.map((a: any) => [a.id, a]));
    const visible = new Set<number>();
    for (const id of ctx.allowed) {
      let cur: any = byId.get(id);
      while (cur && !visible.has(cur.id)) {
        visible.add(cur.id);
        cur = cur.parent_id ? byId.get(cur.parent_id) : null;
      }
    }
    return NextResponse.json(
      all.filter((a: any) => visible.has(a.id)).map((a: any) => ({ ...a, accessible: ctx.allowed!.includes(a.id) }))
    );
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.areas", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const name = textOrNull(body.name, 120);
    if (!name) return bad("اسم المنطقة مطلوب");
    const parentId = intOrNull(body.parent_id);
    let level = LEVELS.includes(body.level) ? body.level : "main";
    if (parentId) {
      const parent = rowsOf(
        await db.execute(sql`SELECT id, level FROM areas WHERE id = ${parentId} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
      )[0];
      if (!parent) return bad("المنطقة الأم مش موجودة");
      if (ctx.allowed !== null && !ctx.allowed.includes(parentId)) return bad("المنطقة الأم خارج صلاحيتك", 403);
      level = parent.level === "main" ? "sub" : "city";
    } else {
      if (ctx.allowed !== null) return bad("إضافة منطقة رئيسية للمديرين بس", 403);
      level = "main";
    }
    const row = rowsOf(
      await db.execute(sql`INSERT INTO areas (tenant_id, parent_id, name, level, sort_order)
        VALUES (${ctx.tenant}, ${parentId}, ${name}, ${level}, ${Number(body.sort_order) || 0}) RETURNING *`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.areas", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const id = intOrNull(body.id);
    if (!id) return bad("رقم المنطقة مطلوب");
    if (ctx.allowed !== null && !ctx.allowed.includes(id)) return bad("المنطقة خارج صلاحيتك", 403);
    const cur = rowsOf(
      await db.execute(sql`SELECT * FROM areas WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!cur) return bad("المنطقة مش موجودة", 404);
    const name = textOrNull(body.name, 120) || cur.name;
    const isActive = body.is_active === undefined ? cur.is_active : body.is_active ? 1 : 0;
    const sortOrder = body.sort_order === undefined ? cur.sort_order : Number(body.sort_order) || 0;
    await db.execute(sql`UPDATE areas SET name = ${name}, is_active = ${isActive}, sort_order = ${sortOrder} WHERE id = ${id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.areas", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const id = intOrNull(new URL(req.url).searchParams.get("id"));
    if (!id) return bad("رقم المنطقة مطلوب");
    if (ctx.allowed !== null && !ctx.allowed.includes(id)) return bad("المنطقة خارج صلاحيتك", 403);
    const used = rowsOf(
      await db.execute(sql`SELECT
        (SELECT COUNT(*)::int FROM areas WHERE parent_id = ${id}) AS children,
        (SELECT COUNT(*)::int FROM sites WHERE area_id = ${id}) AS sites,
        (SELECT COUNT(*)::int FROM cost_centers WHERE area_id = ${id}) AS centers`)
    )[0];
    if (used.children || used.sites || used.centers) {
      return bad("مينفعش تحذف منطقة فيها مناطق فرعية أو مواقع أو مراكز تكلفة. وقّفها بدل الحذف.");
    }
    await db.execute(sql`DELETE FROM areas WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
