const SHELL_CACHE = "pedicat-shell-20da0998f778e2f8a7ff";
const SHELL_FILES = ["index.html","assets/about-C1qCU2Mo.js","assets/arrow-left-CaW2692k.js","assets/assessment-results-CtDJljf8.js","assets/assessment-results-page-B-NZr9Gg.js","assets/assessment-run-BXUVpNz3.js","assets/backup-DrMKSzl6.js","assets/child-detail-Cjz5oSh9.js","assets/fms-rating-picker-DWmf4DP0.js","assets/index-CJUgLriw.js","assets/index-D7lPHUPf.css","assets/new-assessment-C__MTC4K.js","assets/parent-assessment-DP7v8NaG.js","assets/portable-backup-DL23nh9g.js","assets/progress-RU7Vjl9R.js","assets/radio-group-D9_P6rdT.js","assets/upload-WjFgxtbG.js","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon-16.png","favicon-32.png"];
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
