import assert from "node:assert/strict";
import {
  calcDurationMinutes,
  exportLogsToClassicText,
  formatDurationShort,
  formatSleepLine,
  parseFlexibleTime,
  parseSleepText,
  planSleepImport,
} from "./sleep-parser";
import type { SleepLog } from "./types";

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

// 6. 2024-2025 edge cases (.m., 23:55a.m., 11:xxa.m.->23:xx, duplicate lines, X cancelled)
const sample2425 = `## 2025 睡覺
2025
06/26 睡飛機上 （2-3小時）
06/29 11:30a.m. 08:30a.m. 9hrs00mins
8/22 12:15a.m. 08:15a.m. 8hrs00mins X
8/22 01:15a.m. 07:30a.m. 6hrs15mins
10/22 23:55a.m. 07:10a.m. 7hrs15mins

## 2024 睡覺
2024
02/26 01:15a.m. 09:15a.m. 8hrs00mins
02/26 01:15a.m. 09:15a.m. 8hrs00mins
11/08 02:20a.m. 09:15.m. 6hrs55mins
12/28 04:35a.m. 08:15a.m. 3hrs40mins 有睡一點 地震
12/30 不知道去哪裡了`;

const res2425 = parseSleepText(sample2425);
assert.equal(res2425.unparsed.length, 0);
assert.equal(res2425.logs.length, 8); // 8/22 X skipped, duplicate 02/26 skipped, 2 specials (06/26, 12/30)
assert.equal(res2425.mismatches.length, 0);

const jun29 = res2425.logs.find((l) => l.wake_date === "2025-06-30");
assert.equal(jun29?.sleep_at, "23:30");
assert.equal(jun29?.duration_min, 540);

const aug22 = res2425.logs.find((l) => l.wake_date === "2025-08-22");
assert.equal(aug22?.sleep_at, "01:15");
assert.equal(aug22?.duration_min, 375);

const oct22 = res2425.logs.find((l) => l.wake_date === "2025-10-23");
assert.equal(oct22?.sleep_at, "23:55");
assert.equal(oct22?.duration_min, 435);

const nov08 = res2425.logs.find((l) => l.wake_date === "2024-11-08");
assert.equal(nov08?.wake_at, "09:15");
assert.equal(nov08?.duration_min, 415);

// 7. Full 2024-2026 bundled seed validation
import { SLEEP_ALL_SEED_RAW } from "./sleep-seed";
const fullAll = parseSleepText(SLEEP_ALL_SEED_RAW, 2024);
assert.equal(fullAll.unparsed.length, 0);
assert.ok(fullAll.logs.length > 1000);

// 8. Dec -> Jan year rollover without explicit year header
const rolloverSample = `12/30 01:15a.m. 08:15a.m. 7hrs00mins
12/31 02:00a.m. 09:00a.m. 7hrs00mins
01/01 03:00a.m. 10:00a.m. 7hrs00mins
01/02 01:30a.m. 08:30a.m. 7hrs00mins`;
const rolloverRes = parseSleepText(rolloverSample, 2026);
assert.equal(rolloverRes.logs.length, 4);
assert.deepEqual(
  rolloverRes.logs.map((l) => l.wake_date),
  ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]
);
assert.equal(rolloverRes.year, 2027);

// Explicit year header resets prevMonth so it does not double-increment
const rolloverWithHeader = `12/31 02:00a.m. 09:00a.m. 7hrs00mins
## 2027 睡覺
2027
01/01 03:00a.m. 10:00a.m. 7hrs00mins`;
const rolloverHeaderRes = parseSleepText(rolloverWithHeader, 2026);
assert.deepEqual(
  rolloverHeaderRes.logs.map((l) => l.wake_date),
  ["2026-12-31", "2027-01-01"]
);

// 9. Reject impossible calendar dates (02/30, 04/31, non-leap 2025/02/29) into unparsed
const invalidDateSample = `2025
02/28 01:00a.m. 08:00a.m. 7hrs00mins
02/29 01:00a.m. 08:00a.m. 7hrs00mins
02/30 01:00a.m. 08:00a.m. 7hrs00mins
04/31 01:00a.m. 08:00a.m. 7hrs00mins
2024/02/29 01:00a.m. 08:00a.m. 7hrs00mins`;
const invalidDateRes = parseSleepText(invalidDateSample, 2025);
assert.equal(invalidDateRes.unparsed.length, 3);
assert.equal(invalidDateRes.logs.length, 2);
assert.deepEqual(
  invalidDateRes.logs.map((l) => l.wake_date),
  ["2025-02-28", "2024-02-29"]
);

// 10. formatDurationShort
assert.equal(formatDurationShort(425), "7h05m");
assert.equal(formatDurationShort(0), "0h00m");

