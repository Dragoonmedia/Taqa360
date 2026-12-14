import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  utilAuth, isResponse, rowsOf, intOrNull, textOrNull, money, dateOrNull, normName, bad, fail,
} from "@/lib/utilities";
import { deleteObject, storageReady } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const KINDS = ["sites", "petty_cash", "alkawthar"];
const METER_TYPES = ["electricity", "water", "gas", "internet", "phone", "other"];
const BILLING = ["prepaid", "postpaid", "claim"];
const STATUSES = ["open", "submitted", "reimbursed"];
const MAX_LINES = 5000;

// سجل عمليات الاستيراد
export async function GET(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.import" });
  if (isResponse(ctx)) return ctx;
  try {
    const rows = rowsOf(
      await db.execute(sql`SELECT id, kind, file_name, rows_count, summary, created_by, created_at, undone_at
        FROM import_batches WHERE COALESCE(tenant_id,'master') = ${ctx.tenant} ORDER BY id DESC LIMIT 200`)
    );
    return NextResponse.json(rows);
  } catch (e) {
    return fail(e);
  }
}

/**
 * حفظ ملف متقري في المتصفح (الملف نفسه مبيترفعش للسيرفر، بس البيانات بعد المراجعة).
 * كله في عملية واحدة: يا يتحفظ كله يا مفيش حاجة.
 */
