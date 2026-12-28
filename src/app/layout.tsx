import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import NotifyHost from "@/components/ui/NotifyHost";

export const metadata: Metadata = {
  title: { default: "TAQA 360 - Trans Gas / TAQA ARABIA", template: "%s | TAQA 360" },
  description: "منظومة إدارة الأسطول والمرافق - طاقة عربية",
  applicationName: "TAQA 360",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon-32.png", type: "image/png", sizes: "32x32" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: { url: "/icons/icon-180.png", sizes: "180x180" },
  },
  appleWebApp: { capable: true, title: "TAQA 360", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  // نظام داخلي: مايظهرش في جوجل
  robots: { index: false, follow: false },
};

// التكبير بالصوابع مفتوح (كان مقفول بـ maximum-scale و user-scalable)
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B1A3B",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        {/* سكريبت ضبط اللغة والوضع الليلي اللحظي وتسجيل Service Worker */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function(){
                try {
                  var dark = localStorage.getItem('fleet360_dark') === 'true' || 
                             localStorage.getItem('fleet360_theme') === 'dark' || 
                             localStorage.getItem('theme') === 'dark';
                  var lang = localStorage.getItem('fleet360_lang') || localStorage.getItem('lang') || 'ar';
                  if (dark) document.documentElement.classList.add('dark');
                  document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
                  document.documentElement.setAttribute('lang', lang);
                } catch(e){}

                if ('serviceWorker' in navigator) {
                  window.addEventListener('load', function() {
                    navigator.serviceWorker.register('/sw.js').catch(function(){});
                  });
                }
              })();
            `,
          }}
        />
      </head>
      <body className="bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-white min-h-screen transition-colors duration-300 antialiased selection:bg-teal-500 selection:text-white">
        <AppProvider>{children}</AppProvider>
        <NotifyHost />
      </body>
    </html>
  );
}
