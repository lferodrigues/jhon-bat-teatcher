// Service worker do Jhon Bat: deixa o app instalável e abre rápido.
// Páginas: rede primeiro (sempre a versão nova), com cópia salva para quando cair a internet.
// Arquivos estáticos: devolve a cópia salva e atualiza por trás. As chamadas /api nunca passam por aqui.
const VERSAO = 'jhonbat-app-v1';
const BASE = ['/login', '/app', '/css/style.css', '/manifest.webmanifest', '/img/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(BASE)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('jhonbat-app-') && k !== VERSAO).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.searchParams.has('jb_parte')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => {
      const copia = r.clone();
      if (r.ok) caches.open(VERSAO).then((c) => c.put(url.pathname, copia));
      return r;
    }).catch(() => caches.match(url.pathname).then((r) => r || caches.match('/login'))));
    return;
  }
  if (/\.(css|js|png|svg|webp|woff2?|webmanifest)$/.test(url.pathname) && !url.pathname.includes('/vendor/')) {
    e.respondWith(caches.open(VERSAO).then(async (c) => {
      const salvo = await c.match(req);
      const novo = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => salvo);
      return salvo || novo;
    }));
  }
});
