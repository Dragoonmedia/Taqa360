import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { JWTPayload } from "@/lib/auth";
import { tenantClause } from "@/lib/guard";

/** اسم القسم في سجل التعديلات (history_logs) */
export const WORK_ORDER_LOG = "أوامر الشغل";

export type WorkOrderSnapshot = {
  tenant_id: string | null;
  order_number: string | null;
  plate_number: string | null;
  sap_number: string | null;
  maintenance_type: string | null;
  operation_type: string | null;
  target_approval: string | null;
  cost: string | null;
  start_date: string | null;
  description: string | null;
  is_deleted: number | null;
};

/** أمر الشغل زي ما هو دلوقتي (قبل التعديل أو المسح)، أو null لو مش موجود أو خارج نطاق الفرع */
export async function readWorkOrder(user: JWTPayload, id: number): Promise<WorkOrderSnapshot | null> {
  const res: any = await db.execute(sql`
    SELECT tenant_id, order_number, plate_number, sap_number, maintenance_type, operation_type, target_approval,
      COALESCE(cost, 0)::float8 AS cost, start_date::text AS start_date, description, COALESCE(is_deleted, 0) AS is_deleted
    FROM work_orders WHERE id = ${id} AND ${tenantClause(user)} LIMIT 1`);
  return (res.rows || res)[0] ?? null;
}

const FIELDS = ["plate_number", "sap_number", "maintenance_type", "operation_type", "target_approval", "cost", "start_date", "description"] as const;
const same = (a: unknown, b: unknown) => String(a ?? "").trim() === String(b ?? "").trim() || (["", "-"].includes(String(a ?? "").trim()) && ["", "-"].includes(String(b ?? "").trim()));

/** سطر في السجل: مين عدّل أو مسح إيه، والقيم قبل وبعد. مشكلة في السجل مش بتوقف العملية نفسها */
export async function logWorkOrder(user: JWTPayload, action: "تعديل" | "مسح", id: number, before: WorkOrderSnapshot, after: WorkOrderSnapshot | null) {
  try {
    const oldData: Record<string, unknown> = { id, order_number: before.order_number };
    let newData: Record<string, unknown> | null = null;
    if (action === "تعديل") {
      if (!after) return;
      const changed = FIELDS.filter((f) => !same(before[f], after[f]));
      if (changed.length === 0) return;
      newData = {};
      for (const f of changed) {
        oldData[f] = before[f];
        newData[f] = after[f];
      }
    } else {
      for (const f of FIELDS) oldData[f] = before[f];
    }
    await db.execute(sql`
      INSERT INTO history_logs (tenant_id, plate_number, module_name, action_type, old_data, new_data, user_name)
      VALUES (${before.tenant_id || "master"}, ${before.plate_number}, ${WORK_ORDER_LOG}, ${action}, ${JSON.stringify(oldData)}::jsonb,
        ${newData ? JSON.stringify(newData) : null}::jsonb, ${user.name || user.username})`);
  } catch (e) {
    console.error("work order log:", e);
  }
}
