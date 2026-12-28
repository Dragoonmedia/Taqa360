"use client";
import { AlertTriangle, RefreshCw } from "lucide-react";

/** بتظهر بدل «مفيش بيانات» لما التحميل نفسه يفشل */
export default function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" dir="rtl" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-2xl p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle size={22} className="text-red-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-black text-red-800 dark:text-red-200">فيه مشكلة في التحميل</p>
          <p className="text-sm text-red-700 dark:text-red-300">{message}. بياناتك مااتمسحتش، بس مش ظاهرة دلوقتي.</p>
        </div>
      </div>
      <button type="button" onClick={onRetry} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white rounded-xl font-bold text-sm cursor-pointer shrink-0">
        <RefreshCw size={16} /> جرّب تاني
      </button>
    </div>
  );
}
