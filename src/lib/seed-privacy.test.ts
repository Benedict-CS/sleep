import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// 早期紀錄只能由伺服器路由載入；任何前端檔案引用都會讓它出現在公開的 JS 裡
const root = join(__dirname, "..");
const offenders = (readdirSync(root, { recursive: true }) as string[])
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f))
  .filter((f) => !f.startsWith("app/api/") && !/^lib\/sleep-(?:2026-)?seed\.ts$/.test(f))
  .filter((f) => /sleep-(?:2026-)?seed["']/.test(readFileSync(join(root, f), "utf8")));
assert.deepEqual(offenders, []);

console.log("seed-privacy.test.ts: ALL PASSED");
