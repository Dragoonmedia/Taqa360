"use client";
import React, { useMemo, useState } from "react";
import { Receipt, Plus, Search, Paperclip, Pencil, Trash2, Filter, RotateCcw, Link2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { canWrite } from "@/lib/permissions";
import ExportExcelButton from "@/components/ExportExcelButton";
import { Card, PageTitle, inputAuto, inputCls, btnPrimary, btnSoft, send, Loading, Empty, fmt, useData, SOURCES } from "@/components/utilities/ui";
import ExpenseForm, { type ExpenseDraft } from "@/components/utilities/ExpenseForm";
import { useAreaOptions, useCenters, useSites, useExpenseTypes } from "@/components/utilities/useLookups";
import { askConfirm, notify } from "@/lib/notify";
import LoadError from "@/components/ui/LoadError";

interface Row {
  id: number; source: string; reconciliation_id: number | null; cost_center_id: number | null; site_id: number | null; meter_id: number | null;
  area_id: number | null; expense_date: string | null; expense_type: string | null; description: string | null; vendor: string | null;
  invoice_no: string | null; gross_amount: number; tax_rate: number | null; tax_amount: number; markup_amount: number; vat_amount: number;
  net_amount: number; drive_link: string | null; notes: string | null; site_name: string | null; area_name: string | null;
  cost_center_name: string | null; recon_no: string | null; recon_status: string | null; meter_number: string | null; files_count: number;
}

const today = () => new Date().toISOString().slice(0, 10);
const yearStart = () => `${new Date().getFullYear()}-01-01`;
const emptyFilters = () => ({ from: yearStart(), to: today(), area_id: "", site_id: "", cost_center_id: "", source: "", expense_type: "", q: "" });
type GroupBy = "" | "expense_type" | "site_name" | "month" | "cost_center_name" | "area_name";

export default function ExpensesPage() {
  const { user } = useApp();
  const writable = canWrite(user, "utilities");
  const { options: areaOptions } = useAreaOptions();
  const { data: sites } = useSites();
  const { data: centers } = useCenters();
  const { types } = useExpenseTypes();
  const [draft, setDraft] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [groupBy, setGroupBy] = useState<GroupBy>("");
  const [edit, setEdit] = useState<ExpenseDraft | null>(null);

  const qs = new URLSearchParams(Object.entries(applied).filter(([, v]) => v) as [string, string][]).toString();
  const { data, loading, error, reload } = useData<{ rows: Row[]; truncated: boolean }>(`/api/utilities/expenses?${qs}`, { rows: [], truncated: false });
  const rows = data.rows;

  const totals = useMemo(
    () => rows.reduce((t, r) => ({ gross: t.gross + r.gross_amount, tax: t.tax + r.tax_amount, extra: t.extra + r.markup_amount + r.vat_amount, net: t.net + r.net_amount }), { gross: 0, tax: 0, extra: 0, net: 0 }),
    [rows]
  );

  const groups = useMemo(() => {
    if (!groupBy) return [];
    const m = new Map<string, { key: string; n: number; net: number; gross: number }>();
    for (const r of rows) {
      const key = groupBy === "month" ? (r.expense_date || "").slice(0, 7) || "بدون تاريخ" : (r as any)[groupBy] || "غير محدد";
      const g = m.get(key) || { key, n: 0, net: 0, gross: 0 };
      g.n++; g.net += r.net_amount; g.gross += r.gross_amount;
      m.set(key, g);
    }
    const list = Array.from(m.values());
    return groupBy === "month" ? list.sort((a, b) => a.key.localeCompare(b.key)) : list.sort((a, b) => b.net - a.net);
  }, [rows, groupBy]);

  const remove = async (r: Row) => {
    if (!(await askConfirm("حذف البند؟"))) return;
    try { await send(`/api/utilities/expenses?id=${r.id}`, "DELETE"); reload(); } catch (e: any) { notify(e.message); }
  };

  const excel = rows.map((r) => ({
    "التاريخ": r.expense_date || "", "المصدر": SOURCES[r.source] || r.source, "رقم الاستعاضة": r.recon_no || "",
    "مركز التكلفة": r.cost_center_name || "", "المنطقة": r.area_name || "", "الموقع": r.site_name || "", "العداد": r.meter_number || "",
    "نوع المصروف": r.expense_type || "", "البيان": r.description || "", "المورد": r.vendor || "", "رقم الفاتورة": r.invoice_no || "",
    "الإجمالي": r.gross_amount, "نسبة الضريبة %": r.tax_rate ?? "", "خصم الضريبة": r.tax_amount, "الزيادة": r.markup_amount,
    "القيمة المضافة": r.vat_amount, "الصافي": r.net_amount, "عدد الصور": r.files_count, "لينك Drive": r.drive_link || "",
  }));

  const groupLabel: Record<string, string> = { expense_type: "نوع المصروف", site_name: "الموقع", month: "الشهر", cost_center_name: "مركز التكلفة", area_name: "المنطقة" };

  return (
    <div className="space-y-5" dir="rtl">
      <PageTitle icon={<Receipt size={24} />} title="سجل المصروفات" sub="كل بنود الاستعاضات والكوثر والمصروفات المباشرة في مكان واحد">
        <ExportExcelButton data={excel} fileName="سجل المصروفات" buttonText="تصدير إكسل" />
        {writable && <button className={btnPrimary} onClick={() => setEdit({})}><Plus size={16} /> مصروف مباشر / الكوثر</button>}
      </PageTitle>

      <Card className="p-3 space-y-2">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
          <input type="date" className={inputCls} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} title="من" />
          <input type="date" className={inputCls} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} title="إلى" />
          <select className={inputCls} value={draft.area_id} onChange={(e) => setDraft({ ...draft, area_id: e.target.value })}>
            <option value="">كل المناطق</option>
            {areaOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <select className={inputCls} value={draft.site_id} onChange={(e) => setDraft({ ...draft, site_id: e.target.value })}>
            <option value="">كل المواقع</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className={inputCls} value={draft.cost_center_id} onChange={(e) => setDraft({ ...draft, cost_center_id: e.target.value })}>
            <option value="">كل المراكز</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className={inputCls} value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })}>
            <option value="">كل المصادر</option>
            {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className={inputCls} value={draft.expense_type} onChange={(e) => setDraft({ ...draft, expense_type: e.target.value })}>
            <option value="">كل الأنواع</option>
            {types.map((t) => <option key={t}>{t}</option>)}
          </select>
          <div className="relative">
            <Search size={14} className="absolute right-2.5 top-3 text-gray-400" />
            <input className={`${inputCls} pr-8`} placeholder="بيان / مورد / فاتورة" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} onKeyDown={(e) => e.key === "Enter" && setApplied(draft)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <button className={btnPrimary} onClick={() => setApplied(draft)}><Filter size={15} /> تطبيق الفلتر</button>
          <button className={btnSoft} onClick={() => { const e = emptyFilters(); setDraft(e); setApplied(e); }}><RotateCcw size={13} /> مسح</button>
          <span className="text-xs font-bold text-gray-500 mr-auto">تجميع حسب:</span>
          <select className={inputAuto} value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
            <option value="">بدون تجميع</option>
            {Object.entries(groupLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[["عدد البنود", rows.length, false], ["الإجمالي", totals.gross, true], ["خصم الضريبة", totals.tax, true], ["الزيادة + القيمة المضافة", totals.extra, true], ["الصافي", totals.net, true]].map(([k, v, money]) => (
          <Card key={k as string} className="p-3">
            <p className="text-[11px] font-bold text-gray-500">{k}</p>
            <p className="text-xl font-black text-blue-950 dark:text-white">{money ? fmt(v) : String(v)}</p>
          </Card>
        ))}
      </div>
      {data.truncated && <p className="text-xs font-bold text-amber-700">النتايج كتير (أكتر من 5000 بند). ضيّق الفترة أو الفلتر عشان تشوف الكل.</p>}

      {groupBy && groups.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-sky-900 text-white font-black"><tr><th className="py-2.5 px-3">{groupLabel[groupBy]}</th><th className="py-2.5 px-3">البنود</th><th className="py-2.5 px-3">الإجمالي</th><th className="py-2.5 px-3">الصافي</th><th className="py-2.5 px-3">النسبة</th></tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {groups.map((g) => (
                <tr key={g.key}>
                  <td className="py-2 px-3 font-black">{g.key}</td><td className="py-2 px-3">{g.n}</td><td className="py-2 px-3">{fmt(g.gross)}</td>
                  <td className="py-2 px-3 font-black">{fmt(g.net)}</td>
                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 bg-sky-500 rounded" style={{ width: `${totals.net ? Math.max(2, (g.net / totals.net) * 120) : 0}px` }} />
                      {totals.net ? ((g.net / totals.net) * 100).toFixed(1) : 0}%
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card className="overflow-x-auto">
        {loading ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : rows.length === 0 ? <Empty text="مفيش مصروفات بالفلتر ده" /> : (
          <table className="w-full text-right text-xs">
            <thead className="bg-blue-950 text-white font-black">
              <tr>{["التاريخ", "المصدر", "مركز التكلفة", "الموقع", "النوع", "البيان", "الإجمالي", "ضريبة", "زيادة+ق.م", "الصافي", "", ""].map((h, i) => <th key={i} className="py-3 px-2.5 whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                  <td className="py-2.5 px-2.5 whitespace-nowrap">{r.expense_date || "—"}</td>
                  <td className="py-2.5 px-2.5 whitespace-nowrap">{SOURCES[r.source] || r.source}{r.recon_no ? ` ${r.recon_no}` : ""}</td>
                  <td className="py-2.5 px-2.5">{r.cost_center_name || "—"}</td>
                  <td className="py-2.5 px-2.5">{r.site_name || r.area_name || "—"}</td>
                  <td className="py-2.5 px-2.5">{r.expense_type || "—"}</td>
                  <td className="py-2.5 px-2.5 max-w-[280px] truncate" title={r.description || ""}>{r.description || "—"}</td>
                  <td className="py-2.5 px-2.5">{fmt(r.gross_amount)}</td>
                  <td className="py-2.5 px-2.5">{r.tax_amount ? fmt(r.tax_amount) : "—"}</td>
                  <td className="py-2.5 px-2.5">{r.markup_amount + r.vat_amount ? fmt(r.markup_amount + r.vat_amount) : "—"}</td>
                  <td className="py-2.5 px-2.5 font-black">{fmt(r.net_amount)}</td>
                  <td className="py-2.5 px-2.5 whitespace-nowrap">
                    {r.files_count > 0 && <span className="inline-flex items-center gap-0.5 text-sky-700 font-bold"><Paperclip size={12} />{r.files_count}</span>}
                    {r.drive_link && <a href={r.drive_link} target="_blank" rel="noreferrer" className="inline-flex text-emerald-700 mr-1"><Link2 size={13} /></a>}
                  </td>
                  <td className="py-2.5 px-2.5">
                    <div className="flex gap-1">
                      <button className="p-1 text-gray-600 cursor-pointer" onClick={() => setEdit({ ...r })}><Pencil size={13} /></button>
                      {writable && r.recon_status !== "reimbursed" && <button className="p-1 text-red-500 cursor-pointer" onClick={() => remove(r)}><Trash2 size={13} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {edit && (
        <ExpenseForm
          initial={edit}
          sites={sites}
          centers={centers}
          types={types}
          writable={writable && (edit as any).recon_status !== "reimbursed"}
          lockedRecon={edit.reconciliation_id ? { id: edit.reconciliation_id, label: `استعاضة رقم ${(edit as any).recon_no || edit.reconciliation_id}` } : null}
          onClose={() => setEdit(null)}
          onSaved={reload}
        />
      )}
    </div>
  );
}
