"use client";
// طباعة الاستعاضة بنفس شكل شيت Petty Cash Reconciliation
import React, { use, useEffect, useState } from "react";

const fmt = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "";
};
const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : "");

export default function PrintReconciliation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch(`/api/utilities/reconciliations/${id}`, { cache: "no-store" })
      .then(async (res) => {
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || "تعذر التحميل");
        setR(d);
        setTimeout(() => window.print(), 400);
      })
      .catch((e) => setErr(e.message));
  }, [id]);

  if (err) return <div className="p-10 text-center font-bold text-red-600" dir="rtl">{err}</div>;
  if (!r) return <div className="p-10 text-center" dir="rtl">جاري التحميل...</div>;

  const cell = "border border-gray-500 px-2 py-1.5";
  return (
    <div className="bg-white text-black min-h-screen p-6 print:p-0 text-[12px]" dir="rtl">
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } .no-print { display: none !important; } body { background: #fff !important; } }`}</style>
      <div className="no-print mb-4 flex gap-2">
        <button onClick={() => window.print()} className="px-4 py-2 bg-blue-900 text-white rounded-lg font-bold">طباعة</button>
        <button onClick={() => window.close()} className="px-4 py-2 bg-gray-200 rounded-lg font-bold">إغلاق</button>
      </div>

      <div className="flex items-start justify-between mb-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/taqa-logo.png" alt="TAQA" className="h-14 object-contain" />
        <div className="text-center">
          <h1 className="text-lg font-black" dir="ltr">Petty Cash Reconciliation</h1>
          <p className="font-bold">مركز التكلفة: {r.cost_center_name}{r.cost_center_code ? ` (${r.cost_center_code})` : ""}</p>
        </div>
        <table className="border-collapse text-[11px]" dir="ltr">
          <tbody>
            <tr><td className={`${cell} font-black`} colSpan={2}>NO : {r.recon_no || r.id}</td></tr>
            <tr><td className={`${cell} font-bold`} colSpan={2}>REPORTING PERIOD</td></tr>
            <tr><td className={cell}>FROM</td><td className={cell}>{d10(r.period_from)}</td></tr>
            <tr><td className={cell}>TO</td><td className={cell}>{d10(r.period_to)}</td></tr>
          </tbody>
        </table>
      </div>
      {r.branch && <p className="mb-2 font-bold">Branch: {r.branch}</p>}

      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-gray-200 font-black">
            {["#", "التاريخ", "المقر", "المنطقة", "المصروف", "البيان / الوصف", "أجمالى التكلفة", "خصم الضريبة", "صافى التكلفة"].map((h) => (
              <th key={h} className={cell}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.lines.map((l: any, i: number) => (
            <tr key={l.id}>
              <td className={`${cell} text-center`}>{i + 1}</td>
              <td className={`${cell} whitespace-nowrap`}>{d10(l.expense_date)}</td>
              <td className={cell}>{l.site_name || ""}</td>
              <td className={cell}>{l.area_name || ""}</td>
              <td className={cell}>{l.expense_type || ""}</td>
              <td className={cell}>{l.description || ""}</td>
              <td className={`${cell} text-left`}>{fmt(l.gross_amount)}</td>
              <td className={`${cell} text-left`}>{fmt(l.tax_amount)}</td>
              <td className={`${cell} text-left font-bold`}>{fmt(l.net_amount)}</td>
            </tr>
          ))}
          <tr className="font-black bg-gray-100">
            <td className={cell} colSpan={6}>الإجمالي</td>
            <td className={`${cell} text-left`}>{fmt(r.total_gross)}</td>
            <td className={`${cell} text-left`}>{fmt(r.total_tax)}</td>
            <td className={`${cell} text-left`}>{fmt(r.total_net)}</td>
          </tr>
        </tbody>
      </table>

      <div className="flex justify-between items-start mt-4">
        <div className="grid grid-cols-4 gap-10 text-center font-bold pt-8 flex-1 ml-10" dir="ltr">
          {["Admin G.M Signature", "Area Manager", "Administrative Affairs", "Reviewed By"].map((s) => (
            <div key={s}><div className="border-t border-black pt-1">{s}</div></div>
          ))}
        </div>
        <table className="border-collapse font-black" dir="ltr">
          <tbody>
            <tr><td className={cell}>FINAL BALANCE</td><td className={`${cell} min-w-[110px]`}>{fmt(r.total_net)}</td></tr>
            <tr><td className={cell}>CASH ON HAND</td><td className={cell}>{r.cash_on_hand === null ? "" : fmt(r.cash_on_hand)}</td></tr>
            <tr><td className={cell}>DIFFERENCE</td><td className={cell}>{r.difference === null ? "" : fmt(r.difference)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="mt-6 text-[9px] text-gray-500" dir="ltr">TAQA 360 — printed {new Date().toLocaleString("en-GB")}</p>
    </div>
  );
}
