// قواعد قفل الدخول (حساب بس، من غير داتا بيز) عشان تتجرب لوحدها في tests/
// 5 محاولات غلط خلال 15 دقيقة = قفل 15 دقيقة

export const MAX_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60 * 1000;

export type Attempt = { count: number; first: number; lockedUntil: number };

export function lockedNow(a: Attempt | null | undefined, now: number): boolean {
  return Boolean(a && a.lockedUntil > now);
}

/** الحالة الجديدة بعد محاولة غلط */
export function afterFailure(a: Attempt | null | undefined, now: number): Attempt {
  if (!a || now - a.first > LOCK_MS) return { count: 1, first: now, lockedUntil: 0 };
  const count = a.count + 1;
  return { count, first: a.first, lockedUntil: count >= MAX_ATTEMPTS ? now + LOCK_MS : a.lockedUntil };
}
