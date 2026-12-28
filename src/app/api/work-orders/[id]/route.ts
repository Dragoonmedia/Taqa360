import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { verifyToken, revalidateSession } from "@/lib/auth";
import { tenantClause, tenantOf, isGlobalUser, requireWrite, requirePage } from "@/lib/guard";
import { logWorkOrder, readWorkOrder } from "@/lib/work-order-log";

export const dynamic = "force-dynamic";

function auth(req: NextRequest) {
  try {
    return verifyToken(req.cookies.get("fleet360_token")?.value || "");
  } catch {
    return null;
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> | { id: string } }) {
  try {
    const user = await revalidateSession(auth(req));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const noAccess = requirePage(user, "fleet.work_orders"); if (noAccess) return noAccess;
    const denied = requireWrite(user, "work_orders");
    if (denied) return denied;

    const resolvedParams = await Promise.resolve(params);
    const id = Number(resolvedParams.id);
    if (!id || isNaN(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

    const body = await req.json();

    const plate = String(body.plateNumber || body.plate_number || "").trim();
    const sap = String(body.sapNumber || body.sap_number || body.sapNo || body.sap || body["رقم SAP"] || body["رقم ساب"] || "").trim();
    const maintType = String(body.maintenanceType || body.maintenance_type || "صيانة عامة").trim();
    const opType = String(body.operationType || body.operation_type || "صيانة جديدة").trim();
    const targetApproval = String(body.targetApproval || body.target_approval || "-").trim();
    const cost = parseFloat(String(body.cost || 0).replace(/[^0-9.-]/g, "")) || 0;
    const startDate = body.startDate || body.start_date || new Date().toISOString().slice(0, 10);
    const desc = String(body.description || "").trim();

    const before = await readWorkOrder(user, id);
    if (!before) return NextResponse.json({ error: "أمر الشغل غير موجود" }, { status: 404 });

    await db.execute(sql`
      UPDATE work_orders
      SET 
        plate_number = CASE WHEN ${plate} <> '' THEN ${plate} ELSE plate_number END,
        sap_number = ${sap},
        maintenance_type = ${maintType},
        operation_type = ${opType},
        target_approval = ${targetApproval},
        cost = ${cost},
        start_date = ${startDate}::date,
        description = ${desc}
      WHERE id = ${id} AND ${tenantClause(user)}
    `);

    await logWorkOrder(user, "تعديل", id, before, {
      ...before, plate_number: plate || before.plate_number, sap_number: sap, maintenance_type: maintType, operation_type: opType,
      target_approval: targetApproval, cost: String(cost), start_date: String(startDate).slice(0, 10), description: desc,
    });

    return NextResponse.json({ success: true, id, sap_number: sap });
  } catch (error: any) {
    console.error("PUT /api/work-orders/[id] error:", error);
    return NextResponse.json({ error: "فشل تعديل أمر الشغل" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> | { id: string } }) {
  try {
    const user = await revalidateSession(auth(req));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const noAccess = requirePage(user, "fleet.work_orders"); if (noAccess) return noAccess;
    const denied = requireWrite(user, "work_orders");
    if (denied) return denied;

    const resolvedParams = await Promise.resolve(params);
    const id = Number(resolvedParams.id);
    if (!id || isNaN(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    const before = await readWorkOrder(user, id);

    await db.execute(sql`
      UPDATE work_orders SET is_deleted = 1, status = 'deleted' WHERE id = ${id} AND ${tenantClause(user)}
    `);
    if (before && !before.is_deleted) await logWorkOrder(user, "مسح", id, before, null);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("/api/work-orders/[id] error:", error);
    return NextResponse.json({ error: "فشل حذف أمر الشغل" }, { status: 500 });
  }
}
