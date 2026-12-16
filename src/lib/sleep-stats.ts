import { calcDurationMinutes, timeToMinutes } from "./sleep-parser";
import type { SleepLog, SleepStatsSummary } from "./types";

/**
 * Convert bedtime HH:MM into offset minutes relative to midnight (00:00).
 * Times >= 15:00 are treated as previous-evening negative offsets (e.g., 23:30 => -30).
 * Times < 15:00 are positive offsets (e.g., 01:30 => +90).
 */
export function bedtimeToOffsetMinutes(hhmm: string): number {
  const m = timeToMinutes(hhmm);
  return m >= 15 * 60 ? m - 1440 : m;
}

/**
 * Convert midnight-centered offset minutes back to 24h "HH:MM" string.
 */
export function offsetMinutesToTime(offset: number): string {
  const normalized = ((Math.round(offset) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function minutesToTime(mins: number): string {
  return offsetMinutesToTime(mins);
}

/**
 * Round minutes to nearest 5 minutes.
 */
export function roundMinutesToFive(mins: number): number {
  return Math.round(mins / 5) * 5;
}

/**
 * Round a Date's HH:MM to nearest 5 minutes (matching user's 5-min recording habit).
 */
export function roundToFiveMinutes(date: Date): string {
  const total = date.getHours() * 60 + date.getMinutes();
  return offsetMinutesToTime(roundMinutesToFive(total));
}

export function roundCurrentTimeForUser(date: Date, user?: string | null): string {
  if (user?.toLowerCase() === "amigo") {
    return `${String(date.getHours()).padStart(2, "0")}:${String(
      date.getMinutes()
    ).padStart(2, "0")}`;
  }
  return roundToFiveMinutes(date);
}

/**
 * 與 roundCurrentTimeForUser 相同的取整規則，但同時回傳日期：
 * 例如 23:58 取整為 00:00 時，日期會一併進到隔天。
 */
export function roundCurrentDateTimeForUser(
  date: Date,
  user?: string | null
): { date: string; time: string } {
  if (user?.toLowerCase() === "amigo") {
    return {
      date: getLocalDateString(date),
      time: roundCurrentTimeForUser(date, user),
    };
  }
  const total = date.getHours() * 60 + date.getMinutes();
  const rounded = roundMinutesToFive(total);
  const base = getLocalDateString(date);
  return {
    date: rounded >= 1440 ? addDaysYMD(base, 1) : base,
    time: offsetMinutesToTime(rounded),
  };
}

export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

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

export function addDaysYMD(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate()
  ).padStart(2, "0")}`;
}

export function getWakeDateForSleep(
  sleepDate: string,
  sleepAt: string,
  wakeAt: string
): string {
  return timeToMinutes(sleepAt) > timeToMinutes(wakeAt)
    ? addDaysYMD(sleepDate, 1)
    : sleepDate;
}

/**
 * 由「起床日」反推預設的入睡日期：跨午夜（入睡時間晚於起床時間）時入睡日為前一天。
 */
export function getDefaultSleepDateForWakeDate(
  wakeDate: string,
  sleepAt: string,
  wakeAt: string
): string {
  return timeToMinutes(sleepAt) > timeToMinutes(wakeAt)
    ? addDaysYMD(wakeDate, -1)
    : wakeDate;
}

/** 進行中紀錄超過此分鐘數按「起床了」時，改開編輯視窗而不自動儲存。 */
export const LONG_IN_PROGRESS_MINUTES = 20 * 60;

function parseLocalDateTime(ymd: string, hhmm: string): number | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  const tm = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!dm || !tm) return null;
  const t = new Date(
    parseInt(dm[1], 10),
    parseInt(dm[2], 10) - 1,
    parseInt(dm[3], 10),
    parseInt(tm[1], 10),
    parseInt(tm[2], 10)
  ).getTime();
  return Number.isFinite(t) ? t : null;
}

/**
 * 進行中紀錄實際經過的分鐘數：取 created_at（按下「準備睡覺」的實際時間）
 * 與「入睡日期 + 入睡時間」兩者中較早者計算，避免只比 HH:MM 而忽略跨日。
 */
export function getInProgressElapsedMinutes(
  log: Pick<SleepLog, "wake_date" | "sleep_at" | "created_at">,
  now: Date = new Date()
): number {
  const starts: number[] = [];
  const created = log.created_at ? Date.parse(log.created_at) : NaN;
  if (Number.isFinite(created)) starts.push(created);
  if (log.sleep_at) {
    const t = parseLocalDateTime(log.wake_date, log.sleep_at);
    if (t !== null) starts.push(t);
  }
  if (starts.length === 0) return 0;
  return Math.max(0, Math.floor((now.getTime() - Math.min(...starts)) / 60_000));
}

export function getSleepDateForLog(
  log: Pick<SleepLog, "wake_date" | "sleep_at" | "wake_at" | "status">
): string {
  if (
    log.status === "in_progress" ||
    !log.sleep_at ||
    !log.wake_at ||
    timeToMinutes(log.sleep_at) <= timeToMinutes(log.wake_at)
  ) {
    return log.wake_date;
  }
  return addDaysYMD(log.wake_date, -1);
}

export function formatSleepDateTimeRange(
  log: Pick<SleepLog, "wake_date" | "sleep_at" | "wake_at">
): string {
  if (!log.sleep_at || !log.wake_at) return "";
  const label = (date: string) => date.slice(5).replace("-", "/");
  const sleepDate =
    timeToMinutes(log.sleep_at) > timeToMinutes(log.wake_at)
      ? addDaysYMD(log.wake_date, -1)
      : log.wake_date;
  return `${label(sleepDate)} ${log.sleep_at} → ${label(log.wake_date)} ${
    log.wake_at
  }`;
}

/**
 * Build an estimated SleepLog for a missing wakeDate using surrounding +/- 7 days
 * measured averages (falling back to same month / same year / overall if needed).
 */
export function buildEstimatedLogForDate(
  targetDate: string,
  allLogs: SleepLog[]
): SleepLog | null {
  const normals = allLogs.filter(
    (l) =>
      !l.deleted_at &&
      !l.is_nap &&
      l.status === "normal" &&
      !!l.sleep_at &&
      !!l.wake_at
  );
  if (normals.length === 0) return null;

  const targetMs = new Date(`${targetDate}T00:00:00Z`).getTime();
  let sample = normals.filter((l) => {
    const dMs = new Date(`${l.wake_date}T00:00:00Z`).getTime();
    const diffDays = Math.abs(dMs - targetMs) / 86_400_000;
    return diffDays > 0 && diffDays <= 7;
  });
  let scopeLabel = "±7日";

  if (sample.length < 3) {
    const monthKey = targetDate.slice(0, 7);
    const sameMonth = normals.filter((l) => l.month_key === monthKey);
    if (sameMonth.length > sample.length) {
      sample = sameMonth;
      scopeLabel = "當月";
    } else if (sample.length === 0) {
      const year = parseInt(targetDate.slice(0, 4), 10);
      const sameYear = normals.filter((l) => l.year === year);
      if (sameYear.length > 0) {
        sample = sameYear;
        scopeLabel = "當年";
      } else {
        sample = normals;
        scopeLabel = "歷史";
      }
    }
  }

  const avgSleepOff = roundMinutesToFive(
    sample.reduce((sum, l) => sum + bedtimeToOffsetMinutes(l.sleep_at!), 0) /
      sample.length
  );
  const avgWake = roundMinutesToFive(
    sample.reduce((sum, l) => sum + timeToMinutes(l.wake_at!), 0) /
      sample.length
  );

  const sleepAt = offsetMinutesToTime(avgSleepOff);
  const wakeAt = offsetMinutesToTime(avgWake);
  const durationMin = calcDurationMinutes(sleepAt, wakeAt);
  const nowIso = new Date().toISOString();

  return {
    id: `sleep_${targetDate}`,
    wake_date: targetDate,
    month_key: targetDate.slice(0, 7),
    year: parseInt(targetDate.slice(0, 4), 10),
    sleep_at: sleepAt,
    wake_at: wakeAt,
    duration_min: durationMin,
    status: "estimated",
    is_nap: false,
    note: `平均補記 (${scopeLabel})`,
    created_at: nowIso,
    updated_at: nowIso,
    deleted_at: null,
  };
}

export function computeSleepStats(
  logs: SleepLog[],
  goalMinutes = 420
): SleepStatsSummary {
  const nonNap = logs.filter(
    (l) => !l.deleted_at && !l.is_nap && l.status !== "in_progress"
  );

  const valid = nonNap.filter(
    (l) =>
      l.status === "normal" &&
      typeof l.duration_min === "number" &&
      !!l.sleep_at &&
      !!l.wake_at
  );

  const specialCount = nonNap.filter((l) => l.status === "special").length;
  const estimatedCount = nonNap.filter((l) => l.status === "estimated").length;
  const totalDays = new Set(nonNap.map((l) => l.wake_date)).size;

  if (valid.length === 0) {
    return {
      count: 0,
      totalDays,
      specialCount,
      estimatedCount,
      avgDurationMin: 0,
      avgSleepOffsetMin: 0,
      avgWakeMin: 0,
      goalMetCount: 0,
      goalMetPct: 0,
      shortest: null,
      longest: null,
    };
  }

  let totalDur = 0;
  let totalSleepOffset = 0;
  let totalWakeMin = 0;
  let goalMetCount = 0;
  let shortest: SleepLog = valid[0];
  let longest: SleepLog = valid[0];

  for (const log of valid) {
    const dur = log.duration_min ?? 0;
    totalDur += dur;
    totalSleepOffset += bedtimeToOffsetMinutes(log.sleep_at!);
    totalWakeMin += timeToMinutes(log.wake_at!);
    if (dur >= goalMinutes) goalMetCount++;
    if (dur < (shortest.duration_min ?? Infinity)) shortest = log;
    if (dur > (longest.duration_min ?? -Infinity)) longest = log;
  }

  return {
    count: valid.length,
    totalDays,
    specialCount,
    estimatedCount,
    avgDurationMin: Math.round(totalDur / valid.length),
    avgSleepOffsetMin: Math.round(totalSleepOffset / valid.length),
    avgWakeMin: Math.round(totalWakeMin / valid.length),
    goalMetCount,
    goalMetPct: Math.round((goalMetCount / valid.length) * 100),
    shortest,
    longest,
  };
}

export interface PeriodStatsRow {
  key: string;
  label: string;
  stats: SleepStatsSummary;
}

export function groupStatsByMonth(logs: SleepLog[], year?: number): PeriodStatsRow[] {
  const filtered = year ? logs.filter((l) => l.year === year) : logs;
  const map = new Map<string, SleepLog[]>();
  for (const l of filtered) {
    if (l.deleted_at) continue;
    const arr = map.get(l.month_key) || [];
    arr.push(l);
    map.set(l.month_key, arr);
  }
  return Array.from(map.keys())
    .sort((a, b) => a.localeCompare(b))
    .map((key) => ({
      key,
      label: `${parseInt(key.slice(5, 7), 10)}月`,
      stats: computeSleepStats(map.get(key) || []),
    }))
    .filter((r) => r.stats.totalDays > 0);
}

export function groupStatsByYear(logs: SleepLog[]): PeriodStatsRow[] {
  const map = new Map<number, SleepLog[]>();
  for (const l of logs) {
    if (l.deleted_at) continue;
    const arr = map.get(l.year) || [];
    arr.push(l);
    map.set(l.year, arr);
  }
  return Array.from(map.keys())
    .sort((a, b) => a - b)
    .map((y) => ({
      key: String(y),
      label: `${y} 年`,
      stats: computeSleepStats(map.get(y) || []),
    }))
    .filter((r) => r.stats.totalDays > 0);
}
