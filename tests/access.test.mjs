import test from "node:test";
import assert from "node:assert/strict";
import { canWrite } from "../src/lib/permissions.ts";
import { firstAllowedHref, hasSection, pageForPath, pageVisible } from "../src/lib/sections.ts";

test("المستخدم العادي مايكتبش من غير صلاحية", () => {
  assert.equal(canWrite({ role: "user", permissions: [] }, "fuel"), false);
  assert.equal(canWrite({ role: "user", permissions: ["fuel:write"] }, "fuel"), true);
  assert.equal(canWrite({ role: "user", permissions: ["fuel:write"] }, "vehicles"), false);
  assert.equal(canWrite({ role: "admin" }, "vehicles"), true);
  assert.equal(canWrite(null, "fuel"), false);
});

test("القسم والقايمة المخفية", () => {
  const u = { role: "user", sections: '["fleet"]', hiddenPages: '["fleet.dashboard"]' };
  assert.equal(hasSection(u, "utilities"), false);
  assert.equal(pageVisible(u, "fleet.dashboard"), false);
  assert.equal(firstAllowedHref(u), "/dashboard/vehicles");
  assert.equal(pageForPath("/dashboard/utilities/areas")?.key, "utilities.areas");
});
