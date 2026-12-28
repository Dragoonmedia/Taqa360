"use client";
import React, { useState } from "react";
import { Wallet, Plus, Pencil, Trash2, Banknote, Power } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { canWrite } from "@/lib/permissions";
import ExportExcelButton from "@/components/ExportExcelButton";
import { Card, PageTitle, Dialog, Field, inputCls, btnPrimary, btnSoft, send, Loading, Empty, fmt, useData } from "@/components/utilities/ui";
import { useAreaOptions, useCenters, type CenterRow } from "@/components/utilities/useLookups";
import { askConfirm, notify } from "@/lib/notify";
import LoadError from "@/components/ui/LoadError";

interface Fund { id: number; cost_center_id: number; fund_date: string | null; amount: number; reference: string | null; notes: string | null; created_by: string | null }

export default function CostCentersPage() {
  const { user } = useApp();
  const writable = canWrite(user, "utilities_setup");
  const { options } = useAreaOptions();
  const { data: centers, loading, error, reload } = useCenters();
  const [form, setForm] = useState<any>(null);
  const [fundsOf, setFundsOf] = useState<CenterRow | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!form.name?.trim()) return notify("اسم المركز مطلوب");
    setSaving(true);
    try {
      await send("/api/utilities/cost-centers", form.id ? "PUT" : "POST", { ...form, area_id: form.area_id || null });
      setForm(null);
      reload();
    } catch (e: any) { notify(e.message); } finally { setSaving(false); }
  };
  const remove = async (c: CenterRow) => {
    if (!(await askConfirm(`حذف مركز "${c.name}"؟`))) return;
    try { await send(`/api/utilities/cost-centers?id=${c.id}`, "DELETE"); reload(); } catch (e: any) { notify(e.message); }
  };
  const toggle = async (c: CenterRow) => {
    try { await send("/api/utilities/cost-centers", "PUT", { id: c.id, is_active: !c.is_active }); reload(); } catch (e: any) { notify(e.message); }
  };

  const totals = centers.reduce((t, c) => ({ funds: t.funds + c.funds_total, pending: t.pending + c.pending_total, cash: t.cash + c.cash_in_hand }), { funds: 0, pending: 0, cash: 0 });
  const excel = centers.map((c) => ({
    "الكود": c.code || "", "مركز التكلفة": c.name, "المنطقة": c.area_name || "", "النقدية المحمّلة": c.funds_total,
    "تحت الاستعاضة": c.pending_total, "النقدية في اليد": c.cash_in_hand, "إجمالي المصروف": c.spent_total, "عدد الاستعاضات": c.recon_count,
  }));

  return (
    <div className="space-y-5" dir="rtl">
      <PageTitle icon={<Wallet size={24} />} title="مراكز التكلفة والنقدية" sub="النقدية في اليد = النقدية المحمّلة − الاستعاضات اللي لسه متصرفتش">
        <ExportExcelButton data={excel} fileName="مراكز التكلفة" buttonText="تصدير إكسل" />
        {writable && <button className={btnPrimary} onClick={() => setForm({ name: "", code: "", area_id: "", notes: "" })}><Plus size={16} /> مركز تكلفة</button>}
      </PageTitle>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: "إجمالي النقدية المحمّلة", v: totals.funds, cls: "text-blue-900" },
          { label: "تحت الاستعاضة (لسه متصرفتش)", v: totals.pending, cls: "text-amber-700" },
          { label: "النقدية في اليد", v: totals.cash, cls: totals.cash < 0 ? "text-red-600" : "text-emerald-700" },
        ].map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs font-bold text-gray-500">{k.label}</p>
            <p className={`text-2xl font-black ${k.cls}`}>{fmt(k.v)} <span className="text-xs">ج</span></p>
          </Card>
        ))}
      </div>

      <Card className="overflow-x-auto">
        {loading ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : centers.length === 0 ? <Empty text="ضيف مراكز التكلفة الأول، وبعدين حمّل عليها النقدية." /> : (
          <table className="w-full text-right text-xs">
            <thead className="bg-blue-950 text-white font-black">
              <tr>{["المركز", "المنطقة", "النقدية المحمّلة", "تحت الاستعاضة", "في اليد", "إجمالي المصروف", "استعاضات", ""].map((h) => <th key={h} className="py-3 px-3 whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {centers.map((c) => (
                <tr key={c.id} className={c.is_active ? "" : "opacity-50"}>
                  <td className="py-3 px-3 font-black">{c.name}{c.code && <span className="text-gray-400 font-bold"> ({c.code})</span>}</td>
                  <td className="py-3 px-3">{c.area_name || "—"}</td>
                  <td className="py-3 px-3 font-bold">{fmt(c.funds_total)}</td>
                  <td className="py-3 px-3 text-amber-700 font-bold">{fmt(c.pending_total)}</td>
                  <td className={`py-3 px-3 font-black ${c.cash_in_hand < 0 ? "text-red-600" : "text-emerald-700"}`}>{fmt(c.cash_in_hand)}</td>
                  <td className="py-3 px-3">{fmt(c.spent_total)}</td>
                  <td className="py-3 px-3">{c.recon_count}</td>
                  <td className="py-3 px-3">
                    <div className="flex gap-1.5 justify-end">
                      <button className={btnSoft} onClick={() => setFundsOf(c)}><Banknote size={13} /> النقدية</button>
                      {writable && <button className={btnSoft} onClick={() => setForm({ ...c, area_id: c.area_id ?? "" })}><Pencil size={13} /></button>}
                      {writable && <button className={btnSoft} onClick={() => toggle(c)}><Power size={13} /></button>}
                      {writable && <button className={`${btnSoft} text-red-600`} onClick={() => remove(c)}><Trash2 size={13} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Dialog open={Boolean(form)} title={form?.id ? "تعديل مركز تكلفة" : "مركز تكلفة جديد"} onClose={() => setForm(null)}>
        {form && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="الاسم" className="col-span-2"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="الكود"><input className={inputCls} value={form.code || ""} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
            <Field label="المنطقة (اختياري)">
              <select className={inputCls} value={form.area_id ?? ""} onChange={(e) => setForm({ ...form, area_id: e.target.value })}>
                <option value="">—</option>
                {options.map((o) => <option key={o.id} value={o.id} disabled={!o.accessible}>{o.label}</option>)}
              </select>
            </Field>
            <Field label="ملاحظات" className="col-span-2"><textarea className={inputCls} rows={2} value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <button className={`${btnPrimary} col-span-2`} disabled={saving} onClick={save}>حفظ</button>
          </div>
        )}
      </Dialog>

      {fundsOf && <FundsDialog center={fundsOf} writable={writable} onClose={() => { setFundsOf(null); reload(); }} />}
    </div>
  );
}

function FundsDialog({ center, writable, onClose }: { center: CenterRow; writable: boolean; onClose: () => void }) {
  const { data: funds, loading, error, reload } = useData<Fund[]>(`/api/utilities/cash-funds?cost_center_id=${center.id}`, []);
  const [f, setF] = useState({ amount: "", fund_date: new Date().toISOString().slice(0, 10), reference: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const add = async () => {
    setSaving(true);
    try {
      await send("/api/utilities/cash-funds", "POST", { ...f, cost_center_id: center.id });
      setF({ ...f, amount: "", reference: "", notes: "" });
      reload();
    } catch (e: any) { notify(e.message); } finally { setSaving(false); }
  };
  const remove = async (id: number) => {
    if (!(await askConfirm("حذف قيد النقدية ده؟"))) return;
    try { await send(`/api/utilities/cash-funds?id=${id}`, "DELETE"); reload(); } catch (e: any) { notify(e.message); }
  };
  const total = funds.reduce((s, x) => s + x.amount, 0);
  return (
    <Dialog open title={`النقدية المحمّلة — ${center.name}`} onClose={onClose} wide>
      <div className="space-y-4">
        {writable && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 items-end bg-sky-50 dark:bg-gray-800 rounded-xl p-3">
            <Field label="المبلغ (ممكن بالسالب للتخفيض)"><input type="number" className={inputCls} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="التاريخ"><input type="date" className={inputCls} value={f.fund_date} onChange={(e) => setF({ ...f, fund_date: e.target.value })} /></Field>
            <Field label="المرجع"><input className={inputCls} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
            <Field label="ملاحظات"><input className={inputCls} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            <button className={btnPrimary} disabled={saving || !f.amount} onClick={add}><Plus size={15} /> إضافة</button>
          </div>
        )}
        {loading ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : funds.length === 0 ? <Empty text="مفيش نقدية محمّلة على المركز ده" /> : (
          <table className="w-full text-right text-xs">
            <thead className="bg-gray-100 dark:bg-gray-800 font-black"><tr>{["التاريخ", "المبلغ", "المرجع", "ملاحظات", "بواسطة", ""].map((h) => <th key={h} className="py-2 px-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {funds.map((x) => (
                <tr key={x.id}>
                  <td className="py-2 px-2">{x.fund_date?.slice(0, 10) || "—"}</td>
                  <td className={`py-2 px-2 font-black ${x.amount < 0 ? "text-red-600" : ""}`}>{fmt(x.amount)}</td>
                  <td className="py-2 px-2">{x.reference || "—"}</td>
                  <td className="py-2 px-2">{x.notes || "—"}</td>
                  <td className="py-2 px-2 text-gray-500">{x.created_by || ""}</td>
                  <td className="py-2 px-2">{writable && <button className="text-red-500 cursor-pointer" onClick={() => remove(x.id)}><Trash2 size={13} /></button>}</td>
                </tr>
              ))}
              <tr className="bg-gray-50 dark:bg-gray-800 font-black"><td className="py-2 px-2">الإجمالي</td><td className="py-2 px-2">{fmt(total)}</td><td colSpan={4} /></tr>
            </tbody>
          </table>
        )}
      </div>
    </Dialog>
  );
}