// 11. Nap [午睡] round-trip & excluding in_progress from classic export
const napAndLiveLogs: SleepLog[] = [
  {
    id: "sleep_2026-05-10_nap_1",
    wake_date: "2026-05-10",
    month_key: "2026-05",
    year: 2026,
    sleep_at: "13:30",
    wake_at: "14:15",
    duration_min: 45,
    status: "normal",
    is_nap: true,
    note: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "sleep_2026-05-10_nap_2",
    wake_date: "2026-05-10",
    month_key: "2026-05",
    year: 2026,
    sleep_at: "16:00",
    wake_at: "16:30",
    duration_min: 30,
    status: "normal",
    is_nap: true,
    note: "教室趴睡",
    created_at: "",
    updated_at: "",
  },
  {
    id: "sleep_2026-05-10",
    wake_date: "2026-05-10",
    month_key: "2026-05",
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
    id: "sleep_live_1",
    wake_date: "2026-05-11",
    month_key: "2026-05",
    year: 2026,
    sleep_at: "01:30",
    wake_at: null,
    duration_min: null,
    status: "in_progress",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
  },
];

assert.equal(
  formatSleepLine(napAndLiveLogs[0]),
  "05/10 01:30p.m. 02:15p.m. 0hrs45mins [午睡]"
);
assert.equal(
  formatSleepLine(napAndLiveLogs[1]),
  "05/10 04:00p.m. 04:30p.m. 0hrs30mins [午睡] 教室趴睡"
);
assert.equal(
  formatSleepLine({ ...napAndLiveLogs[1], note: "[午睡] 教室趴睡" }),
  "05/10 04:00p.m. 04:30p.m. 0hrs30mins [午睡] 教室趴睡"
);

const classicExport = exportLogsToClassicText(napAndLiveLogs);
assert.ok(!classicExport.includes("睡眠中"));
assert.ok(!classicExport.includes("05/11"));
assert.ok(classicExport.includes("[午睡]"));

const reparsed = parseSleepText(classicExport, 2026);
assert.equal(reparsed.logs.length, 3);
assert.equal(reparsed.specials.length, 0);
const reparsedMain = reparsed.logs.find((l) => !l.is_nap);
assert.equal(reparsedMain?.id, "sleep_2026-05-10");
const reparsedNaps = reparsed.logs.filter((l) => l.is_nap);
assert.equal(reparsedNaps.length, 2);
assert.equal(reparsedNaps[0].note, null);
assert.equal(reparsedNaps[1].note, "教室趴睡");

// 12. Nap listed before night sleep still yields canonical ID for night sleep, and arrow/dash separators parse cleanly
const napFirstAndSeparators = `2026
05/12 01:30p.m. 02:15p.m. 0hrs45mins [午睡]
05/12 01:00a.m. → 08:00a.m.
05/13 23:30 - 07:00`;
const napFirstRes = parseSleepText(napFirstAndSeparators, 2026);
assert.equal(napFirstRes.unparsed.length, 0);
assert.equal(napFirstRes.specials.length, 0);
assert.equal(napFirstRes.logs.length, 3);
const may12Nap = napFirstRes.logs.find((l) => l.wake_date === "2026-05-12" && l.is_nap);
const may12Main = napFirstRes.logs.find((l) => l.wake_date === "2026-05-12" && !l.is_nap);
const may13Main = napFirstRes.logs.find((l) => l.wake_date === "2026-05-13");
const may14Main = napFirstRes.logs.find((l) => l.wake_date === "2026-05-14");
assert.equal(may12Nap?.id, "sleep_2026-05-12_nap_1");
assert.equal(may12Main?.id, "sleep_2026-05-12");
assert.equal(may12Main?.duration_min, 420);
assert.equal(may13Main, undefined);
assert.equal(may14Main?.sleep_at, "23:30");
assert.equal(may14Main?.wake_at, "07:00");
assert.equal(may14Main?.duration_min, 450);

const correctedDates = parseSleepText(`2026
12/12 02:05a.m. 09:35a.m.
12/12 11:10p.m. 06:45a.m. 7hrs35mins`, 2026);
assert.deepEqual(
  correctedDates.logs.map((l) => l.wake_date),
  ["2026-12-12", "2026-12-13"]
);
const overnightExport = formatSleepLine({
  id: "overnight",
  wake_date: "2026-12-13",
  month_key: "2026-12",
  year: 2026,
  sleep_at: "23:10",
  wake_at: "06:45",
  duration_min: 455,
  status: "normal",
  is_nap: false,
  note: null,
  created_at: "",
  updated_at: "",
});
assert.equal(overnightExport, "12/12 11:10p.m. 06:45a.m. 7hrs35mins");
assert.equal(parseSleepText(`2026\n${overnightExport}`, 2026).logs[0].wake_date, "2026-12-13");

