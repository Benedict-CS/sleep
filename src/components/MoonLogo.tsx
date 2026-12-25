"use client";

import { useEffect, useState } from "react";
import { Moon } from "lucide-react";
import { isFullMoonDay, moonElongation, moonLitPath, moonPhaseName } from "@/lib/moon";
import { useToday } from "@/lib/use-today";

interface MoonState {
  path: string;
  name: string;
  full: boolean;
}

/** 「滿月」只留給滿月當天，前後幾天叫盈凸月或虧凸月 */
function nameTonight(elongation: number): string {
  const name = moonPhaseName(elongation);
  return name === "滿月" ? (elongation < 180 ? "盈凸月" : "虧凸月") : name;
}

/** 當天的月相；每天算一次（取當地晚上 9 點）。頁面是靜態產生的，所以載入後才換上。 */
function useMoon(): MoonState | null {
  const today = useToday();
  const [moon, setMoon] = useState<MoonState | null>(null);
  useEffect(() => {
    const now = new Date();
    const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21);
    const full = isFullMoonDay(now);
    const elongation = full ? 180 : moonElongation(tonight);
    setMoon({
      path: moonLitPath(elongation),
      name: full ? "滿月" : nameTonight(elongation),
      full,
    });
  }, [today]);
  return moon;
}

/** 左上角標誌的月亮：畫出今晚實際的月相，滿月當天微微發光 */
export function MoonLogo() {
  const moon = useMoon();
  if (!moon) return <Moon className="w-5 h-5 text-indigo-400" />;
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={`今晚月相：${moon.name}`}
      className={`w-5 h-5${moon.full ? " moon-full" : ""}`}
    >
      <circle cx="12" cy="12" r="9" fill="#1b2340" stroke="#4b5689" strokeWidth="1" />
      <path d={moon.path} fill="#a5b4fc" />
    </svg>
  );
}

/** 標題列右側的小字：平常是說明，滿月當天換成一句提示 */
export function HeaderTagline() {
  const moon = useMoon();
  return (
    <span className="text-[11px] text-slate-400 font-medium season-default">
      {moon?.full ? "今晚是滿月" : "每日作息追蹤"}
    </span>
  );
}
