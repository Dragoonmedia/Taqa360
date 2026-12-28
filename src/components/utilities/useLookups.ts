"use client";
// قوائم الاختيار المشتركة في صفحات المرافق (مناطق، مواقع، مراكز تكلفة، أنواع مصروفات)
import { useEffect, useMemo } from "react";
import { useData } from "@/components/utilities/ui";
import { notify } from "@/lib/notify";

/** قوايم الاختيار: لو ماحمّلتش، المستخدم يعرف إن الخانة فاضية بسبب عطل */
function useFaultNotice(what: string, error: string) {
  useEffect(() => {
    if (error) notify(`${what} ماحمّلتش: ${error}`);
  }, [what, error]);
}

export interface AreaRow { id: number; parent_id: number | null; name: string; level: string; is_active: number; accessible: boolean }
export interface MeterRow { id: number; site_id: number; meter_type: string; meter_number: string | null; account_number: string | null; billing_type: string; provider: string | null; notes: string | null; is_active: number }
export interface SiteRow { id: number; area_id: number | null; area_name: string | null; name: string; site_type: string; address: string | null; aliases: string | null; notes: string | null; is_active: number; meters: MeterRow[] }
export interface CenterRow { id: number; code: string | null; name: string; area_id: number | null; area_name: string | null; notes: string | null; is_active: number; funds_total: number; pending_total: number; spent_total: number; cash_in_hand: number; recon_count: number }

/** المناطق مرتبة كشجرة مع مسافة للعرض في القوائم */
export function useAreaOptions() {
  const { data: areas, error, reload } = useData<AreaRow[]>("/api/utilities/areas", []);
  useFaultNotice("قايمة المناطق", error);
  const options = useMemo(() => {
    const kids = new Map<number | null, AreaRow[]>();
    for (const a of areas) {
      const k = a.parent_id ?? null;
      if (!kids.has(k)) kids.set(k, []);
      kids.get(k)!.push(a);
    }
    const ids = new Set(areas.map((a) => a.id));
    const out: { id: number; label: string; accessible: boolean; depth: number }[] = [];
    const walk = (pid: number | null, depth: number) =>
      (kids.get(pid) || []).forEach((a) => {
        out.push({ id: a.id, label: `${"— ".repeat(depth)}${a.name}`, accessible: a.accessible, depth });
        walk(a.id, depth + 1);
      });
    walk(null, 0);
    areas.filter((a) => a.parent_id && !ids.has(a.parent_id)).forEach((a) => {
      out.push({ id: a.id, label: a.name, accessible: a.accessible, depth: 0 });
      walk(a.id, 1);
    });
    return out;
  }, [areas]);
  return { areas, options, reload };
}

export function useSites() {
  return useData<SiteRow[]>("/api/utilities/sites", []);
}

export function useCenters() {
  return useData<CenterRow[]>("/api/utilities/cost-centers", []);
}

export function useExpenseTypes() {
  const { data, error, reload } = useData<{ id: number | null; value: string }[]>("/api/utilities/lookups?kind=expense_type", []);
  useFaultNotice("أنواع المصروفات", error);
  return { types: data.map((d) => d.value), reload };
}
