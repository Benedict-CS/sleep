import assert from "node:assert/strict";
import {
  getSeasonForDate,
  isWinter,
  nextSeasonPreview,
  SEASON_KEY_CODES,
  shouldSnow,
  type SeasonPreview,
} from "./season";
import {
  isSnowEnabled,
  setSnowEnabled,
  SNOW_PREFERENCE_KEY,
  subscribeSnowEnabled,
} from "./snow-preference";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

// 節日：冬至已移除，其餘保留
for (const y of [2025, 2026, 2027, 2028]) {
  assert.equal(getSeasonForDate(at(y, 12, 21)), null);
  assert.equal(getSeasonForDate(at(y, 12, 22)), null);
  assert.equal(getSeasonForDate(at(y, 12, 24, 23)), null);
  assert.equal(getSeasonForDate(at(y, 12, 25, 0)), "xmas");
  assert.equal(getSeasonForDate(at(y, 12, 25, 23)), "xmas");
  assert.equal(getSeasonForDate(at(y, 12, 26, 0)), "xmas", "聖誕多留一天");
  assert.equal(getSeasonForDate(at(y, 12, 26, 23)), "xmas");
  assert.equal(getSeasonForDate(at(y, 12, 27, 0)), null);
  assert.equal(getSeasonForDate(at(y, 1, 1)), "newyear");
}
assert.equal(getSeasonForDate(at(2027, 2, 6)), "lunar");
assert.equal(getSeasonForDate(at(2027, 2, 7)), null);
assert.equal(getSeasonForDate(at(2028, 1, 26)), "lunar");

// 預覽
assert.deepEqual(SEASON_KEY_CODES, { "1225": "xmas", "0101": "newyear", "0206": "lunar" });
let preview: SeasonPreview = null;
const cycle: SeasonPreview[] = [];
for (let i = 0; i < 5; i++) cycle.push((preview = nextSeasonPreview(preview)));
assert.deepEqual(cycle, ["xmas", "newyear", "lunar", "off", "xmas"]);

// 冬天邊界
assert.equal(isWinter(at(2026, 11, 30, 23)), false);
assert.equal(isWinter(at(2026, 12, 1, 0)), true);
assert.equal(isWinter(at(2027, 1, 15)), true);
assert.equal(isWinter(at(2028, 2, 29, 23)), true);
assert.equal(isWinter(at(2027, 3, 1, 0)), false);

// 下雪條件
const base = { winter: true, season: null, enabled: true, reducedMotion: false } as const;
assert.equal(shouldSnow(base), true, "冬天不需要節日也下雪");
assert.equal(shouldSnow({ ...base, winter: false }), false);
assert.equal(shouldSnow({ ...base, winter: false, season: "xmas" }), true);
assert.equal(shouldSnow({ ...base, winter: false, season: "newyear" }), true);
assert.equal(shouldSnow({ ...base, winter: false, season: "lunar" }), false);
for (const season of [null, "xmas", "newyear", "lunar"] as const) {
  assert.equal(shouldSnow({ ...base, season, enabled: false }), false);
  assert.equal(shouldSnow({ ...base, season, reducedMotion: true }), false);
}

// 偏好儲存
const g = globalThis as any;
const store = new Map<string, string>();
let blocked = false;
const storageListeners = new Set<(e: any) => void>();
g.localStorage = {
  getItem: (k: string) => {
    if (blocked) throw new Error("blocked");
    return store.get(k) ?? null;
  },
  setItem: (k: string, v: string) => {
    if (blocked) throw new Error("blocked");
    store.set(k, v);
  },
};
g.window = {
  addEventListener: (_: string, fn: any) => storageListeners.add(fn),
  removeEventListener: (_: string, fn: any) => storageListeners.delete(fn),
};
const fireStorage = (key: string | null) => storageListeners.forEach((fn) => fn({ key }));

let calls = 0;
const unsubscribe = subscribeSnowEnabled(() => calls++);
assert.equal(isSnowEnabled(), true, "預設開啟");
setSnowEnabled(false);
assert.equal(isSnowEnabled(), false);
assert.equal(store.get(SNOW_PREFERENCE_KEY), "off");
assert.equal(calls, 1, "同分頁立即通知");

store.set(SNOW_PREFERENCE_KEY, "on");
fireStorage("unrelated");
assert.equal(calls, 1);
fireStorage(SNOW_PREFERENCE_KEY);
assert.equal(calls, 2, "其他分頁變更時通知");
assert.equal(isSnowEnabled(), true);

blocked = true;
assert.equal(isSnowEnabled(), true, "無法讀取時用預設值");
setSnowEnabled(false);
assert.equal(isSnowEnabled(), false, "無法寫入時仍在這次開啟期間有效");
blocked = false;
assert.equal(isSnowEnabled(), false);
setSnowEnabled(true);
assert.equal(isSnowEnabled(), true);
assert.equal(store.get(SNOW_PREFERENCE_KEY), "on");

unsubscribe();
assert.equal(storageListeners.size, 0);

console.log("season.test.ts: ALL PASSED");
