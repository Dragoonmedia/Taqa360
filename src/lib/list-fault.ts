import { NextResponse } from "next/server";

/**
 * رد موحّد لما قايمة تفشل في السيرفر.
 * عطل حقيقي (الداتا بيز واقعة) = 500 برسالة، عشان الصفحة ماتقولش «مفيش بيانات».
 * الجدول نفسه لسه ما اتعملش (42P01) = قايمة فاضية فعلاً، لأن مفيش حاجة اتسجلت فيه.
 */
export function listFault(where: string, error: unknown, message: string) {
  console.error(`GET ${where} error:`, error);
  const e = error as { code?: string; cause?: { code?: string } } | null;
  if ((e?.code || e?.cause?.code) === "42P01") return NextResponse.json([]);
  return NextResponse.json({ error: message }, { status: 500 });
}
