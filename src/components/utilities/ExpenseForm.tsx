"use client";
// نموذج بند مصروف — مستخدم في الاستعاضة وفي سجل المصروفات
import React, { useMemo, useState } from "react";
import { Save } from "lucide-react";
import { Dialog, Field, inputCls, btnPrimary, send, Attachments, fmt, METER_TYPES } from "@/components/utilities/ui";
import type { SiteRow, CenterRow } from "@/components/utilities/useLookups";
import { notify } from "@/lib/notify";

export interface ExpenseDraft {
  id?: number;
  source?: string;
  reconciliation_id?: number | null;
  cost_center_id?: number | string | null;
  site_id?: number | string | null;
  meter_id?: number | string | null;
  expense_date?: string | null;
  expense_type?: string | null;
  description?: string | null;
  vendor?: string | null;
  invoice_no?: string | null;
  gross_amount?: number | string | null;
  tax_rate?: number | string | null;
  tax_amount?: number | string | null;
  markup_amount?: number | string | null;
  vat_amount?: number | string | null;
  drive_link?: string | null;
  notes?: string | null;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export default function ExpenseForm({
  initial, sites, centers, types, writable, lockedRecon, onClose, onSaved,
}: {
  initial: ExpenseDraft;
  sites: SiteRow[];
  centers: CenterRow[];
  types: string[];
  writable: boolean;
  /** لو البند جوه استعاضة: مركز التكلفة والمصدر ثابتين */
  lockedRecon?: { id: number; label: string } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState<ExpenseDraft>({
    source: lockedRecon ? "petty_cash" : "direct",
    ...initial,
    expense_date: initial.expense_date ? String(initial.expense_date).slice(0, 10) : initial.id ? "" : new Date().toISOString().slice(0, 10),
  });
  const [taxManual, setTaxManual] = useState(Boolean(initial.id && initial.tax_rate === null && num(initial.tax_amount) > 0));
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<number | undefined>(initial.id);
  const set = (k: keyof ExpenseDraft, v: unknown) => setF((p) => ({ ...p, [k]: v as any }));

  const site = sites.find((s) => String(s.id) === String(f.site_id));
  const isKawthar = f.source === "alkawthar";

  // الحساب الظاهر (نفس معادلة السيرفر)
  const calc = useMemo(() => {
    const gross = num(f.gross_amount);
    const tax = taxManual || f.tax_rate === null || f.tax_rate === "" || f.tax_rate === undefined
      ? num(f.tax_amount)
      : Math.round(gross * num(f.tax_rate)) / 100;
    const markup = num(f.markup_amount);
    const vat = num(f.vat_amount);
    return { gross, tax, markup, vat, net: Math.round((gross - tax + markup + vat) * 100) / 100 };
  }, [f.gross_amount, f.tax_rate, f.tax_amount, f.markup_amount, f.vat_amount, taxManual]);

  const save = async () => {
    if (!calc.gross && !f.description) return notify("اكتب المبلغ أو البيان");
    setSaving(true);
    try {
      const body: any = {
        ...f,
        id: savedId,
        reconciliation_id: lockedRecon ? lockedRecon.id : f.reconciliation_id ?? null,
        cost_center_id: f.cost_center_id || null,
        site_id: f.site_id || null,
        meter_id: f.meter_id || null,
        tax_rate: taxManual ? null : f.tax_rate === "" ? null : f.tax_rate,
        tax_amount: calc.tax,
        recalc_tax: !taxManual,
      };
      const res = await send("/api/utilities/expenses", savedId ? "PUT" : "POST", body);
      if (!savedId && res?.id) setSavedId(res.id); // يفضل مفتوح عشان ترفع صورة الفاتورة
      onSaved();
      if (savedId) onClose();
    } catch (e: any) {
      notify(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open title={savedId ? "بند مصروف" : "بند مصروف جديد"} onClose={onClose} wide>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {lockedRecon ? (
          <Field label="الاستعاضة" className="col-span-2"><div className={`${inputCls} bg-gray-100`}>{lockedRecon.label}</div></Field>
        ) : (
          <>
            <Field label="المصدر">
              <select className={inputCls} value={f.source || "direct"} onChange={(e) => set("source", e.target.value)} disabled={!writable}>
                <option value="direct">مصروف مباشر</option>
                <option value="alkawthar">الكوثر</option>
              </select>
            </Field>
            <Field label="مركز التكلفة">
              <select className={inputCls} value={f.cost_center_id ?? ""} onChange={(e) => set("cost_center_id", e.target.value)} disabled={!writable}>
                <option value="">—</option>
                {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="التاريخ"><input type="date" className={inputCls} value={f.expense_date || ""} onChange={(e) => set("expense_date", e.target.value)} disabled={!writable} /></Field>
        <Field label="نوع المصروف">
          <input list="expense-types" className={inputCls} value={f.expense_type || ""} onChange={(e) => set("expense_type", e.target.value)} disabled={!writable} />
          <datalist id="expense-types">{types.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>

        <Field label="الموقع">
          <select className={inputCls} value={f.site_id ?? ""} onChange={(e) => { set("site_id", e.target.value); set("meter_id", ""); }} disabled={!writable}>
            <option value="">— بدون موقع —</option>
            {sites.filter((s) => s.is_active || String(s.id) === String(f.site_id)).map((s) => <option key={s.id} value={s.id}>{s.name}{s.area_name ? ` (${s.area_name})` : ""}</option>)}
          </select>
        </Field>
        <Field label="العداد (اختياري)">
          <select className={inputCls} value={f.meter_id ?? ""} onChange={(e) => set("meter_id", e.target.value)} disabled={!writable || !site}>
            <option value="">—</option>
            {(site?.meters || []).map((m) => <option key={m.id} value={m.id}>{METER_TYPES[m.meter_type] || m.meter_type} {m.meter_number || ""}</option>)}
          </select>
        </Field>
        <Field label="الجهة / المورد"><input className={inputCls} value={f.vendor || ""} onChange={(e) => set("vendor", e.target.value)} disabled={!writable} /></Field>
        <Field label="رقم الفاتورة"><input className={inputCls} value={f.invoice_no || ""} onChange={(e) => set("invoice_no", e.target.value)} disabled={!writable} /></Field>

        <Field label="البيان / الوصف" className="col-span-2 md:col-span-4">
          <input className={inputCls} value={f.description || ""} onChange={(e) => set("description", e.target.value)} disabled={!writable} />
        </Field>

        <Field label={isKawthar ? "التكلفة الفعلية" : "إجمالي التكلفة"}>
          <input type="number" step="0.01" className={inputCls} value={f.gross_amount ?? ""} onChange={(e) => set("gross_amount", e.target.value)} disabled={!writable} />
        </Field>
        <Field label="نسبة خصم الضريبة %">
          <input type="number" step="0.01" className={inputCls} value={taxManual ? "" : f.tax_rate ?? ""} placeholder={taxManual ? "مبلغ يدوي" : "0"} onChange={(e) => { setTaxManual(false); set("tax_rate", e.target.value); }} disabled={!writable} />
        </Field>
        <Field label="خصم الضريبة (مبلغ)">
          <input type="number" step="0.01" className={inputCls} value={taxManual ? f.tax_amount ?? "" : calc.tax || ""} onChange={(e) => { setTaxManual(true); set("tax_amount", e.target.value); }} disabled={!writable} />
        </Field>
        <div className="flex flex-col justify-end">
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2">
            <p className="text-[10px] font-bold text-emerald-700">صافي التكلفة</p>
            <p className="text-lg font-black text-emerald-800 dark:text-emerald-300">{fmt(calc.net)}</p>
          </div>
        </div>

        <Field label="الزيادة (مبلغ يدوي — مثل +12% الكوثر)">
          <input type="number" step="0.01" className={inputCls} value={f.markup_amount ?? ""} onChange={(e) => set("markup_amount", e.target.value)} disabled={!writable} />
        </Field>
        <Field label="القيمة المضافة (مبلغ يدوي — مثل 14%)">
          <input type="number" step="0.01" className={inputCls} value={f.vat_amount ?? ""} onChange={(e) => set("vat_amount", e.target.value)} disabled={!writable} />
        </Field>
        <Field label="لينك Drive (اختياري)" className="col-span-2">
          <input dir="ltr" className={inputCls} value={f.drive_link || ""} onChange={(e) => set("drive_link", e.target.value)} disabled={!writable} />
        </Field>
        <Field label="ملاحظات" className="col-span-2 md:col-span-4">
          <input className={inputCls} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} disabled={!writable} />
        </Field>

        {savedId ? (
          <div className="col-span-2 md:col-span-4"><Attachments entityType="expense" entityId={savedId} canWrite={writable} /></div>
        ) : (
          <p className="col-span-2 md:col-span-4 text-[11px] text-gray-500 font-bold">بعد الحفظ هتقدر ترفع صورة الفاتورة من نفس الشاشة.</p>
        )}

        {writable && (
          <button className={`${btnPrimary} col-span-2 md:col-span-4`} disabled={saving} onClick={save}>
            <Save size={16} /> {savedId ? "حفظ التعديل" : "حفظ البند"}
          </button>
        )}
      </div>
    </Dialog>
  );
}
