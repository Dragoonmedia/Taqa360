// تعريف أقسام البرنامج وصفحاتها — مشترك بين السيرفر والمتصفح.
// الأقسام: الأسطول (fleet) والمرافق (utilities). أي مستخدم ممكن يتحدد له قسم واحد أو الاتنين،
// وممكن نخفي عنه قوائم كاملة جوه القسم (hidden_pages).

export type Section = "fleet" | "utilities";

export interface PageDef {
  key: string;
  section: Section;
  label: string;
  href: string;
  /** صفحات للمديرين بس (مش بتتخفي ولا بتظهر للمستخدم العادي) */
  adminOnly?: boolean;
}

export const SECTION_LABELS: Record<Section, string> = {
  fleet: "الأسطول",
  utilities: "المرافق",
};

export const PAGES: PageDef[] = [
  { key: "fleet.dashboard", section: "fleet", label: "لوحة التحكم", href: "/dashboard" },
  { key: "fleet.vehicles", section: "fleet", label: "السيارات", href: "/dashboard/vehicles" },
  { key: "fleet.fuel", section: "fleet", label: "الوقود", href: "/dashboard/fuel" },
  { key: "fleet.work_orders", section: "fleet", label: "الصيانة", href: "/dashboard/work-orders" },
  { key: "fleet.oil", section: "fleet", label: "الزيوت وقطع الغيار", href: "/dashboard/oil-changes" },
  { key: "fleet.inspections", section: "fleet", label: "فحص السيارات", href: "/dashboard/vehicle-inspection" },
  { key: "fleet.fleet_data", section: "fleet", label: "داتا الأسطول الشاملة", href: "/dashboard/fleet-data" },
  { key: "fleet.approvals", section: "fleet", label: "الطلبات والموافقات", href: "/dashboard/approvals" },

  { key: "utilities.overview", section: "utilities", label: "ملخص المرافق", href: "/dashboard/utilities" },
  { key: "utilities.expenses", section: "utilities", label: "سجل المصروفات", href: "/dashboard/utilities/expenses" },
  { key: "utilities.reconciliations", section: "utilities", label: "الاستعاضات", href: "/dashboard/utilities/reconciliations" },
  { key: "utilities.cost_centers", section: "utilities", label: "مراكز التكلفة والنقدية", href: "/dashboard/utilities/cost-centers" },
  { key: "utilities.sites", section: "utilities", label: "المواقع والعدادات", href: "/dashboard/utilities/sites" },
  { key: "utilities.areas", section: "utilities", label: "المناطق", href: "/dashboard/utilities/areas" },
  { key: "utilities.import", section: "utilities", label: "استيراد ملفات إكسل", href: "/dashboard/utilities/import" },
];

export const ALL_SECTIONS: Section[] = ["fleet", "utilities"];

type AccessUser = {
  role?: string | null;
  sections?: unknown;
  hiddenPages?: unknown;
} | null | undefined;

/** يقرأ قايمة JSON مخزّنة كنص. null = مفيش تقييد */
export function parseList(v: unknown): string[] | null {
  if (v === null || v === undefined || v === "") return null;
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string") {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p.map(String) : null;
    } catch {
      return null;
    }
  }
  return null;
}

function isTopRole(user: AccessUser) {
  return user?.role === "owner" || user?.role === "super_admin";
}

export function hasSection(user: AccessUser, section: Section): boolean {
  if (!user) return false;
  if (isTopRole(user)) return true;
  const list = parseList(user.sections);
  return list === null ? true : list.includes(section);
}

export function pageVisible(user: AccessUser, key: string): boolean {
  if (!user) return false;
  if (isTopRole(user)) return true;
  const def = PAGES.find((p) => p.key === key);
  const section = (def?.section || key.split(".")[0]) as Section;
  if (!hasSection(user, section)) return false;
  const hidden = parseList(user.hiddenPages) || [];
  return !hidden.includes(key);
}

/** أول صفحة مسموح بيها للمستخدم (للتحويل بعد الدخول) */
export function firstAllowedHref(user: AccessUser): string {
  const p = PAGES.find((pg) => pageVisible(user, pg.key));
  return p ? p.href : "/dashboard/no-access";
}

/** الصفحة المطابقة لمسار معين (أطول تطابق) */
export function pageForPath(path: string): PageDef | undefined {
  let best: PageDef | undefined;
  for (const p of PAGES) {
    if (path === p.href || (p.href !== "/dashboard" && path.startsWith(p.href + "/"))) {
      if (!best || p.href.length > best.href.length) best = p;
    }
  }
  return best;
}
