import assert from "node:assert/strict";
import {
  addDaysYMD,
  bedtimeToOffsetMinutes,
  buildEstimatedLogForDate,
  computeSleepStats,
  groupStatsByYear,
  inferWakeDateForOvernightEdit,
  isValidDateYMD,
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

// 4. buildEstimatedLogForDate must NOT downgrade from 2 +/-7d samples to a smaller sameMonth pool
const sparseMonthLogs: SleepLog[] = [
  {
    id: "s1",
    wake_date: "2026-02-27",
    month_key: "2026-02",
    year: 2026,
    sleep_at: "01:00",
    wake_at: "08:00",
    duration_min: 420,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "s2",
    wake_date: "2026-02-28",
    month_key: "2026-02",
    year: 2026,
    sleep_at: "01:00",
    wake_at: "08:00",
    duration_min: 420,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "s3",
    wake_date: "2026-03-20",
    month_key: "2026-03",
    year: 2026,
    sleep_at: "04:00",
    wake_at: "10:00",
    duration_min: 360,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
];
const noDowngradeEst = buildEstimatedLogForDate("2026-03-01", sparseMonthLogs);
assert.ok(noDowngradeEst);
assert.equal(noDowngradeEst.sleep_at, "01:00");
assert.equal(noDowngradeEst.wake_at, "08:00");
assert.ok(noDowngradeEst.note?.includes("±7日"));

// 5. Multiple non-nap normal logs on the same date: totalDays vs count clarity
const multiSameDayLogs: SleepLog[] = [
  {
    id: "m1",
    wake_date: "2026-08-01",
    month_key: "2026-08",
    year: 2026,
    sleep_at: "01:00",
    wake_at: "04:00",
    duration_min: 180,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "m2",
    wake_date: "2026-08-01",
    month_key: "2026-08",
    year: 2026,
    sleep_at: "05:00",
    wake_at: "10:00",
    duration_min: 300,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "m3",
    wake_date: "2026-08-02",
    month_key: "2026-08",
    year: 2026,
    sleep_at: "01:00",
    wake_at: "08:00",
    duration_min: 420,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
];
const multiStats = computeSleepStats(multiSameDayLogs);
assert.equal(multiStats.totalDays, 2);
assert.equal(multiStats.count, 3);
assert.equal(multiStats.avgDurationMin, 300);
assert.equal(multiStats.goalMetCount, 1);
assert.equal(multiStats.goalMetPct, 33);

// 6. Date validation, day arithmetic, and overnight wake_date attribution
assert.equal(isValidDateYMD("2024-02-29"), true);
assert.equal(isValidDateYMD("2025-02-29"), false);
assert.equal(isValidDateYMD("2026-04-31"), false);
assert.equal(isValidDateYMD("2026-12-07"), true);
assert.equal(isValidDateYMD("invalid"), false);

assert.equal(addDaysYMD("2026-12-31", 1), "2027-01-01");
assert.equal(addDaysYMD("2024-02-28", 1), "2024-02-29");

// Before-midnight sleep (23:30 on Dec 6) finished next morning (Dec 7) -> Dec 7
assert.equal(
  inferWakeDateForOvernightEdit("2026-12-06", "23:30", "2026-12-07"),
  "2026-12-07"
);
// Year-end before-midnight sleep (23:30 on Dec 31) finished Jan 1 -> Jan 1
assert.equal(
  inferWakeDateForOvernightEdit("2026-12-31", "23:30", "2027-01-01"),
  "2027-01-01"
);
// After-midnight sleep (01:00 on Dec 7) finished same morning (Dec 7) -> Dec 7
assert.equal(
  inferWakeDateForOvernightEdit("2026-12-07", "01:00", "2026-12-07"),
  "2026-12-07"
);
// After-midnight sleep (01:00 on Dec 6) edited a day later -> stays Dec 6
assert.equal(
  inferWakeDateForOvernightEdit("2026-12-06", "01:00", "2026-12-07"),
  "2026-12-06"
);

console.log("sleep-stats.test.ts: ALL PASSED");
