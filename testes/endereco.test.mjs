// O app mora numa pasta de um domínio que divide com outros sites (github.io/lectio/): não pode mexer no que é deles.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync, existsSync} from 'node:fs';
const le = p => readFileSync(new URL('../web/' + p, import.meta.url), 'utf8'), PASTA = 'https://exemplo.github.io/lectio/';

// Um service worker de mentira, com caches do domínio inteiro, como no navegador.
function trabalhador(nomes, language = 'pt-BR'){
  const ouve = {}, guardados = new Map(nomes.map(n => [n, new Map()])), abs = r => new URL(r.url || r, PASTA).href;
  const caches = {keys: async () => [...guardados.keys()], delete: async n => guardados.delete(n), open: async n => { if (!guardados.has(n)) guardados.set(n, new Map()); const m = guardados.get(n);
    return {addAll: async rs => rs.forEach(r => m.set(abs(r), 'cópia de ' + abs(r))), match: async (r, o) => { const u = new URL(abs(r)); if (o?.ignoreSearch) u.search = ''; return m.get(u.href); }}; }};
  const mostrados = [], janelas = [], abertas = [], pedidos = [], rede = {};
  const self = {addEventListener: (t, f) => ouve[t] = f, skipWaiting(){}, registration: {scope: PASTA, showNotification: async (t, o) => { mostrados.push([t, o]); }}, clients: {claim(){}, matchAll: async () => janelas, openWindow: async u => { abertas.push(u); }}};
  const mundo = vm.createContext({self, navigator: {language}, importScripts: f => vm.runInContext(le(f.split('?')[0]), mundo), caches, location: new URL('sw.js', PASTA), URL, fetch: async (r, o) => { pedidos.push([r.url || r, o?.cache]); if (rede.caiu) throw new Error('sem rede'); return rede.resposta || 'rede'; }, setTimeout, Request: class { constructor(u){ this.url = new URL(u, PASTA).href; } }}); vm.runInContext(le('sw.js'), mundo);
  return {guardados, pedidos, rede, mostrados, janelas, abertas, dispara: (t, x) => new Promise((ok, erro) => ouve[t]({...x, waitUntil: p => p.then(ok, erro)})), vive: t => new Promise((ok, erro) => ouve[t]({waitUntil: p => p.then(ok, erro)})), pede: async (url, mode = 'no-cors') => { let r; ouve.fetch({request: {url, method: 'GET', mode}, respondWith: p => r = p}); return r; }};
}

test('a cópia do app fica na pasta dele e não apaga a dos vizinhos', async () => {
  const t = trabalhador(['historia-v3', 'lectio-velha']); await t.vive('install'); await t.vive('activate');
  const nomes = [...t.guardados.keys()]; assert.ok(nomes.includes('historia-v3')); assert.ok(!nomes.includes('lectio-velha')); assert.equal(nomes.length, 2);
  const casca = [...t.guardados.get(nomes.find(n => n.startsWith('lectio-'))).keys()]; assert.ok(casca.length > 10); assert.ok(casca.every(u => u.startsWith(PASTA)));
  for (const u of casca) if (u !== PASTA) assert.ok(existsSync(new URL('../web/' + u.slice(PASTA.length), import.meta.url)), u);
  assert.equal(await t.pede(PASTA + '?code=abc', 'navigate'), 'cópia de ' + PASTA); assert.equal(await t.pede(PASTA + 'app.js'), `cópia de ${PASTA}app.js`);
  assert.equal(await t.pede('https://x.supabase.co/rest/v1/rpc/carregar'), undefined);
});

test('instalado, o app se identifica pela própria pasta', () => {
  const m = JSON.parse(le('manifest.webmanifest')), inicio = new URL(m.start_url, PASTA + 'manifest.webmanifest').href;
  assert.equal(inicio, PASTA); assert.equal(new URL(m.scope, PASTA + 'manifest.webmanifest').href, PASTA);
  // "id" é lido a partir da raiz do domínio, então "./" viraria o domínio inteiro; sem ele, vale start_url
  assert.equal(m.id, undefined);
});

