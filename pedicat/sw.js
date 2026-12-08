const SHELL_CACHE = "pedicat-shell-297d76a4008db0be3fab";
const SHELL_FILES = ["index.html","assets/about-CAUJGIla.js","assets/arrow-left-DS7p7Ff5.js","assets/assessment-results-a8uaJ9gz.js","assets/assessment-results-page-CwXqn-eA.js","assets/assessment-run-BEM86TR7.js","assets/backup-CfytjaOc.js","assets/child-detail-B4XHH-tO.js","assets/fms-rating-picker-DtZedTVH.js","assets/index-BAQMDmp2.css","assets/index-hrbHAy6P.js","assets/new-assessment-McO07oHw.js","assets/parent-assessment-CbMu1MtS.js","assets/portable-backup-BfxGp5t0.js","assets/progress-DyxtOtDY.js","assets/radio-group-JUm-FBf-.js","assets/upload-Cl2BV6gk.js","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon-16.png","favicon-32.png"];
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
