"use client";
import React, { useMemo, useState } from "react";
import { Building2, Plus, Pencil, Trash2, Gauge, Search, Power } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { canWrite } from "@/lib/permissions";
import ExportExcelButton from "@/components/ExportExcelButton";
import {
  Card, PageTitle, inputAuto, Dialog, Field, inputCls, btnPrimary, btnSoft, send, Loading, Empty, Attachments, METER_TYPES, BILLING_TYPES,
} from "@/components/utilities/ui";
import { useAreaOptions, useSites, type SiteRow, type MeterRow } from "@/components/utilities/useLookups";
import { askConfirm, notify } from "@/lib/notify";
import LoadError from "@/components/ui/LoadError";

const SITE_TYPES = ["مقر", "محطة", "مخزن", "ورشة", "أخرى"];
const emptySite = { name: "", area_id: "", site_type: "مقر", address: "", aliases: "", notes: "" };
const emptyMeter = { meter_type: "electricity", billing_type: "postpaid", meter_number: "", account_number: "", provider: "", notes: "" };

export default function SitesPage() {
  const { user } = useApp();
  const writable = canWrite(user, "utilities_setup");
  const { options } = useAreaOptions();
  const { data: sites, loading, error, reload } = useSites();
  const [q, setQ] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [siteForm, setSiteForm] = useState<any>(null);
  const [meterForm, setMeterForm] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  const shown = useMemo(() => {
    const s = q.trim();
    return sites.filter(
      (x) =>
        (!areaFilter || String(x.area_id) === areaFilter) &&
        (!typeFilter || x.site_type === typeFilter) &&
        (!s || x.name.includes(s) || (x.aliases || "").includes(s) || x.meters.some((m) => (m.meter_number || "").includes(s)))
    );
  }, [sites, q, areaFilter, typeFilter]);

  const saveSite = async () => {
    if (!siteForm.name.trim()) return notify("اسم الموقع مطلوب");
    setSaving(true);
    try {
      const body = { ...siteForm, area_id: siteForm.area_id || null };
      await send("/api/utilities/sites", siteForm.id ? "PUT" : "POST", body);
      setSiteForm(null);
      reload();
    } catch (e: any) { notify(e.message); } finally { setSaving(false); }
  };

  const saveMeter = async () => {
    setSaving(true);
    try {
      await send("/api/utilities/meters", meterForm.id ? "PUT" : "POST", meterForm);
      setMeterForm(null);
      reload();
    } catch (e: any) { notify(e.message); } finally { setSaving(false); }
  };

  const del = async (url: string, label: string) => {
    if (!(await askConfirm(`حذف ${label}؟`))) return;
    try { await send(url, "DELETE"); reload(); } catch (e: any) { notify(e.message); }
  };

  const toggleSite = async (s: SiteRow) => {
    try { await send("/api/utilities/sites", "PUT", { id: s.id, is_active: !s.is_active }); reload(); } catch (e: any) { notify(e.message); }
  };

  const excel = shown.flatMap((s) =>
    (s.meters.length ? s.meters : [null]).map((m: MeterRow | null) => ({
      "الموقع": s.name, "النوع": s.site_type, "المنطقة": s.area_name || "", "الحالة": s.is_active ? "نشط" : "موقوف",
      "العداد": m ? METER_TYPES[m.meter_type] || m.meter_type : "", "رقم العداد": m?.meter_number || "",
      "رقم الحساب": m?.account_number || "", "طريقة الدفع": m ? BILLING_TYPES[m.billing_type] || m.billing_type : "",
      "الجهة": m?.provider || "",
    }))
  );

  return (
    <div className="space-y-5" dir="rtl">
      <PageTitle icon={<Building2 size={24} />} title="المواقع والعدادات" sub={`${sites.length} موقع • ${sites.reduce((n, s) => n + s.meters.length, 0)} عداد`}>
        <ExportExcelButton data={excel} fileName="المواقع والعدادات" buttonText="تصدير إكسل" />
        {writable && <button className={btnPrimary} onClick={() => setSiteForm({ ...emptySite })}><Plus size={16} /> موقع جديد</button>}
      </PageTitle>

      <Card className="p-3 flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute right-3 top-2.5 text-gray-400" />
          <input className={`${inputCls} pr-9`} placeholder="بحث باسم الموقع أو رقم العداد" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={inputAuto} value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
          <option value="">كل المناطق</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <select className={inputAuto} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">كل الأنواع</option>
          {SITE_TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </Card>

      {loading ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : shown.length === 0 ? (
        <Card><Empty text="مفيش مواقع. ضيف موقع أو استورد شيت Data من صفحة الاستيراد." /></Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {shown.map((s) => (
            <Card key={s.id} className={`p-4 space-y-3 ${s.is_active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-black text-blue-950 dark:text-white">{s.name}</h3>
                  <p className="text-xs text-gray-500 font-bold">{s.site_type} • {s.area_name || "بدون منطقة"}{s.is_active ? "" : " • موقوف"}</p>
                  {s.aliases && <p className="text-[10px] text-gray-400">أسماء تانية: {s.aliases.split("|").join("، ")}</p>}
                </div>
                {writable && (
                  <div className="flex gap-1.5">
                    <button className={btnSoft} onClick={() => setSiteForm({ ...s, area_id: s.area_id ?? "" })}><Pencil size={13} /></button>
                    <button className={btnSoft} title={s.is_active ? "إيقاف" : "تفعيل"} onClick={() => toggleSite(s)}><Power size={13} /></button>
                    <button className={`${btnSoft} text-red-600`} onClick={() => del(`/api/utilities/sites?id=${s.id}`, `موقع "${s.name}"`)}><Trash2 size={13} /></button>
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                {s.meters.length === 0 && <p className="text-xs text-gray-400">مفيش عدادات</p>}
                {s.meters.map((m) => (
                  <div key={m.id} className={`flex items-center justify-between gap-2 text-xs bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2 ${m.is_active ? "" : "opacity-50"}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Gauge size={14} className="text-sky-700 shrink-0" />
                      <span className="font-black">{METER_TYPES[m.meter_type] || m.meter_type}</span>
                      <span className="font-mono">{m.meter_number || "—"}</span>
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-gray-900 text-gray-500 font-bold">{BILLING_TYPES[m.billing_type] || m.billing_type}</span>
                      {m.provider && <span className="text-gray-400 truncate">{m.provider}</span>}
                    </div>
                    {writable && (
                      <div className="flex gap-1">
                        <button className="p-1 text-gray-500 cursor-pointer" onClick={() => setMeterForm({ ...m })}><Pencil size={12} /></button>
                        <button className="p-1 text-red-500 cursor-pointer" onClick={() => del(`/api/utilities/meters?id=${m.id}`, "العداد")}><Trash2 size={12} /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {writable && <button className={btnSoft} onClick={() => setMeterForm({ ...emptyMeter, site_id: s.id })}><Plus size={13} /> عداد</button>}
            </Card>
          ))}
        </div>
      )}

      <Dialog open={Boolean(siteForm)} title={siteForm?.id ? "تعديل موقع" : "موقع جديد"} onClose={() => setSiteForm(null)}>
        {siteForm && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="اسم الموقع" className="col-span-2"><input className={inputCls} value={siteForm.name} onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })} /></Field>
            <Field label="المنطقة">
              <select className={inputCls} value={siteForm.area_id ?? ""} onChange={(e) => setSiteForm({ ...siteForm, area_id: e.target.value })}>
                <option value="">— اختار —</option>
                {options.map((o) => <option key={o.id} value={o.id} disabled={!o.accessible}>{o.label}</option>)}
              </select>
            </Field>
            <Field label="النوع">
              <select className={inputCls} value={siteForm.site_type || "مقر"} onChange={(e) => setSiteForm({ ...siteForm, site_type: e.target.value })}>
                {SITE_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="العنوان" className="col-span-2"><input className={inputCls} value={siteForm.address || ""} onChange={(e) => setSiteForm({ ...siteForm, address: e.target.value })} /></Field>
            <Field label="أسماء تانية في ملفات الإكسل (افصل بـ |)" className="col-span-2">
              <input className={inputCls} placeholder="مثال: مقر دسوق الإداري | دسوق الاداري" value={siteForm.aliases || ""} onChange={(e) => setSiteForm({ ...siteForm, aliases: e.target.value })} />
            </Field>
            <Field label="ملاحظات" className="col-span-2"><textarea className={inputCls} rows={2} value={siteForm.notes || ""} onChange={(e) => setSiteForm({ ...siteForm, notes: e.target.value })} /></Field>
            {siteForm.id && <div className="col-span-2"><Attachments entityType="site" entityId={siteForm.id} canWrite={writable} /></div>}
            <button className={`${btnPrimary} col-span-2`} disabled={saving} onClick={saveSite}>حفظ</button>
          </div>
        )}
      </Dialog>

      <Dialog open={Boolean(meterForm)} title={meterForm?.id ? "تعديل عداد" : "عداد جديد"} onClose={() => setMeterForm(null)}>
        {meterForm && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="نوع العداد">
              <select className={inputCls} value={meterForm.meter_type} onChange={(e) => setMeterForm({ ...meterForm, meter_type: e.target.value })}>
                {Object.entries(METER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="طريقة الدفع">
              <select className={inputCls} value={meterForm.billing_type} onChange={(e) => setMeterForm({ ...meterForm, billing_type: e.target.value })}>
                {Object.entries(BILLING_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="رقم العداد"><input className={inputCls} value={meterForm.meter_number || ""} onChange={(e) => setMeterForm({ ...meterForm, meter_number: e.target.value })} /></Field>
            <Field label="رقم الحساب / المشترك"><input className={inputCls} value={meterForm.account_number || ""} onChange={(e) => setMeterForm({ ...meterForm, account_number: e.target.value })} /></Field>
            <Field label="الجهة / الشركة" className="col-span-2"><input className={inputCls} value={meterForm.provider || ""} onChange={(e) => setMeterForm({ ...meterForm, provider: e.target.value })} /></Field>
            <Field label="ملاحظات" className="col-span-2"><textarea className={inputCls} rows={2} value={meterForm.notes || ""} onChange={(e) => setMeterForm({ ...meterForm, notes: e.target.value })} /></Field>
            {meterForm.id && (
              <label className="col-span-2 flex items-center gap-2 text-xs font-bold">
                <input type="checkbox" checked={Boolean(meterForm.is_active)} onChange={(e) => setMeterForm({ ...meterForm, is_active: e.target.checked ? 1 : 0 })} /> العداد شغال
              </label>
            )}
            <button className={`${btnPrimary} col-span-2`} disabled={saving} onClick={saveMeter}>حفظ</button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
