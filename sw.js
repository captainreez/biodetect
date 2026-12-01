// Service worker: menyimpan aplikasi dan model di HP agar tetap jalan saat offline.
const VERSI = "biodetect-v2";
const INTI = ["./", "index.html", "dashboard.html", "app.js", "dashboard.js", "fb.js", "config.js", "style.css", "manifest.json", "icon.svg"];
const LUAR_CACHE = ["cdn.jsdelivr.net", "www.gstatic.com", "teachablemachine.withgoogle.com", "storage.googleapis.com"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSI).then((c) => c.addAll(INTI)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== VERSI).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // File aplikasi: ambil versi terbaru dari internet, bila offline pakai simpanan
    e.respondWith(fetch(e.request)
      .then((r) => { const salin = r.clone(); caches.open(VERSI).then((c) => c.put(e.request, salin)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else if (LUAR_CACHE.some((h) => url.hostname === h)) {
    // Pustaka dan model: pakai simpanan bila ada (cepat & offline), selain itu ambil lalu simpan
    e.respondWith(caches.match(e.request).then((ada) => ada || fetch(e.request).then((r) => {
      if (r.ok || r.type === "opaque") { const salin = r.clone(); caches.open(VERSI).then((c) => c.put(e.request, salin)); }
      return r;
    })));
  }
  // Permintaan lain (mis. ke Firestore) dibiarkan lewat apa adanya
});
