"use client";
import React, { useMemo, useState } from "react";
import { Map as MapIcon, Plus, Pencil, Trash2, ChevronLeft, Power } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { canWrite } from "@/lib/permissions";
import { Card, PageTitle, Dialog, Field, inputCls, btnPrimary, btnSoft, useData, send, Loading, Empty } from "@/components/utilities/ui";
import { askConfirm, notify } from "@/lib/notify";
import LoadError from "@/components/ui/LoadError";

interface Area {
  id: number;
  parent_id: number | null;
  name: string;
  level: string;
  sort_order: number;
  is_active: number;
  sites_count: number;
  accessible: boolean;
}

const LEVEL_LABEL: Record<string, string> = { main: "منطقة رئيسية", sub: "منطقة فرعية", city: "مدينة / موقع" };

export default function AreasPage() {
  const { user } = useApp();
  const writable = canWrite(user, "utilities_setup");
  const { data: areas, loading, error, reload } = useData<Area[]>("/api/utilities/areas", []);
  const [form, setForm] = useState<{ id?: number; parent_id: number | null; name: string; sort_order: number } | null>(null);
  const [saving, setSaving] = useState(false);

  const tree = useMemo(() => {
    const kids = new Map<number | null, Area[]>();
    for (const a of areas) {
      const k = a.parent_id ?? null;
      if (!kids.has(k)) kids.set(k, []);
      kids.get(k)!.push(a);
    }
    const ids = new Set(areas.map((a) => a.id));
    const out: { a: Area; depth: number }[] = [];
    const walk = (pid: number | null, depth: number) => (kids.get(pid) || []).forEach((a) => { out.push({ a, depth }); walk(a.id, depth + 1); });
    walk(null, 0);
    areas.filter((a) => a.parent_id && !ids.has(a.parent_id)).forEach((a) => { out.push({ a, depth: 0 }); walk(a.id, 1); });
    return out;
  }, [areas]);

  const parentName = (id: number | null) => areas.find((a) => a.id === id)?.name;

  const save = async () => {
    if (!form || !form.name.trim()) return notify("اكتب اسم المنطقة");
    setSaving(true);
    try {
      if (form.id) await send("/api/utilities/areas", "PUT", { id: form.id, name: form.name, sort_order: form.sort_order });
      else await send("/api/utilities/areas", "POST", form);
      setForm(null);
      reload();
    } catch (e: any) {
      notify(e.message);
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (a: Area) => {
    try { await send("/api/utilities/areas", "PUT", { id: a.id, is_active: !a.is_active }); reload(); } catch (e: any) { notify(e.message); }
  };
  const remove = async (a: Area) => {
    if (!(await askConfirm(`حذف "${a.name}"؟`))) return;
    try { await send(`/api/utilities/areas?id=${a.id}`, "DELETE"); reload(); } catch (e: any) { notify(e.message); }
  };

  return (
    <div className="space-y-5" dir="rtl">
      <PageTitle icon={<MapIcon size={24} />} title="المناطق" sub="منطقة رئيسية ← منطقة فرعية ← مدينة أو موقع محدد. صلاحيات المستخدمين بتتحدد على الشجرة دي.">
        {writable && (
          <button className={btnPrimary} onClick={() => setForm({ parent_id: null, name: "", sort_order: 0 })}>
            <Plus size={16} /> منطقة رئيسية
          </button>
        )}
      </PageTitle>

      <Card className="p-3">
        {loading ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : tree.length === 0 ? (
          <Empty text="لسه مفيش مناطق. ابدأ بإضافة منطقة رئيسية (مثلاً: الدلتا)، وبعدين الفرعية تحتها (كفر الشيخ)، وبعدين المدن (دسوق، فوة، مطوبس، قلين)." />
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {tree.map(({ a, depth }) => (
              <div key={a.id} className={`flex items-center justify-between gap-2 py-2.5 ${a.is_active ? "" : "opacity-50"}`} style={{ paddingRight: depth * 28 + 8 }}>
                <div className="flex items-center gap-2 min-w-0">
                  {depth > 0 && <ChevronLeft size={14} className="text-gray-300 shrink-0" />}
                  <span className={`font-black ${depth === 0 ? "text-base text-blue-950 dark:text-white" : "text-sm text-gray-800 dark:text-gray-200"}`}>{a.name}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 font-bold">{LEVEL_LABEL[a.level] || a.level}</span>
                  {a.sites_count > 0 && <span className="text-[10px] text-sky-700 font-bold">{a.sites_count} موقع</span>}
                  {!a.is_active && <span className="text-[10px] text-red-600 font-bold">موقوفة</span>}
                </div>
                {writable && a.accessible && (
                  <div className="flex gap-1.5 shrink-0">
                    <button className={btnSoft} onClick={() => setForm({ parent_id: a.id, name: "", sort_order: 0 })}><Plus size={13} /> تحتها</button>
                    <button className={btnSoft} onClick={() => setForm({ id: a.id, parent_id: a.parent_id, name: a.name, sort_order: a.sort_order })}><Pencil size={13} /></button>
                    <button className={btnSoft} title={a.is_active ? "إيقاف" : "تفعيل"} onClick={() => toggle(a)}><Power size={13} /></button>
                    <button className={`${btnSoft} text-red-600`} onClick={() => remove(a)}><Trash2 size={13} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Dialog open={Boolean(form)} title={form?.id ? "تعديل منطقة" : form?.parent_id ? `منطقة جديدة تحت "${parentName(form.parent_id)}"` : "منطقة رئيسية جديدة"} onClose={() => setForm(null)}>
        {form && (
          <div className="space-y-4">
            <Field label="الاسم"><input autoFocus className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="الترتيب"><input type="number" className={inputCls} value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} /></Field>
            <button className={`${btnPrimary} w-full`} disabled={saving} onClick={save}>حفظ</button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
