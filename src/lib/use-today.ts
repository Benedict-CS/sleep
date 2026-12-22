"use client";

import { useEffect, useState } from "react";
import { getLocalDateString } from "./sleep-stats";

/** 今天的日期；PWA 從背景回來時若已跨日會自動更新（只聽事件，不輪詢）。 */
export function useToday(): string {
  const [today, setToday] = useState(() => getLocalDateString());
  useEffect(() => {
    const update = () => setToday(getLocalDateString());
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return today;
}
