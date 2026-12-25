// ── حماية ضد التخمين (Brute-force): 5 محاولات فاشلة = قفل 15 دقيقة لنفس (IP + اسم مستخدم) ──
// ملاحظة: التخزين في ذاكرة السيرفر (best-effort على Vercel Serverless). للحماية الكاملة استخدم Redis/Upstash.
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const attempts = new Map<string, { count: number; first: number; lockedUntil: number }>();

export function isLocked(key: string) {
  const a = attempts.get(key);
  return !!a && a.lockedUntil > Date.now();
}
export function registerFailure(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || now - a.first > LOCK_MS) {
    attempts.set(key, { count: 1, first: now, lockedUntil: 0 });
    return;
  }
  a.count += 1;
  if (a.count >= MAX_ATTEMPTS) a.lockedUntil = now + LOCK_MS;
  if (attempts.size > 5000) attempts.clear();
}
export function clearFailures(key: string) {
  attempts.delete(key);
}
