"use client";

import { useEffect } from "react";
import { notifySleepDataChanged } from "@/lib/sleep-client";

export function CloudRefreshManager() {
  useEffect(() => {
    let lastRefresh = Date.now();

    function triggerRefresh() {
      // 離線時不嘗試；恢復連線的 online 事件會補上
      if (navigator.onLine === false) return;
      const now = Date.now();
      if (now - lastRefresh < 30_000) return;
      lastRefresh = now;
      notifySleepDataChanged();
    }

    // 恢復連線：先前的讀取可能失敗，不受 30 秒間隔限制
    function onOnline() {
      lastRefresh = Date.now();
      notifySleepDataChanged();
    }

    function onVisibility() {
      if (document.visibilityState === "visible") {
        triggerRefresh();
      }
    }

    window.addEventListener("focus", triggerRefresh);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", triggerRefresh);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return null;
}
