"use client";
import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileSpreadsheet, Plus, Printer, Trash2, Pencil, Paperclip, Eye } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { canWrite } from "@/lib/permissions";
import ExportExcelButton from "@/components/ExportExcelButton";
import {
  Card, PageTitle, inputAuto, Dialog, Field, inputCls, btnPrimary, btnSoft, send, Loading, Empty, fmt, useData, RECON_STATUS, Attachments,
} from "@/components/utilities/ui";
import ExpenseForm, { type ExpenseDraft } from "@/components/utilities/ExpenseForm";
import { useCenters, useSites, useExpenseTypes } from "@/components/utilities/useLookups";
import { askConfirm, notify } from "@/lib/notify";
import LoadError from "@/components/ui/LoadError";

interface Recon {
  id: number; cost_center_id: number; cost_center_name: string; recon_no: string | null; period_from: string | null; period_to: string | null;
  branch: string | null; cash_on_hand: number | null; status: string; notes: string | null; total_gross: number; total_tax: number;
  total_net: number; lines_count: number; difference: number | null; import_batch_id: number | null; reimbursed_at: string | null;
}

const d10 = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : "");

function ReconciliationsInner() {
  const { user } = useApp();
  const writable = canWrite(user, "utilities");
  const sp = useSearchParams();
  const [cc, setCc] = useState("");
  const [status, setStatus] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const qs = new URLSearchParams({ ...(cc && { cost_center_id: cc }), ...(status && { status }), ...(year && { year }) }).toString();
  const { data: recons, loading, error, reload } = useData<Recon[]>(`/api/utilities/reconciliations?${qs}`, []);
  const { data: centers } = useCenters();
  const [form, setForm] = useState<any>(null);
  const [openId, setOpenId] = useState<number | null>(() => Number(sp.get("id")) || null);
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (!form.cost_center_id) return notify("اختار مركز التكلفة");
    setSaving(true);
    try {
      const r = await send("/api/utilities/reconciliations", "POST", form);
      setForm(null);
      reload();
      setOpenId(r.id);
    } catch (e: any) { notify(e.message); } finally { setSaving(false); }
  };

  const excel = recons.map((r) => ({
    "رقم الاستعاضة": r.recon_no || "", "مركز التكلفة": r.cost_center_name, "من": d10(r.period_from), "إلى": d10(r.period_to),
    "عدد البنود": r.lines_count, "إجمالي التكلفة": r.total_gross, "خصم الضريبة": r.total_tax, "الصافي": r.total_net,
    "النقدية في اليد": r.cash_on_hand ?? "", "الفرق": r.difference ?? "", "الحالة": RECON_STATUS[r.status]?.label || r.status,
  }));
  const years = Array.from({ length: 8 }, (_, i) => String(new Date().getFullYear() - i));

  return (
    <div className="space-y-5" dir="rtl">
      <PageTitle icon={<FileSpreadsheet size={24} />} title="الاستعاضات (Petty Cash)" sub="كل استعاضة على مركز تكلفة واحد. المصروفة بتتقفل ومينفعش تتعدّل.">
        <ExportExcelButton data={excel} fileName="الاستعاضات" buttonText="تصدير إكسل" />
        {writable && <button className={btnPrimary} onClick={() => setForm({ cost_center_id: cc || "", recon_no: "", period_from: "", period_to: "", branch: "", cash_on_hand: "", notes: "" })}><Plus size={16} /> استعاضة جديدة</button>}
      </PageTitle>

      <Card className="p-3 flex flex-wrap gap-2">
        <select className={inputAuto} value={cc} onChange={(e) => setCc(e.target.value)}>
          <option value="">كل مراكز التكلفة</option>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className={inputAuto} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(RECON_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select className={inputAuto} value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">كل السنين</option>
          {years.map((y) => <option key={y}>{y}</option>)}
        </select>
      </Card>

      <Card className="overflow-x-auto">
        {loading ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : recons.length === 0 ? <Empty text="مفيش استعاضات بالفلتر ده" /> : (
          <table className="w-full text-right text-xs">
            <thead className="bg-blue-950 text-white font-black">
              <tr>{["رقم", "مركز التكلفة", "الفترة", "البنود", "الإجمالي", "خصم الضريبة", "الصافي", "النقدية في اليد", "الفرق", "الحالة", ""].map((h) => <th key={h} className="py-3 px-3 whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {recons.map((r) => (
                <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer" onClick={() => setOpenId(r.id)}>
                  <td className="py-3 px-3 font-black">{r.recon_no || r.id}</td>
                  <td className="py-3 px-3">{r.cost_center_name}</td>
                  <td className="py-3 px-3 whitespace-nowrap">{d10(r.period_from)} ← {d10(r.period_to)}</td>
                  <td className="py-3 px-3">{r.lines_count}</td>
                  <td className="py-3 px-3">{fmt(r.total_gross)}</td>
                  <td className="py-3 px-3">{fmt(r.total_tax)}</td>
                  <td className="py-3 px-3 font-black">{fmt(r.total_net)}</td>
                  <td className="py-3 px-3">{r.cash_on_hand === null ? "—" : fmt(r.cash_on_hand)}</td>
                  <td className={`py-3 px-3 font-bold ${r.difference !== null && r.difference < 0 ? "text-red-600" : ""}`}>{r.difference === null ? "—" : fmt(r.difference)}</td>
                  <td className="py-3 px-3"><span className={`px-2 py-1 rounded-lg font-bold ${RECON_STATUS[r.status]?.cls || ""}`}>{RECON_STATUS[r.status]?.label || r.status}</span></td>
                  <td className="py-3 px-3"><Eye size={15} className="text-sky-700" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Dialog open={Boolean(form)} title="استعاضة جديدة" onClose={() => setForm(null)}>
        {form && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="مركز التكلفة" className="col-span-2">
              <select className={inputCls} value={form.cost_center_id} onChange={(e) => setForm({ ...form, cost_center_id: e.target.value })}>
                <option value="">— اختار —</option>
                {centers.filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name} (في اليد: {fmt(c.cash_in_hand)})</option>)}
              </select>
            </Field>
            <Field label="رقم الاستعاضة (فاضي = التالي تلقائي)"><input className={inputCls} value={form.recon_no} onChange={(e) => setForm({ ...form, recon_no: e.target.value })} /></Field>
            <Field label="الفرع"><input className={inputCls} value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} /></Field>
            <Field label="من"><input type="date" className={inputCls} value={form.period_from} onChange={(e) => setForm({ ...form, period_from: e.target.value })} /></Field>
            <Field label="إلى"><input type="date" className={inputCls} value={form.period_to} onChange={(e) => setForm({ ...form, period_to: e.target.value })} /></Field>
            <Field label="النقدية في اليد (فاضي = نقدية المركز)" className="col-span-2"><input type="number" className={inputCls} value={form.cash_on_hand} onChange={(e) => setForm({ ...form, cash_on_hand: e.target.value })} /></Field>
            <button className={`${btnPrimary} col-span-2`} disabled={saving} onClick={create}>إنشاء وفتح الاستعاضة</button>
          </div>
        )}
      </Dialog>

      {openId && <ReconDetail id={openId} writable={writable} onClose={() => { setOpenId(null); reload(); }} />}
    </div>
  );
}

