/* Permite instalar la app en el celular y que abra rápido.
 * - Archivos con versión (?v=…), imágenes y plantillas: se guardan en el celular y se usan de ahí
 *   (al publicar una versión nueva cambia el ?v= y se bajan de nuevo).
 * - La página (index.html): primero la red, con límite de tiempo; sin señal, la copia guardada.
 * - Los datos nunca pasan por aquí (van a Google con POST).
 */
const CACHE = 'cerebro-vime-v3';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
function guardarEn(req, r) { if (r && r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); } return r; }
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const fijo = /[?&]v=/.test(u.search) || /\/(img|marca)\/|\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(u.pathname);
  if (fijo) {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => guardarEn(e.request, r))));
    return;
  }
  e.respondWith(new Promise(ok => {
    let listo = false;
    const desdeCache = () => caches.match(e.request).then(m => { if (m && !listo) { listo = true; ok(m); } return m; });
    const t = setTimeout(desdeCache, 4000); // red lenta: abre con la copia y la actualiza por detrás
    fetch(e.request).then(r => { clearTimeout(t); guardarEn(e.request, r); if (!listo) { listo = true; ok(r); } })
      .catch(() => { clearTimeout(t); desdeCache().then(m => { if (!m && !listo) { listo = true; ok(Response.error()); } }); });
  }));
});
