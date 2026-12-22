import { calcDurationMinutes, timeToMinutes } from "./sleep-parser";
import { isValidDateYMD } from "./sleep-stats";
import type { SleepLog, SleepStatus } from "./types";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const STATUSES: SleepStatus[] = ["normal", "special", "estimated"];

function toLog(value: unknown, nowIso: string): SleepLog | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const status = v.status as SleepStatus;
  if (typeof v.id !== "string" || !v.id || v.id.length > 200) return null;
  if (typeof v.wake_date !== "string" || !isValidDateYMD(v.wake_date)) return null;
  if (!STATUSES.includes(status) || v.deleted_at) return null;

  const isSpecial = status === "special";
  const sleepAt = typeof v.sleep_at === "string" ? v.sleep_at : "";
  const wakeAt = typeof v.wake_at === "string" ? v.wake_at : "";
  if (!isSpecial && (!TIME.test(sleepAt) || !TIME.test(wakeAt))) return null;

  const createdAt =
    typeof v.created_at === "string" && Number.isFinite(Date.parse(v.created_at))
      ? v.created_at
      : nowIso;
  return {
    id: v.id,
    wake_date: v.wake_date,
    month_key: v.wake_date.slice(0, 7),
    year: parseInt(v.wake_date.slice(0, 4), 10),
    sleep_at: isSpecial ? null : sleepAt,
    wake_at: isSpecial ? null : wakeAt,
    duration_min: isSpecial ? null : calcDurationMinutes(sleepAt, wakeAt),
    status,
    is_nap: !isSpecial && v.is_nap === true,
    note: typeof v.note === "string" && v.note.trim() ? v.note : null,
    created_at: createdAt,
    updated_at: nowIso,
    deleted_at: null,
  };
}

/** 讀回「下載 JSON 備份」產生的檔案；只取認得的欄位，不完整的項目計入 invalid。 */
export function parseSleepBackup(text: string): {
  logs: SleepLog[];
  invalid: number;
} {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("檔案內容不是有效的 JSON 備份");
  }
  if (!Array.isArray(data)) throw new Error("檔案內容不是 Sleep 的備份格式");
  const nowIso = new Date().toISOString();
  const logs: SleepLog[] = [];
  let invalid = 0;
  for (const item of data) {
    const log = toLog(item, nowIso);
    if (log) logs.push(log);
    else invalid++;
  }
  return { logs, invalid };
}

/** 時間格式打錯（如 25:10）的行會被解析成「特殊日」，匯入前要提醒使用者 */
export function looksLikeMistypedTime(note: string | null | undefined): boolean {
  return /\d{1,2}\s*[:：]\s*\d{1,2}/.test(note || "");
}

/** 匯入預覽用：最早與最晚的起床日 */
export function getLogDateRange(logs: SleepLog[]): [string, string] | null {
  if (logs.length === 0) return null;
  let min = logs[0].wake_date;
  let max = min;
  for (const l of logs) {
    if (l.wake_date < min) min = l.wake_date;
    if (l.wake_date > max) max = l.wake_date;
  }
  return [min, max];
}

/** 新到舊排序（同一天依入睡時間） */
export function sortNewestFirst(logs: SleepLog[]): SleepLog[] {
  return logs
    .slice()
    .sort(
      (a, b) =>
        b.wake_date.localeCompare(a.wake_date) ||
        timeToMinutes(a.sleep_at || "0:0") - timeToMinutes(b.sleep_at || "0:0")
    );
}