// Item 6：匯出 → 再匯入不應產生重複（App 產生的 id 與解析 id 不同，改以內容比對）
const appLogs: SleepLog[] = [
  {
    id: "sleep_live_1765900000000",
    wake_date: "2026-12-16",
    month_key: "2026-12",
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
    id: "sleep_2026-12-16_nap_1765930000000",
    wake_date: "2026-12-16",
    month_key: "2026-12",
    year: 2026,
    sleep_at: "13:00",
    wake_at: "13:40",
    duration_min: 40,
    status: "normal",
    is_nap: true,
    note: null,
    created_at: "",
    updated_at: "",
  },
];
const reImported = parseSleepText(exportLogsToClassicText(appLogs), 2026).logs;
assert.equal(reImported.length, 2);
const replan = planSleepImport(reImported, appLogs);
assert.equal(replan.toInsert.length, 0);
assert.equal(replan.skipped.length, 2);
// 新的一天仍會被新增；相同 id（即使內容被 App 編輯過）也不覆蓋
const withNew = parseSleepText(
  `2026\n12/16 23:45 07:45\n12/15 23:30 07:30`,
  2026
).logs;
const editedExisting: SleepLog = {
  ...appLogs[0],
  id: "sleep_2026-12-17",
  wake_date: "2026-12-17",
  sleep_at: "00:30",
  wake_at: "08:00",
};
const plan2 = planSleepImport(withNew, [...appLogs, editedExisting]);
assert.deepEqual(
  plan2.toInsert.map((l) => l.wake_date),
  []
);
assert.equal(plan2.skipped.length, 2);
const plan3 = planSleepImport(
  parseSleepText(`2026\n12/17 23:45 07:45`, 2026).logs,
  appLogs
);
assert.equal(plan3.toInsert.length, 1);
assert.equal(plan3.toInsert[0].wake_date, "2026-12-18");
// 已刪除的紀錄不算「已存在」（伺服器端仍以 ignoreDuplicates 防止復活）
assert.equal(
  planSleepImport(reImported, appLogs.map((l) => ({ ...l, deleted_at: "x" })))
    .toInsert.length,
  2
);

// 打錯的時間不可默默存成特殊日；以時間開頭的一般說明仍是特殊日
const typos = parseSleepText(
  `2026
05/01 25:10 08:00
05/02 01:75a.m. 08:00a.m. 7hrs00mins
05/03 23:00 飛機起飛`,
  2026
);
assert.equal(typos.unparsed.length, 2);
assert.deepEqual(typos.logs.map((l) => l.status), ["special"]);
assert.equal(typos.specials[0].note, "23:00 飛機起飛");

// 時長的其他寫法不混進備註
const looseDurations = parseSleepText(
  `2026
05/01 01:00 08:00 7 hrs 00 mins 好睡
05/02 01:00 08:05 7h05m`,
  2026
).logs;
assert.deepEqual(looseDurations.map((l) => l.reported_duration_min), [420, 425]);
assert.deepEqual(looseDurations.map((l) => l.note), ["好睡", null]);

// 補記改過備註、備註含換行時，匯出再匯入仍維持原類型與完整內容
const tricky: SleepLog[] = [
  { ...appLogs[0], id: "est", wake_date: "2026-12-17", status: "estimated", note: "忘了記" },
  { ...appLogs[0], id: "multi", wake_date: "2026-12-18", note: "第一行\n第二行" },
  { ...appLogs[0], id: "newyear", wake_date: "2027-01-01" },
];
const trickyBack = parseSleepText(exportLogsToClassicText(tricky), 2026);
assert.equal(trickyBack.logs.length, 3);
assert.equal(trickyBack.comments.length, 0);
assert.equal(trickyBack.logs[0].status, "estimated");
assert.equal(trickyBack.logs[0].note, "平均補記 忘了記");
assert.equal(trickyBack.logs[1].note, "第一行 第二行");
assert.equal(trickyBack.logs[2].wake_date, "2027-01-01");
assert.equal(planSleepImport(trickyBack.logs, tricky).toInsert.length, 0);

// JSON 備份可貼回還原，id 與內容不變；進行中、已刪除與壞資料不匯入
const backupLogs = [...appLogs, ...tricky];
const restored = parseSleepText(
  JSON.stringify([
    ...backupLogs,
    { ...appLogs[0], id: "live", status: "in_progress", wake_at: null },
    { ...appLogs[0], id: "gone", deleted_at: "2026-12-20T00:00:00Z" },
    { ...appLogs[0], id: "bad", wake_date: "2026-02-30" },
  ]),
  2026
);
assert.deepEqual(restored.logs.map((l) => l.id), backupLogs.map((l) => l.id));
assert.equal(restored.logs[3].note, "第一行\n第二行");
assert.equal(restored.unparsed.length, 1);
assert.equal(planSleepImport(restored.logs, backupLogs).toInsert.length, 0);
assert.equal(planSleepImport(restored.logs, []).toInsert.length, backupLogs.length);
assert.equal(parseSleepText("[午睡]").comments.length, 1);

console.log(
  `sleep-parser.test.ts: ALL PASSED (2026=${full2026.logs.length}, 2024-2026 total=${fullAll.logs.length})`
);
