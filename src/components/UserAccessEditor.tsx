"use client";
// إعدادات وصول المستخدم: الأقسام + المناطق + القوائم المخفية
import React, { useEffect, useMemo, useState } from "react";
import { Building2, Car, Map, EyeOff } from "lucide-react";
import { PAGES, SECTION_LABELS, ALL_SECTIONS, type Section } from "@/lib/sections";
import { errorText, getList } from "@/lib/api";
import { notify } from "@/lib/notify";

export interface AccessValue {
  sections: Section[] | null; // null = الكل
  areaIds: number[] | null; // null = كل المناطق
  hiddenPages: string[];
}

interface Area {
  id: number;
  parent_id: number | null;
  name: string;
  level: string;
  accessible?: boolean;
}

export function parseAccess(row: any): AccessValue {
  const parse = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    try {
      const p = typeof v === "string" ? JSON.parse(v) : v;
      return Array.isArray(p) ? p : null;
    } catch {
      return null;
    }
  };
  return {
    sections: parse(row?.sections) as Section[] | null,
    areaIds: (parse(row?.areaIds ?? row?.area_ids) as unknown[] | null)?.map(Number) ?? null,
    hiddenPages: ((parse(row?.hiddenPages ?? row?.hidden_pages) as string[] | null) || []).map(String),
  };
}

export default function UserAccessEditor({ value, onChange }: { value: AccessValue; onChange: (v: AccessValue) => void }) {
  const [areas, setAreas] = useState<Area[]>([]);

  useEffect(() => {
    getList("/api/utilities/areas")
      .then(setAreas)
      .catch((e) => notify(`قايمة المناطق ماحمّلتش: ${errorText(e)}`));
  }, []);

  const sections = value.sections ?? ALL_SECTIONS;
  const toggleSection = (s: Section) => {
    const next = sections.includes(s) ? sections.filter((x) => x !== s) : [...sections, s];
    onChange({ ...value, sections: next.length === ALL_SECTIONS.length ? null : next });
  };
  const togglePage = (key: string) => {
    const hidden = value.hiddenPages.includes(key) ? value.hiddenPages.filter((k) => k !== key) : [...value.hiddenPages, key];
    onChange({ ...value, hiddenPages: hidden });
  };
  const toggleArea = (id: number) => {
    const cur = value.areaIds || [];
    onChange({ ...value, areaIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };

  // ترتيب المناطق كشجرة
  const tree = useMemo(() => {
    const kids = new globalThis.Map<number | null, Area[]>();
    for (const a of areas) {
      const k = a.parent_id ?? null;
      if (!kids.has(k)) kids.set(k, []);
      kids.get(k)!.push(a);
    }
    const ids = new Set(areas.map((a) => a.id));
    const out: { area: Area; depth: number }[] = [];
    const walk = (pid: number | null, depth: number) => {
      for (const a of kids.get(pid) || []) {
        out.push({ area: a, depth });
        walk(a.id, depth + 1);
      }
    };
    walk(null, 0);
    // مناطق أمها مش ظاهرة (للمدير المتقيد)
    for (const a of areas) if (a.parent_id && !ids.has(a.parent_id) && !out.some((o) => o.area.id === a.id)) {
      out.push({ area: a, depth: 0 });
      walk(a.id, 1);
    }
    return out;
  }, [areas]);

  return (
    <div className="space-y-4">
      {/* الأقسام */}
      <div>
        <label className="block text-xs font-bold text-gray-700 mb-2">الأقسام اللي يشوفها:</label>
        <div className="grid grid-cols-2 gap-2.5">
          {ALL_SECTIONS.map((s) => {
            const Icon = s === "fleet" ? Car : Building2;
            const on = sections.includes(s);
            return (
              <label key={s} className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer select-none ${on ? "border-sky-500 bg-sky-50 text-sky-900" : "border-gray-200 text-gray-600"}`}>
                <input type="checkbox" checked={on} onChange={() => toggleSection(s)} className="w-4 h-4 accent-sky-600" />
                <Icon size={16} />
                <span className="text-xs font-black">{SECTION_LABELS[s]}</span>
              </label>
            );
          })}
        </div>
        {sections.length === 0 && <p className="text-[11px] text-red-600 font-bold mt-1">لازم قسم واحد على الأقل</p>}
      </div>

      {/* القوائم */}
      <div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-2"><EyeOff size={14} /> القوائم الظاهرة (شيل العلامة لإخفاء قايمة كاملة):</label>
        <div className="space-y-2">
          {ALL_SECTIONS.filter((s) => sections.includes(s)).map((s) => (
            <div key={s} className="border border-gray-100 rounded-xl p-2.5">
              <div className="text-[11px] font-black text-gray-500 mb-1.5">{SECTION_LABELS[s]}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {PAGES.filter((p) => p.section === s).map((p) => (
                  <label key={p.key} className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={!value.hiddenPages.includes(p.key)} onChange={() => togglePage(p.key)} className="w-4 h-4 accent-teal-600" />
                    {p.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* المناطق */}
      <div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-2"><Map size={14} /> المناطق المسموحة (للمرافق):</label>
        <div className="flex gap-4 mb-2 text-xs font-bold">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="radio" checked={value.areaIds === null} onChange={() => onChange({ ...value, areaIds: null })} className="accent-teal-600" />
            كل المناطق
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="radio" checked={value.areaIds !== null} onChange={() => onChange({ ...value, areaIds: value.areaIds || [] })} className="accent-teal-600" />
            مناطق محددة
          </label>
        </div>
        {value.areaIds !== null && (
          <div className="border border-gray-200 rounded-xl p-2.5 max-h-56 overflow-y-auto space-y-1">
            {tree.length === 0 && <p className="text-xs text-gray-400">لسه مفيش مناطق. ضيفها من صفحة المناطق في قسم المرافق.</p>}
            {tree.map(({ area, depth }) => (
              <label key={area.id} className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer" style={{ paddingRight: depth * 18 }}>
                <input type="checkbox" disabled={area.accessible === false} checked={value.areaIds!.includes(area.id)} onChange={() => toggleArea(area.id)} className="w-4 h-4 accent-teal-600" />
                {area.name}
                <span className="text-[10px] text-gray-400">{area.level === "main" ? "رئيسية" : area.level === "sub" ? "فرعية" : "مدينة/موقع"}</span>
              </label>
            ))}
            <p className="text-[10px] text-gray-400 pt-1">اختيار منطقة بيدّي صلاحية على كل اللي تحتها تلقائي.</p>
          </div>
        )}
      </div>
    </div>
  );
}
