"use client";
// مكوّنات مشتركة لصفحات المرافق
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Paperclip, Trash2, Upload, X, FileText, ExternalLink } from "lucide-react";
import { askConfirm } from "@/lib/notify";

export const inputCls =
  "w-full border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-sm bg-gray-50 dark:bg-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500";
/** نفس شكل الخانات بس بعرض المحتوى (للفلاتر) */
export const inputAuto =
  "w-auto min-w-[150px] border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-sm bg-gray-50 dark:bg-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500";
export const btnPrimary =
  "inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B1A3B] hover:bg-blue-900 text-white rounded-xl font-bold text-sm shadow-sm disabled:opacity-50 cursor-pointer";
export const btnSoft =
  "inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-gray-800 dark:text-gray-200 rounded-xl font-bold text-xs cursor-pointer disabled:opacity-50";

export const fmt = (n: unknown, digits = 2) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "-";
  return v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits });
};

export const METER_TYPES: Record<string, string> = {
  electricity: "كهرباء",
  water: "مياه",
  gas: "غاز",
  internet: "إنترنت",
  phone: "تليفون",
  other: "أخرى",
};
export const BILLING_TYPES: Record<string, string> = { prepaid: "كارت شحن", postpaid: "فاتورة شهرية", claim: "مطالبة" };
export const RECON_STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "مفتوحة", cls: "bg-amber-100 text-amber-800" },
  submitted: { label: "مرفوعة", cls: "bg-sky-100 text-sky-800" },
  reimbursed: { label: "اتصرفت", cls: "bg-emerald-100 text-emerald-800" },
};
export const SOURCES: Record<string, string> = { petty_cash: "استعاضة", alkawthar: "الكوثر", direct: "مباشر" };

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

export function PageTitle({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <Card className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="p-3 bg-sky-50 text-sky-700 rounded-xl">{icon}</div>
        <div>
          <h1 className="text-xl font-black text-gray-900 dark:text-white">{title}</h1>
          {sub && <p className="text-sm text-gray-500">{sub}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </Card>
  );
}

export function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">{label}</label>
      {children}
    </div>
  );
}

export function Dialog({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onMouseDown={onClose}>
      <div
        className={`bg-white dark:bg-gray-900 rounded-2xl shadow-xl w-full ${wide ? "max-w-4xl" : "max-w-xl"} max-h-[92vh] overflow-y-auto`}
        onMouseDown={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b dark:border-gray-800 sticky top-0 bg-white dark:bg-gray-900 z-10">
          <h2 className="text-lg font-black text-blue-950 dark:text-white">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/** جلب بيانات بسيط (مرة واحدة عند الفتح + reload يدوي) */
export function useData<T>(url: string | null, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState("");
  const initialRef = useRef(initial);
  const reload = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(url, { cache: "no-store" });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setError(d?.error || "تعذر التحميل");
        setData(initialRef.current);
      } else setData(d as T);
    } catch {
      setError("مفيش اتصال بالسيرفر. راجع النت وجرّب تاني");
    } finally {
      setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, setData, loading, error, reload };
}

export async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "حصل خطأ");
  return d;
}

export function Loading() {
  return (
    <div className="flex items-center justify-center py-14 text-sky-700">
      <Loader2 className="animate-spin" size={30} />
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="text-center py-12 text-sm text-gray-400 font-bold">{text}</div>;
}

// ═══════════ ضغط الصور قبل الرفع ═══════════
const TARGET_BYTES = 180 * 1024;

async function compressImage(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("الصورة مش سليمة"));
      i.src = url;
    });
    let maxSide = 1600;
    let quality = 0.72;
    let blob: Blob | null = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const g = canvas.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
      if (blob && blob.size <= TARGET_BYTES) break;
      maxSide = Math.round(maxSide * 0.82);
      quality = Math.max(0.45, quality - 0.07);
    }
    if (!blob) throw new Error("تعذر ضغط الصورة");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface FileRow {
  id: number;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

/** لوحة مرفقات (صور فواتير) لأي سجل */
export function Attachments({ entityType, entityId, canWrite, onCount }: { entityType: string; entityId: number; canWrite: boolean; onCount?: (n: number) => void }) {
  const [files, setFiles] = useState<FileRow[]>([]);
  const [ready, setReady] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/utilities/attachments?entity_type=${entityType}&entity_id=${entityId}`, { cache: "no-store" });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setFiles(d.files || []);
      setReady(Boolean(d.storageReady));
      onCount?.((d.files || []).length);
    } else setMsg(d.error || "تعذر تحميل صور الفاتورة");
  }, [entityType, entityId, onCount]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (list: FileList | null) => {
    if (!list || !list.length) return;
    setBusy(true);
    setMsg("");
    try {
      for (const f of Array.from(list)) {
        let blob: Blob = f;
        let name = f.name;
        if (f.type.startsWith("image/")) {
          blob = await compressImage(f);
          name = name.replace(/\.[^.]+$/, "") + ".jpg";
        } else if (f.type !== "application/pdf") {
          throw new Error("المسموح صور أو PDF بس");
        }
        if (blob.size > 1.5 * 1024 * 1024) throw new Error(`"${f.name}" أكبر من 1.5 ميجا. حط لينك Drive بدله.`);
        const fd = new FormData();
        fd.append("file", new File([blob], name, { type: blob.type || f.type }));
        fd.append("entity_type", entityType);
        fd.append("entity_id", String(entityId));
        const res = await fetch("/api/utilities/attachments", { method: "POST", body: fd });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || "فشل الرفع");
      }
      await load();
    } catch (e: any) {
      setMsg(e.message || "فشل الرفع");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async (id: number) => {
    if (!(await askConfirm("حذف الملف نهائياً؟"))) return;
    try {
      await send(`/api/utilities/attachments/${id}`, "DELETE");
      await load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <div className="border border-dashed border-gray-300 dark:border-gray-700 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-gray-600 flex items-center gap-1"><Paperclip size={14} /> صور الفاتورة ({files.length})</span>
        {canWrite && ready && (
          <>
            <input ref={inputRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            <button type="button" className={btnSoft} disabled={busy} onClick={() => inputRef.current?.click()}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} رفع صورة
            </button>
          </>
        )}
      </div>
      {!ready && <p className="text-[11px] text-amber-700 font-bold">تخزين الصور لسه مش متفعّل على السيرفر. ممكن تحط لينك Drive في خانة اللينك مؤقتاً.</p>}
      {msg && <p className="text-[11px] text-red-600 font-bold">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        {files.map((f) => (
          <div key={f.id} className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 rounded-lg px-2 py-1.5 text-xs">
            {f.mime_type === "application/pdf" ? <FileText size={14} className="text-red-600" /> : <Paperclip size={14} className="text-sky-700" />}
            <a href={`/api/utilities/attachments/${f.id}`} target="_blank" rel="noreferrer" className="font-bold text-sky-800 hover:underline max-w-[160px] truncate">
              {f.file_name || `ملف ${f.id}`}
            </a>
            <span className="text-gray-400">{Math.round(f.size_bytes / 1024)}KB</span>
            <a href={`/api/utilities/attachments/${f.id}`} target="_blank" rel="noreferrer"><ExternalLink size={12} /></a>
            {canWrite && (
              <button type="button" onClick={() => remove(f.id)} className="text-red-500 cursor-pointer"><Trash2 size={13} /></button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
