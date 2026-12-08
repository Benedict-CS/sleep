"use client";

import { useEffect } from "react";
import { notifySleepDataChanged } from "@/lib/sleep-client";

export function CloudRefreshManager() {
  useEffect(() => {
    let lastRefresh = Date.now();

    function triggerRefresh() {
      const now = Date.now();
      if (now - lastRefresh < 30_000) return;
      lastRefresh = now;
      notifySleepDataChanged();
    }

    function onVisibility() {
      if (document.visibilityState === "visible") {
        triggerRefresh();
      }
    }

    window.addEventListener("focus", triggerRefresh);
    window.addEventListener("online", triggerRefresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", triggerRefresh);
      window.removeEventListener("online", triggerRefresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return null;
}