test('nada nos arquivos começa na raiz do domínio, e o que fica no aparelho leva o nome do app', () => {
  assert.doesNotMatch(le('index.html'), /(src|href)="\//); assert.doesNotMatch(le('estilo.css'), /url\(["']?\//);
  const js = le('dados.js') + le('app.js'); assert.doesNotMatch(js, /localStorage\.clear|sessionStorage|document\.cookie|indexedDB/);
  assert.match(js, /storageKey: 'lectio:/); for (const l of js.matchAll(/localStorage\.\w+\(([^)]*)/g)) assert.match(l[1], /^'lectio:'/);
});

test('notificação: sempre mostra algo, e o toque abre o app, nunca o site vizinho', async () => {
  const t = trabalhador([]), n = {close(){}}; await t.dispara('push', {data: {json: () => ({titulo: 'Ana', corpo: 'Leu 12 páginas de Iracema', etiqueta: 'abc'})}}); await t.dispara('push', {data: null});
  assert.equal(t.mostrados[0][0], 'Ana'); assert.equal(t.mostrados[0][1].tag, 'abc'); assert.equal(t.mostrados[1][0], 'Paginatim'); assert.ok(t.mostrados[1][1].body); assert.equal(t.mostrados[1][1].renotify, undefined); // sem etiqueta, "renotify" dá erro
  for (const k of ['icon', 'badge']) assert.ok(existsSync(new URL('../web/' + t.mostrados[0][1][k], import.meta.url)), k);
  const vizinho = {url: 'https://exemplo.github.io/historia/', focus(){ assert.fail('focou o vizinho'); }}; t.janelas.push(vizinho); await t.dispara('notificationclick', {notification: n}); assert.deepEqual(t.abertas, [PASTA + '#grupo']);
  const recados = []; let foco = 0; t.janelas.push({url: PASTA + '#hoje', focus: async () => { foco++; }, postMessage: x => recados.push(x.abre)}); await t.dispara('notificationclick', {notification: n}); assert.deepEqual([recados, foco, t.abertas.length], [['grupo'], 1, 1]);
  await t.dispara('notificationclick', {notification: {...n, data: {abre: 'denuncias'}}}); assert.equal(recados.at(-1), 'denuncias');
});

test('notificação no idioma do aparelho, e a escolha feita no app manda mais', async () => {
  const lembra = async t => { await t.dispara('push', {data: {json: () => ({titulo: 'Leia hoje e chegue a 5 dias de Day streak', corpo: 'Você parou na página 40 de Emma.', etiqueta: 'lembrete', abre: 'hoje'})}}); await t.dispara('push', {data: null}); return t.mostrados.map(([a, o]) => [a, o.body, o.lang]); };
  assert.deepEqual(await lembra(trabalhador([], 'en-US')), [['Read today and reach a 5-day Day streak', 'You stopped on page 40 of Emma.', 'en'], ['Paginatim', 'There’s still time to read today.', 'en']]);
  assert.equal((await lembra(trabalhador([])))[0][1], 'Você parou na página 40 de Emma.');
  const t = trabalhador(['paginatim-idioma', 'lectio-velha'], 'en-US'); t.guardados.get('paginatim-idioma').set(PASTA + 'idioma', {text: async () => 'pt'}); await t.vive('activate'); assert.deepEqual([...t.guardados.keys()], ['paginatim-idioma']); assert.equal((await lembra(t))[0][2], 'pt-BR');
});

test('o manifesto vem da rede, para instalar já com o nome novo; a cópia só entra sem internet ou com erro', async () => {
  const t = trabalhador([]), m = PASTA + 'manifest.webmanifest'; await t.vive('install'); t.pedidos.length = 0;
  t.rede.resposta = {ok: true, nome: 'novo'}; assert.equal((await t.pede(m)).nome, 'novo'); assert.deepEqual(t.pedidos, [[m, 'no-cache']]);
  t.rede.resposta = {ok: false}; assert.equal(await t.pede(m), 'cópia de ' + m); t.rede.caiu = true; assert.equal(await t.pede(m), 'cópia de ' + m); assert.equal(await t.pede(PASTA, 'navigate'), 'cópia de ' + PASTA);
});

test('nenhuma ação da tela tem o mesmo nome de outra: a segunda engoliria a primeira', () => {
  const js = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'), corpo = js.slice(js.indexOf('const acoes = {')), nomes = [...corpo.slice(0, corpo.indexOf('\n};')).matchAll(/(?:^  |(?<=[,}] ))(?:async )?([a-zA-Z]+)(?=\([^)]*\)\{|: (?:async )?(?:\(|[a-zA-Z]+ =>))/gm)].map(m => m[1]);
  assert.ok(nomes.length > 60); assert.deepEqual(nomes.filter((n, i) => nomes.indexOf(n) !== i), []);
});
