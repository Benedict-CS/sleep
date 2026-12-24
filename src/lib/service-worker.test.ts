import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

// 以假的 caches / fetch 執行 public/sw.js，不連線
const ORIGIN = "https://sleep.test";
const PAGES = ["/", "/calendar", "/analytics", "/settings"];
const SHARED = "/_next/static/chunks/shared-1.js";
const html = `<script src="${SHARED}"></script><script src="/_next/static/chunks/app/layout-a.js"></script>`;

const urlOf = (key: string | { url: string }) =>
  new URL(typeof key === "string" ? key : key.url, ORIGIN).href;

function createCache() {
  const map = new Map<string, Response>();
  return {
    match: async (key: string | { url: string }) => map.get(urlOf(key))?.clone(),
    put: async (key: string | { url: string }, res: Response) =>
      void map.set(urlOf(key), res),
    add: async (key: string) => void map.set(urlOf(key), new Response("x")),
    addAll: async (keys: string[]) =>
      keys.forEach((key) => map.set(urlOf(key), new Response("x"))),
    keys: async () => Array.from(map.keys()).map((url) => ({ url })),
    delete: async (key: { url: string }) => map.delete(key.url),
  };
}

const stores = new Map<string, ReturnType<typeof createCache>>();
const caches = {
  open: async (name: string) => {
    if (!stores.has(name)) stores.set(name, createCache());
    return stores.get(name)!;
  },
  keys: async () => Array.from(stores.keys()),
  delete: async (name: string) => stores.delete(name),
};
const handlers: Record<string, (event: any) => void> = {};
const context = vm.createContext({
  caches,
  fetch: async () => new Response(html),
  Response,
  URL,
  self: {
    addEventListener: (type: string, fn: (event: any) => void) => {
      handlers[type] = fn;
    },
    skipWaiting: () => {},
    clients: { claim: async () => {} },
    location: { origin: ORIGIN },
  },
});
vm.runInContext(readFileSync(path.join(__dirname, "../../public/sw.js"), "utf8"), context);

async function dispatch(type: string) {
  const waits: Promise<unknown>[] = [];
  handlers[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);
}

async function run() {
  // 1. 換版本：刪掉舊快取之前，新快取已存好四個頁面與所需檔案
  await caches.open("sleep-pwa-v1");
  await dispatch("install");
  await dispatch("activate");
  const names = await caches.keys();
  assert.equal(names.length, 1);
  assert.notEqual(names[0], "sleep-pwa-v1");
  const cache = await caches.open(names[0]);
  for (const page of PAGES) assert.ok(await cache.match(page), `${page} 沒有存下`);
  assert.ok(await cache.match(SHARED));

  // 2. 多次部署後淘汰舊檔：頁面仍需要的共用檔最舊，但不可刪
  for (let i = 0; i < 200; i++) await cache.add(`/_next/static/chunks/old-${i}.js`);
  await vm.runInContext("trimCache(CACHE_NAME, MAX_STATIC_ENTRIES)", context);
  assert.ok(await cache.match(SHARED));
  assert.equal(await cache.match("/_next/static/chunks/old-0.js"), undefined);
  assert.ok(await cache.match("/_next/static/chunks/old-199.js"));
  const old = (await cache.keys()).filter((key) => key.url.includes("/old-"));
  assert.equal(old.length, 120);

  console.log("service-worker.test.ts: ALL PASSED");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
