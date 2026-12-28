// قواعد ثابتة على الكود نفسه: لو غلطة قديمة رجعت، النشر يقف
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";

const files = globSync("src/**/*.{ts,tsx}").map((f) => [f.replaceAll("\\", "/"), readFileSync(f, "utf8")]);
const where = (re, only = () => true) => files.filter(([f, s]) => only(f) && re.test(s)).map(([f]) => f);

test("الباسورد مابيتقارنش كنص عادي", () => {
  assert.deepEqual(where(/\.password\s*={2,3}|={2,3}\s*\w+\.password\b/), []);
});

test("عطل السيرفر مابيرجعش قايمة فاضية", () => {
  assert.deepEqual(where(/catch[^{]*\{[^}]*NextResponse\.json\(\[\]/, (f) => f.includes("/api/")), []);
});

test("مفيش نافذة متصفح قديمة", () => {
  assert.deepEqual(where(/(?<![\w.])(?:window\.)?(?:alert|confirm)\(/), []);
});

test("فحص الصحة مابيصحّيش الداتا بيز", () => {
  assert.ok(!/@\/db/.test(readFileSync("src/app/api/health/route.ts", "utf8")));
});

test("كل صفحة ليها عنوان", () => {
  const pages = globSync("src/app/**/page.tsx").map((f) => f.replaceAll("\\", "/")).filter((f) => f !== "src/app/page.tsx");
  const missing = pages.filter((p) => {
    try {
      return !/title:/.test(readFileSync(p.replace("page.tsx", "layout.tsx"), "utf8"));
    } catch {
      return true;
    }
  });
  assert.deepEqual(missing, []);
});
