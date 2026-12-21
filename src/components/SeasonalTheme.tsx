"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Toast, { useToast } from "@/components/Toast";

/**
 * 節日小彩蛋：只在節日當天（裝置當地日期）自動出現，其他日子完全不渲染。
 * - 聖誕節：12/25
 * - 冬至：依年份 12/21 或 12/22（台灣時間）
 *
 * 預覽：
 * - 鍵盤依序按 1225（聖誕）或 1222（冬至）；以實體按鍵判斷，中文輸入法開著也可以
 * - 手機：2 秒內連點左上角 SLEEP 標誌 5 下，依序切換 聖誕 → 冬至 → 關閉
 * 純前端，不發任何網路請求，也不寫入任何儲存。
 */

export type Season = "xmas" | "solstice";

const SEASON_LABEL: Record<Season, string> = {
  xmas: "🎄 聖誕主題預覽",
  solstice: "🥣 冬至主題預覽",
};

const KEY_CODES: Record<string, Season> = {
  "1225": "xmas",
  "1222": "solstice",
};

const TAP_COUNT = 5;
const TAP_WINDOW_MS = 2000;
const FLAKE_COUNT = 18;

/** 台灣時間的冬至日期（12 月幾號）；表外年份以 22 日為預設 */
const SOLSTICE_DAY: Record<number, number> = {
  2025: 21,
  2026: 22,
  2027: 22,
  2028: 21,
  2029: 21,
  2030: 22,
  2031: 22,
  2032: 21,
  2033: 21,
  2034: 22,
  2035: 22,
};

export function getSeasonForDate(d = new Date()): Season | null {
  if (d.getMonth() !== 11) return null;
  const day = d.getDate();
  if (day === 25) return "xmas";
  if (day === (SOLSTICE_DAY[d.getFullYear()] ?? 22)) return "solstice";
  return null;
}

/** 從鍵盤事件取得數字（看實體按鍵，避免中文輸入法吃掉數字） */
function digitFromKey(e: KeyboardEvent): string | null {
  const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code || "");
  if (m) return m[1];
  return /^\d$/.test(e.key) ? e.key : null;
}

export function SeasonalTheme() {
  const [todaySeason, setTodaySeason] = useState<Season | null>(null);
  const [preview, setPreview] = useState<Season | "off" | null>(null);
  const { toast, showToast, clearToast } = useToast();
  const keyBuffer = useRef("");
  const taps = useRef<number[]>([]);

  // 開啟時與切回 App 時各檢查一次日期（不輪詢）
  useEffect(() => {
    const check = () => setTodaySeason(getSeasonForDate());
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // 預覽觸發：鍵盤 1225 / 1222，或連點 SLEEP 標誌 5 下
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        (t instanceof HTMLElement && t.isContentEditable)
      ) {
        return;
      }
      const digit = digitFromKey(e);
      if (!digit) return;
      keyBuffer.current = (keyBuffer.current + digit).slice(-4);
      const season = KEY_CODES[keyBuffer.current];
      if (season) {
        keyBuffer.current = "";
        setPreview((cur) => (cur === season ? "off" : season));
      }
    };

    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest?.("[data-season-trigger]")) return;
      const now = Date.now();
      taps.current = taps.current
        .filter((t) => now - t < TAP_WINDOW_MS)
        .concat(now);
      if (taps.current.length >= TAP_COUNT) {
        taps.current = [];
        setPreview((cur) =>
          cur === "xmas" ? "solstice" : cur === "solstice" ? "off" : "xmas"
        );
      }
    };

    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);

  // 預覽切換時顯示提示
  useEffect(() => {
    if (preview === null) return;
    showToast(preview === "off" ? "已關閉節日預覽" : SEASON_LABEL[preview]);
  }, [preview, showToast]);

  const active: Season | null =
    preview === "off" ? null : preview ?? todaySeason;

  useEffect(() => {
    const root = document.documentElement;
    if (active) root.dataset.season = active;
    else delete root.dataset.season;
    return () => {
      delete root.dataset.season;
    };
  }, [active]);

  // 固定的雪花參數（避免每次渲染跳動）
  const flakes = useMemo(
    () =>
      Array.from({ length: FLAKE_COUNT }, (_, i) => {
        const r = (n: number) => {
          const x = Math.sin((i + 1) * 9301 + n * 49297) * 233280;
          return x - Math.floor(x);
        };
        return {
          left: `${Math.round(r(1) * 100)}%`,
          size: 2 + Math.round(r(2) * 3),
          duration: 10 + r(3) * 10,
          delay: -r(4) * 20,
          anim: ["a", "b", "c"][i % 3],
          opacity: 0.35 + r(6) * 0.45,
        };
      }),
    []
  );

  return (
    <>
      {active === "xmas" && (
        <div className="season-snow" aria-hidden="true">
          {flakes.map((f, i) => (
            <span
              key={i}
              className="season-flake"
              style={{
                left: f.left,
                width: f.size,
                height: f.size,
                opacity: f.opacity,
                animationDuration: `${f.duration}s`,
                animationDelay: `${f.delay}s`,
                WebkitAnimationName: `season-fall-${f.anim}`,
                animationName: `season-fall-${f.anim}`,
              }}
            />
          ))}
        </div>
      )}
      <Toast toast={toast} onDone={clearToast} />
    </>
  );
}
