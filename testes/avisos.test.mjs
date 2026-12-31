// Quem recebe o aviso de leitura e o lembrete das 20h, quando, e com que texto; e a cifra, com o exemplo oficial da RFC 8291.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {novoBanco, sp} from './banco.mjs';
import {cifra, de64, em64, novoPar, selo} from '../supabase/functions/avisar/envio.ts';

let db; before(async () => { db = await novoBanco('lectio_avisos'); }); after(() => db.fim());
const CHAVE = 'B' + 'a'.repeat(86), SEGREDO = 's'.repeat(22), DIA = '2027-02-03';
const end = n => `https://fcm.googleapis.com/fcm/send/${n}`;
const liga = (id, n, e = end(n)) => db.rpc(id, 'ligar_avisos', {p_endereco: e, p_chave: CHAVE, p_segredo: SEGREDO});
const prepara = async (leitura, autor, papel = 'service_role') => (await db.como(autor, 'select public.preparar_aviso($1, $2) v', [leitura, autor], papel))[0].v;
const nomesDe = a => a.aparelhos.map(x => x.endereco.split('/').at(-1));
async function cena(...ps){ await db.relogio(sp(DIA, '09:00')); const ids = []; for (const p of ps) ids.push(await db.pessoa(p)); const g = await db.grupo(ids[0]); for (const id of ids.slice(1)) await db.rpc(id, 'entrar_no_grupo', {p_codigo: g.codigo}); return [g, ...ids]; }

const lembra = async (ficha, papel = 'service_role') => (await db.como(null, 'select public.preparar_lembretes($1) v', [ficha], papel))[0].v;
// O relógio do banco: devolve a ficha que iria à função, ou nulo se não havia ninguém para lembrar.
const bate = async () => { await db.sql('delete from net.pedidos'); const [{v}] = await db.sql(`select privado.chamar_lembrete('https://x/lembrar') v`), ps = await db.sql('select * from net.pedidos'); assert.equal(ps.length, v ? 1 : 0); return v ? ps[0].body.ficha : null; };
const de = (r, n) => r?.avisos.find(a => a.aparelhos.some(x => x.endereco === end(n)));
const limpa = () => db.sql('truncate privado.aparelhos, privado.lembretes, privado.fichas');

test('às 20h, lembra uma vez só quem ainda não leu, com o livro e a página', async () => {
  await limpa(); const [, a, b, c] = await cena('Ana', 'Bia', 'Caio'); await liga(a, 'a1'); await liga(a, 'a2'); await liga(b, 'b1'); await liga(c, 'c1');
  const l = await db.livro(a, 'Torto arado', 264); await db.rpc(a, 'guardar_livro', {p_livro: l, p_lista: 'lendo', p_pagina: 130}); await db.le(b, await db.livro(b), 1); // uma página basta para não ser lembrado
  await db.relogio(sp(DIA, '19:59')); assert.equal(await bate(), null); await db.relogio(sp(DIA, '20:00')); const ficha = await bate(), r = await lembra(ficha);
  assert.deepEqual(r.avisos.flatMap(nomesDe).sort(), ['a1', 'a2', 'c1']); assert.equal(de(r, 'a1').titulo, 'Ainda dá tempo de ler hoje'); assert.equal(de(r, 'a1').corpo, 'Você parou na página 130 de Torto arado.'); assert.equal(de(r, 'c1').corpo, 'Uma página já conta.');
  assert.ok(!JSON.stringify(r).match(/Amici|Ana|Bia|Caio/), 'nada do grupo nem de outras pessoas');
  assert.equal(await lembra(ficha), null, 'ficha usada'); await db.relogio(sp(DIA, '20:30')); assert.equal(await bate(), null, 'uma por dia'); await db.relogio(sp(DIA, '21:00')); assert.equal(await bate(), null);
  await db.relogio(sp('2027-02-04', '20:00')); await db.le(a, l, 3); assert.deepEqual((await lembra(await bate())).avisos.flatMap(nomesDe).sort(), ['b1', 'c1']);
});

