/* Service worker: network first with a 4 s limit, then the copy from the last visit. Keeps the app shell and encrypted
   content only: never a plain content file, never anything from another site (PDFs included).
   VERSION names the shell cache: change it with every deployment of the shell (the build may replace the line). */
const VERSION = "2026-12-02.0718";
const SHELL = "mathshub-shell-" + VERSION, CONTENT = "mathshub-content", WAIT = 4000;
const FILES = ["./", "css/app.css", "icon.svg", "manifest.webmanifest", "vendor/marked.min.js", "vendor/mathjax/tex-svg-full.js",
  ...["early", "main", "app", "core", "util", "expr", "answers", "reading", "marking", "store", "data", "readiness", "router", "terms", "plots", "questions", "lesson", "notes", "tests", "papers", "pack", "lock", "idb", "today", "course", "readpage", "marks", "refpage", "datapage"].map(f => `js/${f}.js`)];
const at = path => new URL(path, self.registration.scope).href;

self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  await c.addAll(FILES.map(f => new Request(at(f), { cache: "reload" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("mathshub-shell-") && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

// which cache a request belongs to, and under which address it is kept; null: leave it to the browser
function place(req) {
  const u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== self.location.origin || /\.pdf$/i.test(u.pathname)) return null;
  if (u.pathname.endsWith(".json.enc")) return [CONTENT, u.origin + u.pathname];
  if (req.mode === "navigate") return u.href.startsWith(self.registration.scope) && (u.pathname.endsWith("/") || u.pathname.endsWith("/index.html")) ? [SHELL, at("./")] : null; // hosts redirect index.html to the folder
  const key = u.origin + u.pathname;
  return FILES.some(f => at(f) === key) ? [SHELL, key] : null;
}
self.addEventListener("fetch", e => {
  const p = place(e.request);
  if (!p) return;
  const [name, key] = p;
  e.respondWith((async () => {
    const cache = await caches.open(name);
    const net = fetch(e.request).then(r => { if (r.status === 200 && r.type === "basic" && !r.redirected && !(name === CONTENT && /^text\/html/i.test(r.headers.get("content-type") || ""))) e.waitUntil(cache.put(key, r.clone()).catch(() => {})); return r; });
    let timer;
    const late = new Promise(ok => { timer = setTimeout(ok, WAIT, "late"); });
    const first = await Promise.race([net.catch(() => "failed"), late]);
    clearTimeout(timer);
    if (first instanceof Response && (first.ok || first.status === 404 || first.type === "opaqueredirect")) return first;
    const kept = await cache.match(key);
    if (kept) { net.catch(() => {}); return kept; }
    return first instanceof Response ? first : net;
  })());
});
