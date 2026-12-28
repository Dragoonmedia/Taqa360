import test from "node:test";
import assert from "node:assert/strict";
import { afterFailure, lockedNow, LOCK_MS, MAX_ATTEMPTS } from "../src/lib/login-rules.ts";

test("5 محاولات غلط بتقفل، و4 لأ", () => {
  const t = 1_000_000;
  let a = null;
  for (let i = 1; i < MAX_ATTEMPTS; i++) a = afterFailure(a, t + i);
  assert.equal(lockedNow(a, t + 10), false);
  a = afterFailure(a, t + 10);
  assert.equal(lockedNow(a, t + 11), true);
  assert.equal(lockedNow(a, t + 10 + LOCK_MS + 1), false);
});

test("المحاولات القديمة مابتتحسبش مع الجديدة", () => {
  const a = { count: 4, first: 0, lockedUntil: 0 };
  assert.deepEqual(afterFailure(a, LOCK_MS + 1), { count: 1, first: LOCK_MS + 1, lockedUntil: 0 });
});
