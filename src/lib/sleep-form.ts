import { parseSleepText, timeToMinutes } from "./sleep-parser";
import {
  addDaysYMD,
  getDefaultSleepDateForWakeDate,
  getSleepDateForLog,
} from "./sleep-stats";
import type { SleepLog } from "./types";

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map((n) => parseInt(n, 10));
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map((n) => parseInt(n, 10));
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

/** 兩個日期相差幾天（b - a） */
export function daysBetweenYMD(a: string, b: string): number {
  return Math.round(dayNumber(b) - dayNumber(a));
}

/**
 * 新增紀錄時的入睡日預設值（跨午夜的睡眠，如 23:30 → 07:30）：
 * - 起床日是今天，而且今天已經有夜眠紀錄 → 這筆是今晚睡、明早起床：入睡日 = 今天
 * - 其他情況（早上補記昨晚，或在月曆補記過去某天）→ 起床日維持使用者選的那天
 */
export function getNewLogSleepDate(
  wakeDate: string,
  sleepAt: string,
  wakeAt: string,
  logs: SleepLog[],
  today: string
): string {
  const crosses = timeToMinutes(sleepAt) > timeToMinutes(wakeAt);
  const alreadyWokeThatDay = logs.some(
    (l) =>
      !l.deleted_at &&
      !l.is_nap &&
      l.status !== "in_progress" &&
      l.wake_date === wakeDate
  );
  if (crosses && wakeDate === today && alreadyWokeThatDay) return wakeDate;
  return getDefaultSleepDateForWakeDate(wakeDate, sleepAt, wakeAt);
}

/**
 * 找出「這次操作先前已寫進雲端」的那一筆：回覆遺失或後續刪除失敗時，畫面會顯示失敗，
 * 但同步後它已在清單裡；重試要沿用它，不能當成同一天的另一段睡眠再存一筆。
 * 以建立時間（毫秒）辨識，所以只能用在建立時間不會重複的紀錄，不能用在批次匯入的紀錄。
 */
export function findOwnSavedLog(
  logs: SleepLog[],
  createdAt: string,
  exceptId?: string
): SleepLog | undefined {
  const time = Date.parse(createdAt);
  return logs.find(
    (l) =>
      !l.deleted_at &&
      l.status !== "in_progress" &&
      l.id !== exceptId &&
      Date.parse(l.created_at) === time
  );
}

/** 取整可能讓入睡時間比現在晚幾分鐘，容許這個誤差 */
const FUTURE_TOLERANCE_MIN = 5;

/**
 * 修改「進行中」紀錄的入睡時間時，推算新的入睡日期：
 * 取最接近原本入睡時刻、且不在未來的那一天。
 * 例：00:10 按下準備睡覺，改成 23:50 → 是前一天的 23:50，不是今天晚上。
 */
export function getInProgressSleepDate(
  originalDate: string,
  originalSleepAt: string | null,
  sleepAt: string,
  now: Date
): string {
  if (!originalSleepAt) return originalDate;
  const original = timeToMinutes(originalSleepAt);
  const next = timeToMinutes(sleepAt);
  const [y, m, d] = originalDate.split("-").map((n) => parseInt(n, 10));
  const latest = now.getTime() + FUTURE_TOLERANCE_MIN * 60_000;
  let best: { date: string; distance: number } | null = null;
  for (const delta of [0, -1, 1]) {
    const at = new Date(
      y,
      m - 1,
      d + delta,
      Math.floor(next / 60),
      next % 60
    ).getTime();
    if (at > latest) continue;
    const distance = Math.abs(delta * 1440 + next - original);
    if (!best || distance < best.distance) {
      best = { date: addDaysYMD(originalDate, delta), distance };
    }
  }
  return best?.date ?? originalDate;
}

/**
 * 解析「貼上一行文字」。沒寫年份時以 baseDate 的年份為準；
 * 若因此落在未來（例如 1 月初補貼 12/30），改用前一年。
 */
export function parseQuickSleepLine(
  text: string,
  baseDate: string,
  today: string
): SleepLog | null {
  const year = parseInt(baseDate.slice(0, 4), 10) || parseInt(today, 10);
  const first = parseSleepText(text, year).logs[0];
  if (!first) return null;
  const hasYear = /^\s*20\d{2}[/-]/.test(text);
  if (!hasYear && getSleepDateForLog(first) > today) {
    const previous = parseSleepText(text, year - 1).logs[0];
    // 只差幾天的未來日期視為使用者刻意輸入，不改年份
    if (previous && daysBetweenYMD(today, first.wake_date) > 31) return previous;
  }
  return first;
}
