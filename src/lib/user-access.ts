// تنظيف إعدادات الوصول (الأقسام / المناطق / القوائم المخفية) قبل حفظها على المستخدم.
// المدير اللي هو نفسه متقيد بمناطق أو أقسام مينفعش يدّي غيره أكتر من اللي عنده.
import type { JWTPayload } from "@/lib/auth";
import { ALL_SECTIONS, PAGES, parseList } from "@/lib/sections";
import { allowedAreaIds, isGlobalUser } from "@/lib/guard";

export interface AccessColumns {
  sections: string | null;
  area_ids: string | null;
  hidden_pages: string | null;
}

function toArray(v: unknown): unknown[] | null {
  if (v === null || v === undefined || v === "") return null;
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * يرجّع القيم الجاهزة للحفظ. لو الحقل مش مبعوت في الطلب بيرجّع القيمة الحالية (current).
 * targetRole: لو المستخدم owner أو super_admin بيشوف كل حاجة فبنخزن null.
 */
export async function sanitizeAccess(
  body: Record<string, unknown>,
  caller: JWTPayload,
  targetRole: string,
  current: AccessColumns = { sections: null, area_ids: null, hidden_pages: null }
): Promise<AccessColumns | { error: string }> {
  if (targetRole === "owner" || targetRole === "super_admin") {
    return { sections: null, area_ids: null, hidden_pages: null };
  }
  const out: AccessColumns = { ...current };
  const callerGlobal = isGlobalUser(caller);

  // ── الأقسام ──
  if ("sections" in body) {
    const req = toArray(body.sections);
    let list = req === null ? [...ALL_SECTIONS] : req.map(String).filter((s) => (ALL_SECTIONS as string[]).includes(s));
    const callerSections = callerGlobal ? null : parseList(caller.sections);
    if (callerSections) list = list.filter((s) => callerSections.includes(s));
    if (list.length === 0) return { error: "لازم تختار قسم واحد على الأقل (الأسطول أو المرافق)" };
    out.sections = list.length === ALL_SECTIONS.length && !callerSections ? null : JSON.stringify(list);
  }

  // ── المناطق ──
  if ("areaIds" in body) {
    const req = toArray(body.areaIds);
    const callerAllowed = callerGlobal ? null : await allowedAreaIds(caller);
    if (req === null) {
      // "كل المناطق": المدير المتقيد يدّي بس اللي عنده
      out.area_ids = callerAllowed === null ? null : (caller.areaIds ?? "[]");
    } else {
      const ids = Array.from(new Set(req.map(Number).filter((n) => Number.isInteger(n) && n > 0)));
      if (callerAllowed !== null && ids.some((id) => !callerAllowed.includes(id))) {
        return { error: "فيه مناطق خارج نطاق صلاحيتك" };
      }
      out.area_ids = JSON.stringify(ids);
    }
  }

  // ── القوائم المخفية ──
  if ("hiddenPages" in body) {
    const req = toArray(body.hiddenPages) || [];
    const keys = PAGES.map((p) => p.key);
    const list = Array.from(new Set(req.map(String).filter((k) => keys.includes(k))));
    out.hidden_pages = list.length ? JSON.stringify(list) : null;
  }

  return out;
}
