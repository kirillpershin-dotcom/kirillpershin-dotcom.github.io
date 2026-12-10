const SHELL_CACHE = "pedicat-shell-bf1b0499e08c434fab21";
const SHELL_FILES = ["index.html","assets/about-OTufRmf_.js","assets/arrow-left-Bwl96YB7.js","assets/assessment-results-eWsOmZwu.js","assets/assessment-results-page-6rrGd2OR.js","assets/assessment-run-DWD9iwCx.js","assets/backup-CXf0oPQ4.js","assets/child-detail-DlEW1B0_.js","assets/fms-rating-picker-B_nZG_1t.js","assets/index-BZBgH0oN.css","assets/index-BuV3_KVD.js","assets/new-assessment-PR5hEXqz.js","assets/parent-assessment-BFW3NqU2.js","assets/portable-backup-Bt1Ztf5e.js","assets/progress-BmKg2-n3.js","assets/radio-group-CUVK29eV.js","assets/upload-CvJVhuNJ.js","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon-16.png","favicon-32.png"];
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
