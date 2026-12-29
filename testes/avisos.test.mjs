// Quem recebe aviso de uma leitura, quando, e com que texto; e a cifra, com o exemplo oficial da RFC 8291.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {novoBanco, sp} from './banco.mjs';
import {cifra, de64, em64, novoPar, selo} from '../supabase/functions/avisar/envio.ts';

let db; before(async () => { db = await novoBanco('lectio_avisos'); }); after(() => db.fim());
const CHAVE = 'B' + 'a'.repeat(86), SEGREDO = 's'.repeat(22), DIA = '2027-02-03';
const end = n => `https://fcm.googleapis.com/fcm/send/${n}`;
const liga = (id, n, e = end(n)) => db.rpc(id, 'ligar_avisos', {p_endereco: e, p_chave: CHAVE, p_segredo: SEGREDO});
const prepara = async (leitura, autor, papel = 'service_role') => (await db.como(autor, 'select public.preparar_aviso($1, $2) v', [leitura, autor], papel))[0].v;
const nomes = a => a ? a.aparelhos.map(x => x.endereco.split('/').at(-1)).sort() : a;
async function cena(...ps){ await db.relogio(sp(DIA, '09:00')); const ids = []; for (const p of ps) ids.push(await db.pessoa(p)); const g = await db.grupo(ids[0]); for (const id of ids.slice(1)) await db.rpc(id, 'entrar_no_grupo', {p_codigo: g.codigo}); return [g, ...ids]; }

test('avisa os outros do grupo, nunca quem leu nem quem é de fora ou saiu', async () => {
  const [g, a, b, c, d] = await cena('Ana', 'Bia', 'Caio', 'Dora'), fora = await db.pessoa('Fora');
  await liga(a, 'a1'); await liga(b, 'b1'); await liga(b, 'b2'); await liga(c, 'c1'); await liga(d, 'd1'); await liga(fora, 'f1');
  await db.rpc(a, 'remover_pessoa', {p_grupo: g.g, p_pessoa: d});
  const l = await db.livro(a, 'Torto arado', 264), x = await db.le(a, l, 12), r = await prepara(x, a);
  assert.deepEqual(nomes(r), ['b1', 'b2', 'c1']); assert.equal(r.titulo, 'Ana'); assert.equal(r.corpo, 'Leu 12 páginas de Torto arado'); assert.match(r.etiqueta, /^[0-9a-f]{32}$/);
  assert.equal(await prepara(x, a), null); // a mesma leitura não avisa duas vezes
});

test('dois grupos em comum: um aviso só por aparelho', async () => {
  const [, a, b] = await cena('Edu', 'Fabi'), g2 = await db.grupo(b); await db.rpc(a, 'entrar_no_grupo', {p_codigo: g2.codigo}); await liga(b, 'fabi');
  assert.deepEqual(nomes(await prepara(await db.le(a, await db.livro(a), 5), a)), ['fabi']);
});

test('no máximo um aviso por hora de cada pessoa, e leitura de ontem não avisa', async () => {
  const [, a, b] = await cena('Gil', 'Hugo'), l = await db.livro(a, 'Iracema', 40); await liga(b, 'hugo'); await liga(a, 'gil');
  assert.ok(await prepara(await db.le(a, l, 5), a)); await db.relogio(sp(DIA, '09:40')); assert.equal(await prepara(await db.le(a, l, 5), a), null);
  assert.ok(await prepara(await db.le(b, await db.livro(b), 5), b)); // o limite é de cada um
  await db.relogio(sp(DIA, '10:05')); assert.equal((await prepara(await db.le(a, l, 1), a)).corpo, 'Leu 1 página de Iracema');
  await db.relogio(sp('2027-02-04', '00:30')); assert.equal(await prepara(await db.le(a, l, 5, {p_segundos_atras: 3600}), a), null); // lida às 23:30, enviada depois da meia-noite
  await db.relogio(sp('2027-02-04', '12:00')); assert.equal((await prepara(await db.le(a, l, 24), a)).corpo, 'Terminou Iracema');
});

