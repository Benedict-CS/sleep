"use client";

import { useEffect, useState } from "react";
import { getLocalDateString } from "./sleep-stats";

/** 今天的日期；從背景回來或畫面開著跨過午夜時更新（事件加一個到午夜的計時，不輪詢）。 */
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
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      1
    );
    // 換日後 today 改變，這個 effect 會重新設定下一次午夜
    const timer = window.setTimeout(
      () => setToday(getLocalDateString()),
      midnight.getTime() - now.getTime()
    );
    return () => window.clearTimeout(timer);
  }, [today]);
  return today;
}
