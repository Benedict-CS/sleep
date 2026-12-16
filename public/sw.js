const CACHE_NAME = "sleep-pwa-v13";
// 每次部署的 /_next/static 檔名都不同；限制快取筆數避免同一版本內無限累積
const MAX_STATIC_ENTRIES = 120;

function trimCache(cacheName, maxEntries) {
  return caches.open(cacheName).then((cache) =>
    cache.keys().then((keys) => {
      // 預先快取的圖示與 manifest 不參與淘汰，維持離線可用
      const trimmable = keys.filter(
        (key) => PRECACHE_URLS.indexOf(new URL(key.url).pathname) === -1
      );
      if (trimmable.length <= maxEntries) return;
      // keys() 依加入順序回傳，先刪最舊的
      return Promise.all(
        trimmable
          .slice(0, trimmable.length - maxEntries)
          .map((key) => cache.delete(key))
      );
    })
  );
}
const PRECACHE_URLS = [
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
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
      .catch(async () => {
        return new Response("離線狀態，請連線後重試。", {
          status: 503,
          statusText: "Offline",
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })
  );
});
