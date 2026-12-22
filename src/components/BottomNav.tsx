"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Moon, Settings, TrendingUp } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "睡眠日誌", icon: Moon },
  { href: "/calendar", label: "歷史月曆", icon: CalendarDays },
  { href: "/analytics", label: "作息分析", icon: TrendingUp },
  { href: "/settings", label: "設定", icon: Settings },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="主要導覽" className="fixed bottom-0 left-0 right-0 z-40 bg-[#0b101d]/90 backdrop-blur-xl border-t border-[#232e48]/80 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] select-none shadow-[0_-8px_30px_rgba(0,0,0,0.55)]">
      <div className="max-w-3xl mx-auto w-full flex items-center justify-around gap-1 sm:gap-2 text-xs font-semibold">
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href) ||
                // 「匯入與備份」從設定頁進入，仍高亮「設定」
                (item.href === "/settings" && pathname.startsWith("/import"));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex-1 max-w-[140px] min-h-[46px] flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl transition-all duration-150 active:scale-95 ${
                active
                  ? "text-indigo-300 bg-indigo-500/10 border border-indigo-400/25 shadow-[0_0_12px_rgba(129,140,248,0.18)]"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              <Icon aria-hidden="true" className={`w-[18px] h-[18px] ${active ? "stroke-[2.4]" : ""}`} />
              <span className="text-[11px] leading-none">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