test('lembrete: o Day streak vem no título, e um dia perdido o tira', async () => {
  await limpa(); const [, a, b] = await cena('Davi', 'Eva'); const l = await db.livro(a, 'Iracema', 144), m = await db.livro(b, 'Til', 100); await liga(a, 'a'); await liga(b, 'b');
  for (const d of ['2027-02-01', '2027-02-02', '2027-02-03']){ await db.relogio(sp(d, '23:30')); await db.le(a, l, 5); if (d.endsWith('02')) await db.le(b, m, 5); }
  await db.relogio(sp('2027-02-04', '20:00')); const r = await lembra(await bate()); assert.equal(de(r, 'a').titulo, 'Leia hoje e chegue a 4 dias de Day streak'); assert.equal(de(r, 'a').corpo, 'Você parou na página 15 de Iracema.'); assert.equal(de(r, 'b').titulo, 'Ainda dá tempo de ler hoje');
});

test('lembrete: vale o fuso do grupo; sem grupo, o de São Paulo; quem sumiu há uma semana fica em paz', async () => {
  await limpa(); await db.relogio(sp(DIA, '09:00')); const longe = await db.pessoa('Longe'), so = await db.pessoa('Só'), sumiu = await db.pessoa('Sumiu'); await db.rpc(longe, 'criar_grupo', {p_nome: 'Lisboa', p_fuso: 'Europe/Lisbon'});
  await liga(longe, 'longe'); await liga(so, 'so'); await liga(sumiu, 'sumiu'); await db.sql(`update privado.aparelhos set visto_em = $1 where endereco = $2`, [sp('2027-01-27', '19:00'), end('sumiu')]);
  await db.relogio('2027-02-03T20:00:00Z'); assert.deepEqual((await lembra(await bate())).avisos.flatMap(nomesDe), ['longe']); await db.relogio(sp(DIA, '20:00')); assert.deepEqual((await lembra(await bate())).avisos.flatMap(nomesDe), ['so']);
});

test('lembrete: ficha inventada ou vencida não devolve nada, e quem lê entre a ficha e o envio não recebe', async () => {
  await limpa(); const [, a] = await cena('Fábio'); await liga(a, 'a'); await db.relogio(sp(DIA, '20:00')); assert.equal(await lembra('00000000-0000-4000-8000-000000000000'), null);
  const velha = await bate(); await db.relogio(sp(DIA, '20:15')); assert.equal(await lembra(velha), null); const nova = await bate(); await db.le(a, await db.livro(a), 5); assert.equal(await lembra(nova), null);
});

test('aviso de leitura: vai para os outros do grupo, nunca para quem leu, e uma vez por hora de cada pessoa', async () => {
  await limpa(); const [, a, b, c] = await cena('Gil', 'Hugo', 'Iara'), fora = await db.pessoa('Fora'); for (const [id, n] of [[a, 'gil'], [b, 'hugo1'], [b, 'hugo2'], [c, 'iara'], [fora, 'fora']]) await liga(id, n);
  const l = await db.livro(a, 'Torto arado', 264), um = await db.le(a, l, 12), v = await prepara(um, a); assert.equal(v.titulo, 'Gil'); assert.equal(v.corpo, 'Leu 12 páginas de Torto arado'); assert.equal(v.abre, undefined); assert.deepEqual(nomesDe(v).sort(), ['hugo1', 'hugo2', 'iara']);
  assert.equal(await prepara(um, a), null, 'a mesma leitura não avisa duas vezes'); await db.relogio(sp(DIA, '09:59')); assert.equal(await prepara(await db.le(a, l, 13), a), null, 'menos de uma hora'); const h = await prepara(await db.le(b, await db.livro(b, 'Til', 90), 1), b); assert.equal(h.corpo, 'Leu 1 página de Til', 'cada pessoa tem a sua hora'); assert.deepEqual(nomesDe(h).sort(), ['gil', 'iara']);
  await db.relogio(sp(DIA, '10:01')); assert.equal((await prepara(await db.le(a, l, 264 - 25), a)).corpo, 'Terminou Torto arado'); assert.equal(await prepara(um, b), null, 'leitura de outra pessoa'); assert.equal(await prepara('00000000-0000-4000-8000-000000000000', a), null, 'corrigida antes do envio');
});

