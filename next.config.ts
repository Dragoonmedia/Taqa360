import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  // السكريبتات من نفس الموقع بس: أي ملف سكريبت من موقع تاني أو eval بيتمنع.
  // 'unsafe-inline' لسه موجودة لأن Next بيكتب سكريبت جوه الصفحة. شيلها محتاج nonce مع كل فتحة صفحة (حمل زيادة على السيرفر).
  { key: "Content-Security-Policy", value: `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'` },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: { resolveAlias: { "@aws-sdk/client-s3": "./src/lib/empty-module.ts" } },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // 🔒 ردود الـ API فيها بيانات حساسة: منع أي كاش (متصفح أو وسيط)
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
