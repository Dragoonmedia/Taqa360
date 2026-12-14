import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { utilAuth, isResponse, rowsOf, intOrNull, bad, fail, type UtilCtx } from "@/lib/utilities";
import {
  ALLOWED_MIME, MAX_FILE_BYTES, MAX_FILES_PER_ENTITY, STORAGE_HARD_STOP, putObject, storageReady,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

const ENTITIES = ["expense", "reconciliation", "site", "meter"];

/** يتأكد إن السجل موجود في نفس الفرع وإن المستخدم يقدر يوصله */
async function entityOk(ctx: UtilCtx, type: string, id: number) {
  if (type === "expense") {
    return rowsOf(await db.execute(sql`SELECT id FROM expenses WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant} AND is_deleted = 0`)).length > 0;
  }
  if (type === "reconciliation") {
    return rowsOf(await db.execute(sql`SELECT id FROM reconciliations WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`)).length > 0;
  }
  const row =
    type === "site"
      ? rowsOf(await db.execute(sql`SELECT area_id FROM sites WHERE id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant}`))[0]
      : rowsOf(await db.execute(sql`SELECT s.area_id FROM meters m JOIN sites s ON s.id = m.site_id WHERE m.id = ${id} AND COALESCE(m.tenant_id,'master') = ${ctx.tenant}`))[0];
  if (!row) return false;
  return ctx.allowed === null || ctx.allowed.includes(row.area_id);
}

export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req);
  if (isResponse(ctx)) return ctx;
  try {
    const sp = new URL(req.url).searchParams;
    const type = sp.get("entity_type") || "";
    const id = intOrNull(sp.get("entity_id"));
    if (!ENTITIES.includes(type) || !id) return bad("بيانات ناقصة");
    if (!(await entityOk(ctx, type, id))) return bad("السجل مش موجود أو خارج صلاحيتك", 404);
    const rows = rowsOf(
      await db.execute(sql`SELECT id, file_name, mime_type, size_bytes, uploaded_by, created_at FROM attachments
        WHERE entity_type = ${type} AND entity_id = ${id} AND COALESCE(tenant_id,'master') = ${ctx.tenant} ORDER BY id`)
    );
    return NextResponse.json({ files: rows, storageReady: storageReady() });
  } catch (e) {
    return fail(e);
  }
}

// رفع ملف: الصورة بتتضغط في المتصفح قبل الرفع (حوالي 150 كيلو)، والسيرفر بيرفض أي حاجة فوق 1.5 ميجا
export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { write: "utilities" });
  if (isResponse(ctx)) return ctx;
  try {
    if (!storageReady()) return bad("تخزين الصور لسه مش متفعّل على السيرفر");
    const form = await req.formData();
    const file = form.get("file");
    const type = String(form.get("entity_type") || "");
    const id = intOrNull(form.get("entity_id"));
    if (!(file instanceof File)) return bad("مفيش ملف");
    if (!ENTITIES.includes(type) || !id) return bad("بيانات ناقصة");
    if (!ALLOWED_MIME.includes(file.type)) return bad("المسموح صور (JPG/PNG/WEBP) أو PDF بس");
    if (file.size > MAX_FILE_BYTES) return bad("الملف أكبر من 1.5 ميجا. صغّره الأول أو حط لينك Drive");
    if (!(await entityOk(ctx, type, id))) return bad("السجل مش موجود أو خارج صلاحيتك", 404);

    const stats = rowsOf(
      await db.execute(sql`SELECT
        (SELECT COUNT(*)::int FROM attachments WHERE entity_type = ${type} AND entity_id = ${id}) AS on_entity,
        (SELECT COALESCE(SUM(size_bytes),0)::bigint FROM attachments) AS used`)
    )[0];
    if (stats.on_entity >= MAX_FILES_PER_ENTITY) return bad(`الحد الأقصى ${MAX_FILES_PER_ENTITY} ملفات لكل سجل`);
    if (Number(stats.used) + file.size > STORAGE_HARD_STOP) {
      return bad("مساحة التخزين المجانية قربت تخلص (90%). كلّمني قبل ما نكمّل رفع.");
    }

    const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const rand = Math.random().toString(36).slice(2, 10);
    const key = `${ctx.tenant}/${type}/${id}/${Date.now()}-${rand}.${ext}`;
    await putObject(key, await file.arrayBuffer(), file.type);
    const row = rowsOf(
      await db.execute(sql`INSERT INTO attachments (tenant_id, entity_type, entity_id, object_key, file_name, mime_type, size_bytes, uploaded_by)
        VALUES (${ctx.tenant}, ${type}, ${id}, ${key}, ${String(file.name || "").slice(0, 150)}, ${file.type}, ${file.size},
          ${ctx.user.name || ctx.user.username})
        RETURNING id, file_name, mime_type, size_bytes, created_at`)
    )[0];
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
