"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, FileUp, Moon, TrendingUp } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "睡眠日誌", icon: Moon },
  { href: "/calendar", label: "歷史月曆", icon: CalendarDays },
  { href: "/analytics", label: "作息分析", icon: TrendingUp },
  { href: "/import", label: "匯入備份", icon: FileUp },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#0b101d]/92 backdrop-blur-xl border-t border-[#232e48]/80 px-2 pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] flex items-center justify-around gap-1 text-xs font-semibold select-none shadow-[0_-8px_30px_rgba(0,0,0,0.55)]">
      {NAV_ITEMS.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex flex-col items-center gap-1 py-1.5 px-3 rounded-xl transition-all duration-150 active:scale-95 ${
              active
                ? "text-indigo-300 bg-indigo-500/12 border border-indigo-400/25 shadow-[0_0_12px_rgba(129,140,248,0.18)]"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <Icon className={`w-[18px] h-[18px] ${active ? "stroke-[2.4]" : ""}`} />
            <span className="text-[11px]">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
