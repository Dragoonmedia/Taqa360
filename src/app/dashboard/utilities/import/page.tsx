"use client";
import React, { useMemo, useRef, useState } from "react";
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Undo2, Loader2, Building2, Receipt, Clock } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { canWrite } from "@/lib/permissions";
import { Card, PageTitle, Field, inputCls, btnPrimary, btnSoft, send, Empty, fmt, useData, RECON_STATUS, METER_TYPES, BILLING_TYPES } from "@/components/utilities/ui";
import { useAreaOptions, useCenters, useSites, type SiteRow, type AreaRow } from "@/components/utilities/useLookups";
import { readWorkbook, detectParts, sha256, normSite, norm, type ParsedPart } from "@/lib/utilities-import";
import { askConfirm, notify } from "@/lib/notify";
import LoadError from "@/components/ui/LoadError";

interface Batch { id: number; kind: string; file_name: string | null; rows_count: number; summary: string | null; created_by: string | null; created_at: string; undone_at: string | null }
const KIND_LABEL: Record<string, string> = { sites: "مواقع وعدادات", petty_cash: "استعاضة", alkawthar: "ملخص الكوثر" };

function matchSite(name: string | null, sites: SiteRow[]): number | null {
  if (!name) return null;
  const n = normSite(name);
  const s = sites.find((x) => normSite(x.name) === n || (x.aliases || "").split("|").some((a) => normSite(a) === n));
  return s ? s.id : null;
}
function matchArea(name: string | null, areas: AreaRow[]): number | null {
  if (!name) return null;
  const a = areas.find((x) => norm(x.name) === norm(name));
  return a ? a.id : null;
}

