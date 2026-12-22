import assert from "node:assert/strict";
import { normalizeSleepLogInput } from "./sleep-log-validate";

const NOW = "2026-12-23T00:00:00.000Z";
const base = {
  id: "sleep_2026-12-22",
  wake_date: "2026-12-22",
  sleep_at: "23:30",
  wake_at: "07:30",
  duration_min: 480,
  status: "normal",
  is_nap: false,
  note: null,
  created_at: "2026-12-22T00:00:00.000Z",
};

// 只留已知欄位，月份與年份由起床日推導，不接受外部指定的 user_id
const good = normalizeSleepLogInput(
  { ...base, month_key: "1999-01", year: 1999, user_id: "someone", hacked: 1 },
  NOW
);
assert.ok(good.ok);
assert.equal(good.log.month_key, "2026-12");
assert.equal(good.log.year, 2026);
assert.equal(good.log.updated_at, NOW);
assert.equal(good.log.created_at, base.created_at);
assert.equal("user_id" in good.log, false);
assert.equal("hacked" in good.log, false);
// 沒帶稽核欄位時不寫入 null，避免覆蓋雲端原值
assert.equal("raw_text" in good.log, false);
assert.equal("reported_duration_min" in good.log, false);

for (const bad of [
  null,
  "text",
  [],
  { ...base, id: "" },
  { ...base, id: 5 },
  { ...base, wake_date: "2026-02-30" },
  { ...base, wake_date: "2026-1-1" },
  { ...base, sleep_at: "25:00" },
  { ...base, wake_at: "7:3" },
  { ...base, duration_min: -1 },
  { ...base, duration_min: "480" },
  { ...base, duration_min: 1.5 },
  { ...base, status: "unknown" },
  { ...base, note: { a: 1 } },
  { ...base, note: "a".repeat(2001) },
]) {
  assert.equal(normalizeSleepLogInput(bad, NOW).ok, false, JSON.stringify(bad)?.slice(0, 80));
}

// 少一位數的舊時間補齊後接受，避免既有紀錄無法編輯
const short = normalizeSleepLogInput({ ...base, wake_at: "7:30" }, NOW);
assert.ok(short.ok);
assert.equal(short.log.wake_at, "07:30");

// 進行中與特殊日允許沒有時間；created_at 無效時以現在代替
const live = normalizeSleepLogInput(
  { ...base, status: "in_progress", wake_at: null, duration_min: null, created_at: "" },
  NOW
);
assert.ok(live.ok);
assert.equal(live.log.created_at, NOW);

console.log("sleep-log-validate.test.ts: ALL PASSED");
