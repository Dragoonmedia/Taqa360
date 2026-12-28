import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { verifyToken, revalidateSession } from "@/lib/auth";
import { requireSection } from "@/lib/guard";
import { listFault } from "@/lib/list-fault";

export const dynamic = "force-dynamic";

function auth(req: NextRequest) {
  try { return verifyToken(req.cookies.get("fleet360_token")?.value || ""); } catch { return null; }
}

// ── GET: جلب إشعارات المستخدم الحالي غير المقروءة ──
export async function GET(req: NextRequest) {
  try {
    const user = await revalidateSession(auth(req));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const noAccess = requireSection(user, "fleet"); if (noAccess) return noAccess;

    const raw = await db.execute(sql`
      SELECT * FROM notifications
      WHERE target_username = ${user.username} AND is_read = 0
      ORDER BY created_at DESC
      LIMIT 30
    `);
    const rows = (raw as any).rows || raw || [];
    return NextResponse.json(rows);
  } catch (error) {
    return listFault("/api/notifications", error, "تعذر تحميل التنبيهات");
  }
}

// ── PATCH: تعليم كل إشعارات المستخدم كمقروءة ──
export async function PATCH(req: NextRequest) {
  try {
    const user = await revalidateSession(auth(req));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const noAccess = requireSection(user, "fleet"); if (noAccess) return noAccess;

    await db.execute(sql`
      UPDATE notifications SET is_read = 1
      WHERE target_username = ${user.username} AND is_read = 0
    `);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH Notifications Error:", error);
    return NextResponse.json({ error: "فشل التحديث" }, { status: 500 });
  }
}
