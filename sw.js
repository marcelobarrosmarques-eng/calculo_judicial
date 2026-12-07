/* Service worker: rede primeiro (para receber novas versões dos dados), cópia local quando offline. */
const CACHE = 'sicom-atualizacao-v1';
const ARQUIVOS = ['./', 'index.html', 'css/estilo.css', 'js/decimal.js', 'js/motor.js', 'js/dados.js', 'js/app.js', 'data/dados-oficiais.js', 'data/perfis.js'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
