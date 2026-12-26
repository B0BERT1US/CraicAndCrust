// Craic & Crust service worker.
// Network first, so menu and app changes show up straight away. If the signal's slow or gone it uses the copy saved on the phone.
const CACHE = 'cc-v3', ART = 'cc-art-1';
const SHELL = ['./', './index.html', './config.js', './manifest.webmanifest', './logo.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
const LIB = /^https:\/\/(www\.gstatic\.com\/firebasejs\/10\.12\.2|fonts\.googleapis\.com|fonts\.gstatic\.com)\//; // these never change, so the saved copy is always right

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== ART).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const save = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); } return res; };
const saved = req => caches.match(req, { ignoreSearch: true });
let slowTill = 0; // once one thing's been slow, don't wait as long for the rest

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (LIB.test(req.url)) return e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => save(req, res))));
  if (new URL(req.url).origin !== self.location.origin) return; // the database and alerts go straight through
  const page = req.mode === 'navigate', net = fetch(page ? req.url : req, { cache: 'no-cache' }).then(res => save(req, res));
  const slow = new Promise(r => setTimeout(r, Date.now() < slowTill ? 400 : 3500)).then(() => saved(req)).then(hit => { if (hit) slowTill = Date.now() + 30000; return hit || net; });
  net.then(() => { slowTill = 0; }, () => {});
  e.respondWith(Promise.race([net, slow]).catch(() => saved(req).then(hit => hit || (page ? saved('./index.html') : Response.error()))));
});

// ---------- phone alerts ----------
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil((async () => {
    let old = []; try { old = d.group ? (await self.registration.getNotifications()).filter(n => n.data && n.data.group === d.group) : []; } catch {}
    await self.registration.showNotification(d.title || 'Craic & Crust', { body: d.body || 'Open the app to see what has changed.', icon: './icon-192.png', data: { hash: d.hash || '', group: d.group || '' } });
    old.forEach(n => n.close()); // only the newest one for each order, so they don't pile up
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const hash = (e.notification.data && e.notification.data.hash) || '';
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => c.url.startsWith(self.registration.scope));
    if (!open) return self.clients.openWindow('./' + hash);
    try { await open.focus(); } catch {}
    if (hash) open.postMessage({ go: hash });
  })());
});