test('anulada, de outra pessoa ou sem ninguém para receber: não avisa', async () => {
  const [g, a, b] = await cena('Ivo', 'Jane'); const l = await db.livro(a), x = await db.le(a, l, 5);
  assert.equal(await prepara(x, a), null); await liga(b, 'jane'); // ninguém tinha ligado; não gastou o limite
  assert.equal(await prepara(x, b), null);
  await db.rpc(a, 'anular_leitura', {p_leitura: x, p_grupo: g.g}); assert.equal(await prepara(x, a), null);
  await db.rpc(a, 'restaurar_leitura', {p_leitura: x, p_grupo: g.g}); assert.deepEqual(nomes(await prepara(x, a)), ['jane']);
});

test('o aparelho é de quem está com a conta aberta; só o dono desliga; endereço estranho é recusado', async () => {
  const [, a, b, c] = await cena('Kim', 'Leo', 'Mia'); await liga(b, 'cel'); await liga(c, 'cel');
  assert.equal((await db.sql(`select pessoa from privado.aparelhos where endereco = $1`, [end('cel')]))[0].pessoa, c);
  await db.rpc(b, 'desligar_avisos', {p_endereco: end('cel')}); assert.deepEqual(nomes(await prepara(await db.le(a, await db.livro(a), 5), a)), ['cel']);
  await db.rpc(c, 'desligar_avisos', {p_endereco: end('cel')}); assert.equal((await db.sql('select 1 from privado.aparelhos where endereco = $1', [end('cel')])).length, 0);
  for (const e of ['http://fcm.googleapis.com/x', 'https://exemplo.com/x', 'https://fcm.googleapis.com.exemplo.com/x', 'https://127.0.0.1/', 'https://x@fcm.googleapis.com/']) await assert.rejects(liga(a, '', e), /não conhece/, e);
  for (const e of ['https://web.push.apple.com/Qabc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://db5p.notify.windows.com/w/?token=x']) await liga(a, '', e);
  for (let i = 0; i < 12; i++) await liga(a, 'n' + i); assert.equal((await db.sql('select 1 from privado.aparelhos where pessoa = $1', [a])).length, 10);
});

test('ninguém alcança as funções de envio nem as tabelas pelo aplicativo', async () => {
  const id = await db.pessoa('Curioso');
  for (const papel of ['anon', 'authenticated']){
    for (const q of [`preparar_aviso(gen_random_uuid(), '${id}')`, `par_de_chaves()`, `esquecer_aparelhos('{}')`, `guardar_selo('a', 'b', now())`])
      for (const s of ['public', 'privado']) await assert.rejects(db.como(id, `select ${s}.${q}`, [], papel), /permission denied/, `${papel} ${s}.${q}`);
    for (const t of ['aparelhos', 'avisos', 'selos']) await assert.rejects(db.como(id, `select * from privado.${t}`, [], papel), /permission denied/);
  }
  await assert.rejects(db.como(null, `select public.ligar_avisos('a', 'b', 'c')`, [], 'anon'), /permission denied/);
});

test('as chaves nascem uma vez só, e o selo volta enquanto vale', async () => {
  const chave = novo => db.como(null, 'select public.par_de_chaves($1) v', [novo], 'service_role').then(r => r[0].v);
  assert.equal(await chave(null), null); assert.deepEqual(new Set(await Promise.all([chave('um'), chave('dois')])).size, 1); const v = await chave('tres'); assert.ok(['um', 'dois'].includes(v));
  const [, a, b] = await cena('Nina', 'Otto'); await liga(b, 'otto');
  const guarda = (o, h) => db.como(null, `select public.guardar_selo($1, 'selo', $2)`, [o, sp(DIA, h)], 'service_role'); await guarda('https://vale', '20:00'); await guarda('https://venceu', '09:30');
  assert.deepEqual((await prepara(await db.le(a, await db.livro(a), 5), a)).selos, {'https://vale': 'selo'});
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

test('tema: livro que não vale no grupo não avisa esse grupo, mas avisa o outro', async () => {
  const [g, a, b] = await cena('Vera', 'Wil'), c = await db.pessoa('Xico'), h = await db.grupo(c); await db.rpc(a, 'entrar_no_grupo', {p_codigo: h.codigo}); await liga(b, 'wil'); await liga(c, 'xico');
  await db.rpc(a, 'salvar_tema', {p_grupo: g.g, p_tema: 'Poesia'}); const l = await db.livro(a); await db.rpc(a, 'marcar_livro', {p_livro: l, p_grupos: []}); assert.deepEqual(nomes(await prepara(await db.le(a, l, 5), a)), ['xico']);
});