export async function POST(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.import", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  const body = await req.json().catch(() => ({}));
  const kind = KINDS.includes(body.kind) ? body.kind : null;
  if (!kind) return bad("نوع الاستيراد مش معروف");
  const fileHash = textOrNull(body.file_hash, 128);
  const fileName = textOrNull(body.file_name, 200);
  const who = ctx.user.name || ctx.user.username;
  const t = ctx.tenant;

  if (fileHash && !body.force) {
    const prev = rowsOf(
      await db.execute(sql`SELECT id, created_at FROM import_batches
        WHERE COALESCE(tenant_id,'master') = ${t} AND kind = ${kind} AND file_hash = ${fileHash} AND undone_at IS NULL LIMIT 1`)
    )[0];
    if (prev) return NextResponse.json({ error: "الملف ده (نفس النوع) اتستورد قبل كده", duplicate: true, batchId: prev.id }, { status: 409 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const batch = (
      await client.query(
        "INSERT INTO import_batches (tenant_id, kind, file_name, file_hash, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id",
        [t, kind, fileName, fileHash, who]
      )
    ).rows[0];
    const batchId: number = batch.id;
    let count = 0;
    let summary = "";

    // ══════════ المواقع والعدادات (شيت Data) ══════════
    if (kind === "sites") {
      const sites = Array.isArray(body.sites) ? body.sites.slice(0, 1000) : [];
      const existing = (
        await client.query("SELECT id, name, aliases, area_id FROM sites WHERE COALESCE(tenant_id,'master') = $1", [t])
      ).rows;
      const find = (name: string) =>
        existing.find(
          (s: any) => normName(s.name) === normName(name) || String(s.aliases || "").split("|").some((a) => normName(a) === normName(name))
        );
      let newSites = 0;
      let newMeters = 0;
      for (const s of sites) {
        const name = textOrNull(s.name, 150);
        if (!name) continue;
        const areaId = intOrNull(s.area_id);
        if (ctx.allowed !== null && (!areaId || !ctx.allowed.includes(areaId))) throw new Error("AREA_SCOPE");
        let site: any = find(name);
        if (!site) {
          site = (
            await client.query(
              "INSERT INTO sites (tenant_id, area_id, name, site_type, aliases, import_batch_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, aliases, area_id",
              [t, areaId, name, textOrNull(s.site_type, 50) || "مقر", textOrNull(s.aliases, 500), batchId]
            )
          ).rows[0];
          existing.push(site);
          newSites++;
        }
        const meters = (
          await client.query("SELECT meter_type, meter_number, billing_type FROM meters WHERE site_id = $1", [site.id])
        ).rows;
        for (const m of Array.isArray(s.meters) ? s.meters : []) {
          const type = METER_TYPES.includes(m.meter_type) ? m.meter_type : "other";
          const number = textOrNull(m.meter_number, 80);
          const billing = BILLING.includes(m.billing_type) ? m.billing_type : "postpaid";
          const dup = meters.some(
            (x: any) => x.meter_type === type && (number ? x.meter_number === number : !x.meter_number && x.billing_type === billing)
          );
          if (dup) continue;
          await client.query(
            "INSERT INTO meters (tenant_id, site_id, meter_type, meter_number, billing_type, import_batch_id) VALUES ($1,$2,$3,$4,$5,$6)",
            [t, site.id, type, number, billing, batchId]
          );
          meters.push({ meter_type: type, meter_number: number, billing_type: billing });
          newMeters++;
        }
      }
      count = newSites + newMeters;
      summary = `${newSites} موقع جديد، ${newMeters} عداد جديد`;
    }

    // ══════════ الاستعاضات (Petty Cash Reconciliation) ══════════
    if (kind === "petty_cash") {
      const cc = intOrNull(body.cost_center_id);
      if (!cc) throw new Error("NO_CC");
      const center = (
        await client.query("SELECT id FROM cost_centers WHERE id = $1 AND COALESCE(tenant_id,'master') = $2", [cc, t])
      ).rows[0];
      if (!center) throw new Error("NO_CC");
      const recons = Array.isArray(body.recons) ? body.recons.slice(0, 200) : [];
      let reconCount = 0;
      let lineCount = 0;
      const skipped: string[] = [];
      for (const r of recons) {
        const no = textOrNull(r.recon_no, 30);
        if (no) {
          const dup = (await client.query("SELECT id FROM reconciliations WHERE cost_center_id = $1 AND recon_no = $2", [cc, no])).rows[0];
          if (dup) {
            skipped.push(no);
            continue;
          }
        }
        const status = STATUSES.includes(r.status) ? r.status : "reimbursed";
        const rec = (
          await client.query(
            `INSERT INTO reconciliations (tenant_id, cost_center_id, recon_no, period_from, period_to, branch, cash_on_hand, status,
               reimbursed_at, notes, import_batch_id, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
            [t, cc, no, dateOrNull(r.period_from), dateOrNull(r.period_to), textOrNull(r.branch, 120), money(r.cash_on_hand),
             status, status === "reimbursed" ? dateOrNull(r.period_to) : null, textOrNull(r.notes, 500), batchId, who]
          )
        ).rows[0];
        reconCount++;
        const lines = Array.isArray(r.lines) ? r.lines.slice(0, MAX_LINES) : [];
        for (const l of lines) {
          const gross = money(l.gross_amount) ?? 0;
          const tax = money(l.tax_amount) ?? 0;
          // القيم القديمة بتتحفظ زي ما هي في الإكسل (من غير إعادة حساب)
          const net = money(l.net_amount) ?? Math.round((gross - tax) * 100) / 100;
          await client.query(
            `INSERT INTO expenses (tenant_id, source, reconciliation_id, cost_center_id, site_id, area_id, expense_date,
               expense_type, description, gross_amount, tax_amount, net_amount, import_batch_id, created_by)
             VALUES ($1,'petty_cash',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
            [t, rec.id, cc, intOrNull(l.site_id), intOrNull(l.area_id), dateOrNull(l.expense_date),
             textOrNull(l.expense_type, 120), textOrNull(l.description, 1000), gross, tax, net, batchId, who]
          );
          lineCount++;
        }
      }
      // أسماء المواقع اللي ربطتها يدوي بتتحفظ كأسماء بديلة للملفات الجاية
      for (const a of Array.isArray(body.aliases) ? body.aliases.slice(0, 200) : []) {
        const siteId = intOrNull(a.site_id);
        const alias = textOrNull(a.alias, 150);
        if (!siteId || !alias) continue;
        await client.query(
          `UPDATE sites SET aliases = CASE WHEN aliases IS NULL OR aliases = '' THEN $1
             WHEN position($1 in aliases) > 0 THEN aliases ELSE aliases || '|' || $1 END
           WHERE id = $2 AND COALESCE(tenant_id,'master') = $3`,
          [alias, siteId, t]
        );
      }
      count = lineCount;
      summary = `${reconCount} استعاضة، ${lineCount} بند` + (skipped.length ? ` — اتخطّى المكرر: ${skipped.join("، ")}` : "");
    }

    // ══════════ ملخص تعاملات الكوثر ══════════
    if (kind === "alkawthar") {
      const cc = intOrNull(body.cost_center_id);
      const lines = Array.isArray(body.lines) ? body.lines.slice(0, MAX_LINES) : [];
      let added = 0;
      let dupes = 0;
      for (const l of lines) {
        const date = dateOrNull(l.expense_date);
        const desc = textOrNull(l.description, 1000);
        const gross = money(l.gross_amount) ?? 0;
        const exists = (
          await client.query(
            `SELECT 1 FROM expenses WHERE COALESCE(tenant_id,'master') = $1 AND source = 'alkawthar' AND is_deleted = 0
               AND expense_date IS NOT DISTINCT FROM $2::date AND description IS NOT DISTINCT FROM $3 AND gross_amount = $4 LIMIT 1`,
            [t, date, desc, gross]
          )
        ).rows[0];
        if (exists) {
          dupes++;
          continue;
        }
        const markup = money(l.markup_amount) ?? 0;
        const vat = money(l.vat_amount) ?? 0;
        const net = money(l.net_amount) ?? Math.round((gross + markup + vat) * 100) / 100;
        await client.query(
          `INSERT INTO expenses (tenant_id, source, cost_center_id, area_id, expense_date, expense_type, description, vendor,
             gross_amount, markup_amount, vat_amount, net_amount, import_batch_id, created_by)
           VALUES ($1,'alkawthar',$2,$3,$4,$5,$6,'الكوثر',$7,$8,$9,$10,$11,$12)`,
          [t, cc, intOrNull(l.area_id), date, textOrNull(l.expense_type, 120), desc, gross, markup, vat, net, batchId, who]
        );
        added++;
      }
      count = added;
      summary = `${added} بند من الكوثر` + (dupes ? ` — ${dupes} مكرر اتخطّى` : "");
    }

    await client.query("UPDATE import_batches SET rows_count = $1, summary = $2 WHERE id = $3", [count, summary, batchId]);
    await client.query("COMMIT");
    return NextResponse.json({ success: true, batchId, count, summary });
  } catch (e: any) {
    await client.query("ROLLBACK").catch(() => null);
    if (e?.message === "NO_CC") return bad("اختار مركز التكلفة للاستعاضات");
    if (e?.message === "AREA_SCOPE") return bad("فيه مواقع على مناطق خارج صلاحيتك", 403);
    return fail(e);
  } finally {
    client.release();
  }
}

// التراجع عن رفعة كاملة
export async function DELETE(req: NextRequest) {
  const ctx = await utilAuth(req, { page: "utilities.import", write: "utilities_setup" });
  if (isResponse(ctx)) return ctx;
  const id = intOrNull(new URL(req.url).searchParams.get("id"));
  if (!id) return bad("رقم الرفعة مطلوب");
  const client = await pool.connect();
  let keys: string[] = [];
  try {
    await client.query("BEGIN");
    const b = (
      await client.query("SELECT * FROM import_batches WHERE id = $1 AND COALESCE(tenant_id,'master') = $2 FOR UPDATE", [id, ctx.tenant])
    ).rows[0];
    if (!b) {
      await client.query("ROLLBACK");
      return bad("الرفعة مش موجودة", 404);
    }
    if (b.undone_at) {
      await client.query("ROLLBACK");
      return bad("الرفعة دي اتلغت قبل كده");
    }
    // الملفات المرفوعة على بنود الرفعة دي (لو حد ضاف صور بعد الاستيراد)
    keys = (
      await client.query(
        `DELETE FROM attachments WHERE entity_type = 'expense' AND entity_id IN (SELECT id FROM expenses WHERE import_batch_id = $1)
         RETURNING object_key`,
        [id]
      )
    ).rows.map((r: any) => r.object_key);
    const ex = await client.query("DELETE FROM expenses WHERE import_batch_id = $1", [id]);
    const rc = await client.query("DELETE FROM reconciliations WHERE import_batch_id = $1", [id]);
    // العدادات والمواقع بتتمسح بس لو مفيش عليها مصروفات اتسجلت بعد كده
    const mt = await client.query(
      "DELETE FROM meters m WHERE import_batch_id = $1 AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.meter_id = m.id AND e.is_deleted = 0)",
      [id]
    );
    const st = await client.query(
      `DELETE FROM sites s WHERE import_batch_id = $1
         AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.site_id = s.id AND e.is_deleted = 0)
         AND NOT EXISTS (SELECT 1 FROM meters m WHERE m.site_id = s.id)`,
      [id]
    );
    await client.query("UPDATE import_batches SET undone_at = now() WHERE id = $1", [id]);
    await client.query("COMMIT");
    if (keys.length && storageReady()) for (const k of keys) await deleteObject(k).catch(() => null);
    return NextResponse.json({
      success: true,
      removed: { expenses: ex.rowCount, reconciliations: rc.rowCount, meters: mt.rowCount, sites: st.rowCount },
    });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => null);
    return fail(e);
  } finally {
    client.release();
  }
}
