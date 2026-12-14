import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { areaIn } from "@/lib/guard";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, bad, fail } from "@/lib/utilities";

export const dynamic = "force-dynamic";

// المواقع مع عداداتها — بتتفلتر حسب مناطق المستخدم
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req);
  if (isResponse(ctx)) return ctx;
  try {
    const sites = rowsOf(
      await db.execute(sql`SELECT s.*, a.name AS area_name
        FROM sites s LEFT JOIN areas a ON a.id = s.area_id
        WHERE COALESCE(s.tenant_id,'master') = ${ctx.tenant}
          AND ${areaIn(sql.raw("s.area_id"), ctx.allowed)}
        ORDER BY a.name NULLS LAST, s.name`)
    );
    const ids = sites.map((s: any) => s.id);
    const meters = ids.length
      ? rowsOf(
          await db.execute(sql`SELECT * FROM meters
            WHERE site_id = ANY(string_to_array(${ids.join(",")}, ',')::int[]) ORDER BY meter_type, id`)
        )
      : [];
    const bySite = new Map<number, any[]>();
    for (const m of meters as any[]) {
      if (!bySite.has(m.site_id)) bySite.set(m.site_id, []);
      bySite.get(m.site_id)!.push(m);
    }
    return NextResponse.json(sites.map((s: any) => ({ ...s, meters: bySite.get(s.id) || [] })));
  } catch (e) {
    return fail(e);
  }
}

async function checkArea(ctx: { tenant: string; allowed: number[] | null }, areaId: number | null) {
  if (!areaId) return ctx.allowed === null ? null : "لازم تختار منطقة للموقع";
  const a = rowsOf(
    await db.execute(sql`SELECT id FROM areas WHERE id = ${areaId} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
  )[0];
  if (!a) return "المنطقة مش موجودة";
  if (ctx.allowed !== null && !ctx.allowed.includes(areaId)) return "المنطقة خارج صلاحيتك";
  return null;
}

function cleanAliases(v: unknown): string | null {
  if (!v) return null;
  const list = String(v)
    .split(/[|،,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  return list.length ? Array.from(new Set(list)).join("|").slice(0, 1000) : null;
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.sites", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const name = textOrNull(body.name, 150);
    if (!name) return bad("اسم الموقع مطلوب");
    const areaId = intOrNull(body.area_id);
    const err = await checkArea(ctx, areaId);
    if (err) return bad(err);
    const row = rowsOf(
      await db.execute(sql`INSERT INTO sites (tenant_id, area_id, name, site_type, address, aliases, notes)
        VALUES (${ctx.tenant}, ${areaId}, ${name}, ${textOrNull(body.site_type, 50) || "مقر"},
          ${textOrNull(body.address)}, ${cleanAliases(body.aliases)}, ${textOrNull(body.notes, 1000)})
        RETURNING *`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.sites", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const id = intOrNull(body.id);
    if (!id) return bad("رقم الموقع مطلوب");
    const cur = rowsOf(
      await db.execute(sql`SELECT * FROM sites WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!cur) return bad("الموقع مش موجود", 404);
    if (ctx.allowed !== null && !ctx.allowed.includes(cur.area_id)) return bad("الموقع خارج صلاحيتك", 403);
    const areaId = body.area_id === undefined ? cur.area_id : intOrNull(body.area_id);
    if (areaId !== cur.area_id) {
      const err = await checkArea(ctx, areaId);
      if (err) return bad(err);
    }
    await db.execute(sql`UPDATE sites SET
        area_id = ${areaId},
        name = ${textOrNull(body.name, 150) || cur.name},
        site_type = ${body.site_type === undefined ? cur.site_type : textOrNull(body.site_type, 50)},
        address = ${body.address === undefined ? cur.address : textOrNull(body.address)},
        aliases = ${body.aliases === undefined ? cur.aliases : cleanAliases(body.aliases)},
        notes = ${body.notes === undefined ? cur.notes : textOrNull(body.notes, 1000)},
        is_active = ${body.is_active === undefined ? cur.is_active : body.is_active ? 1 : 0}
      WHERE id = ${id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.sites", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const id = intOrNull(new URL(req.url).searchParams.get("id"));
    if (!id) return bad("رقم الموقع مطلوب");
    const cur = rowsOf(
      await db.execute(sql`SELECT * FROM sites WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
    )[0];
    if (!cur) return bad("الموقع مش موجود", 404);
    if (ctx.allowed !== null && !ctx.allowed.includes(cur.area_id)) return bad("الموقع خارج صلاحيتك", 403);
    const used = rowsOf(
      await db.execute(sql`SELECT COUNT(*)::int AS n FROM expenses WHERE site_id = ${id} AND is_deleted = 0`)
    )[0];
    if (used.n > 0) return bad(`الموقع عليه ${used.n} مصروف. وقّفه بدل الحذف عشان السجلات متضيعش.`);
    await db.execute(sql`DELETE FROM sites WHERE id = ${id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
