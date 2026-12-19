"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Toast, { useToast } from "@/components/Toast";

/**
 * 節日小彩蛋：只在 12/25（裝置當地日期）自動出現，其他日子完全不渲染。
 * 預覽：鍵盤依序輸入 1225，或在手機上 2 秒內連點左上角 SLEEP 標誌 5 下，可開關預覽。
 * 純前端，不發任何網路請求，也不寫入任何儲存。
 */

const SECRET = "1225";
const TAP_COUNT = 5;
const TAP_WINDOW_MS = 2000;
const FLAKE_COUNT = 18;

function isChristmasToday(d = new Date()): boolean {
  return d.getMonth() === 11 && d.getDate() === 25;
}

export function SeasonalTheme() {
  const [isHoliday, setIsHoliday] = useState(false);
  const [preview, setPreview] = useState(false);
  const { toast, showToast, clearToast } = useToast();
  const keyBuffer = useRef("");
  const taps = useRef<number[]>([]);

  // 開啟時與切回 App 時各檢查一次日期（不輪詢）
  useEffect(() => {
    const check = () => setIsHoliday(isChristmasToday());
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // 預覽觸發：鍵盤 1225 / 連點 SLEEP 標誌 5 下
  useEffect(() => {
    const toggle = () => {
      setPreview((p) => {
        showToast(p ? "已關閉聖誕主題預覽" : "🎄 聖誕主題預覽");
        return !p;
      });
    };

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
      if (e.key.length !== 1) return;
      keyBuffer.current = (keyBuffer.current + e.key).slice(-SECRET.length);
      if (keyBuffer.current === SECRET) {
        keyBuffer.current = "";
        toggle();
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
        toggle();
      }
    };

    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [showToast]);

  const active = isHoliday || preview;

  useEffect(() => {
    const root = document.documentElement;
    if (active) root.dataset.season = "xmas";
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
      {active && (
        <div className="season-snow" aria-hidden="true">
          {flakes.map((f, i) => (
            <span
              key={i}
              className="season-flake"
              style={
                {
                  left: f.left,
                  width: f.size,
                  height: f.size,
                  opacity: f.opacity,
                  animationDuration: `${f.duration}s`,
                  animationDelay: `${f.delay}s`,
                  WebkitAnimationName: `season-fall-${f.anim}`,
                  animationName: `season-fall-${f.anim}`,
                }
              }
            />
          ))}
        </div>
      )}
      <Toast toast={toast} onDone={clearToast} />
    </>
  );
}
