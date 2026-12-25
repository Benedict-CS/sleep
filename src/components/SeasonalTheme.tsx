"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SantaFlight } from "@/components/SantaFlight";
import Toast, { useToast } from "@/components/Toast";
import {
  getSeasonForDate,
  isWinter,
  nextSeasonPreview,
  onSleepRecorded,
  SEASON_KEY_CODES,
  shouldSnow,
  type Season,
  type SeasonPreview,
} from "@/lib/season";
import { buildGiftLines, giftStorageKey } from "@/lib/season-gift";
import { getInstantCachedLogs } from "@/lib/sleep-client";
import { useReducedMotion, useSnowEnabled } from "@/lib/use-snow";
import { getLocalDateString } from "@/lib/sleep-stats";
import { useToday } from "@/lib/use-today";

/**
 * 節日小彩蛋與冬季飄雪（日期一律用裝置當地日期，規則在 lib/season.ts）。
 * - 節日主題只在當天出現：聖誕 12/25、元旦 1/1、春節初一
 * - 飄雪在 12 至 2 月出現，與節日無關；可在設定頁關閉
 *
 * - 聖誕當天：標題列燈串；按「準備睡覺」或記一筆後雪橇飛過；標題列的禮物盒每年可拆一次
 *
 * 預覽（聖誕預覽會直接飛一次雪橇，禮物盒也可以再拆）：
 * - 鍵盤依序按 1225（聖誕）、0101（元旦）或 0206（春節）；以實體按鍵判斷，中文輸入法開著也可以
 * - 手機：2 秒內連點左上角 SLEEP 標誌 5 下，依序切換 聖誕 → 元旦 → 春節 → 關閉
 * 純前端，不發任何網路請求；只有下雪開關與「禮物拆過了」會寫入本機儲存。
 */

const SEASON_LABEL: Record<Season, string> = {
  xmas: "🎄 聖誕主題預覽",
  newyear: "🎆 元旦主題預覽",
  lunar: "🧧 春節主題預覽",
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

/** 從鍵盤事件取得數字（看實體按鍵，避免中文輸入法吃掉數字） */
function digitFromKey(e: KeyboardEvent): string | null {
  const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code || "");
  if (m) return m[1];
  return /^\d$/.test(e.key) ? e.key : null;
}

export function SeasonalTheme() {
  const today = useToday();
  const [todaySeason, setTodaySeason] = useState<Season | null>(null);
  const [preview, setPreview] = useState<SeasonPreview>(null);
  const [winter, setWinter] = useState(false);
  const [hidden, setHidden] = useState(false);
  const snowEnabled = useSnowEnabled();
  const reducedMotion = useReducedMotion();
  const [infoOpen, setInfoOpen] = useState(false);
  const [giftOpened, setGiftOpened] = useState(true);
  /** 打開中的禮物內容；null 表示小卡顯示冷知識 */
  const [giftLines, setGiftLines] = useState<string[] | null>(null);
  /** 每飛一次加一，用來重播動畫；0 表示沒有在飛 */
  const [flight, setFlight] = useState(0);
  const [goingToSleep, setGoingToSleep] = useState(true);
  const [factIndex, setFactIndex] = useState(0);
  const { toast, showToast, clearToast } = useToast();
  const keyBuffer = useRef("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const taps = useRef<number[]>([]);

  // 換日時（含切回 App、畫面開著過午夜）重新判斷節日與季節
  useEffect(() => {
    const now = new Date();
    setTodaySeason(getSeasonForDate(now));
    setWinter(isWinter(now));
  }, [today]);

  // 切到背景時暫停飄雪
  useEffect(() => {
    const onVisible = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // 預覽觸發：鍵盤數字碼，或連點 SLEEP 標誌 5 下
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
      const season = SEASON_KEY_CODES[keyBuffer.current];
      if (season) {
        keyBuffer.current = "";
        setPreview((cur) => (cur === season ? "off" : season));
      }
    };

    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.("[data-season-info]")) {
        setFactIndex(0);
        setGiftLines(null);
        setInfoOpen(true);
        return;
      }
      if (target?.closest?.("[data-season-gift]")) {
        const day = getLocalDateString();
        setGiftLines(buildGiftLines(getInstantCachedLogs(), day));
        setInfoOpen(true);
        setGiftOpened(true);
        try {
          localStorage.setItem(giftStorageKey(day), "opened");
        } catch {}
        return;
      }
      if (!target?.closest?.("[data-season-trigger]")) return;
      const now = Date.now();
      taps.current = taps.current
        .filter((t) => now - t < TAP_WINDOW_MS)
        .concat(now);
      if (taps.current.length >= TAP_COUNT) {
        taps.current = [];
        setPreview(nextSeasonPreview);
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
    if (active !== "xmas") setFlight(0);
  }, [active]);

  // 禮物盒：每年拆一次；預覽時可以再拆
  useEffect(() => {
    let opened = false;
    if (preview !== "xmas") {
      try {
        opened = localStorage.getItem(giftStorageKey(today)) === "opened";
      } catch {}
    }
    setGiftOpened(opened);
  }, [today, preview]);

  useEffect(() => {
    const root = document.documentElement;
    if (active === "xmas" && !giftOpened) root.dataset.gift = "ready";
    else delete root.dataset.gift;
    return () => {
      delete root.dataset.gift;
    };
  }, [active, giftOpened]);

  // 按「準備睡覺」或記一筆新的睡眠並存好後，雪橇飛過一次
  useEffect(() => {
    if (active !== "xmas") return;
    const fly = (sleeping: boolean) => {
      setGoingToSleep(sleeping);
      setFlight((n) => n + 1);
    };
    if (preview === "xmas") fly(true);
    return onSleepRecorded(fly);
  }, [active, preview]);

  useEffect(() => {
    if (!infoOpen) return;
    const opener = document.activeElement;
    const buttons = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []
      );
    const list = buttons();
    list[list.length - 1]?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInfoOpen(false);
      if (e.key !== "Tab") return;
      // 焦點留在小卡內
      const items = buttons();
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      const step = e.shiftKey ? -1 : 1;
      items[(i + step + items.length) % items.length]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [infoOpen]);

  useEffect(() => {
    const root = document.documentElement;
    if (active) root.dataset.season = active;
    else delete root.dataset.season;
    return () => {
      delete root.dataset.season;
    };
  }, [active]);

  const snowing = shouldSnow({
    winter,
    season: active,
    enabled: snowEnabled,
    reducedMotion,
  });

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

  const season = active ? SEASON_INFO[active] : null;
  const info =
    season && giftLines
      ? { ...season, emoji: "🎁", facts: [{ title: "給你的聖誕禮物", body: giftLines }] }
      : season;
  const fact = info ? info.facts[factIndex % info.facts.length] : null;

  return (
    <>
      {snowing && (
        <div
          className={`season-snow${hidden ? " season-snow-paused" : ""}`}
          aria-hidden="true"
        >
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
                animationName: `season-fall-${f.anim}`,
              }}
            />
          ))}
        </div>
      )}
      {flight > 0 && (
        <SantaFlight
          key={flight}
          still={reducedMotion}
          goingToSleep={goingToSleep}
          onDone={() => setFlight(0)}
        />
      )}
      {info && fact && infoOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setInfoOpen(false);
          }}
          className="fixed inset-0 z-[55] bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={fact.title}
            className="w-full max-w-md max-h-[85vh] overflow-y-auto bg-[#101626] border border-[#232e48] rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3"
          >
            <div className="text-3xl leading-none" aria-hidden="true">{info.emoji}</div>
            <h2 className="text-base font-bold text-slate-100">{fact.title}</h2>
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
