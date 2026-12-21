"use client";

import { useEffect, useState } from "react";

/**
 * 新版本提示：App 從背景切回來時，最多每 1 小時檢查一次 /version.json（CDN 靜態檔，
 * 不經伺服器函式、不碰資料庫）。版本和目前載入的不同，就顯示「有新版本」提示。
 */
const CHECK_KEY = "sleep_update_checked_at";
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const CURRENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "";

export function UpdateChecker() {
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    if (!CURRENT_VERSION) return;
    let busy = false;

    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      const last = Number(localStorage.getItem(CHECK_KEY) || 0);
      if (Date.now() - last < CHECK_INTERVAL_MS) return;
      busy = true;
      try {
        localStorage.setItem(CHECK_KEY, String(Date.now()));
        const res = await fetch("/version.json", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.version && data.version !== CURRENT_VERSION) {
          setHasUpdate(true);
        }
      } catch {
        // 離線或讀取失敗：下次切回來再說
      } finally {
        busy = false;
      }
    };

    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  if (!hasUpdate) return null;
  return (
    <div className="fixed left-1/2 -translate-x-1/2 z-[45] top-[calc(env(safe-area-inset-top,0px)+4rem)] w-[calc(100vw-2rem)] max-w-sm flex items-center gap-2 rounded-xl bg-indigo-500 text-white shadow-lg pl-4 pr-1.5 py-1.5">
      <span className="flex-1 text-sm font-semibold">有新版本</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="min-h-[40px] px-3 rounded-lg bg-white/20 hover:bg-white/30 text-sm font-semibold cursor-pointer active:scale-95"
      >
        點一下更新
      </button>
      <button
        type="button"
        onClick={() => setHasUpdate(false)}
        aria-label="稍後再說"
        className="min-w-[40px] min-h-[40px] rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
      >
        ✕
      </button>
    </div>
  );
}
