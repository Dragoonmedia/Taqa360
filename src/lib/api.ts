// تحميل القوايم في الصفحات: العطل بيطلع كخطأ برسالة، ومابيتحولش أبداً لقايمة فاضية.

import { notify } from "@/lib/notify";

const FALLBACK = "تعذر تحميل البيانات من السيرفر";

export async function getJson(url: string): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch {
    throw new Error("مفيش اتصال بالسيرفر. راجع النت وجرّب تاني");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("الجلسة انتهت. سجّل دخولك تاني");
  if (!res.ok) throw new Error(data?.error || FALLBACK);
  if (data === null) throw new Error(FALLBACK);
  return data;
}

export async function getList(url: string): Promise<any[]> {
  const data = await getJson(url);
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  throw new Error(FALLBACK);
}

export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : FALLBACK);

/** حذف سجل: لو السيرفر رفض أو وقع، بتظهر رسالة بدل ما الصفحة تسكت */
export async function deleteAt(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "DELETE" });
    if (res.ok) return true;
    const d = await res.json().catch(() => null);
    notify(d?.error || "الحذف ماتمش");
  } catch {
    notify("مفيش اتصال بالسيرفر، والحذف ماتمش");
  }
  return false;
}