test('aviso de leitura: de ontem, anulada, fora do tema ou entre bloqueados não sai; quem deixou o grupo não recebe', async () => {
  await limpa(); const [g, a, b, c] = await cena('Gil', 'Hugo', 'Iara'); await liga(b, 'hugo'); await liga(c, 'iara'); const l = await db.livro(a, 'Til', 300);
  await db.rpc(a, 'bloquear', {p_pessoa: b}); assert.deepEqual(nomesDe(await prepara(await db.le(a, l, 5), a)), ['iara'], 'quem foi bloqueado não recebe'); await db.relogio(sp(DIA, '11:00')); await db.rpc(c, 'bloquear', {p_pessoa: a}); assert.equal(await prepara(await db.le(a, l, 6), a), null, 'nem quem bloqueou');
  await db.sql('delete from public.bloqueios'); const x = await db.le(a, l, 7); await db.rpc(a, 'anular_leitura', {p_leitura: x, p_grupo: g.g, p_motivo: 'teste'}); assert.equal(await prepara(x, a), null, 'anulada');
  const y = await db.le(a, l, 8); await db.sql('insert into public.leituras_fora (leitura, grupo) values ($1, $2)', [y, g.g]); assert.equal(await prepara(y, a), null, 'não vale no grupo');
  const z = await db.le(a, l, 9); await db.rpc(c, 'sair_do_grupo', {p_grupo: g.g}); await db.relogio(sp('2027-02-04', '00:10')); assert.equal(await prepara(z, a), null, 'de ontem'); await db.relogio(sp('2027-02-04', '09:00')); assert.deepEqual(nomesDe(await prepara(await db.le(a, l, 10), a)), ['hugo']);
});

test('o aparelho é de quem está com a conta aberta; só o dono desliga; endereço estranho é recusado', async () => {
  const [, a, b, c] = await cena('Kim', 'Leo', 'Mia'); await liga(b, 'cel'); await liga(c, 'cel');
  assert.equal((await db.sql(`select pessoa from privado.aparelhos where endereco = $1`, [end('cel')]))[0].pessoa, c);
  await db.rpc(b, 'desligar_avisos', {p_endereco: end('cel')}); assert.equal((await db.sql('select 1 from privado.aparelhos where endereco = $1', [end('cel')])).length, 1);
  await db.rpc(c, 'desligar_avisos', {p_endereco: end('cel')}); assert.equal((await db.sql('select 1 from privado.aparelhos where endereco = $1', [end('cel')])).length, 0);
  for (const e of ['http://fcm.googleapis.com/x', 'https://exemplo.com/x', 'https://fcm.googleapis.com.exemplo.com/x', 'https://127.0.0.1/', 'https://x@fcm.googleapis.com/']) await assert.rejects(liga(a, '', e), /não conhece/, e);
  for (const e of ['https://web.push.apple.com/Qabc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://db5p.notify.windows.com/w/?token=x']) await liga(a, '', e);
  for (let i = 0; i < 12; i++) await liga(a, 'n' + i); assert.equal((await db.sql('select 1 from privado.aparelhos where pessoa = $1', [a])).length, 10);
});

test('ninguém alcança as funções de envio nem as tabelas pelo aplicativo', async () => {
  const id = await db.pessoa('Curioso');
  for (const papel of ['anon', 'authenticated']){
    for (const q of [`preparar_aviso(gen_random_uuid(), '${id}')`, `par_de_chaves()`, `esquecer_aparelhos('{}')`, `guardar_selo('a', 'b', now())`, `preparar_lembretes(gen_random_uuid())`])
      for (const s of ['public', 'privado']) await assert.rejects(db.como(id, `select ${s}.${q}`, [], papel), /permission denied/, `${papel} ${s}.${q}`);
    for (const q of [`quem_lembrar()`, `chamar_lembrete('https://x')`]) await assert.rejects(db.como(id, `select privado.${q}`, [], papel), /permission denied/);
    for (const t of ['aparelhos', 'avisos', 'selos', 'lembretes', 'fichas']) await assert.rejects(db.como(id, `select * from privado.${t}`, [], papel), /permission denied/);
  }
  await assert.rejects(db.como(null, `select public.ligar_avisos('a', 'b', 'c')`, [], 'anon'), /permission denied/);
});

