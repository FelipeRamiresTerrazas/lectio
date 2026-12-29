// Guarda o app no aparelho para ele abrir sem internet. Gerado por ferramentas/preparar.mjs: não editar em web/sw.js.
const VERSAO = 'lectio-17be26ab0c70', CASCA = ["./","aparencia.js","app.js","avatares.js","config.js","dados.js","desenhos.js","estilo.css","fontes/figtree.woff2","fontes/google-sans.woff2","fontes/literata-italico.woff2","fontes/literata.woff2","fontes/marcellus.woff2","icones/192.png","icones/512.png","icones/apple-180.png","icones/lectio.svg","icones/mascara-512.png","icones/selo-96.png","manifest.webmanifest","post.js","vendor/supabase.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lectio-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // dados e fotos vão sempre à rede
  // A casca inteira vem da mesma versão; uma versão nova entra na próxima abertura.
  e.respondWith(caches.open(VERSAO).then(async c => (e.request.mode === 'navigate' ? await c.match('./') : await c.match(e.request, {ignoreSearch: true})) || fetch(e.request)));
});

// Notificações: sempre mostra algo, porque o iPhone corta a permissão de quem recebe um aviso e não mostra.
self.addEventListener('push', e => {
  let d = {}; try{ d = e.data.json(); }catch{}
  e.waitUntil(self.registration.showNotification(d.titulo || 'Paginatim', {body: d.corpo || 'Tem leitura nova no grupo.', lang: 'pt-BR', icon: 'icones/192.png', badge: 'icones/selo-96.png', ...(d.etiqueta && {tag: d.etiqueta, renotify: true})}));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(js => {
    const j = js.find(j => j.url.startsWith(self.registration.scope)); // o domínio tem outros sites
    if (!j) return self.clients.openWindow(self.registration.scope + '#grupo');
    j.postMessage({abre: 'grupo'}); return j.focus();
  }));
});
