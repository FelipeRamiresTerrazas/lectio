// Os dois idiomas andam juntos: nenhum texto do app fica sem inglês, e nenhum português fica solto no código, no banco ou nas notificações.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {novoBanco} from './banco.mjs';

let db; before(async () => { db = await novoBanco('lectio_idioma'); }); after(() => db.fim());
const le = f => readFileSync(new URL('../web/' + f, import.meta.url), 'utf8');
// O módulo de idioma sozinho, como o service worker o vê: sem página.
const abre = (lingua, {cache = null} = {}) => new Function('navigator', 'caches', le('idioma.js') + ';' + le('ingles.js') + ';return Idioma')({language: lingua}, {open: async () => ({match: async () => cache && new Response(cache)})});
const codigo = JSON.parse(spawnSync(process.execPath, ['--expose-internals', fileURLToPath(new URL('textos.cjs', import.meta.url))], {encoding: 'utf8'}).stdout), en = abre('en-US');
const partes = s => (s.match(/\{\d+\}/g) || []).sort().join(), marcas = s => (s.match(/<[^>]*>/g) || []).sort().join();

test('todo texto do código tem inglês, com as mesmas partes e marcas, e não sobra inglês sem uso', () => {
  const usados = Object.keys(codigo.usados); assert.ok(usados.length > 600);
  assert.deepEqual(usados.filter(k => !Object.hasOwn(en.ingles, k)).map(k => `${codigo.usados[k]}: ${k}`), [], 'falta em web/ingles.js');
  assert.deepEqual(Object.keys(en.ingles).filter(k => !Object.hasOwn(codigo.usados, k)), [], 'sobra em web/ingles.js');
  for (const [p, e] of Object.entries({...en.ingles, ...en.DO_BANCO})){ assert.equal(partes(e), partes(p), p); assert.equal(marcas(e), marcas(p), p); assert.equal(/^\s/.test(e), /^\s/.test(p), p); assert.equal(/\s$/.test(e), /\s$/.test(p), p); assert.ok(e.trim(), p); assert.ok(!/[ãõâêôçáéíóú]/i.test(e), e); }
});

test('nenhum português fica no código sem a marca', () => {
  const PODEM = ['Open Library', 'Português', 'sem lista', 'Aã“”', '<svg xmlns', '\u0001×', '[ de ]']; // nomes próprios, o nome do idioma nele mesmo, sinais, a data por extenso só do português e o que nunca vai para a tela
  assert.deepEqual(codigo.soltos.filter(s => !PODEM.some(p => s.split(' ').slice(1).join(' ').startsWith(p))), []);
});

test('toda recusa e toda notificação do banco tem inglês', async () => {
  const fs = await db.sql(`select p.proname, p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'privado')`), textos = new Set();
  const junta = s => [...s.matchAll(/'((?:[^']|'')*)'|\|\|\s*([^'|]+?)\s*(?=\|\|)/g)].map(m => m[1] !== undefined ? m[1].replace(/''/g, "'") : '{0}').join('');
  for (const {proname, prosrc} of fs){
    // O texto deste nasce de pedaços; as frases inteiras são estas, e os pedaços têm de continuar no banco.
    if (proname === 'preparar_aviso' && prosrc.includes('begin')){ for (const p of ["'Terminou '", "'Leu '", "' página de '", "' páginas de '"]) assert.ok(prosrc.includes(p), p); for (const t of ['Terminou {0}', 'Leu {0} página de {0}', 'Leu {0} páginas de {0}']) textos.add(t); continue; }
    for (const m of prosrc.matchAll(/privado\.exige\((?:[^;]*?),\s*('(?:[^']|'')*'(?:\s*\|\|[^;]*)?)\);/gs)) textos.add(junta(m[1]));
    for (const m of prosrc.matchAll(/raise exception '((?:[^'%]|'')+)'/g)) textos.add(m[1]);
    for (const m of prosrc.matchAll(/'(?:titulo|corpo)',((?:'(?:[^']|'')*'|[^',])*?)(?=,\s*'(?:corpo|etiqueta|aparelhos)')/gs)) for (const p of m[1].split(/\bthen\b|\belse\b|\bwhen\b|\bend\b/)) if (/'[^']*[a-zà-ú]{3} [^']*'/i.test(p)) textos.add(junta(p.replace(/\bs\.dias \+ 1/, 'n')));
  }
  assert.ok(textos.size > 50, String(textos.size)); assert.ok([...textos].some(t => t.includes('Day streak')));
  const normal = t => t.replace(/\{0\}/g, '7'), fora = [...textos].filter(t => en.doBanco(normal(t)) === normal(t));
  assert.deepEqual(fora, [], 'falta em DO_BANCO, web/idioma.js');
  assert.equal(en.doBanco('Leu 1 página de Til'), 'Read 1 page of Til'); assert.equal(en.doBanco('Leu 12 páginas de As páginas de ontem'), 'Read 12 pages of As páginas de ontem'); assert.equal(en.doBanco('Terminou Torto arado'), 'Finished Torto arado');
});

test('o idioma vem do aparelho, a escolha manda mais, e o service worker sabe dela', async () => {
  for (const [l, i] of [['pt-BR', 'pt'], ['pt-PT', 'pt'], ['en-GB', 'en'], ['es-AR', 'en'], ['', 'pt']]) assert.equal(abre(l).atual, i, l);
  assert.equal(abre('es-AR').regiao, 'en-US'); assert.equal(abre('en-GB').regiao, 'en-GB'); assert.equal(abre('pt-BR').regiao, 'pt-BR');
  assert.equal(await abre('en-US').noServiceWorker(), 'en'); assert.equal(await abre('en-US', {cache: 'pt'}).noServiceWorker(), 'pt'); assert.equal(await abre('pt-BR', {cache: 'auto'}).noServiceWorker(), 'pt');
  assert.equal(en.doBanco('Você parou na página 40 de Torto arado: edição de {1}.', 'en'), 'You stopped on page 40 of Torto arado: edição de {1}.'); assert.equal(en.doBanco('Leia hoje e chegue a 5 dias de Day streak', 'en'), 'Read today and reach a 5-day Day streak');
  assert.equal(en.doBanco('Uma página já conta.', 'pt'), 'Uma página já conta.'); assert.equal(en.doBanco(undefined, 'en'), undefined);
});

test('ordinais dos dois idiomas', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(en.ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']); assert.equal(abre('pt-BR').ordinal(2), '2º');
});
