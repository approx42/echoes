/* Echoes offline worker: the app opens without a connection; Google sign-in and Drive always go to the network. */
const VERSION = "echoes-v12";
const SHELL = ["./", "index.html", "manifest.webmanifest", "privacy.html", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
const OPTIONAL = [];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" }))).then(() => Promise.all(OPTIONAL.map(u => c.add(u).catch(() => {}))))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const NEVER_CACHE = /(^|\.)googleapis\.com$|(^|\.)google\.com$/;
const FONT_HOSTS = /^fonts\.(googleapis|gstatic)\.com$/;

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Fonts: keep a copy so the page looks right offline
  if (FONT_HOSTS.test(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(req);
      const fresh = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || fresh;
    }));
    return;
  }
  if (NEVER_CACHE.test(url.hostname) || url.origin !== location.origin) return;

  // The page itself: always ask GitHub for the newest version when online (give up after 3 s), saved copy otherwise
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      try {
        const r = await Promise.race([fetch(req, { cache: "no-cache" }), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 3000))]);
        if (r.ok) c.put("index.html", r.clone());
        return r;
      } catch (err) {
        return (await c.match("index.html")) || (await c.match("./")) || Response.error();
      }
    })());
    return;
  }

  // Icons and other files: saved copy first, refreshed in the background
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req);
    const fresh = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || fresh;
  }));
});
