import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// بترد إن السيرفر شغال من غير ما تفتح الداتا بيز، عشان الفحص المتكرر مايصحّيش Neon ويستهلك ساعاته.
// عطل الداتا بيز نفسه بيبان جوه الصفحات برسالة وزرار «جرّب تاني».
export function GET() {
  return NextResponse.json({ status: "ok", app: "TAQA 360", timestamp: new Date().toISOString() });
}
