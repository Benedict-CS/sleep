import { timeToMinutes } from "./sleep-parser";
import type { SleepLog, SleepStatsSummary } from "./types";

/**
 * Convert bedtime HH:MM into offset minutes relative to midnight (00:00).
 * Times >= 18:00 are treated as previous-evening negative offsets (e.g., 23:30 => -30).
 * Times < 18:00 are positive offsets (e.g., 01:30 => +90).
 */
export function bedtimeToOffsetMinutes(hhmm: string): number {
  const m = timeToMinutes(hhmm);
  return m >= 18 * 60 ? m - 1440 : m;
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
 * Round a Date's HH:MM to nearest 5 minutes (matching user's 5-min recording habit).
 */
export function roundToFiveMinutes(date: Date): string {
  const total = date.getHours() * 60 + date.getMinutes();
  const rounded = Math.round(total / 5) * 5;
  return offsetMinutesToTime(rounded);
}

export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeSleepStats(
  logs: SleepLog[],
  goalMinutes = 420
): SleepStatsSummary {
  const valid = logs.filter(
    (l) =>
      !l.deleted_at &&
      !l.is_nap &&
      l.status === "normal" &&
      typeof l.duration_min === "number" &&
      !!l.sleep_at &&
      !!l.wake_at
  );

  if (valid.length === 0) {
    return {
      count: 0,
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
    .filter((r) => r.stats.count > 0);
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
    .filter((r) => r.stats.count > 0);
}
