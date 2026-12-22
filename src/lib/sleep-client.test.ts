import assert from "node:assert/strict";
import type { SleepLog } from "./types";

// 以假的 window / localStorage / fetch 測試雲端同步，不連線
function createStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    keys: () => Array.from(map.keys()),
  };
}
const local = createStorage();
const g = globalThis as any;
g.localStorage = local;
g.sessionStorage = createStorage();
g.window = new EventTarget();

type Reply = { status?: number; body?: unknown } | Error;
const calls: { url: string; body: any }[] = [];
let respond: (url: string, body: any) => Reply | Promise<Reply> = () => ({});
g.fetch = async (url: string, init?: RequestInit) => {
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  calls.push({ url, body });
  const reply = await respond(url, body);
  if (reply instanceof Error) throw reply;
  return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200 });
};

const rejections: unknown[] = [];
process.on("unhandledRejection", (reason) => rejections.push(reason));

function log(id: string, extra: Partial<SleepLog> = {}): SleepLog {
  return {
    id,
    wake_date: "2026-05-10",
    month_key: "2026-05",
    year: 2026,
    sleep_at: "23:30",
    wake_at: "07:30",
    duration_min: 480,
    status: "normal",
    is_nap: false,
    note: null,
    created_at: "2026-05-10T00:00:00Z",
    updated_at: "2026-05-10T00:00:00Z",
    ...extra,
  };
}

async function run() {
  const c = await import("./sleep-client");
  const signIn = (user: string) =>
    c.setAuthHint({ authenticated: true, user, authConfigured: true, supabaseConfigured: true });
  signIn("Tester");

  // 1. 第一次全量讀取
  respond = () => ({ body: { logs: [log("a"), log("b")], delta: false } });
  assert.equal((await c.loadSleepLogs()).logs.length, 2);
  assert.equal(calls[0].url, "/api/sleep");

  // 2. 30 秒內不重複請求；強制時只抓變動，並套用其他裝置的刪除
  await c.loadSleepLogs();
  assert.equal(calls.length, 1);
  respond = () => ({
    body: {
      delta: true,
      logs: [
        log("a", { deleted_at: "2026-05-11T00:00:00Z", updated_at: "2026-05-11T00:00:00Z" }),
        log("c", { updated_at: "2026-05-11T00:00:00Z" }),
      ],
    },
  });
  const delta = await c.loadSleepLogs(true);
  assert.ok(calls[1].url.includes("since=2026-05-10"));
  assert.deepEqual(delta.logs.map((l) => l.id), ["b", "c"]);

  // 3. 平台暫時性的 503 不得切到預覽模式，也不得產生預覽資料
  respond = () => ({ status: 503, body: {} });
  await assert.rejects(c.loadSleepLogs(true));
  assert.equal(local.getItem("sleep_preview_logs_v3"), null);
  assert.equal(c.getInstantCachedLogs().length, 2);

  // 4. 離線：保留快取並提示；失敗後下一次仍會重新請求，且沒有未處理的 rejection
  respond = () => new Error("offline");
  await assert.rejects(c.loadSleepLogs(true), /離線/);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(rejections.length, 0);

  // 5. 儲存／刪除立即反映在快取；失敗時不改動
  respond = (_u, body) => ({ body: { success: true, log: body?.log } });
  await c.saveSleepLog(log("d"), false, { notify: false });
  assert.ok(c.getInstantCachedLogs().some((l) => l.id === "d"));
  await c.deleteSleepLog("d", false, { notify: false });
  assert.ok(!c.getInstantCachedLogs().some((l) => l.id === "d"));
  respond = () => ({ status: 500, body: { error: "壞掉了" } });
  await assert.rejects(c.deleteSleepLog("b", false), /壞掉了/);
  assert.ok(c.getInstantCachedLogs().some((l) => l.id === "b"));

  // 6. 讀取途中儲存：較舊的讀取結果不得蓋掉剛存的紀錄
  let release: (r: Reply) => void = () => {};
  let first = true;
  respond = (_u, body) => {
    if (body) return { body: { success: true, log: body.log } };
    if (first) {
      first = false;
      return new Promise<Reply>((r) => (release = r));
    }
    return { body: { delta: true, logs: [] } };
  };
  const slow = c.loadSleepLogs(true);
  await c.saveSleepLog(log("e"), false, { notify: false });
  release({ body: { delta: false, logs: [log("b")] } });
  assert.ok((await slow).logs.some((l) => l.id === "e"));

  // 7. 批次匯入只加入伺服器確認新增的
  respond = (_u, body) =>
    body ? { body: { count: 1, insertedIds: ["n1"] } } : { body: { delta: true, logs: [] } };
  assert.equal(await c.bulkImportSleepLogs([log("n1"), log("n2")], false), 1);
  assert.ok(c.getInstantCachedLogs().some((l) => l.id === "n1"));
  assert.ok(!c.getInstantCachedLogs().some((l) => l.id === "n2"));

  // 8. 換帳號看不到前一個帳號的快取
  signIn("Other");
  assert.equal(c.getInstantCachedLogs().length, 0);

  // 9. 登入失效：清除登入狀態
  let expired = 0;
  g.window.addEventListener("sleep:auth_expired", () => expired++);
  respond = () => ({ status: 401, body: { error: "未登入" } });
  await assert.rejects(c.loadSleepLogs(true), /未登入/);
  assert.equal(expired, 1);
  assert.equal(c.getAuthHint(), null);

  // 10. 伺服器明確回報未設定資料庫才是預覽模式
  respond = () => ({ status: 503, body: { configured: false, logs: [] } });
  assert.equal((await c.loadSleepLogs(true)).previewMode, true);

  console.log("sleep-client.test.ts: ALL PASSED");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
