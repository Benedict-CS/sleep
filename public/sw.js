const CACHE_NAME = "sleep-pwa-v15";
// 每次部署的 /_next/static 檔名都不同；限制快取筆數避免同一版本內無限累積
const MAX_STATIC_ENTRIES = 120;
const OFFLINE_URL = "/offline.html";
// 這些頁面的 HTML 只是靜態外殼，不含任何帳號或睡眠資料，可以存下來離線開啟
const PAGE_PATHS = ["/", "/calendar", "/analytics", "/settings"];

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  // 預先快取的檔案、頁面外殼與它們需要的檔案不參與淘汰，維持離線可用
  // （共用的 JS 每次部署檔名不變，會是最舊的一批，只看順序會先被刪掉）
  const keep = new Set(PRECACHE_URLS.concat(PAGE_PATHS));
  for (const path of PAGE_PATHS) {
    const saved = await cache.match(path);
    if (saved) assetsOf(await saved.text()).forEach((asset) => keep.add(asset));
  }
  const trimmable = keys.filter((key) => !keep.has(new URL(key.url).pathname));
  // keys() 依加入順序回傳，先刪最舊的
  await Promise.all(
    trimmable
      .slice(0, Math.max(0, trimmable.length - maxEntries))
      .map((key) => cache.delete(key))
  );
}
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
];

/** 頁面需要的 JS / CSS 檔（含寫在頁面資料裡、沒有 /_next/ 開頭的路徑） */
function assetsOf(html) {
  const found = html.match(/static\/(?:chunks|css)\/[^"'\\?\s]+\.(?:js|css)/g) || [];
  return Array.from(new Set(found)).map((path) => "/_next/" + path);
}

/** layout 檔名含版本號，每次部署都不同，用來判斷頁面是不是同一版 */
function buildOf(html) {
  const match = html.match(/app\/layout-[^"'\\]+\.js/);
  return match ? match[0] : "";
}

/** 存下頁面與它需要的檔案；檔案沒存齊就不存頁面 */
async function savePage(cache, path, response) {
  const html = await response.clone().text();
  await Promise.all(
    assetsOf(html).map(async (asset) => {
      if (!(await cache.match(asset))) await cache.add(asset);
    })
  );
  await cache.put(path, response);
}

/** 線上開啟頁面後，存下這一頁；其他主要頁面每個版本只補抓一次 */
async function savePages(path, response) {
  const cache = await caches.open(CACHE_NAME);
  const build = buildOf(await response.clone().text());
  await savePage(cache, path, response);
  for (const other of PAGE_PATHS) {
    if (other === path) continue;
    const saved = await cache.match(other);
    if (saved && buildOf(await saved.text()) === build) continue;
    const fresh = await fetch(other);
    if (fresh.ok && !fresh.redirected) await savePage(cache, other, fresh);
  }
  await trimCache(CACHE_NAME, MAX_STATIC_ENTRIES);
}

/** 安裝時存下頁面（失敗的話，頁面載入後會通知補存）；已存過就不再連網 */
async function saveFirstPages() {
  const cache = await caches.open(CACHE_NAME);
  if (await cache.match("/")) return;
  const response = await fetch("/");
  if (response.ok && !response.redirected) await savePages("/", response);
}

/** 離線：檔案齊全才給已存的頁面，否則會卡在載入畫面，改給離線說明頁 */
async function offlineResponse(path) {
  const cache = await caches.open(CACHE_NAME);
  const saved =
    PAGE_PATHS.indexOf(path) === -1 ? undefined : await cache.match(path);
  if (saved) {
    const assets = await Promise.all(
      assetsOf(await saved.clone().text()).map((asset) => cache.match(asset))
    );
    if (assets.every(Boolean)) return saved;
  }
  return (
    (await cache.match(OFFLINE_URL)) ||
    new Response("離線狀態，請連線後重試。", {
      status: 503,
      statusText: "Offline",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    })
  );
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      // 換快取版本時，啟用後會刪掉舊快取；先存好頁面，更新完馬上離線也打得開
      .then(() => saveFirstPages().catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter(
              (name) => name.startsWith("sleep-pwa-") && name !== CACHE_NAME
            )
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "save-pages") {
    event.waitUntil(saveFirstPages().catch(() => {}));
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    request.headers.get("RSC") === "1" ||
    url.searchParams.has("_rsc")
  ) {
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.json"
  ) {
    event.respondWith(
      caches.match(request).then(
        (cachedResponse) =>
          cachedResponse ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              event.waitUntil(
                caches
                  .open(CACHE_NAME)
                  .then((cache) => cache.put(request, copy))
                  .then(() => trimCache(CACHE_NAME, MAX_STATIC_ENTRIES))
                  .catch(() => {})
              );
            }
            return response;
          })
      ).catch(
        () =>
          new Response("", {
            status: 503,
            statusText: "Offline",
          })
      )
    );
    return;
  }

  if (request.mode !== "navigate") return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (
          response.ok &&
          !response.redirected &&
          PAGE_PATHS.indexOf(url.pathname) !== -1
        ) {
          event.waitUntil(
            savePages(url.pathname, response.clone()).catch(() => {})
          );
        }
        return response;
      })
      .catch(() => offlineResponse(url.pathname))
  );
});
