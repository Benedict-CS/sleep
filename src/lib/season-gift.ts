import { formatDurationChinese } from "./sleep-parser";
import type { SleepLog } from "./types";

/** 聖誕禮物盒的內容：只用這台裝置已經載入的紀錄，不另外讀取。沒有紀錄時給一份通用的。 */
export function buildGiftLines(logs: SleepLog[], today: string): string[] {
  const month = today.slice(0, 7);
  // 平均補記是推估值，不算進實際睡眠
  const slept = logs.filter(
    (l) =>
      !l.deleted_at &&
      l.status === "normal" &&
      l.wake_date.slice(0, 7) === month &&
      l.wake_date <= today &&
      typeof l.duration_min === "number" &&
      l.duration_min > 0
  );
  const nights = slept.filter((l) => !l.is_nap);
  if (nights.length === 0) {
    return ["這份禮物是一張早睡券。", "今晚就可以用，不用等到明年。"];
  }
  const total = slept.reduce((sum, l) => sum + (l.duration_min ?? 0), 0);
  const longest = nights.reduce((a, b) =>
    (b.duration_min ?? 0) > (a.duration_min ?? 0) ? b : a
  );
  const [, m, d] = longest.wake_date.split("-").map(Number);
  const lines = [`這個月到今天，你一共睡了 ${Math.round(total / 60)} 小時。`];
  if (nights.length >= 2) {
    lines.push(
      `睡最久的一晚是 ${m}/${d} 起床的那次，睡了 ${formatDurationChinese(longest.duration_min ?? 0)}。`
    );
  }
  lines.push("每一個小時都是送給自己的禮物。");
  return lines;
}

/** 每年一份：拆過就收起來 */
export const giftStorageKey = (today: string) => `sleep_xmas_gift_${today.slice(0, 4)}`;
