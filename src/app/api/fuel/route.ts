import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { fuelRecords, vehicles } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { verifyToken, revalidateSession } from "@/lib/auth";
import { tenantOf, requireWrite, requireSection, requirePage } from "@/lib/guard";
import { listFault } from "@/lib/list-fault";

export const dynamic = 'force-dynamic';

function auth(req: NextRequest) {
  try { return verifyToken(req.cookies.get("fleet360_token")?.value || ""); } catch { return null; }
}

export async function GET(req: NextRequest) {
  try {
    const user = await revalidateSession(auth(req));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const noAccess = requireSection(user, "fleet"); if (noAccess) return noAccess;
    const raw = await db.execute(sql`SELECT * FROM fuel_records WHERE tenant_id = ${tenantOf(user)} AND is_deleted = 0 ORDER BY id DESC`);
    return NextResponse.json((raw as any).rows || raw || []);
  } catch (error) {
    return listFault("/api/fuel", error, "تعذر تحميل سجلات الوقود");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await revalidateSession(auth(req));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const noAccess = requirePage(user, "fleet.fuel"); if (noAccess) return noAccess;
    const denied = requireWrite(user, "fuel");
    if (denied) return denied;

    const body = await req.json().catch(() => ({}));
    let plateNumber = String(body.plateNumber || "").trim();
    let vehicleId = body.vehicleId ? Number(body.vehicleId) : null;
    if (!plateNumber) return NextResponse.json({ error: "رقم اللوحة مطلوب" }, { status: 400 });

    const litersNum = Number(body.liters) || 0;
    const costPerLiterNum = Number(body.costPerLiter) || 0;
    const totalCostNum = Number(body.totalCost) || (litersNum * costPerLiterNum);
    const odometerNum = Number(body.odometer) || 0;

    const result = await db.execute(sql`
      INSERT INTO fuel_records (tenant_id, vehicle_id, plate_number, driver_name, liters, cost_per_liter, total_cost, odometer, station, fuel_date)
      VALUES (${tenantOf(user)}, ${vehicleId}, ${plateNumber}, ${body.driverName || ""}, ${litersNum}, ${costPerLiterNum}, ${totalCostNum}, ${odometerNum}, ${body.station || ""}, ${body.fuelDate || null})
      RETURNING *
    `);
    
    // ⚡ تحديث عداد السيارة
    if (vehicleId && odometerNum > 0) {
      try { await db.execute(sql`UPDATE vehicles SET current_km = GREATEST(COALESCE(current_km, 0), ${odometerNum}) WHERE id = ${vehicleId} AND tenant_id = ${tenantOf(user)}`); } catch (e) { console.error("fuel: vehicle km update failed:", e); }
    }

    // ⚡ تسجيل الحركة في الـ Audit Log أوتوماتيكياً
    try {
      await db.execute(sql`
        INSERT INTO history_logs (tenant_id, plate_number, module_name, action_type, user_name)
        VALUES (${tenantOf(user)}, ${plateNumber}, 'سجلات الوقود', 'إضافة فاتورة وقود جديدة', ${user.username})
      `);
    } catch (logErr) { console.error("History Log Error:", logErr); }

    return NextResponse.json({ success: true, data: (result as any).rows?.[0] }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/fuel error:", error);
    return NextResponse.json({ error: "فشل الحفظ" }, { status: 500 });
  }
}