function ReconDetail({ id, writable, onClose }: { id: number; writable: boolean; onClose: () => void }) {
  const { data: r, loading, error, reload } = useData<any>(`/api/utilities/reconciliations/${id}`, null);
  const { data: sites } = useSites();
  const { data: centers } = useCenters();
  const { types } = useExpenseTypes();
  const [line, setLine] = useState<ExpenseDraft | null>(null);
  const [head, setHead] = useState<any>(null);

  const locked = r?.status === "reimbursed";
  const canEdit = writable && !locked;

  const setStatus = async (status: string) => {
    const label = RECON_STATUS[status]?.label;
    if (!(await askConfirm(`تغيير الحالة إلى "${label}"؟${status === "reimbursed" ? "\nالاستعاضة هتتقفل ومش هينفع تعدّل بنودها." : ""}`))) return;
    try { await send(`/api/utilities/reconciliations/${id}`, "PUT", { status }); reload(); } catch (e: any) { notify(e.message); }
  };
  const saveHead = async () => {
    try { await send(`/api/utilities/reconciliations/${id}`, "PUT", head); setHead(null); reload(); } catch (e: any) { notify(e.message); }
  };
  const removeRecon = async () => {
    if (!(await askConfirm("حذف الاستعاضة بكل بنودها وصورها نهائياً؟"))) return;
    try { await send(`/api/utilities/reconciliations/${id}`, "DELETE"); onClose(); } catch (e: any) { notify(e.message); }
  };
  const removeLine = async (lineId: number) => {
    if (!(await askConfirm("حذف البند؟"))) return;
    try { await send(`/api/utilities/expenses?id=${lineId}`, "DELETE"); reload(); } catch (e: any) { notify(e.message); }
  };

  return (
    <Dialog open title={r ? `استعاضة رقم ${r.recon_no || r.id} — ${r.cost_center_name}` : "استعاضة"} onClose={onClose} wide>
      {loading && !r ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : r && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <span className={`px-2.5 py-1 rounded-lg ${RECON_STATUS[r.status]?.cls}`}>{RECON_STATUS[r.status]?.label}</span>
              <span className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800">الفترة: {d10(r.period_from) || "—"} ← {d10(r.period_to) || "—"}</span>
              {r.branch && <span className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800">الفرع: {r.branch}</span>}
              {r.import_batch_id && <span className="px-2.5 py-1 rounded-lg bg-violet-100 text-violet-800">مستوردة من إكسل</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <a href={`/print/reconciliation/${id}`} target="_blank" rel="noreferrer" className={btnSoft}><Printer size={14} /> طباعة</a>
              {writable && r.status === "open" && <button className={btnSoft} onClick={() => setStatus("submitted")}>رفع للصرف</button>}
              {writable && r.status !== "reimbursed" && <button className={btnSoft} onClick={() => setStatus("reimbursed")}>تم الصرف</button>}
              {writable && r.status !== "open" && <button className={btnSoft} onClick={() => setStatus(r.status === "reimbursed" ? "submitted" : "open")}>رجوع خطوة</button>}
              {canEdit && <button className={btnSoft} onClick={() => setHead({ recon_no: r.recon_no || "", period_from: d10(r.period_from), period_to: d10(r.period_to), branch: r.branch || "", cash_on_hand: r.cash_on_hand ?? "", notes: r.notes || "" })}><Pencil size={13} /> البيانات</button>}
              {canEdit && <button className={`${btnSoft} text-red-600`} onClick={removeRecon}><Trash2 size={13} /></button>}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            {[
              ["إجمالي التكلفة", r.total_gross], ["خصم الضريبة", r.total_tax], ["الصافي (FINAL BALANCE)", r.total_net],
              ["النقدية في اليد", r.cash_on_hand], ["الفرق (DIFFERENCE)", r.difference],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-gray-50 dark:bg-gray-800 p-3">
                <p className="text-[10px] font-bold text-gray-500">{k}</p>
                <p className={`text-base font-black ${typeof v === "number" && v < 0 ? "text-red-600" : "text-blue-950 dark:text-white"}`}>{v === null || v === undefined ? "—" : fmt(v)}</p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto border border-gray-100 dark:border-gray-800 rounded-xl">
            <table className="w-full text-right text-xs">
              <thead className="bg-gray-100 dark:bg-gray-800 font-black">
                <tr>{["#", "التاريخ", "المقر", "المنطقة", "المصروف", "البيان", "الإجمالي", "خصم الضريبة", "الصافي", "", ""].map((h, i) => <th key={i} className="py-2 px-2 whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {r.lines.length === 0 && <tr><td colSpan={11}><Empty text="مفيش بنود لسه" /></td></tr>}
                {r.lines.map((l: any, i: number) => (
                  <tr key={l.id}>
                    <td className="py-2 px-2">{i + 1}</td>
                    <td className="py-2 px-2 whitespace-nowrap">{d10(l.expense_date)}</td>
                    <td className="py-2 px-2">{l.site_name || "—"}</td>
                    <td className="py-2 px-2">{l.area_name || "—"}</td>
                    <td className="py-2 px-2">{l.expense_type || "—"}</td>
                    <td className="py-2 px-2 max-w-[260px] truncate" title={l.description || ""}>{l.description || "—"}</td>
                    <td className="py-2 px-2">{fmt(l.gross_amount)}</td>
                    <td className="py-2 px-2">{fmt(l.tax_amount)}</td>
                    <td className="py-2 px-2 font-black">{fmt(l.net_amount)}</td>
                    <td className="py-2 px-2">{l.files_count > 0 && <span className="inline-flex items-center gap-0.5 text-sky-700"><Paperclip size={12} />{l.files_count}</span>}</td>
                    <td className="py-2 px-2">
                      <div className="flex gap-1">
                        <button className="p-1 text-gray-600 cursor-pointer" onClick={() => setLine({ ...l })}>{canEdit ? <Pencil size={13} /> : <Eye size={13} />}</button>
                        {canEdit && <button className="p-1 text-red-500 cursor-pointer" onClick={() => removeLine(l.id)}><Trash2 size={13} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canEdit && <button className={btnPrimary} onClick={() => setLine({ expense_date: d10(r.period_to) || undefined })}><Plus size={15} /> إضافة بند</button>}

          <Attachments entityType="reconciliation" entityId={id} canWrite={canEdit} />
          {r.notes && <p className="text-xs text-gray-500">ملاحظات: {r.notes}</p>}
        </div>
      )}

      {line && (
        <ExpenseForm
          initial={line}
          sites={sites}
          centers={centers}
          types={types}
          writable={canEdit}
          lockedRecon={{ id, label: `رقم ${r?.recon_no || id} — ${r?.cost_center_name || ""}` }}
          onClose={() => setLine(null)}
          onSaved={reload}
        />
      )}

      <Dialog open={Boolean(head)} title="بيانات الاستعاضة" onClose={() => setHead(null)}>
        {head && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="رقم الاستعاضة"><input className={inputCls} value={head.recon_no} onChange={(e) => setHead({ ...head, recon_no: e.target.value })} /></Field>
            <Field label="الفرع"><input className={inputCls} value={head.branch} onChange={(e) => setHead({ ...head, branch: e.target.value })} /></Field>
            <Field label="من"><input type="date" className={inputCls} value={head.period_from} onChange={(e) => setHead({ ...head, period_from: e.target.value })} /></Field>
            <Field label="إلى"><input type="date" className={inputCls} value={head.period_to} onChange={(e) => setHead({ ...head, period_to: e.target.value })} /></Field>
            <Field label="النقدية في اليد" className="col-span-2"><input type="number" className={inputCls} value={head.cash_on_hand} onChange={(e) => setHead({ ...head, cash_on_hand: e.target.value })} /></Field>
            <Field label="ملاحظات" className="col-span-2"><textarea className={inputCls} rows={2} value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} /></Field>
            <button className={`${btnPrimary} col-span-2`} onClick={saveHead}>حفظ</button>
          </div>
        )}
      </Dialog>
    </Dialog>
  );
}

export default function ReconciliationsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ReconciliationsInner />
    </Suspense>
  );
}
