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
    let checkedAt = 0;

    // 儲存空間被封鎖時改用記憶體計時，仍維持每小時最多一次
    const lastCheckedAt = () => {
      try {
        return Math.max(checkedAt, Number(localStorage.getItem(CHECK_KEY)) || 0);
      } catch {
        return checkedAt;
      }
    };
    const markChecked = () => {
      checkedAt = Date.now();
      try {
        localStorage.setItem(CHECK_KEY, String(checkedAt));
      } catch {}
    };

    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      if (navigator.onLine === false) return;
      // 裝置時間曾調快時，未來的時間戳不算數
      const elapsed = Date.now() - lastCheckedAt();
      if (elapsed >= 0 && elapsed < CHECK_INTERVAL_MS) return;
      busy = true;
      try {
        const res = await fetch("/version.json", { cache: "no-store" });
        // 有收到回應才算檢查過；離線失敗不會白白等一小時
        markChecked();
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
    <div
      role="status"
      className="fixed left-1/2 -translate-x-1/2 z-[45] bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] w-[calc(100vw-2rem)] max-w-sm flex items-center gap-2 rounded-xl bg-indigo-500 text-white shadow-lg pl-4 pr-1.5 py-1.5"
    >
      <span className="flex-1 text-sm font-semibold">有新版本</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="min-h-[44px] px-3 rounded-lg bg-white/20 hover:bg-white/30 text-sm font-semibold cursor-pointer active:scale-95"
      >
        點一下更新
      </button>
      <button
        type="button"
        onClick={() => setHasUpdate(false)}
        aria-label="稍後再說"
        className="min-w-[44px] min-h-[44px] rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
      >
        ✕
      </button>
    </div>
  );
}
