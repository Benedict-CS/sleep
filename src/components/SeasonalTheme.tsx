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

export type Season = "xmas" | "solstice" | "newyear" | "lunar";

const SEASON_LABEL: Record<Season, string> = {
  xmas: "🎄 聖誕主題預覽",
  solstice: "🥣 冬至主題預覽",
  newyear: "🎆 元旦主題預覽",
  lunar: "🧧 春節主題預覽",
};

const KEY_CODES: Record<string, Season> = {
  "1225": "xmas",
  "1222": "solstice",
  "0101": "newyear",
  "0206": "lunar",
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
          "Merry 的感覺是「熱鬧、開心」，像大家聚在一起吃吃喝喝；Happy 比較像「平安、順心」。",
          "1843 年狄更斯的小說《聖誕頌歌》裡一直出現「Merry Christmas」，同一年第一張商業聖誕卡上也印了這句，之後就流行到全世界。",
          "不過以前有些英國人覺得 merry 聽起來太像喝酒作樂，不夠莊重，所以英國女王的聖誕致詞多半說「Happy Christmas」。其實兩種說法都對。",
          "最後，新人考核加油！睡飽的腦袋最好用，今晚好好睡，你一定可以的。",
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
          "新人考核也一樣，最難熬的時候撐過去，接下來就會越來越順。考核加油！",
        ],
      },
    ],
  },
  lunar: {
    emoji: "🧧",
    footer: "新春快樂，除夕別熬太晚，好好睡。",
    facts: [
      {
        title: "為什麼除夕要守歲？",
        body: [
          "守歲就是除夕夜不睡，等到天亮。民間說法是守著時間，可以留住父母的壽命，所以大家會一起熬夜。",
          "不過睡眠 App 還是建議：今年守歲可以，記得隔天早點補眠。",
        ],
      },
      {
        title: "紅色、鞭炮和春聯是在趕年獸",
        body: [
          "傳說有一種叫「年獸」的怪獸，怕紅色，也怕巨響。",
          "所以過年貼紅春聯、點鞭炮、穿紅衣，都是為了把年獸嚇跑。",
        ],
      },
    ],
  },
  newyear: {
    emoji: "🎆",
    footer: "新年快樂，今年也好好睡。",
    facts: [
      {
        title: "一月為什麼叫 January？",
        body: [
          "January 來自羅馬神話的雅努斯（Janus）。他有兩張臉，一張看過去，一張看未來，正好適合當一年的開頭。",
          "新年是很多人重新開始的時候。今天起床的時間，就是新作息的第一天。",
        ],
      },
    ],
  },
};

const TAP_COUNT = 5;
const TAP_WINDOW_MS = 2000;
const FLAKE_COUNT = 18;

/** 農曆春節（初一）國曆日期，MMDD。2027、2028 已查證；其餘為農曆換算。 */
const LUNAR_NEW_YEAR: Record<number, string> = {
  2025: "0129",
  2026: "0217",
  2027: "0206",
  2028: "0126",
  2029: "0213",
  2030: "0203",
  2031: "0123",
  2032: "0211",
  2033: "0131",
  2034: "0219",
  2035: "0208",
};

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
  const month = d.getMonth();
  const day = d.getDate();
  if (month === 0 && day === 1) return "newyear";
  const mmdd = `${String(month + 1).padStart(2, "0")}${String(day).padStart(2, "0")}`;
  if (LUNAR_NEW_YEAR[d.getFullYear()] === mmdd) return "lunar";
  if (month !== 11) return null;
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
        // 循環：聖誕 → 冬至 → 元旦 → 春節 → 關閉 → 聖誕
        setPreview((cur) => {
          const order: (Season | "off")[] = [
            "xmas",
            "solstice",
            "newyear",
            "lunar",
            "off",
          ];
          const i = cur ? order.indexOf(cur) : -1;
          return order[(i + 1) % order.length];
        });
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
      {(active === "xmas" || active === "solstice" || active === "newyear") && (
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
