import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { areaIn } from "@/lib/guard";
import { utilAuth, isResponse, rowsOf, intOrNull, fail } from "@/lib/utilities";
import { STORAGE_FREE_BYTES, storageReady } from "@/lib/storage";

export const dynamic = "force-dynamic";

// ملخص المرافق + التنبيهات. بيتحسب لما الصفحة تتفتح بس (مفيش تحديث تلقائي ولا مهام في الخلفية).
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.overview" });
  if (isResponse(ctx)) return ctx;
  try {
    const year = intOrNull(new URL(req.url).searchParams.get("year")) || new Date().getFullYear();
    const t = ctx.tenant;

    const [byMonth, byType, bySite, counts, centers, staleRecons, storage] = await Promise.all([
      db.execute(sql`SELECT EXTRACT(MONTH FROM expense_date)::int AS month, SUM(net_amount)::float AS total
        FROM expenses WHERE COALESCE(tenant_id,'master') = ${t} AND is_deleted = 0 AND EXTRACT(YEAR FROM expense_date) = ${year}
        GROUP BY 1 ORDER BY 1`),
      db.execute(sql`SELECT COALESCE(expense_type,'غير محدد') AS type, SUM(net_amount)::float AS total, COUNT(*)::int AS n
        FROM expenses WHERE COALESCE(tenant_id,'master') = ${t} AND is_deleted = 0 AND EXTRACT(YEAR FROM expense_date) = ${year}
        GROUP BY 1 ORDER BY 2 DESC`),
      db.execute(sql`SELECT COALESCE(s.name,'بدون موقع') AS site, SUM(e.net_amount)::float AS total
        FROM expenses e LEFT JOIN sites s ON s.id = e.site_id
        WHERE COALESCE(e.tenant_id,'master') = ${t} AND e.is_deleted = 0 AND EXTRACT(YEAR FROM e.expense_date) = ${year}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
      db.execute(sql`SELECT
        (SELECT COUNT(*)::int FROM sites s WHERE COALESCE(s.tenant_id,'master') = ${t} AND s.is_active = 1 AND ${areaIn(sql.raw("s.area_id"), ctx.allowed)}) AS sites,
        (SELECT COUNT(*)::int FROM meters m JOIN sites s ON s.id = m.site_id WHERE COALESCE(m.tenant_id,'master') = ${t} AND m.is_active = 1 AND ${areaIn(sql.raw("s.area_id"), ctx.allowed)}) AS meters,
        (SELECT COUNT(*)::int FROM reconciliations WHERE COALESCE(tenant_id,'master') = ${t} AND status <> 'reimbursed') AS open_recons,
        (SELECT COUNT(*)::int FROM sites s WHERE COALESCE(s.tenant_id,'master') = ${t} AND s.is_active = 1 AND ${areaIn(sql.raw("s.area_id"), ctx.allowed)}
           AND NOT EXISTS (SELECT 1 FROM meters m WHERE m.site_id = s.id)) AS sites_without_meters`),
      db.execute(sql`SELECT c.id, c.name,
          COALESCE((SELECT SUM(amount) FROM cash_funds f WHERE f.cost_center_id = c.id), 0)::float AS funds_total,
          COALESCE((SELECT SUM(e.net_amount) FROM expenses e JOIN reconciliations r ON r.id = e.reconciliation_id
                    WHERE r.cost_center_id = c.id AND r.status <> 'reimbursed' AND e.is_deleted = 0), 0)::float AS pending_total
        FROM cost_centers c WHERE COALESCE(c.tenant_id,'master') = ${t} AND c.is_active = 1 ORDER BY c.name`),
      db.execute(sql`SELECT r.id, r.recon_no, r.status, c.name AS cost_center_name,
          (CURRENT_DATE - COALESCE(r.period_to, r.created_at::date))::int AS age_days
        FROM reconciliations r JOIN cost_centers c ON c.id = r.cost_center_id
        WHERE COALESCE(r.tenant_id,'master') = ${t} AND r.status <> 'reimbursed'
          AND CURRENT_DATE - COALESCE(r.period_to, r.created_at::date) > 30
        ORDER BY age_days DESC LIMIT 10`),
      db.execute(sql`SELECT COALESCE(SUM(size_bytes),0)::bigint AS used, COUNT(*)::int AS files FROM attachments`),
    ]);

    const centerRows = rowsOf(centers).map((c: any) => {
      const cash = Math.round((c.funds_total - c.pending_total) * 100) / 100;
      return { ...c, cash_in_hand: cash, ratio: c.funds_total > 0 ? cash / c.funds_total : null };
    });
    const st = rowsOf(storage)[0] || { used: 0, files: 0 };
    const used = Number(st.used) || 0;
    const storagePct = Math.round((used / STORAGE_FREE_BYTES) * 1000) / 10;

    // ── التنبيهات (بتتحسب دلوقتي بس) ──
    const alerts: { level: "danger" | "warning" | "info"; text: string; href?: string }[] = [];
    for (const c of centerRows) {
      if (c.funds_total > 0 && c.cash_in_hand < 0) {
        alerts.push({ level: "danger", text: `مركز "${c.name}": المصروف تحت الاستعاضة أكبر من النقدية المحمّلة بـ ${Math.abs(c.cash_in_hand).toLocaleString("en")} ج`, href: "/dashboard/utilities/cost-centers" });
      } else if (c.ratio !== null && c.ratio < 0.2) {
        alerts.push({ level: "warning", text: `مركز "${c.name}": النقدية في اليد ${c.cash_in_hand.toLocaleString("en")} ج بس (أقل من 20%). وقت رفع استعاضة.`, href: "/dashboard/utilities/cost-centers" });
      }
    }
    for (const r of rowsOf(staleRecons) as any[]) {
      alerts.push({
        level: "warning",
        text: `استعاضة ${r.recon_no || r.id} (${r.cost_center_name}) ${r.status === "submitted" ? "مرفوعة ولسه متصرفتش" : "لسه مفتوحة"} من ${r.age_days} يوم`,
        href: `/dashboard/utilities/reconciliations?id=${r.id}`,
      });
    }
    const cnt = rowsOf(counts)[0] || {};
    if (cnt.sites_without_meters > 0) {
      alerts.push({ level: "info", text: `${cnt.sites_without_meters} موقع مفيش عليه عدادات متسجلة`, href: "/dashboard/utilities/sites" });
    }
    if (storagePct >= 60) {
      alerts.push({ level: storagePct >= 85 ? "danger" : "warning", text: `مساحة صور الفواتير وصلت ${storagePct}% من المجاني (5 جيجا)` });
    }

    return NextResponse.json({
      year,
      byMonth: rowsOf(byMonth),
      byType: rowsOf(byType),
      bySite: rowsOf(bySite),
      counts: cnt,
      centers: centerRows,
      alerts,
      storage: { used, files: st.files, pct: storagePct, ready: storageReady(), limit: STORAGE_FREE_BYTES },
    });
  } catch (e) {
    return fail(e);
  }
}
