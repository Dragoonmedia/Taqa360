"use client";
import React, { useState } from "react";
import Link from "next/link";
import { PieChart, AlertTriangle, Info, AlertOctagon, Building2, Gauge, FileSpreadsheet, HardDrive, Receipt } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Card, PageTitle, inputAuto, Loading, Empty, fmt, useData } from "@/components/utilities/ui";
import LoadError from "@/components/ui/LoadError";

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export default function UtilitiesOverview() {
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const { data: d, loading, error, reload } = useData<any>(`/api/utilities/overview?year=${year}`, null);
  const years = Array.from({ length: 8 }, (_, i) => String(new Date().getFullYear() - i));

  const monthly = MONTHS.map((m, i) => ({ month: m, total: d?.byMonth?.find((x: any) => x.month === i + 1)?.total || 0 }));
  const yearTotal = monthly.reduce((s, m) => s + m.total, 0);

  return (
    <div className="space-y-5" dir="rtl">
      <PageTitle icon={<PieChart size={24} />} title="ملخص المرافق" sub="الأرقام والتنبيهات بتتحسب لما تفتح الصفحة بس">
        <select className={inputAuto} value={year} onChange={(e) => setYear(e.target.value)}>
          {years.map((y) => <option key={y}>{y}</option>)}
        </select>
      </PageTitle>

      {loading && !d ? <Loading /> : error ? <LoadError message={error} onRetry={reload} /> : d && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { icon: Receipt, label: `مصروفات ${year} (صافي)`, value: fmt(yearTotal), href: "/dashboard/utilities/expenses" },
              { icon: FileSpreadsheet, label: "استعاضات لسه متصرفتش", value: d.counts.open_recons ?? 0, href: "/dashboard/utilities/reconciliations" },
              { icon: Building2, label: "مواقع نشطة", value: d.counts.sites ?? 0, href: "/dashboard/utilities/sites" },
              { icon: Gauge, label: "عدادات", value: d.counts.meters ?? 0, href: "/dashboard/utilities/sites" },
              { icon: HardDrive, label: "مساحة الصور (من 5 جيجا)", value: `${d.storage.pct}%`, sub: d.storage.ready ? `${d.storage.files} ملف` : "التخزين مش متفعّل" },
            ].map((k) => {
              const body = (
                <Card className="p-4 h-full hover:shadow-md transition-shadow">
                  <k.icon size={18} className="text-sky-700 mb-1" />
                  <p className="text-[11px] font-bold text-gray-500">{k.label}</p>
                  <p className="text-xl font-black text-blue-950 dark:text-white">{k.value}</p>
                  {"sub" in k && k.sub && <p className="text-[10px] text-gray-400 font-bold">{k.sub}</p>}
                </Card>
              );
              return "href" in k && k.href ? <Link key={k.label} href={k.href}>{body}</Link> : <div key={k.label}>{body}</div>;
            })}
          </div>

          <Card className="p-4">
            <h3 className="font-black text-sm mb-3 flex items-center gap-2"><AlertTriangle size={16} className="text-amber-500" /> التنبيهات</h3>
            {d.alerts.length === 0 ? <p className="text-xs text-emerald-700 font-bold">مفيش تنبيهات دلوقتي.</p> : (
              <div className="space-y-2">
                {d.alerts.map((a: any, i: number) => {
                  const Icon = a.level === "danger" ? AlertOctagon : a.level === "warning" ? AlertTriangle : Info;
                  const cls = a.level === "danger" ? "bg-red-50 text-red-800 border-red-200" : a.level === "warning" ? "bg-amber-50 text-amber-900 border-amber-200" : "bg-sky-50 text-sky-900 border-sky-200";
                  const inner = <div className={`flex items-center gap-2 text-xs font-bold border rounded-xl px-3 py-2 ${cls}`}><Icon size={15} className="shrink-0" />{a.text}</div>;
                  return a.href ? <Link key={i} href={a.href} className="block">{inner}</Link> : <div key={i}>{inner}</div>;
                })}
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Card className="p-4 xl:col-span-2">
              <h3 className="font-black text-sm mb-3">المصروفات الشهرية — {year}</h3>
              <div className="h-64" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => fmt(v, 0)} width={60} />
                    <Tooltip formatter={(v: any) => [fmt(v), "الصافي"]} />
                    <Bar dataKey="total" fill="#0284c7" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-4">
              <h3 className="font-black text-sm mb-3">حسب نوع المصروف</h3>
              {d.byType.length === 0 ? <Empty text="مفيش بيانات" /> : (
                <div className="space-y-2">
                  {d.byType.slice(0, 10).map((t: any) => (
                    <div key={t.type}>
                      <div className="flex justify-between text-xs font-bold"><span>{t.type}</span><span>{fmt(t.total)}</span></div>
                      <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded"><div className="h-1.5 bg-sky-500 rounded" style={{ width: `${yearTotal ? (t.total / yearTotal) * 100 : 0}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4">
              <h3 className="font-black text-sm mb-3">أعلى المواقع صرفاً</h3>
              {d.bySite.length === 0 ? <Empty text="مفيش بيانات" /> : (
                <table className="w-full text-xs text-right"><tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {d.bySite.map((s: any) => <tr key={s.site}><td className="py-2 font-bold">{s.site}</td><td className="py-2 font-black text-left">{fmt(s.total)}</td></tr>)}
                </tbody></table>
              )}
            </Card>
            <Card className="p-4">
              <h3 className="font-black text-sm mb-3">النقدية في اليد لكل مركز</h3>
              {d.centers.length === 0 ? <Empty text="مفيش مراكز تكلفة" /> : (
                <table className="w-full text-xs text-right">
                  <thead className="text-gray-500"><tr><th className="py-1">المركز</th><th className="py-1">المحمّلة</th><th className="py-1">تحت الاستعاضة</th><th className="py-1">في اليد</th></tr></thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {d.centers.map((c: any) => (
                      <tr key={c.id}><td className="py-2 font-bold">{c.name}</td><td className="py-2">{fmt(c.funds_total)}</td><td className="py-2 text-amber-700">{fmt(c.pending_total)}</td>
                        <td className={`py-2 font-black ${c.cash_in_hand < 0 ? "text-red-600" : "text-emerald-700"}`}>{fmt(c.cash_in_hand)}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
