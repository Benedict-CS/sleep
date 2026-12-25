import assert from "node:assert/strict";
import { isFullMoonDay, moonElongation, moonLitPath, moonPhaseName } from "./moon";
import { buildGiftLines, giftStorageKey } from "./season-gift";
import type { SleepLog } from "./types";

// 日食必在新月、月食必在滿月：拿已知的食來對（UTC），容許 1.5 度（約 3 小時）
const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
for (const t of ["2024-04-08T18:21Z", "2026-08-12T17:37Z", "2027-08-02T10:05Z"]) {
  assert.ok(gap(moonElongation(new Date(t)), 0) < 1.5, `new moon ${t}: ${moonElongation(new Date(t))}`);
}
for (const t of ["2025-03-14T06:55Z", "2025-09-07T18:09Z", "2026-03-03T11:38Z", "2026-08-28T04:18Z"]) {
  assert.ok(gap(moonElongation(new Date(t)), 180) < 1.5, `full moon ${t}: ${moonElongation(new Date(t))}`);
}

// 每次滿月只有一天算滿月
const fullDays: number[] = [];
for (let i = 0; i < 730; i++) {
  if (isFullMoonDay(new Date(2026, 0, 1 + i))) fullDays.push(i);
}
assert.ok(fullDays.length === 24 || fullDays.length === 25, `${fullDays.length} full moons in two years`);
fullDays.slice(1).forEach((d, i) => assert.ok([29, 30].includes(d - fullDays[i])));

assert.equal(moonPhaseName(0), "新月");
assert.equal(moonPhaseName(359), "新月");
assert.equal(moonPhaseName(90), "上弦月");
assert.equal(moonPhaseName(181), "滿月");
assert.equal(moonPhaseName(270), "下弦月");
assert.equal(moonLitPath(90), "M12 3 A9 9 0 0 1 12 21 A0 9 0 0 1 12 3 Z");
assert.equal(moonLitPath(180), "M12 3 A9 9 0 0 1 12 21 A9 9 0 0 1 12 3 Z");
assert.notEqual(moonLitPath(45), moonLitPath(315), "漸盈與漸虧方向相反");

// 禮物盒
const log = (wake_date: string, duration_min: number | null, extra: Partial<SleepLog> = {}): SleepLog => ({
  id: wake_date + duration_min, wake_date, month_key: wake_date.slice(0, 7), year: 2026,
  sleep_at: "23:00", wake_at: "07:00", duration_min, status: "normal", is_nap: false,
  note: null, created_at: "", updated_at: "", ...extra,
});
const lines = buildGiftLines([
  log("2026-12-01", 480), log("2026-12-13", 535), log("2026-12-14", 60, { is_nap: true }),
  log("2026-12-15", 600, { status: "estimated" }), log("2026-12-16", null, { status: "in_progress" }),
  log("2026-12-17", 900, { deleted_at: "x" }), log("2026-11-30", 700), log("2026-12-26", 700),
], "2026-12-25");
assert.match(lines[0], /一共睡了 18 小時/);
assert.match(lines[1], /12\/13 .*8 小時 55 分/);
assert.equal(buildGiftLines([log("2026-12-01", 480)], "2026-12-25").length, 2, "只有一晚不說最久");
assert.match(buildGiftLines([], "2026-12-25")[0], /早睡券/);
assert.equal(giftStorageKey("2026-12-25"), "sleep_xmas_gift_2026");

console.log("moon.test.ts: ALL PASSED");
