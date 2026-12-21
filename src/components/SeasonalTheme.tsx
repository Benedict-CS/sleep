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

interface SeasonFact {
  title: string;
  body: string[];
}

/** 每個節日可有多則冷知識，小卡可按「下一則」切換 */
const SEASON_INFO: Record<
  Season,
  { emoji: string; footer: string; facts: SeasonFact[] }
> = {
  xmas: {
    emoji: "🎄",
    footer: "聖誕快樂，今晚也好好睡。",
    facts: [
      {
        title: "為什麼是 Merry Christmas，不是 Happy？",
        body: [
          "Merry 是比較老派的英文，意思就是「快樂、熱鬧」，很適合過節的氣氛。",
          "1843 年狄更斯的小說《聖誕頌歌》裡一直出現「Merry Christmas」，書大受歡迎，這句話就跟著流行起來。",
          "不過英國到現在還是有人說「Happy Christmas」，英國女王的聖誕致詞就常這樣說。",
        ],
      },
      {
        title: "〈平安夜〉其實是一首晚安曲",
        body: [
          "〈平安夜〉（Silent Night）1818 年在奧地利一座小教堂首次演唱，當時是用吉他伴奏的。",
          "德文原詞第一段的最後一句是「Schlaf in himmlischer Ruh」，意思是「在天堂般的寧靜中安睡」。這首聖誕歌第一段唱到最後，其實是在說晚安。",
        ],
      },
    ],
  },
  solstice: {
    emoji: "🥣",
    footer: "冬至快樂，今晚是一年最長的夜，好好睡一覺。",
    facts: [
      {
        title: "為什麼冬至是一年最長的夜？",
        body: [
          "冬至這天，太陽直射南半球最南邊的南回歸線，北半球白天最短、夜晚最長。",
          "以台北為例，大約 06:35 日出、17:10 日落，白天只有 10.5 小時左右，夜晚將近 13.5 小時。冬至過後，白天會一天一天變長。",
        ],
      },
    ],
  },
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
  const [infoOpen, setInfoOpen] = useState(false);
  const [factIndex, setFactIndex] = useState(0);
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
      if (target?.closest?.("[data-season-info]")) {
        setFactIndex(0);
        setInfoOpen(true);
        return;
      }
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
    if (!active) setInfoOpen(false);
  }, [active]);

  useEffect(() => {
    if (!infoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInfoOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [infoOpen]);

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

  const info = active ? SEASON_INFO[active] : null;
  const fact = info ? info.facts[factIndex % info.facts.length] : null;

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
      {info && fact && infoOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setInfoOpen(false);
          }}
          className="fixed inset-0 z-[55] bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={fact.title}
            className="w-full max-w-md bg-[#101626] border border-[#232e48] rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3"
          >
            <div className="text-3xl leading-none">{info.emoji}</div>
            <h3 className="text-base font-bold text-slate-100">{fact.title}</h3>
            {fact.body.map((p, i) => (
              <p key={i} className="text-sm leading-relaxed text-slate-300">
                {p}
              </p>
            ))}
            <p className="text-sm font-semibold text-indigo-200">{info.footer}</p>
            <div className="flex gap-2.5">
              {info.facts.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setFactIndex((i) => (i + 1) % info.facts.length)
                  }
                  className="flex-1 min-h-[44px] rounded-xl bg-[#151d30] border border-[#232e48] text-slate-200 text-sm font-semibold cursor-pointer active:scale-[0.98]"
                >
                  下一則（{factIndex + 1}/{info.facts.length}）
                </button>
              )}
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold cursor-pointer active:scale-[0.98]"
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
      <Toast toast={toast} onDone={clearToast} />
    </>
  );
}
