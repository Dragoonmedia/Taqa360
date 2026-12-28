"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { dismiss, getNotifyState, subscribeNotify } from "@/lib/notify";

export default function NotifyHost() {
  const { notices, question } = useSyncExternalStore(subscribeNotify, getNotifyState, getNotifyState);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!question) return;
    const before = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") question.answer(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [question]);

  return (
    <div dir="rtl" className="print:hidden">
      <div className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:start-4 sm:w-96 z-[120] space-y-2">
        {notices.map((n) => (
          <div
            key={n.id}
            role={n.kind === "error" ? "alert" : "status"}
            className={`flex items-start gap-3 rounded-2xl border p-4 shadow-xl text-sm font-bold ${
              n.kind === "error" ? "bg-red-50 border-red-200 text-red-800" : "bg-emerald-50 border-emerald-200 text-emerald-900"
            }`}
          >
            {n.kind === "error" ? <AlertTriangle size={20} className="shrink-0" /> : <CheckCircle2 size={20} className="shrink-0" />}
            <p className="flex-1 whitespace-pre-line break-words">{n.text}</p>
            <button type="button" aria-label="إغلاق الرسالة" onClick={() => dismiss(n.id)} className="p-1 -m-1 cursor-pointer">
              <X size={18} />
            </button>
          </div>
        ))}
      </div>

      {question && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4" onMouseDown={() => question.answer(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-describedby="confirm-text"
            onMouseDown={(e) => e.stopPropagation()}
            className="bg-white dark:bg-gray-900 rounded-2xl shadow-xl w-full max-w-md p-6 space-y-5"
          >
            <p id="confirm-text" className="font-bold text-gray-900 dark:text-white whitespace-pre-line break-words">{question.text}</p>
            <div className="flex gap-3">
              <button ref={cancelRef} type="button" onClick={() => question.answer(false)} className="flex-1 py-3 bg-gray-100 dark:bg-gray-800 dark:text-white hover:bg-gray-200 font-bold rounded-xl cursor-pointer">
                إلغاء
              </button>
              <button type="button" onClick={() => question.answer(true)} className="flex-1 py-3 bg-[#0B1A3B] hover:bg-blue-900 text-white font-bold rounded-xl cursor-pointer">
                تأكيد
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
