"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

type Row = { id: number; plate_number: string | null; action_type: string; old_data: any; new_data: any; user_name: string | null; created_at: string };

const LABELS: Record<string, string> = {
  plate_number: "اللوحة", sap_number: "رقم SAP", maintenance_type: "نوع الصيانة", operation_type: "نوع العملية",
  target_approval: "موجه للموافقة إلى", cost: "التكلفة", start_date: "التاريخ", description: "الوصف",
};
const show = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? "فاضي" : String(v));
// العمود متخزن بتوقيت UTC من غير منطقة زمنية
const when = (v: string) =>
  new Date(/Z|[+-]\d\d:?\d\d$/.test(v) ? v : v.replace(" ", "T") + "Z").toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** سجل تعديل ومسح أوامر الشغل (للمديرين والمالك) */
export default function WorkOrderLog() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/history-logs?module=work_orders", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!live) return;
        if (!r.ok || !Array.isArray(d)) setError(d?.error || "تعذر تحميل السجل");
        else setRows(d);
      })
      .catch(() => live && setError("خطأ في الاتصال بالخادم"));
    return () => { live = false; };
  }, []);

  if (error) return <p className="text-sm font-bold text-red-600">{error}</p>;
  if (!rows) return <Loader2 className="mx-auto animate-spin text-teal-600" />;
  if (rows.length === 0) return <p className="py-8 text-center text-sm text-gray-500">مفيش تعديلات متسجلة لسه. أي تعديل أو مسح من دلوقتي هيظهر هنا.</p>;

  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-800" dir="rtl">
      {rows.map((r) => (
        <li key={r.id} className="py-3 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`px-2 py-0.5 rounded-md text-xs font-bold ${r.action_type === "مسح" ? "bg-red-100 text-red-700" : "bg-teal-50 text-teal-700"}`}>{r.action_type}</span>
            <span className="font-mono font-bold text-blue-900 dark:text-blue-300">{r.old_data?.order_number || `#${r.old_data?.id ?? ""}`}</span>
            <span className="font-bold text-gray-900 dark:text-white">{r.plate_number}</span>
            <span className="text-xs text-gray-500 ms-auto">{r.user_name} · {when(r.created_at)}</span>
          </div>
          {r.new_data ? (
            <ul className="text-xs text-gray-600 dark:text-gray-300 space-y-0.5">
              {Object.keys(r.new_data).map((k) => (
                <li key={k}><b>{LABELS[k] || k}:</b> من «{show(r.old_data?.[k])}» إلى «{show(r.new_data[k])}»</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-gray-600 dark:text-gray-300">
              {[r.old_data?.maintenance_type, r.old_data?.cost != null ? `${Number(r.old_data.cost).toLocaleString()} ج.م` : "", r.old_data?.start_date, r.old_data?.description].filter(Boolean).join(" · ")}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
