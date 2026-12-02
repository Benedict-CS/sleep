import assert from "node:assert/strict";
import {
  calcDurationMinutes,
  exportLogsToClassicText,
  formatSleepLine,
  parseFlexibleTime,
  parseSleepText,
} from "./sleep-parser";

// 1. Time normalization (12:xx a.m., 00:xx a.m., full-width colons, missing dot, p.m.)
assert.equal(parseFlexibleTime("03:40a.m."), "03:40");
assert.equal(parseFlexibleTime("12:00a.m."), "00:00");
assert.equal(parseFlexibleTime("12:35a.m."), "00:35");
assert.equal(parseFlexibleTime("00:45a.m."), "00:45");
assert.equal(parseFlexibleTime("01：15 a.m"), "01:15");
assert.equal(parseFlexibleTime("11:30p.m."), "23:30");
assert.equal(parseFlexibleTime("12:15p.m."), "12:15");

// 2. Duration calculation across midnight and same morning
assert.equal(calcDurationMinutes("03:40", "10:40"), 420);
assert.equal(calcDurationMinutes("23:30", "07:00"), 450);
assert.equal(calcDurationMinutes("00:45", "08:45"), 480);

// 3. Real-world edge cases from 2026 log
const sample = `## 2026 睡覺
2026
01/01 03:40a.m. 10:40a.m. 7hrs00mins
01/23 02:50a.m. 10:00a.m. 7hrs00mins
03/24 12:00a.m. 08:00a.m. 8hrs00mins
04/04 飛機上
04/05 00:45a.m. 08:45a.m. 8hrs00mins
怎麼不見一天了
07/02 02:20a.m. 09:20a.m. 7hrs00mins 室友打呼大失眠
11/26 01：15 a.m 08：15a.m 7hrs00mins
12/01 01：10 a.m. 08:15 a.m. 7hrs05mins`;

const res = parseSleepText(sample);
assert.equal(res.year, 2026);
assert.equal(res.logs.length, 8);
assert.equal(res.specials.length, 1);
assert.equal(res.specials[0].wake_date, "2026-04-04");
assert.equal(res.specials[0].note, "飛機上");
assert.equal(res.comments.length, 1);
assert.equal(res.comments[0].note, "怎麼不見一天了");

// 01/23 has reported 7hrs00mins (420) vs actual 02:50->10:00 = 430 mins
assert.equal(res.mismatches.length, 1);
assert.equal(res.mismatches[0].wake_date, "2026-01-23");
assert.equal(res.mismatches[0].duration_min, 430);
assert.equal(res.mismatches[0].reported_duration_min, 420);

const jul2 = res.logs.find((l) => l.wake_date === "2026-07-02");
assert.equal(jul2?.note, "室友打呼大失眠");

const nov26 = res.logs.find((l) => l.wake_date === "2026-11-26");
assert.equal(nov26?.sleep_at, "01:15");
assert.equal(nov26?.wake_at, "08:15");
assert.equal(nov26?.duration_min, 420);

// 4. Export back to classic format
assert.equal(
  formatSleepLine(jul2!),
  "07/02 02:20a.m. 09:20a.m. 7hrs00mins 室友打呼大失眠"
);
const exported = exportLogsToClassicText(res.logs);
assert.ok(exported.includes("## 2026 睡覺"));
assert.ok(exported.includes("04/04 飛機上"));

// 5. Full 2026 seed dataset validation
import { SLEEP_2026_RAW } from "./sleep-2026-seed";
const full2026 = parseSleepText(SLEEP_2026_RAW, 2026);
assert.equal(full2026.unparsed.length, 0);
assert.ok(full2026.logs.length > 320);
assert.equal(full2026.specials.length, 1); // 04/04 飛機上
assert.equal(full2026.comments.length, 2); // 怎麼不見一天了, 怎麼又不見一天
assert.equal(full2026.mismatches.length, 2); // 01/23, 09/28

console.log(`sleep-parser.test.ts: ALL PASSED (2026 logs=${full2026.logs.length})`);
