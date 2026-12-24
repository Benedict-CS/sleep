import assert from "node:assert/strict";
import {
  daysBetweenYMD,
  findOwnSavedLog,
  getInProgressSleepDate,
  getNewLogSleepDate,
  parseQuickSleepLine,
  shiftMonth,
} from "./sleep-form";
import type { SleepLog } from "./types";

function log(wake_date: string, extra: Partial<SleepLog> = {}): SleepLog {
  return {
    id: `sleep_${wake_date}`,
    wake_date,
    month_key: wake_date.slice(0, 7),
    year: Number(wake_date.slice(0, 4)),
    sleep_at: "23:30",
    wake_at: "07:30",
    duration_min: 480,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "",
    updated_at: "",
    ...extra,
  };
}

const today = "2026-12-23";

// 早上補記昨晚：歸屬今天
assert.equal(getNewLogSleepDate(today, "23:30", "07:30", [], today), "2026-12-22");
// 今天已記過：這筆是今晚
assert.equal(
  getNewLogSleepDate(today, "23:30", "07:30", [log(today)], today),
  today
);
// 在月曆選已有紀錄的過去日期再新增：起床日不能跑到隔天
assert.equal(
  getNewLogSleepDate("2026-12-10", "23:30", "07:30", [log("2026-12-10")], today),
  "2026-12-09"
);
// 只有午睡或未跨午夜，都維持當天
assert.equal(
  getNewLogSleepDate(today, "23:30", "07:30", [log(today, { is_nap: true })], today),
  "2026-12-22"
);
assert.equal(
  getNewLogSleepDate(today, "13:00", "13:30", [log(today)], today),
  today
);

// 00:10 開始、改成 23:50：前一天
assert.equal(
  getInProgressSleepDate("2026-12-23", "00:10", "23:50", new Date(2026, 11, 23, 0, 20)),
  "2026-12-22"
);
assert.equal(
  getInProgressSleepDate("2026-12-23", "00:10", "23:50", new Date(2026, 11, 23, 23, 55)),
  "2026-12-22"
);
// 23:50 開始、過午夜後改成 00:10：隔天
assert.equal(
  getInProgressSleepDate("2026-12-22", "23:50", "00:10", new Date(2026, 11, 23, 8, 0)),
  "2026-12-23"
);
// 還沒到隔天就不能推到未來
assert.equal(
  getInProgressSleepDate("2026-12-22", "23:50", "00:10", new Date(2026, 11, 22, 23, 55)),
  "2026-12-22"
);
// 小幅調整不換日；取整後略晚於現在也不換日
assert.equal(
  getInProgressSleepDate("2026-12-22", "23:30", "23:35", new Date(2026, 11, 22, 23, 32)),
  "2026-12-22"
);
assert.equal(
  getInProgressSleepDate("2026-12-22", null, "23:35", new Date(2026, 11, 22, 23, 32)),
  "2026-12-22"
);

// 1 月初補貼 12/30：前一年
const quick = parseQuickSleepLine("12/30 01:15 08:15", "2027-01-02", "2027-01-03");
assert.equal(quick?.wake_date, "2026-12-30");
assert.equal(
  parseQuickSleepLine("12/02 01:15 08:15", today, today)?.wake_date,
  "2026-12-02"
);
assert.equal(
  parseQuickSleepLine("12/23 23:30 07:30", today, today)?.wake_date,
  "2026-12-24"
);
assert.equal(
  parseQuickSleepLine("2027/12/30 01:15 08:15", "2027-01-02", "2027-01-03")?.wake_date,
  "2027-12-30"
);
assert.equal(parseQuickSleepLine("沒有日期", today, today), null);

assert.equal(daysBetweenYMD("2026-12-31", "2027-01-01"), 1);
assert.equal(daysBetweenYMD("2026-12-10", "2026-12-10"), 0);
assert.equal(shiftMonth("2026-12", 1), "2027-01");
assert.equal(shiftMonth("2026-01", -1), "2025-12");

// 回覆遺失後重試：以建立時間認出自己先前存成功的那筆（資料庫回傳的時間格式不同）
const startedAt = "2026-12-24T15:40:12.345Z";
const saved = log("2026-12-24", { created_at: "2026-12-24T15:40:12.345+00:00" });
const liveLog = log("2026-12-24", {
  id: "sleep_live_1",
  status: "in_progress",
  created_at: startedAt,
});
assert.equal(findOwnSavedLog([liveLog, saved], startedAt, liveLog.id)?.id, saved.id);
assert.equal(findOwnSavedLog([liveLog], startedAt), undefined);
// 其他裝置存的同一天紀錄不是自己的，不可覆寫
assert.equal(
  findOwnSavedLog([log("2026-12-24", { created_at: "2026-12-24T15:41:00Z" })], startedAt),
  undefined
);

console.log("sleep-form tests passed");
