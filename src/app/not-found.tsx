import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "الصفحة مش موجودة" };

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#070e1d] text-white p-6" dir="rtl">
      <div className="text-center max-w-md space-y-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/taqa-logo.png" alt="TAQA" className="w-44 h-24 object-contain bg-white rounded-2xl px-4 py-2 mx-auto" />
        <p className="text-5xl font-black text-amber-400">404</p>
        <h1 className="text-2xl font-black">الصفحة دي مش موجودة</h1>
        <p className="text-gray-300">اللينك ممكن يكون غلط أو الصفحة اتنقلت. بياناتك زي ما هي.</p>
        <Link href="/dashboard" className="inline-block px-6 py-3 rounded-xl font-bold bg-teal-600 hover:bg-teal-500">ارجع للوحة التحكم</Link>
      </div>
    </main>
  );
}
