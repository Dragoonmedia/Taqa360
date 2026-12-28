import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { verifyToken, revalidateSession } from "@/lib/auth";
import { powerOf, ROLE_POWER, requirePage, requireSection, tenantClause } from "@/lib/guard";
import { WORK_ORDER_LOG } from "@/lib/work-order-log";
import { listFault } from "@/lib/list-fault";

export const dynamic = "force-dynamic";

function auth(req: NextRequest) {
  try { return verifyToken(req.cookies.get("fleet360_token")?.value || ""); } catch { return null; }
}

export async function GET(req: NextRequest) {
  try {
    const user = await revalidateSession(auth(req));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const noAccess = requireSection(user, "fleet"); if (noAccess) return noAccess;

    const { searchParams } = new URL(req.url);
    const plateNumber = searchParams.get("plateNumber");

    // سجل تعديل ومسح أوامر الشغل: للمديرين والمالك بس، كل واحد في نطاق فرعه
    if (searchParams.get("module") === "work_orders") {
      const hidden = requirePage(user, "fleet.work_orders"); if (hidden) return hidden;
      if (powerOf(user.role) < ROLE_POWER.admin) return NextResponse.json({ error: "السجل متاح للمديرين بس" }, { status: 403 });
      const log = await db.execute(sql`SELECT id, plate_number, action_type, old_data, new_data, user_name, created_at::text AS created_at FROM history_logs WHERE module_name = ${WORK_ORDER_LOG} AND ${tenantClause(user)} ORDER BY id DESC LIMIT 200`);
      return NextResponse.json((log as any).rows || log || []);
    }

    let raw;
    if (plateNumber) {
      if (user.role === "super_admin") {
        raw = await db.execute(sql`SELECT * FROM history_logs WHERE plate_number = ${plateNumber} ORDER BY created_at DESC`);
      } else {
        raw = await db.execute(sql`SELECT * FROM history_logs WHERE plate_number = ${plateNumber} AND tenant_id = ${user.tenantId || 'master'} ORDER BY created_at DESC`);
      }
    } else {
      return NextResponse.json([]); // يجب تحديد سيارة
    }

    const rows = (raw as any).rows || raw || [];
    return NextResponse.json(rows);
  } catch (error) {
    return listFault("/api/history-logs", error, "تعذر تحميل السجل");
  }
}
