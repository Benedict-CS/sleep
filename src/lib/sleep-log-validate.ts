import type { SleepLog, SleepStatus } from "./types";

const MAX_ID_LENGTH = 200;
const MAX_TEXT_LENGTH = 2000;
const MAX_DURATION_MIN = 48 * 60;
const STATUSES: SleepStatus[] = ["normal", "special", "estimated", "in_progress"];

export function isValidDateYMD(ymd: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return false;
  const y = parseInt(m[1], 10);
  const mon = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  if (mon < 1 || mon > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mon - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mon - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTimeHHMM(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** 補齊「7:05」這類少一位數的時間；無效時回傳 null */
export function normalizeTimeHHMM(value: unknown): string | null {
  const padded =
    typeof value === "string" && /^\d:/.test(value) ? `0${value}` : value;
  return isValidTimeHHMM(padded) ? padded : null;
}

export type SleepLogInputResult =
  | { ok: true; log: SleepLog }
  | { ok: false; error: string };

/**
 * 檢查 API 收到的睡眠紀錄，只留下已知欄位，
 * 並由起床日重新推導 month_key / year。
 */
export function normalizeSleepLogInput(
  input: unknown,
  nowIso = new Date().toISOString()
): SleepLogInputResult {
  const fail = (error: string): SleepLogInputResult => ({ ok: false, error });
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail("無效的睡眠紀錄資料");
  }
  const raw = input as Record<string, unknown>;

  if (typeof raw.id !== "string" || !raw.id.trim() || raw.id.length > MAX_ID_LENGTH) {
    return fail("紀錄缺少有效的 id");
  }
  if (typeof raw.wake_date !== "string" || !isValidDateYMD(raw.wake_date)) {
    return fail("日期無效，格式需為 YYYY-MM-DD");
  }

  const status = (raw.status ?? "normal") as SleepStatus;
  if (STATUSES.indexOf(status) === -1) return fail("紀錄類型無效");

  const times: Record<string, string | null> = { sleep_at: null, wake_at: null };
  for (const key of ["sleep_at", "wake_at"]) {
    if (raw[key] == null) continue;
    const time = normalizeTimeHHMM(raw[key]);
    if (!time) return fail("時間無效，格式需為 HH:MM");
    times[key] = time;
  }
  for (const key of ["duration_min", "reported_duration_min"]) {
    const value = raw[key];
    if (value == null) continue;
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 0 ||
      (key === "duration_min" && value > MAX_DURATION_MIN)
    ) {
      return fail("睡眠時長無效");
    }
  }
  for (const key of ["note", "raw_text"]) {
    const value = raw[key];
    if (value == null) continue;
    if (typeof value !== "string") return fail("備註格式無效");
    if (value.length > MAX_TEXT_LENGTH) {
      return fail(`備註過長（上限 ${MAX_TEXT_LENGTH} 字）`);
    }
  }

  const createdAt =
    typeof raw.created_at === "string" && Number.isFinite(Date.parse(raw.created_at))
      ? raw.created_at
      : nowIso;

  const log: SleepLog = {
    id: raw.id,
    wake_date: raw.wake_date,
    month_key: raw.wake_date.slice(0, 7),
    year: parseInt(raw.wake_date.slice(0, 4), 10),
    sleep_at: times.sleep_at,
    wake_at: times.wake_at,
    duration_min: (raw.duration_min as number | null | undefined) ?? null,
    status,
    is_nap: raw.is_nap === true,
    note: (raw.note as string | null | undefined) ?? null,
    created_at: createdAt,
    updated_at: nowIso,
    deleted_at: null,
  };
  // 沒帶到的稽核欄位不寫入，避免編輯時把雲端原值清成 null
  if (raw.reported_duration_min !== undefined) {
    log.reported_duration_min = raw.reported_duration_min as number | null;
  }
  if (raw.raw_text !== undefined) log.raw_text = raw.raw_text as string | null;
  return { ok: true, log };
}
