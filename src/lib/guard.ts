import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import type { JWTPayload } from "@/lib/auth";
import { canWrite, type Module } from "@/lib/permissions";
import { hasSection, pageVisible, parseList, type Section } from "@/lib/sections";
import { db } from "@/db";

/** Returns a 403 response if the user may not write to this module, otherwise null. */
export function requireWrite(user: JWTPayload, module: Module) {
  return canWrite(user, module)
    ? null
    : NextResponse.json({ error: "ليس لديك صلاحية لهذا الإجراء" }, { status: 403 });
}

// تسلسل الأدوار (نفس القيم المستخدمة في باقي النظام)
export const ROLE_POWER: Record<string, number> = {
  owner: 4,
  super_admin: 3,
  admin: 2,
  user: 1,
};

export function powerOf(role?: string): number {
  return ROLE_POWER[role || "user"] ?? 1;
}

/** المالك والسوبر أدمن بيشوفوا كل الفروع (tenants) */
export function isGlobalUser(user: JWTPayload): boolean {
  return user.role === "owner" || user.role === "super_admin";
}

export function tenantOf(user: JWTPayload): string {
  return user.tenantId || "master";
}

/**
 * شرط SQL بيحصر العملية على فرع المستخدم (يمنع IDOR بين الفروع).
 * يستخدم في أي جملة على جدول فيه عمود tenant_id:
 *   WHERE id = ${id} AND ${tenantClause(user)}
 */
export function tenantClause(user: JWTPayload) {
  return isGlobalUser(user)
    ? sql`TRUE`
    : sql`COALESCE(tenant_id, 'master') = ${tenantOf(user)}`;
}

// ════════════════ الأقسام والمناطق (Taqa 360) ════════════════

const NO_ACCESS = () => NextResponse.json({ error: "القسم ده مش متاح لحسابك" }, { status: 403 });

/** يرجّع 403 لو المستخدم مش مسموح له بالقسم */
export function requireSection(user: JWTPayload, section: Section) {
  return hasSection(user, section) ? null : NO_ACCESS();
}

/** يرجّع 403 لو القايمة مخفية عن المستخدم أو القسم مش مسموح */
export function requirePage(user: JWTPayload, key: string) {
  return pageVisible(user, key) ? null : NO_ACCESS();
}

// كاش صغير (30 ثانية) لتوسيع المناطق لكل اللي تحتها، عشان منعملش استعلام زيادة في كل طلب
const areaCache = new Map<string, { exp: number; ids: number[] }>();

/**
 * المناطق المسموحة للمستخدم بعد ضم كل المناطق الفرعية تحتها.
 * null = كل المناطق (مفيش تقييد).
 */
export async function allowedAreaIds(user: JWTPayload): Promise<number[] | null> {
  if (isGlobalUser(user)) return null;
  const list = parseList(user.areaIds);
  if (list === null) return null;
  const roots = list.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (roots.length === 0) return [];
  const cacheKey = `${tenantOf(user)}:${roots.sort((a, b) => a - b).join(",")}`;
  const now = Date.now();
  const hit = areaCache.get(cacheKey);
  if (hit && hit.exp > now) return hit.ids;
  const res: any = await db.execute(sql`
    WITH RECURSIVE t AS (
      SELECT id FROM areas WHERE id = ANY(string_to_array(${roots.join(",")}, ',')::int[])
        AND COALESCE(tenant_id,'master') = ${tenantOf(user)}
      UNION
      SELECT a.id FROM areas a JOIN t ON a.parent_id = t.id
    ) SELECT id FROM t`);
  const ids = (res.rows || res || []).map((r: any) => Number(r.id));
  if (areaCache.size > 500) areaCache.clear();
  areaCache.set(cacheKey, { exp: now + 30_000, ids });
  return ids;
}

/** شرط SQL: العمود (رقم منطقة) جوه المناطق المسموحة. nullAllowed = السجلات اللي مش مربوطة بمنطقة تظهر */
export function areaIn(column: ReturnType<typeof sql.raw>, allowed: number[] | null, nullAllowed = false) {
  if (allowed === null) return sql`TRUE`;
  if (allowed.length === 0) return nullAllowed ? sql`${column} IS NULL` : sql`FALSE`;
  const list = allowed.join(",");
  return nullAllowed
    ? sql`(${column} IS NULL OR ${column} = ANY(string_to_array(${list}, ',')::int[]))`
    : sql`${column} = ANY(string_to_array(${list}, ',')::int[])`;
}

/** يتأكد إن منطقة معينة (أو بدون منطقة) مسموحة للمستخدم */
export function areaAllowed(allowed: number[] | null, areaId: number | null | undefined) {
  if (allowed === null) return true;
  if (areaId === null || areaId === undefined) return false;
  return allowed.includes(Number(areaId));
}
