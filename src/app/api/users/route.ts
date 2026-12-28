import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { verifyToken, revalidateSession } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { sanitizeAccess } from "@/lib/user-access";
import { listFault } from "@/lib/list-fault";

export const dynamic = 'force-dynamic';

function auth(req: NextRequest) {
  try { return verifyToken(req.cookies.get("fleet360_token")?.value || ""); } catch { return null; }
}

const ROLE_POWER: Record<string, number> = {
  owner: 4,
  super_admin: 3,
  admin: 2,
  user: 1,
};

function powerOf(role?: string) {
  return ROLE_POWER[role || "user"] ?? 1;
}

export async function GET(req: NextRequest) {
  try {
    const user = await revalidateSession(auth(req));

    if (!user || powerOf(user.role) < ROLE_POWER.admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let rows;
    if (user.role === "owner" || user.role === "super_admin") {
      rows = await db.select().from(users).orderBy(desc(users.id));
    } else {
      rows = await db.select().from(users).where(eq(users.tenantId, user.tenantId || 'master')).orderBy(desc(users.id));
    }
    // 🔒 كان بيرجّع حقل password (الـ hash) لكل المستخدمين — بنشيله قبل الإرسال
    return NextResponse.json(rows.map(({ password, ...safe }: any) => safe));
  } catch (error) {
    return listFault("/api/users", error, "تعذر تحميل المستخدمين");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await revalidateSession(auth(req));

    if (!user || powerOf(user.role) < ROLE_POWER.admin) {
      return NextResponse.json({ error: "Forbidden: Access Denied" }, { status: 403 });
    }

    const body = await req.json();
    const username = String(body.username || "").trim().toLowerCase();
    const rawPassword = String(body.password || "").trim();
    const name = String(body.name || "").trim();
    let requestedRole = String(body.role || "user").trim();

    if (!username || !rawPassword || !name) {
      return NextResponse.json({ error: "الاسم واسم الدخول وكلمة المرور مطلوبين" }, { status: 400 });
    }
    if (rawPassword.length < 8) {
      return NextResponse.json({ error: "كلمة المرور لازم تكون 8 حروف على الأقل" }, { status: 400 });
    }

    if (user.role !== "owner" && powerOf(requestedRole) >= powerOf(user.role)) {
      requestedRole = "user";
    }

    if (user.role === "admin") {
      requestedRole = "user";
    }

    let assignedTenant = user.tenantId || "master";

    const canCreateBranch = user.role === "owner" || user.role === "super_admin";
    if (canCreateBranch && requestedRole === "admin" && body.createNewBranch) {
      // 🔒 اسم الفرع الجديد مينفعش يطابق فرع موجود (مثلاً master) وإلا الأدمن الجديد يدخل على بيانات فرع تاني
      if (username === "master") {
        return NextResponse.json({ error: "اسم مستخدم محجوز" }, { status: 400 });
      }
      const existingTenant = await db.execute(sql`SELECT 1 FROM users WHERE tenant_id = ${username} LIMIT 1`);
      if (((existingTenant as any).rows || existingTenant || []).length > 0) {
        return NextResponse.json({ error: "اسم الفرع مستخدم مسبقاً" }, { status: 400 });
      }
      assignedTenant = username;
    }

    let permissionsJson = "[]";
    try {
      const parsed = typeof body.permissions === "string" ? JSON.parse(body.permissions || "[]") : (body.permissions || []);
      if (Array.isArray(parsed)) permissionsJson = JSON.stringify(parsed.filter((p: unknown) => typeof p === "string").slice(0, 100));
    } catch {}

    // الأقسام والمناطق والقوائم المخفية (فاضية = يشوف كل حاجة)
    const access = await sanitizeAccess(body, user, requestedRole);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: 400 });

    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    const result = await db.execute(sql`
      INSERT INTO users (username, password, name, role, permissions, tenant_id, sections, area_ids, hidden_pages)
      VALUES (
        ${username}, ${hashedPassword}, ${name}, ${requestedRole}, 
        ${permissionsJson}, 
        ${assignedTenant},
        ${access.sections}, ${access.area_ids}, ${access.hidden_pages}
      ) RETURNING id, username, name, role, permissions, tenant_id, created_at
    `);

    const newUser = (result as any).rows?.[0] || (result as any)[0];

    return NextResponse.json({ success: true, user: newUser }, { status: 201 });
  } catch (error: any) {
    if (String(error?.message).includes("unique")) {
      return NextResponse.json({ error: "اسم المستخدم مسجل مسبقاً" }, { status: 400 });
    }
    console.error("POST /api/users error:", error);
    return NextResponse.json({ error: "فشل الإضافة" }, { status: 500 });
  }
}
