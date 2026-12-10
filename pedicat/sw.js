const SHELL_CACHE = "pedicat-shell-09a1e9592cb25f67b578";
const SHELL_FILES = ["index.html","assets/about-BkDsnsZo.js","assets/arrow-left-Cp3Ci4VZ.js","assets/assessment-results-B_htKdNh.js","assets/assessment-results-page-DWKHTnBb.js","assets/assessment-run-DCEhQ5o2.js","assets/backup-LJwuDdiN.js","assets/child-detail-D3NT-9RH.js","assets/fms-rating-picker-DRXUYN-x.js","assets/index-BZBgH0oN.css","assets/index-CIGpWbY2.js","assets/new-assessment-DmOzTWXy.js","assets/parent-assessment-D4zanz1P.js","assets/portable-backup-DiKiKhJh.js","assets/progress-Bo9RN0ML.js","assets/radio-group-l0eQoOTe.js","assets/upload-B4OGe1ip.js","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon-16.png","favicon-32.png"];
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