export default function ImportPage() {
  const { user } = useApp();
  const writable = canWrite(user, "utilities_setup");
  const { areas, options: areaOptions } = useAreaOptions();
  const { data: sites, reload: reloadSites } = useSites();
  const { data: centers } = useCenters();
  const { data: batches, error: batchesError, reload: reloadBatches } = useData<Batch[]>("/api/utilities/import", []);
  const [file, setFile] = useState<{ name: string; hash: string } | null>(null);
  const [parts, setParts] = useState<ParsedPart[]>([]);
  const [parsing, setParsing] = useState(false);
  const [err, setErr] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setParsing(true);
    setErr("");
    setParts([]);
    try {
      const buf = await f.arrayBuffer();
      const p = detectParts(readWorkbook(buf));
      if (!p.length) setErr("معرفتش أتعرف على أي شيت في الملف ده. ابعتهولي وأضيف شكله.");
      setParts(p);
      setFile({ name: f.name, hash: await sha256(buf) });
    } catch (e: any) {
      setErr("الملف مش متقري: " + (e?.message || ""));
    } finally {
      setParsing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const undo = async (b: Batch) => {
    if (!(await askConfirm(`إلغاء الرفعة رقم ${b.id} (${b.summary || ""})؟\nكل البيانات اللي دخلت بيها هتتمسح.`))) return;
    try {
      const r = await send(`/api/utilities/import?id=${b.id}`, "DELETE");
      notify(`اتلغت: ${r.removed.expenses} بند، ${r.removed.reconciliations} استعاضة، ${r.removed.sites} موقع، ${r.removed.meters} عداد`, "success");
      reloadBatches();
      reloadSites();
    } catch (e: any) { notify(e.message); }
  };

  return (
    <div className="space-y-5" dir="rtl">
      <PageTitle icon={<Upload size={24} />} title="استيراد ملفات إكسل" sub="الاستعاضات القديمة، ملخص الكوثر، وشيت Data (المواقع والعدادات). الملف بيتقري على جهازك وبتراجع قبل الحفظ." />

      {!writable ? <Card><Empty text="الاستيراد محتاج صلاحية إعداد المرافق" /></Card> : (
        <Card className="p-5">
          <input ref={inputRef} type="file" accept=".xlsx,.xls,.xlsb,.xlsm" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <button className={btnPrimary} onClick={() => inputRef.current?.click()} disabled={parsing}>
            {parsing ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />} اختار ملف إكسل
          </button>
          <p className="text-[11px] text-gray-500 mt-2 font-bold">
            الترتيب الأنسب: ضيف المناطق ومراكز التكلفة الأول ← استورد شيت Data (المواقع) ← بعدين الاستعاضات والكوثر. شيتات الفواتير بالقراءات والشحن هتتستورد في المرحلة الجاية.
          </p>
          {file && <p className="text-xs font-black text-blue-900 mt-3">الملف: {file.name}</p>}
          {err && <p className="text-xs font-bold text-red-600 mt-2">{err}</p>}
        </Card>
      )}

      {parts.map((p, i) => (
        <PartCard key={`${file?.hash}-${i}`} part={p} file={file!} areas={areas} areaOptions={areaOptions} sites={sites} centers={centers}
          onDone={() => { reloadBatches(); reloadSites(); }} />
      ))}

      <Card className="p-4">
        <h3 className="font-black text-sm mb-3 flex items-center gap-2"><Clock size={16} /> سجل الاستيراد</h3>
        {batchesError ? <LoadError message={batchesError} onRetry={reloadBatches} /> : batches.length === 0 ? <Empty text="مفيش عمليات استيراد لسه" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-gray-100 dark:bg-gray-800 font-black"><tr>{["#", "النوع", "الملف", "النتيجة", "بواسطة", "التاريخ", ""].map((h) => <th key={h} className="py-2 px-2">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {batches.map((b) => (
                  <tr key={b.id} className={b.undone_at ? "opacity-50 line-through" : ""}>
                    <td className="py-2 px-2">{b.id}</td>
                    <td className="py-2 px-2 font-bold">{KIND_LABEL[b.kind] || b.kind}</td>
                    <td className="py-2 px-2 max-w-[220px] truncate" title={b.file_name || ""}>{b.file_name || "—"}</td>
                    <td className="py-2 px-2">{b.summary}</td>
                    <td className="py-2 px-2">{b.created_by}</td>
                    <td className="py-2 px-2 whitespace-nowrap">{String(b.created_at).slice(0, 16).replace("T", " ")}</td>
                    <td className="py-2 px-2">{!b.undone_at && writable && <button className={`${btnSoft} text-red-600`} onClick={() => undo(b)}><Undo2 size={13} /> إلغاء الرفعة</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function PartCard({ part, file, areas, areaOptions, sites, centers, onDone }: {
  part: ParsedPart; file: { name: string; hash: string }; areas: AreaRow[]; areaOptions: { id: number; label: string; accessible: boolean }[];
  sites: SiteRow[]; centers: { id: number; name: string; is_active: number }[]; onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string>("");
  const [ccId, setCcId] = useState("");
  const [status, setStatus] = useState("reimbursed");
  const [defaultArea, setDefaultArea] = useState("");
  const [siteMap, setSiteMap] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(true);

  // أسماء المواقع في الاستعاضة وربطها
  const siteNames = useMemo(() => {
    if (part.kind !== "petty_cash") return [];
    return Array.from(new Set(part.recon.lines.map((l) => l.site_name).filter(Boolean) as string[]));
  }, [part]);
  const siteFor = (name: string | null) => {
    if (!name) return null;
    if (siteMap[name] !== undefined) return siteMap[name] ? Number(siteMap[name]) : null;
    return matchSite(name, sites);
  };

  const doImport = async (force = false) => {
    setBusy(true);
    setResult("");
    try {
      let body: any = { kind: part.kind, file_name: `${file.name} › ${part.sheet}`, file_hash: `${file.hash}:${part.sheet}`, force };
      if (part.kind === "sites") {
        body.sites = part.sites.map((s) => ({
          name: s.name,
          area_id: matchArea(s.area_name, areas) || (defaultArea ? Number(defaultArea) : null),
          meters: s.meters,
        }));
      } else if (part.kind === "petty_cash") {
        if (!ccId) throw new Error("اختار مركز التكلفة الأول");
        body.cost_center_id = Number(ccId);
        body.recons = [{
          recon_no: part.recon.recon_no, period_from: part.recon.period_from, period_to: part.recon.period_to,
          branch: part.recon.branch, cash_on_hand: part.recon.cash_on_hand, status,
          lines: part.recon.lines.map((l) => {
            const sid = siteFor(l.site_name);
            const site = sites.find((s) => s.id === sid);
            return { ...l, site_id: sid, area_id: site?.area_id ?? matchArea(l.area_name, areas) };
          }),
        }];
        if (remember) {
          body.aliases = siteNames
            .filter((n) => siteMap[n] && !matchSite(n, sites))
            .map((n) => ({ site_id: Number(siteMap[n]), alias: n }));
        }
      } else if (part.kind === "alkawthar") {
        body.cost_center_id = ccId ? Number(ccId) : null;
        body.lines = part.lines;
      }
      const res = await fetch("/api/utilities/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      if (res.status === 409 && d.duplicate) {
        if (await askConfirm(`${d.error} (رفعة رقم ${d.batchId}).\nتستورده تاني برضه؟ (البنود المكررة في الكوثر والاستعاضة بنفس الرقم هتتخطى)`)) return doImport(true);
        return;
      }
      if (!res.ok) throw new Error(d.error || "فشل الاستيراد");
      setResult(`✔ اتحفظ: ${d.summary}`);
      onDone();
    } catch (e: any) {
      setResult("✖ " + e.message);
    } finally {
      setBusy(false);
    }
  };

  if (part.kind === "later") {
    return (
      <Card className="p-4 flex items-center gap-3 opacity-80">
        <Clock size={18} className="text-gray-400" />
        <p className="text-xs font-bold text-gray-600">شيت &quot;{part.sheet}&quot; — {part.label}: هيتستورد في المرحلة الجاية (شاشة القراءات والشحن).</p>
      </Card>
    );
  }

  const header = (icon: React.ReactNode, title: string, sub: string) => (
    <div className="flex items-center gap-2 mb-3">
      {icon}
      <div><h3 className="font-black text-sm">{title}</h3><p className="text-[11px] text-gray-500 font-bold">شيت: {part.sheet} • {sub}</p></div>
    </div>
  );
  const footer = (
    <div className="flex flex-wrap items-center gap-3 mt-4">
      <button className={btnPrimary} disabled={busy || result.startsWith("✔")} onClick={() => doImport(false)}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} حفظ في البرنامج
      </button>
      {result && <span className={`text-xs font-black ${result.startsWith("✔") ? "text-emerald-700" : "text-red-600"}`}>{result}</span>}
    </div>
  );

  if (part.kind === "sites") {
    const unmatchedAreas = part.sites.some((s) => s.area_name && !matchArea(s.area_name, areas));
    return (
      <Card className="p-4">
        {header(<Building2 className="text-sky-700" />, "مواقع وعدادات (شيت Data)", `${part.sites.length} موقع`)}
        {(unmatchedAreas || part.sites.some((s) => !s.area_name)) && (
          <Field label="منطقة للمواقع اللي منطقتها مش متسجلة عندك" className="max-w-sm mb-3">
            <select className={inputCls} value={defaultArea} onChange={(e) => setDefaultArea(e.target.value)}>
              <option value="">— اختار —</option>
              {areaOptions.map((o) => <option key={o.id} value={o.id} disabled={!o.accessible}>{o.label}</option>)}
            </select>
          </Field>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-gray-100 dark:bg-gray-800 font-black"><tr><th className="py-2 px-2">الموقع</th><th className="py-2 px-2">المنطقة في الملف</th><th className="py-2 px-2">الحالة</th><th className="py-2 px-2">العدادات</th></tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {part.sites.map((s) => {
                const exists = matchSite(s.name, sites);
                const areaOk = matchArea(s.area_name, areas);
                return (
                  <tr key={s.name}>
                    <td className="py-2 px-2 font-bold">{s.name}</td>
                    <td className="py-2 px-2">{s.area_name || "—"} {s.area_name && !areaOk && <span className="text-amber-700">(مش متسجلة)</span>}</td>
                    <td className="py-2 px-2">{exists ? <span className="text-gray-500">موجود — هيضيف العدادات الناقصة بس</span> : <span className="text-emerald-700 font-bold">جديد</span>}</td>
                    <td className="py-2 px-2">{s.meters.map((m) => `${METER_TYPES[m.meter_type]}: ${m.meter_number || BILLING_TYPES[m.billing_type]}`).join(" • ") || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {footer}
      </Card>
    );
  }

  if (part.kind === "petty_cash") {
    const r = part.recon;
    const total = r.lines.reduce((s, l) => s + l.net_amount, 0);
    const guessed = r.lines.filter((l) => l.date_guessed).length;
    return (
      <Card className="p-4">
        {header(<Receipt className="text-sky-700" />, `استعاضة رقم ${r.recon_no || "؟"}`, `${r.period_from || "?"} ← ${r.period_to || "?"} • ${r.lines.length} بند • صافي ${fmt(total)} • نقدية في اليد ${r.cash_on_hand ?? "—"}`)}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
          <Field label="مركز التكلفة (مطلوب)">
            <select className={inputCls} value={ccId} onChange={(e) => setCcId(e.target.value)}>
              <option value="">— اختار —</option>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="حالة الاستعاضة">
            <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(RECON_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-xs font-bold mt-5">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> احفظ ربط الأسماء للملفات الجاية
          </label>
        </div>
        {siteNames.length > 0 && (
          <div className="mb-3">
            <p className="text-xs font-black mb-1.5">ربط أسماء المقرات في الملف بالمواقع:</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {siteNames.map((n) => {
                const auto = matchSite(n, sites);
                return (
                  <div key={n} className="flex items-center gap-2 text-xs">
                    <span className="font-bold min-w-[130px]">{n}</span>
                    <span>←</span>
                    <select className={`${inputCls} py-1.5 ${!auto && siteMap[n] === undefined ? "border-amber-400" : ""}`} value={siteMap[n] ?? (auto ? String(auto) : "")} onChange={(e) => setSiteMap({ ...siteMap, [n]: e.target.value })}>
                      <option value="">— بدون موقع —</option>
                      {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {guessed > 0 && <p className="text-[11px] text-amber-700 font-bold mb-2 flex items-center gap-1"><AlertTriangle size={13} /> {guessed} بند من غير تاريخ في الملف — اتحط لهم تاريخ البند اللي قبلهم أو آخر الفترة.</p>}
        <div className="overflow-x-auto max-h-80 overflow-y-auto border border-gray-100 dark:border-gray-800 rounded-xl">
          <table className="w-full text-right text-xs">
            <thead className="bg-gray-100 dark:bg-gray-800 font-black sticky top-0"><tr>{["التاريخ", "المقر", "المصروف", "البيان", "الإجمالي", "ضريبة", "الصافي"].map((h) => <th key={h} className="py-2 px-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {r.lines.map((l, i) => (
                <tr key={i}>
                  <td className={`py-1.5 px-2 whitespace-nowrap ${l.date_guessed ? "text-amber-700" : ""}`}>{l.expense_date}</td>
                  <td className="py-1.5 px-2">{l.site_name || "—"}</td>
                  <td className="py-1.5 px-2">{l.expense_type || "—"}</td>
                  <td className="py-1.5 px-2 max-w-[300px] truncate" title={l.description || ""}>{l.description}</td>
                  <td className="py-1.5 px-2">{fmt(l.gross_amount)}</td>
                  <td className="py-1.5 px-2">{fmt(l.tax_amount)}</td>
                  <td className="py-1.5 px-2 font-bold">{fmt(l.net_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {footer}
      </Card>
    );
  }

  // الكوثر
  const total = part.lines.reduce((s, l) => s + l.net_amount, 0);
  return (
    <Card className="p-4">
      {header(<Receipt className="text-violet-700" />, part.title || "ملخص الكوثر", `${part.lines.length} بند • صافي ${fmt(total)}`)}
      <Field label="مركز التكلفة (اختياري)" className="max-w-sm mb-3">
        <select className={inputCls} value={ccId} onChange={(e) => setCcId(e.target.value)}>
          <option value="">—</option>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <p className="text-[11px] text-gray-500 font-bold mb-2">الزيادة والقيمة المضافة بتتحفظ مبالغ زي ما هي في الملف (من غير إعادة حساب).</p>
      <div className="overflow-x-auto max-h-80 overflow-y-auto border border-gray-100 dark:border-gray-800 rounded-xl">
        <table className="w-full text-right text-xs">
          <thead className="bg-gray-100 dark:bg-gray-800 font-black sticky top-0"><tr>{["التاريخ", "النوع", "البيان", "التكلفة الفعلية", "الزيادة", "القيمة المضافة", "الصافي"].map((h) => <th key={h} className="py-2 px-2">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {part.lines.map((l, i) => (
              <tr key={i}>
                <td className="py-1.5 px-2 whitespace-nowrap">{l.expense_date || "—"}</td>
                <td className="py-1.5 px-2">{l.expense_type}</td>
                <td className="py-1.5 px-2 max-w-[280px] truncate" title={l.description || ""}>{l.description}</td>
                <td className="py-1.5 px-2">{fmt(l.gross_amount)}</td>
                <td className="py-1.5 px-2">{fmt(l.markup_amount)}</td>
                <td className="py-1.5 px-2">{fmt(l.vat_amount)}</td>
                <td className="py-1.5 px-2 font-bold">{fmt(l.net_amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </Card>
  );
}
