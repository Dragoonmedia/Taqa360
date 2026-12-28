// ── حماية ضد التخمين: 5 محاولات غلط = قفل 15 دقيقة ──
// المحاولات محفوظة في جدول login_attempts، فالقفل بيفضل حتى لو السيرفر اتقفل وفتح.
// المفتاح (IP + اسم المستخدم) بيتخزن كبصمة sha256، يعني الجدول مفيهوش اسم ولا عنوان مقروء.
// لو الجدول لسه ما اتعملش أو الداتا بيز وقعت: بنرجع لذاكرة السيرفر زي الأول، والسبب بيتسجل.
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { afterFailure, lockedNow, LOCK_MS, MAX_ATTEMPTS, type Attempt } from "@/lib/login-rules";

const memory = new Map<string, Attempt>();
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

let warned = false;
function fallback(where: string, e: unknown) {
  if (warned) return;
  warned = true;
  console.error(`login_attempts (${where}): بنستخدم ذاكرة السيرفر مؤقتاً`, e);
}

export async function isLocked(key: string): Promise<boolean> {
  const now = Date.now();
  if (lockedNow(memory.get(key), now)) return true;
  try {
    const res: any = await db.execute(sql`
      SELECT 1 FROM login_attempts WHERE key_hash = ${hashKey(key)} AND locked_until > now() LIMIT 1`);
    return (res.rows || res || []).length > 0;
  } catch (e) {
    fallback("read", e);
    return false;
  }
}

export async function registerFailure(key: string): Promise<void> {
  const now = Date.now();
  if (memory.size > 5000) memory.clear();
  memory.set(key, afterFailure(memory.get(key), now));
  const windowSec = LOCK_MS / 1000;
  try {
    // نفس قواعد afterFailure بس في جملة واحدة، عشان محاولتين في نفس اللحظة يتعدوا الاتنين
    await db.execute(sql`
      INSERT INTO login_attempts AS a (key_hash, fail_count, first_at, locked_until)
      VALUES (${hashKey(key)}, 1, now(), NULL)
      ON CONFLICT (key_hash) DO UPDATE SET
        fail_count = CASE WHEN a.first_at < now() - make_interval(secs => ${windowSec}) THEN 1 ELSE a.fail_count + 1 END,
        first_at = CASE WHEN a.first_at < now() - make_interval(secs => ${windowSec}) THEN now() ELSE a.first_at END,
        locked_until = CASE
          WHEN a.first_at < now() - make_interval(secs => ${windowSec}) THEN NULL
          WHEN a.fail_count + 1 >= ${MAX_ATTEMPTS} THEN now() + make_interval(secs => ${windowSec})
          ELSE a.locked_until END`);
    // تنضيف السطور القديمة (الجدول بيفضل صغير)
    await db.execute(sql`DELETE FROM login_attempts WHERE first_at < now() - interval '1 day'`);
  } catch (e) {
    fallback("write", e);
  }
}

export async function clearFailures(key: string): Promise<void> {
  memory.delete(key);
  try {
    await db.execute(sql`DELETE FROM login_attempts WHERE key_hash = ${hashKey(key)}`);
  } catch (e) {
    fallback("clear", e);
  }
}
