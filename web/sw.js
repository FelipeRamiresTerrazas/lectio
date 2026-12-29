// Guarda o app no aparelho para ele abrir sem internet. Gerado por ferramentas/preparar.mjs: não editar em web/sw.js.
const VERSAO = 'lectio-0c0760d56144', CASCA = ["./","app.js","config.js","dados.js","desenhos.js","estilo.css","fontes/figtree.woff2","fontes/google-sans.woff2","fontes/literata-italico.woff2","fontes/literata.woff2","fontes/marcellus.woff2","icones/192.png","icones/512.png","icones/apple-180.png","icones/lectio.svg","icones/mascara-512.png","manifest.webmanifest","vendor/supabase.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lectio-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // dados e fotos vão sempre à rede
  // A casca inteira vem da mesma versão; uma versão nova entra na próxima abertura.
  e.respondWith(caches.open(VERSAO).then(async c => (e.request.mode === 'navigate' ? await c.match('./') : await c.match(e.request, {ignoreSearch: true})) || fetch(e.request)));
});
