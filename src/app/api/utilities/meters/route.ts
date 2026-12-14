import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, textOrNull, bad, fail, type UtilCtx } from "@/lib/utilities";

export const dynamic = "force-dynamic";

const TYPES = ["electricity", "water", "gas", "internet", "phone", "other"];
const BILLING = ["prepaid", "postpaid", "claim"];

async function siteInScope(ctx: UtilCtx, siteId: number | null) {
  if (!siteId) return null;
  const s = rowsOf(
    await db.execute(sql`SELECT id, area_id FROM sites WHERE id = ${siteId} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
  )[0];
  if (!s) return null;
  if (ctx.allowed !== null && !ctx.allowed.includes(s.area_id)) return null;
  return s;
}

function fields(body: any, cur: any = {}) {
  const pick = (k: string, max = 200) => (body[k] === undefined ? cur[k] ?? null : textOrNull(body[k], max));
  return {
    meter_type: TYPES.includes(body.meter_type) ? body.meter_type : cur.meter_type || "other",
    billing_type: BILLING.includes(body.billing_type) ? body.billing_type : cur.billing_type || "postpaid",
    meter_number: pick("meter_number", 80),
    account_number: pick("account_number", 80),
    provider: pick("provider", 120),
    notes: pick("notes", 1000),
  };
}

export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.sites", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const site = await siteInScope(ctx, intOrNull(body.site_id));
    if (!site) return bad("الموقع مش موجود أو خارج صلاحيتك");
    const f = fields(body);
    const row = rowsOf(
      await db.execute(sql`INSERT INTO meters (tenant_id, site_id, meter_type, meter_number, account_number, billing_type, provider, notes)
        VALUES (${ctx.tenant}, ${site.id}, ${f.meter_type}, ${f.meter_number}, ${f.account_number}, ${f.billing_type}, ${f.provider}, ${f.notes})
        RETURNING *`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

async function loadMeter(ctx: UtilCtx, id: number | null) {
  if (!id) return null;
  const m = rowsOf(
    await db.execute(sql`SELECT * FROM meters WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)
  )[0];
  if (!m) return null;
  return (await siteInScope(ctx, m.site_id)) ? m : null;
}

export async function PUT(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.sites", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const cur = await loadMeter(ctx, intOrNull(body.id));
    if (!cur) return bad("العداد مش موجود أو خارج صلاحيتك", 404);
    const f = fields(body, cur);
    const isActive = body.is_active === undefined ? cur.is_active : body.is_active ? 1 : 0;
    await db.execute(sql`UPDATE meters SET meter_type = ${f.meter_type}, meter_number = ${f.meter_number},
        account_number = ${f.account_number}, billing_type = ${f.billing_type}, provider = ${f.provider},
        notes = ${f.notes}, is_active = ${isActive}
      WHERE id = ${cur.id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.sites", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  try {
    const cur = await loadMeter(ctx, intOrNull(new URL(req.url).searchParams.get("id")));
    if (!cur) return bad("العداد مش موجود أو خارج صلاحيتك", 404);
    const used = rowsOf(
      await db.execute(sql`SELECT COUNT(*)::int AS n FROM expenses WHERE meter_id = ${cur.id} AND is_deleted = 0`)
    )[0];
    if (used.n > 0) return bad(`العداد عليه ${used.n} مصروف. وقّفه بدل الحذف.`);
    await db.execute(sql`DELETE FROM meters WHERE id = ${cur.id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