test('as chaves nascem uma vez só, e o selo volta enquanto vale', async () => {
  const chave = novo => db.como(null, 'select public.par_de_chaves($1) v', [novo], 'service_role').then(r => r[0].v);
  assert.equal(await chave(null), null); assert.deepEqual(new Set(await Promise.all([chave('um'), chave('dois')])).size, 1); const v = await chave('tres'); assert.ok(['um', 'dois'].includes(v));
  await limpa(); const [, a] = await cena('Nina'); await liga(a, 'nina');
  const guarda = (o, h) => db.como(null, `select public.guardar_selo($1, 'selo', $2)`, [o, sp(DIA, h)], 'service_role'); await guarda('https://vale', '23:00'); await guarda('https://venceu', '20:30');
  await db.relogio(sp(DIA, '20:00')); assert.deepEqual((await lembra(await bate())).selos, {'https://vale': 'selo'});
});

test('a cifra bate com o exemplo da RFC 8291', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', b = de64(pub);
  const jwk = {kty: 'EC', crv: 'P-256', x: em64(b.slice(1, 33)), y: em64(b.slice(33)), ext: true}, ec = {name: 'ECDH', namedCurve: 'P-256'};
  const par = {publicKey: await crypto.subtle.importKey('jwk', jwk, ec, true, []), privateKey: await crypto.subtle.importKey('jwk', {...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'}, ec, true, ['deriveBits'])};
  const r = await cifra('When I grow up, I want to be a watermelon', {chave: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', segredo: 'BTBZMqHH6r4Tts7J_aSIgg'}, {sal: de64('DGv6ra1nlYgDCS1FRnbzlw'), par});
  assert.equal(em64(r), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('o selo é um JWT ES256 que a chave pública confere', async () => {
  const par = await novoPar(), vence = new Date(Date.now() + 12 * 3600e3), t = await selo('https://web.push.apple.com', par, 'https://exemplo.com/', vence), [h, c, s] = t.split('.');
  assert.equal(de64(par.publica).length, 65); assert.deepEqual(JSON.parse(atob(h)), {typ: 'JWT', alg: 'ES256'});
  assert.deepEqual(JSON.parse(new TextDecoder().decode(de64(c))), {aud: 'https://web.push.apple.com', exp: Math.floor(vence / 1000), sub: 'https://exemplo.com/'});
  const k = await crypto.subtle.importKey('raw', de64(par.publica), {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']);
  assert.ok(await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, k, de64(s), new TextEncoder().encode(`${h}.${c}`)));
});

// A função "lembrar" de verdade, com o banco de verdade; de mentira, só o invólucro do Supabase e o serviço de entrega.
test('função lembrar: da ficha à entrega, cifrada para cada aparelho; sem ficha, nada; aparelho morto é esquecido', async () => {
  await limpa(); const [, a, b] = await cena('Lina', 'Beto'), ec = {name: 'ECDH', namedCurve: 'P-256'}, alvo = await crypto.subtle.generateKey(ec, true, ['deriveBits']), chave = em64(await crypto.subtle.exportKey('raw', alvo.publicKey));
  for (const [id, n] of [[a, 'vivo'], [b, 'morto']]) await db.rpc(id, 'ligar_avisos', {p_endereco: end(n), p_chave: chave, p_segredo: em64(new Uint8Array(16))});
  await db.sql('truncate vault.secrets, privado.selos'); await db.como(null, 'select public.par_de_chaves($1)', [JSON.stringify(await novoPar())], 'service_role');
  const pend = [], pedidos = [], fetchAntes = globalThis.fetch, src = readFileSync(new URL('../supabase/functions/lembrar/index.ts', import.meta.url), 'utf8')
    .replace(/import \{withSupabase\} from [^;]+;/, 'const withSupabase = (o, f) => req => f(req, {supabaseAdmin: globalThis.ADM});').replace("'./envio.ts'", `'${new URL('../supabase/functions/avisar/envio.ts', import.meta.url)}'`);
  const rpc = async (fn, args) => { const ks = Object.keys(args); try{ return {data: (await db.como(null, `select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`)}) v`, Object.values(args), 'service_role'))[0].v}; }catch(error){ return {error}; } };
  Object.assign(globalThis, {Deno: {env: {get: () => 'https://exemplo.com'}}, EdgeRuntime: {waitUntil: p => pend.push(p)}, ADM: {rpc}});
  globalThis.fetch = async (u, o) => { pedidos.push({u, ...o}); return new Response(null, {status: u.endsWith('morto') ? 410 : 201}); };
  try{
    const f = (await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(src)))).default.fetch, chama = c => f(new Request('https://x/', {method: 'POST', body: c}));
    for (const c of ['', '{}', '{"ficha":"x"}', '{"ficha":"00000000-0000-4000-8000-000000000000"}']) assert.equal((await chama(c)).status, 401, c);
    assert.equal(pend.length, 0); await db.relogio(sp(DIA, '20:00')); const c = JSON.stringify({ficha: await bate()});
    assert.equal((await chama(c)).status, 202); await Promise.all(pend); assert.equal(pedidos.length, 2); assert.equal((await chama(c)).status, 401, 'a mesma ficha não envia de novo');
    for (const p of pedidos){
      assert.equal(p.headers.TTL, '10800'); assert.equal(p.headers.Topic, 'lembrete'); assert.match(p.headers.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
      assert.ok(p.body.length > 100 && !Buffer.from(p.body).toString('latin1').includes('Uma'));
    }
    assert.deepEqual((await db.sql('select endereco from privado.aparelhos')).map(x => x.endereco), [end('vivo')]);
  }finally{ globalThis.fetch = fetchAntes; }
});

// A função "avisar" de verdade, também só com o invólucro, a espera e a entrega de mentira.
test('função avisar: a leitura chega cifrada aos outros do grupo; corrigida antes do envio, não sai; aparelho morto é esquecido', async () => {
  await limpa(); const [, a, b, c] = await cena('Lina', 'Beto', 'Caio'), alvo = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']), chave = em64(await crypto.subtle.exportKey('raw', alvo.publicKey));
  for (const [id, n] of [[a, 'lina'], [b, 'beto'], [c, 'morto']]) await db.rpc(id, 'ligar_avisos', {p_endereco: end(n), p_chave: chave, p_segredo: em64(new Uint8Array(16))});
  await db.sql('truncate vault.secrets, privado.selos'); await db.como(null, 'select public.par_de_chaves($1)', [JSON.stringify(await novoPar())], 'service_role');
  const pend = [], pedidos = [], antes = globalThis.fetch, src = readFileSync(new URL('../supabase/functions/avisar/index.ts', import.meta.url), 'utf8').replace('30_000', '300')
    .replace(/import \{withSupabase\} from [^;]+;/, 'const withSupabase = (o, f) => req => f(req, {supabaseAdmin: globalThis.ADM, userClaims: {id: globalThis.QUEM}});').replace("'./envio.ts'", `'${new URL('../supabase/functions/avisar/envio.ts', import.meta.url)}'`);
  const rpc = async (fn, args) => { const ks = Object.keys(args); try{ return {data: (await db.como(null, `select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`)}) v`, Object.values(args), 'service_role'))[0].v}; }catch(error){ return {error}; } };
  Object.assign(globalThis, {Deno: {env: {get: () => 'https://exemplo.com'}}, EdgeRuntime: {waitUntil: p => pend.push(p)}, ADM: {rpc}, QUEM: a});
  globalThis.fetch = async (u, o) => { pedidos.push({u, ...o}); return new Response(null, {status: u.endsWith('morto') ? 410 : 201}); };
  try{
    const f = (await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(src)))).default.fetch, chama = leitura => f(new Request('https://x/', {method: 'POST', body: JSON.stringify({leitura})})), l = await db.livro(a, 'Til', 300);
    assert.equal((await chama('x')).status, 400); const x = await db.le(a, l, 5); assert.equal((await chama(x)).status, 202); await db.rpc(a, 'apagar_leitura', {p_id: x}); await Promise.all(pend); assert.equal(pedidos.length, 0, 'corrigida a tempo');
    assert.equal((await chama(await db.le(a, l, 7))).status, 202); await Promise.all(pend); assert.deepEqual(pedidos.map(p => p.u).sort(), [end('beto'), end('morto')]); assert.ok(pedidos.every(p => p.headers.Topic === a.replaceAll('-', '') && p.headers.TTL === '43200' && !Buffer.from(p.body).toString('latin1').includes('Lina')));
    assert.deepEqual((await db.sql('select endereco from privado.aparelhos order by 1')).map(x => x.endereco), [end('beto'), end('lina')]);
  }finally{ globalThis.fetch = antes; }
});
