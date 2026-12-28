import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { signToken } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { clearFailures, isLocked, registerFailure } from "@/lib/login-throttle";

export const dynamic = 'force-dynamic';

function throttleKey(req: NextRequest, username: string) {
  const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  return `${ip}|${username}`;
}

// hash وهمي علشان وقت الرد يبقى متقارب سواء المستخدم موجود أو لأ
const DUMMY_HASH = bcrypt.hashSync("fleet360-dummy-password", 10);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "").trim();

    if (!username || !password) {
      return NextResponse.json({ error: "اسم المستخدم وكلمة المرور مطلوبان" }, { status: 400 });
    }

    const key = throttleKey(req, username);
    if (await isLocked(key)) {
      return NextResponse.json({ error: "محاولات كتير غلط. حاول تاني بعد 15 دقيقة" }, { status: 429 });
    }

    const foundUsers = await db.select().from(users).where(eq(users.username, username)).limit(1);
    const user = foundUsers[0];

    if (!user) {
      try { await bcrypt.compare(password, DUMMY_HASH); } catch {}
      await registerFailure(key);
      return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, { status: 401 });
    }

    // 🔒 الباسورد بيتقارن بالمشفّر بس. كان فيه سطر بيقبل النص المخزّن نفسه كأنه باسورد، واتشال:
    // لو نسخة من الداتا اتسربت، النص المشفّر مابيدخّلش حد.
    let isPasswordValid = false;
    try {
      isPasswordValid = await bcrypt.compare(password, user.password);
    } catch (e) {
      console.error("login compare:", e);
    }

    if (!isPasswordValid) {
      await registerFailure(key);
      return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, { status: 401 });
    }
    await clearFailures(key);

    let perms: string[] = [];
    try { perms = JSON.parse(user.permissions || "[]"); } catch {}

    // ✅ إضافة الـ tenantId للتوكن لفصل بيانات هذا اليوزر عن غيره
    const token = signToken({
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role || "user",
      permissions: perms,
      tenantId: user.tenantId || "master", // 👈 السر هنا
      sections: user.sections ?? null,
      areaIds: user.areaIds ?? null,
      hiddenPages: user.hiddenPages ?? null,
    });

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        permissions: perms,
        tenantId: user.tenantId || "master",
        sections: user.sections ?? null,
        areaIds: user.areaIds ?? null,
        hiddenPages: user.hiddenPages ?? null,
      },
    });

    response.cookies.set("fleet360_token", token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 60 * 60 * 24, path: "/",
    });

    return response;
  } catch (error: any) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json({ error: "حدث خطأ أثناء تسجيل الدخول" }, { status: 500 });
  }
}
