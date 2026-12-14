import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, bad, fail } from "@/lib/utilities";
import { deleteObject, presignGet, storageReady } from "@/lib/storage";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(tenant: string, id: number | null) {
  if (!id) return null;
  return rowsOf(
    await db.execute(sql`SELECT t.*,
        CASE t.entity_type
          WHEN 'site'  THEN (SELECT area_id FROM sites WHERE id = t.entity_id)
          WHEN 'meter' THEN (SELECT s.area_id FROM meters m JOIN sites s ON s.id = m.site_id WHERE m.id = t.entity_id)
        END AS scope_area
      FROM attachments t WHERE t.id = ${id} AND COALESCE(t.tenant_id,'master') = ${tenant}`)
  )[0];
}

// فتح الملف: بعد التأكد من الصلاحية بنحوّل للينك مؤقت 5 دقايق (الملفات نفسها مش عامة)
export async function GET(req: NextRequest, { params }: Ctx) {
  const ctx = await utilAuth(req);
  if (isResponse(ctx)) return ctx;
  try {
    const f = await load(ctx.tenant, intOrNull((await params).id));
    if (!f) return bad("الملف مش موجود", 404);
    if (f.scope_area !== null && f.scope_area !== undefined && ctx.allowed !== null && !ctx.allowed.includes(f.scope_area)) {
      return bad("الملف خارج صلاحيتك", 403);
    }
    if (!storageReady()) return bad("تخزين الصور مش متفعّل", 503);
    return NextResponse.redirect(await presignGet(f.object_key), 302);
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const ctx = await utilAuth(req, { write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    const f = await load(ctx.tenant, intOrNull((await params).id));
    if (!f) return bad("الملف مش موجود", 404);
    if (f.scope_area !== null && f.scope_area !== undefined && ctx.allowed !== null && !ctx.allowed.includes(f.scope_area)) {
      return bad("الملف خارج صلاحيتك", 403);
    }
    if (storageReady()) await deleteObject(f.object_key);
    await db.execute(sql`DELETE FROM attachments WHERE id = ${f.id}`);
    return NextResponse.json({ success: true });
  } catch (e) {
    return fail(e);
  }
}
