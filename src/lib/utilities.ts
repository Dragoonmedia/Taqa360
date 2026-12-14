// أدوات مشتركة لـ API قسم المرافق
import { NextRequest, NextResponse } from "next/server";
import { verifyToken, revalidateSession, type JWTPayload } from "@/lib/auth";
import { allowedAreaIds, requirePage, requireSection, requireWrite, tenantOf } from "@/lib/guard";
import type { Module } from "@/lib/permissions";

export type UtilCtx = { user: JWTPayload; allowed: number[] | null; tenant: string };

/**
 * تحقق موحّد: الجلسة + قسم المرافق + (اختياري) القايمة + (اختياري) صلاحية الكتابة.
 * بيرجّع إما سياق المستخدم أو Response جاهز للرد.
 */
export async function utilAuth(
  req: NextRequest,
  opts: { page?: string; write?: Module } = {}
): Promise<UtilCtx | NextResponse> {
  let payload: JWTPayload | null = null;
  try {
    payload = verifyToken(req.cookies.get("fleet360_token")?.value || "");
  } catch {
    payload = null;
  }
  const user = await revalidateSession(payload);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const noSection = requireSection(user, "utilities");
  if (noSection) return noSection;
  if (opts.page) {
    const noPage = requirePage(user, opts.page);
    if (noPage) return noPage;
  }
  if (opts.write) {
    const denied = requireWrite(user, opts.write);
    if (denied) return denied;
  }
  const allowed = await allowedAreaIds(user);
  return { user, allowed, tenant: tenantOf(user) };
}

export function isResponse(x: unknown): x is NextResponse {
  return x instanceof NextResponse;
}

export function rowsOf<T = any>(res: unknown): T[] {
  const r = res as any;
  return (r?.rows || (Array.isArray(r) ? r : [])) as T[];
}

/** رقم مالي بخانتين، أو null لو فاضي */
export function money(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

export function intOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function textOrNull(v: unknown, max = 500): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

/** تاريخ بصيغة YYYY-MM-DD أو null */
export function dateOrNull(v: unknown): string | null {
  if (!v) return null;
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * حساب صافي البند:
 *   الصافي = الإجمالي − خصم الضريبة + الزيادة + القيمة المضافة
 * لو اتبعتت نسبة ضريبة من غير مبلغ، المبلغ بيتحسب من النسبة.
 */
export function computeAmounts(body: Record<string, unknown>) {
  const gross = money(body.gross_amount) ?? 0;
  const taxRate = money(body.tax_rate);
  let tax = money(body.tax_amount);
  if ((tax === null || body.recalc_tax) && taxRate !== null) tax = Math.round(gross * taxRate) / 100;
  tax = tax ?? 0;
  const markup = money(body.markup_amount) ?? 0;
  const vat = money(body.vat_amount) ?? 0;
  const net = Math.round((gross - tax + markup + vat) * 100) / 100;
  return { gross, taxRate, tax, markup, vat, net };
}

export const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
export const fail = (e: unknown) => {
  console.error("utilities api error:", e);
  return NextResponse.json({ error: "حصل خطأ في السيرفر" }, { status: 500 });
};

/** تطبيع أسماء عربية للمطابقة (مقر دسوق الإداري = دسوق الاداري) */
export function normName(s: unknown): string {
  return String(s ?? "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ً-ْـ]/g, "")
    .replace(/^(مقر|موقع)\s+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
