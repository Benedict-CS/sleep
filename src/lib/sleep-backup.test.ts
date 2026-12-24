import assert from "node:assert/strict";
import {
  getLogDateRange,
  looksLikeMistypedTime,
  parseSleepBackup,
  sortNewestFirst,
} from "./sleep-backup";
import { parseSleepText, planSleepImport } from "./sleep-parser";

const source = parseSleepText(
  "2026\n12/01 23:30 07:30\n12/03 01:00 08:00 有備註\n12/04 飛機上\n12/05 13:00 13:30 [午睡]"
).logs;

// 下載的備份可以原樣讀回，且再匯入時全部視為已存在
const restored = parseSleepBackup(JSON.stringify(source));
assert.equal(restored.invalid, 0);
assert.equal(restored.logs.length, 4);
assert.deepEqual(
  restored.logs.map((l) => [l.id, l.wake_date, l.duration_min, l.is_nap, l.note]),
  source.map((l) => [l.id, l.wake_date, l.duration_min, l.is_nap, l.note])
);
assert.equal(planSleepImport(restored.logs, source).toInsert.length, 0);

// 不完整、進行中、已刪除的項目不匯入；不認得的欄位不帶走
const mixed = parseSleepBackup(
  "\uFEFF" +
    JSON.stringify([
      { ...source[0], user_id: "someone", extra: 1 },
      { ...source[0], status: "in_progress", wake_at: null },
      { ...source[0], wake_date: "2026-02-30" },
      { ...source[0], sleep_at: "25:00" },
      { ...source[0], deleted_at: "2026-12-01T00:00:00Z" },
      null,
    ])
);
assert.equal(mixed.logs.length, 1);
assert.equal(mixed.invalid, 5);
assert.equal("user_id" in mixed.logs[0], false);
assert.throws(() => parseSleepBackup("{not json"));
assert.throws(() => parseSleepBackup('{"a":1}'));

assert.equal(looksLikeMistypedTime("25:10 08:00"), true);
assert.equal(looksLikeMistypedTime("飛機上"), false);
assert.deepEqual(getLogDateRange(source), ["2026-12-02", "2026-12-05"]);
assert.equal(getLogDateRange([]), null);
assert.equal(sortNewestFirst(source)[0].wake_date, "2026-12-05");

// 同一天兩筆特殊日都要還原；再匯入一次不重複
const special = (id: string, note: string) => ({ ...source[0], id, sleep_at: null, wake_at: null, duration_min: null, status: "special" as const, is_nap: false, note });
const twoSpecials = parseSleepBackup(JSON.stringify([special("sp1", "搭機"), special("sp2", "熬夜")])).logs;
assert.equal(planSleepImport(twoSpecials, []).toInsert.length, 2);
assert.equal(planSleepImport(twoSpecials, twoSpecials.map((l) => ({ ...l, id: `x${l.id}` }))).toInsert.length, 0);

console.log("sleep-backup tests passed");
