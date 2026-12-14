"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Car,
  Fuel,
  Wrench,
  Droplets,
  ClipboardCheck,
  Layers,
  CheckSquare,
  Users,
  ChevronRight,
  ChevronLeft,
  Menu,
  PieChart,
  Receipt,
  FileSpreadsheet,
  Wallet,
  Building2,
  Map,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { PAGES, SECTION_LABELS, hasSection, pageVisible, type Section } from "@/lib/sections";

const ICONS: Record<string, LucideIcon> = {
  "fleet.dashboard": LayoutDashboard,
  "fleet.vehicles": Car,
  "fleet.fuel": Fuel,
  "fleet.work_orders": Wrench,
  "fleet.oil": Droplets,
  "fleet.inspections": ClipboardCheck,
  "fleet.fleet_data": Layers,
  "fleet.approvals": CheckSquare,
  "utilities.overview": PieChart,
  "utilities.expenses": Receipt,
  "utilities.reconciliations": FileSpreadsheet,
  "utilities.cost_centers": Wallet,
  "utilities.sites": Building2,
  "utilities.areas": Map,
  "utilities.import": Upload,
};

const SECTION_ICONS: Record<Section, LucideIcon> = { fleet: Car, utilities: Building2 };

export default function Sidebar(_props: { collapsed?: boolean } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("fleet360_sidebar_collapsed");
      if (saved !== null) {
        setCollapsed(saved === "true");
      }
    } catch (e) {}
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const nextState = !prev;
      try {
        localStorage.setItem("fleet360_sidebar_collapsed", String(nextState));
      } catch (e) {}
      return nextState;
    });
  };

  // الأقسام المسموحة للمستخدم
  const sections = useMemo(
    () => (["fleet", "utilities"] as Section[]).filter((s) => hasSection(user, s) && PAGES.some((p) => p.section === s && pageVisible(user, p.key))),
    [user]
  );
  const pathSection: Section = pathname.startsWith("/dashboard/utilities") ? "utilities" : "fleet";
  const active: Section = sections.includes(pathSection) ? pathSection : sections[0] || "fleet";

  const items = PAGES.filter((p) => p.section === active && pageVisible(user, p.key));
  const isAdmin = user?.role === "owner" || user?.role === "super_admin" || user?.role === "admin";

  const switchSection = (s: Section) => {
    if (s === active) return;
    const first = PAGES.find((p) => p.section === s && pageVisible(user, p.key));
    if (first) {
      setMobileOpen(false);
      router.push(first.href);
    }
  };

  const linkClass = (isActive: boolean) =>
    `flex items-center gap-3.5 font-bold transition-all duration-300 cursor-pointer ${
      isActive
        ? collapsed
          ? "bg-amber-400 text-slate-950 justify-center px-0 py-2.5 rounded-xl shadow-md"
          : "bg-gradient-to-l from-amber-400 via-amber-400/40 to-transparent text-slate-950 font-black border-r-4 border-amber-400 rounded-r-xl rounded-l-none px-3.5 py-2.5 text-xs shadow-sm"
        : collapsed
        ? "text-slate-300 hover:bg-slate-800/70 hover:text-white justify-center px-0 py-2.5 rounded-xl"
        : "text-slate-300 hover:bg-slate-800/70 hover:text-white rounded-xl px-3.5 py-2.5 text-xs"
    }`;

  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="md:hidden fixed top-3 right-3 z-40 p-2.5 rounded-xl bg-[#0B1A3B] text-white shadow-lg border border-slate-700 cursor-pointer"
        aria-label="فتح القائمة"
      >
        <Menu size={22} />
      </button>

      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="md:hidden fixed inset-0 bg-black/60 backdrop-blur-xs z-40 transition-opacity"
        />
      )}

      <aside
        className={`fixed md:sticky top-0 right-0 h-screen z-50 bg-[#0B1A3B] text-white flex flex-col border-l border-slate-800 transition-all duration-300 ease-in-out select-none shadow-2xl shrink-0 overflow-hidden ${
          collapsed ? "w-20" : "w-72"
        } ${
          mobileOpen ? "translate-x-0" : "translate-x-full md:translate-x-0"
        }`}
      >
        {/* ── شريط التحكم العلوي ── */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800/80 shrink-0 bg-[#091530]">
          {!collapsed && (
            <span className="text-[11px] font-bold text-slate-400">القائمة الرئيسية</span>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "توسيع القائمة" : "تصغير القائمة"}
            className={`p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-all cursor-pointer ${
              collapsed ? "mx-auto" : ""
            }`}
          >
            {collapsed ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
          </button>
        </div>

        {/* ── اللوجو: لوجو طاقة بألوانه على كارت أبيض ── */}
        <div className="py-2.5 px-3 border-b border-slate-800/80 shrink-0">
          <div className="flex flex-col items-center justify-center text-center">
            <div className={`bg-white rounded-2xl shadow-inner flex items-center justify-center w-full ${collapsed ? "p-1.5" : "px-4 py-2.5"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/taqa-logo.png"
                alt="TAQA Gas"
                className={`${collapsed ? "w-12 h-8" : "w-full max-w-[180px] h-16"} object-contain transition-all duration-300`}
              />
            </div>
            {!collapsed && (
              <h1 className="mt-2 font-black text-xl tracking-wider text-white leading-tight" dir="ltr">
                TAQA <span className="text-amber-400">360</span>
              </h1>
            )}
          </div>
        </div>

        {/* ── اختيار القسم (يظهر بس لو المستخدم له القسمين) ── */}
        {sections.length > 1 && (
          <div className={`px-3 pt-3 shrink-0 ${collapsed ? "space-y-1.5" : "grid grid-cols-2 gap-1.5"}`}>
            {sections.map((s) => {
              const Icon = SECTION_ICONS[s];
              const on = s === active;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => switchSection(s)}
                  title={SECTION_LABELS[s]}
                  className={`w-full flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-black transition-all cursor-pointer ${
                    on ? "bg-sky-500 text-white shadow-md" : "bg-slate-800/70 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <Icon size={16} />
                  {!collapsed && SECTION_LABELS[s]}
                </button>
              );
            })}
          </div>
        )}

        {/* ── قائمة صفحات القسم ── */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5 scrollbar-thin scrollbar-thumb-slate-700">
          {items.map((item) => {
            const Icon = ICONS[item.key] || LayoutDashboard;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? item.label : undefined}
                className={linkClass(isActive)}
              >
                <Icon size={19} className="shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}

          {isAdmin && (
            <>
              <div className="border-t border-slate-800 my-2" />
              <Link
                href="/dashboard/users"
                onClick={() => setMobileOpen(false)}
                title={collapsed ? "المستخدمون والصلاحيات" : undefined}
                className={linkClass(pathname === "/dashboard/users")}
              >
                <Users size={19} className="shrink-0" />
                {!collapsed && <span className="truncate">المستخدمون والصلاحيات</span>}
              </Link>
            </>
          )}
        </nav>
      </aside>
    </>
  );
}
