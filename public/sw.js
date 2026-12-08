const CACHE_NAME = "sleep-pwa-v10";
const PRECACHE_URLS = [
  "/",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
  "/calendar",
  "/analytics",
  "/import",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch((err) => {
        console.warn("Precache failed for some assets:", err);
      });
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => {
            if (name !== CACHE_NAME) {
              return caches.delete(name);
            }
          })
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== location.origin ||
    url.pathname.startsWith("/api/")
  ) {
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(request)
          .then((networkResponse) => {
            if (networkResponse.status === 200) {
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, responseToCache);
              });
            }
            return networkResponse;
          })
          .catch(() => new Response("", { status: 503, statusText: "Offline" }));
      })
    );
    return;
  }

  const isRSC = request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  const cleanUrl = new URL(url.href);
  cleanUrl.searchParams.delete("_rsc");
  const rscFallbackKey = `${cleanUrl.origin}${cleanUrl.pathname}${
    cleanUrl.search ? `${cleanUrl.search}&` : "?"
  }__sw_rsc=1`;

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          const rscCopy = isRSC ? networkResponse.clone() : null;
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
            if (rscCopy) {
              cache.put(rscFallbackKey, rscCopy);
            }
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) return cachedResponse;

        if (isRSC) {
          const rscCached =
            (await caches.match(rscFallbackKey)) ||
            (await caches.match(cleanUrl.toString())) ||
            (await caches.match(url.pathname));
          if (rscCached) return rscCached;
        }

        if (request.mode === "navigate") {
          const pageMatch =
            (await caches.match(cleanUrl.toString())) ||
            (await caches.match(url.pathname)) ||
            (await caches.match("/"));
          if (pageMatch) return pageMatch;
        }

        return new Response("離線狀態", { status: 503, statusText: "Offline" });
      })
  );
});
