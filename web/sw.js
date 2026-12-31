// Guarda o app no aparelho para ele abrir sem internet. Gerado por ferramentas/preparar.mjs: não editar em web/sw.js.
const VERSAO = 'lectio-dcc2cd6c231a', CASCA = ["./","aparencia.js","app.js","avatares.js","confetes.js","config.js","dados.js","desenhos.js","estatisticas.js","estilo.css","fontes/figtree.woff2","fontes/google-sans.woff2","fontes/literata-italico.woff2","fontes/literata.woff2","fontes/marcellus.woff2","goodreads.js","icones/192.png","icones/512.png","icones/apple-180.png","icones/lectio.svg","icones/mascara-512.png","icones/selo-96.png","idioma.js","ingles.js","manifest.webmanifest","post.js","premium.js","teclado.js","vendor/supabase.js","versao.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lectio-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // dados e fotos vão sempre à rede
  // O manifesto vem da rede: é dele que o celular tira nome, ícone e cor na hora de instalar. A cópia serve só sem internet.
  if (u.pathname.endsWith('/manifest.webmanifest')) return e.respondWith((async () => {
    const guardado = () => caches.open(VERSAO).then(c => c.match(e.request, {ignoreSearch: true}));
    try{ const r = await Promise.race([fetch(e.request, {cache: 'no-cache'}), new Promise((_, nao) => setTimeout(nao, 5000, new Error('demorou')))]); return r.ok ? r : await guardado() || r; }catch(x){ const c = await guardado(); if (c) return c; throw x; }
  })());
  // A casca inteira vem da mesma versão; quando chega uma nova, a página troca sozinha (web/versao.js).
  e.respondWith(caches.open(VERSAO).then(async c => (e.request.mode === 'navigate' ? await c.match('./') : await c.match(e.request, {ignoreSearch: true})) || fetch(e.request)));
});

importScripts('idioma.js?' + VERSAO); // com a versão no endereço, nunca vem um guardado de antes
// Notificações: sempre mostra algo, porque o iPhone corta a permissão de quem recebe um aviso e não mostra.
self.addEventListener('push', e => {
  let d = {}; try{ d = e.data.json(); }catch{}
  // Os avisos saem do servidor em português; cada aparelho mostra no idioma dele.
  e.waitUntil(Idioma.noServiceWorker().then(i => self.registration.showNotification(Idioma.doBanco(d.titulo, i) || 'Paginatim', {body: Idioma.doBanco(d.corpo || 'Ainda dá tempo de ler hoje.', i), lang: i === 'en' ? 'en' : 'pt-BR', icon: 'icones/192.png', badge: 'icones/selo-96.png', data: {abre: ['denuncias', 'hoje'].includes(d.abre) ? d.abre : 'grupo'}, ...(d.etiqueta && {tag: d.etiqueta, renotify: true})})));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const abre = e.notification.data?.abre || 'grupo';
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(js => {
    const j = js.find(j => j.url.startsWith(self.registration.scope)); // o domínio tem outros sites
    if (!j) return self.clients.openWindow(self.registration.scope + '#' + abre);
    j.postMessage({abre}); return j.focus();
  }));
});
