"use client";
import { Lock } from "lucide-react";

export default function NoAccessPage() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]" dir="rtl">
      <div className="text-center p-8 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm w-full max-w-md">
        <Lock size={40} className="mx-auto text-amber-500 mb-4" />
        <h2 className="text-xl font-black text-gray-900 dark:text-white mb-2">مفيش قوائم متاحة لحسابك</h2>
        <p className="text-sm text-gray-500">كلّم مدير النظام يحدد لك القسم (الأسطول أو المرافق) والمناطق المسموحة.</p>
      </div>
    </div>
  );
}
