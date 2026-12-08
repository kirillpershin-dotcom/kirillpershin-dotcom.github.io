const SHELL_CACHE = "pedicat-shell-430bd50f1df45c9a8a79";
const SHELL_FILES = ["index.html","assets/about-D_kMTZkl.js","assets/arrow-left-CZJsIypN.js","assets/assessment-results-CpnDU6_F.js","assets/assessment-results-page-6NxSZpa1.js","assets/assessment-run-D2PsAd77.js","assets/child-detail-D7SpXjiU.js","assets/fms-rating-picker-CEH_gqkt.js","assets/index-B-sG4eZs.js","assets/index-BuyNeEqv.css","assets/new-assessment-CciFNQDQ.js","assets/parent-assessment--3emEr63.js","assets/portable-backup-DTRShDx7.js","assets/progress-gUlJ9qQQ.js","assets/radio-group-BxItv0o_.js","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon-16.png","favicon-32.png"];
const shell = new URL("index.html", self.registration.scope);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL_FILES.map((file) => new Request(new URL(file, self.registration.scope), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("pedicat-shell-") && key !== SHELL_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (path === "api" || path.startsWith("api/")) return;
  if (request.mode === "navigate" && (path === "" || path === "index.html")) {
    event.respondWith(caches.open(SHELL_CACHE).then(async (cache) => await cache.match(shell) || fetch(request)));
  } else if (SHELL_FILES.includes(path)) {
    event.respondWith(caches.open(SHELL_CACHE).then(async (cache) => await cache.match(request) || fetch(request)));
  }
});
