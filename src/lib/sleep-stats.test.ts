import assert from "node:assert/strict";
import {
  bedtimeToOffsetMinutes,
  buildEstimatedLogForDate,
  computeSleepStats,
  groupStatsByYear,
  offsetMinutesToTime,
} from "./sleep-stats";
import { getSeedSleepLogs } from "./sleep-seed";
import type { SleepLog } from "./types";

// 1. Midnight-centered bedtime offset averaging
assert.equal(bedtimeToOffsetMinutes("23:30"), -30);
assert.equal(bedtimeToOffsetMinutes("01:30"), 90);
assert.equal(offsetMinutesToTime((-30 + 90) / 2), "00:30");

// 2. Stats aggregation (excludes special & naps from nightly average)
const logs: SleepLog[] = [
  {
    id: "1",
    wake_date: "2026-01-01",
    month_key: "2026-01",
    year: 2026,
    sleep_at: "23:30",
    wake_at: "07:30",
    duration_min: 480,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "2",
    wake_date: "2026-01-02",
    month_key: "2026-01",
    year: 2026,
    sleep_at: "01:30",
    wake_at: "07:30",
    duration_min: 360,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "3",
    wake_date: "2026-01-02",
    month_key: "2026-01",
    year: 2026,
    sleep_at: "14:00",
    wake_at: "14:30",
    duration_min: 30,
    status: "normal",
    is_nap: true,
    note: "午睡",
    created_at: "",
    updated_at: "",
  },
  {
    id: "4",
    wake_date: "2026-04-04",
    month_key: "2026-04",
    year: 2026,
    sleep_at: null,
    wake_at: null,
    duration_min: null,
    status: "special",
    is_nap: false,
    note: "飛機上",
    created_at: "",
    updated_at: "",
  },
];

const stats = computeSleepStats(logs);
assert.equal(stats.count, 2);
assert.equal(stats.specialCount, 1);
assert.equal(stats.estimatedCount, 0);
assert.equal(stats.totalDays, 3);
assert.equal(stats.avgDurationMin, 420);
assert.equal(offsetMinutesToTime(stats.avgSleepOffsetMin), "00:30");
assert.equal(offsetMinutesToTime(stats.avgWakeMin), "07:30");
assert.equal(stats.goalMetCount, 1);
assert.equal(stats.goalMetPct, 50);

// 3. Seeded 2024-2026 logs match exact calendar day counts (366 / 365 / 336)
const seeded = getSeedSleepLogs();
const byYear = groupStatsByYear(seeded);
const y2024 = byYear.find((r) => r.key === "2024")!;
const y2025 = byYear.find((r) => r.key === "2025")!;
const y2026 = byYear.find((r) => r.key === "2026")!;

assert.equal(y2024.stats.totalDays, 366);
assert.equal(y2025.stats.totalDays, 365);
assert.equal(y2025.stats.estimatedCount, 2);
assert.equal(y2025.stats.specialCount, 4);
assert.equal(y2026.stats.totalDays, 336);
assert.equal(y2026.stats.estimatedCount, 4);
assert.equal(y2026.stats.specialCount, 1);

const estTest = buildEstimatedLogForDate("2026-06-04", seeded);
assert.equal(estTest?.status, "estimated");

console.log("sleep-stats.test.ts: ALL PASSED");
