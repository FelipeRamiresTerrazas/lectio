// As regras que o Felipe decidiu, conferidas no banco de verdade (Postgres), sem passar pela tela.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {novoBanco, sp} from './banco.mjs';

let db; before(async () => { db = await novoBanco('lectio_regras'); }); after(() => db.fim());
const SEG = '2027-01-04'; // segunda
const dia = n => { const d = new Date(SEG + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const pts = (c, id) => c.pessoas.find(p => p.id === id).pontos.reduce((a, b) => a + b, 0);
const eu = (c, id) => c.pessoas.find(p => p.id === id);

async function cena(op = {}, nomes = ['Ana']){
  await db.relogio(sp(SEG, '08:00'));
  const ids = []; for (const n of nomes) ids.push(await db.pessoa(n));
  const {g, d, codigo} = await db.grupo(ids[0], op);
  for (const id of ids.slice(1)) await db.rpc(id, 'entrar_no_grupo', {p_codigo: codigo});
  const livros = {}; for (const id of ids) livros[id] = await db.livro(id);
  return {ids, g, d, codigo, livros, ver: id => db.rpc(id || ids[0], 'carregar', {p_grupo: g})};
}

test('10 páginas numa meta de 10 valem 1 ponto; 9 não valem', async () => {
  const {ids: [a, b], livros, ver} = await cena({}, ['Ana', 'Beto']);
  await db.le(a, livros[a], 10); await db.le(b, livros[b], 9);
  const c = await ver(); assert.equal(pts(c, a), 1); assert.equal(pts(c, b), 0);
});
test('páginas a mais no dia não rendem ponto extra', async () => {
  const {ids: [a], livros, ver} = await cena(); await db.le(a, livros[a], 40); await db.le(a, livros[a], 25);
  assert.equal(pts(await ver(), a), 1);
});
test('duas sessões no mesmo dia somam, mesmo em livros diferentes', async () => {
  const {ids: [a], livros, ver} = await cena(); const outro = await db.livro(a, 'Iracema', 144);
  await db.le(a, livros[a], 5); assert.equal(pts(await ver(), a), 0);
  await db.le(a, outro, 5); assert.equal(pts(await ver(), a), 1);
});
test('na semana, no máximo o número de vezes combinado', async () => {
  const {ids: [a], livros, ver} = await cena({freq: 5});
  for (let i = 0; i < 7; i++){ await db.relogio(sp(dia(i))); await db.le(a, livros[a], 10); }
  assert.deepEqual(eu(await ver(), a).pontos, [5, 0, 0, 0]);
});
test('a foto é opcional: com ou sem ela o ponto é o mesmo', async () => {
  const {ids: [a, b], livros, ver} = await cena({}, ['Ana', 'Beto']);
  const id = randomUUID(); await db.rpc(a, 'registrar_leitura', {p_id: id, p_livro: livros[a], p_ate: 10, p_foto: `${a}/${id}.jpg`}); await db.le(b, livros[b], 10);
  const c = await ver(); assert.equal(pts(c, a), 1); assert.equal(pts(c, b), 1);
});
test('o dia vira à meia-noite do grupo, não à do servidor', async () => {
  const {ids: [a], livros, ver} = await cena();
  await db.relogio(sp(SEG, '21:30')); await db.le(a, livros[a], 6); // já é terça em UTC
  await db.relogio(sp(SEG, '23:59')); await db.le(a, livros[a], 4);
  let c = await ver(); assert.equal(c.hoje, SEG); assert.equal(pts(c, a), 1);
  await db.relogio(sp(dia(1), '00:01')); await db.le(a, livros[a], 9);
  c = await ver(); assert.equal(c.hoje, dia(1)); assert.equal(pts(c, a), 1);
});
test('um grupo em outro fuso conta o dia dele', async () => {
  await db.relogio(sp(SEG, '08:00')); const a = await db.pessoa('Rui');
  const g = await db.rpc(a, 'criar_grupo', {p_nome: 'Lisboa', p_fuso: 'Europe/Lisbon'});
  await db.relogio(sp(SEG, '21:30')); assert.equal((await db.rpc(a, 'carregar', {p_grupo: g})).hoje, dia(1));
  await assert.rejects(db.rpc(a, 'criar_grupo', {p_nome: 'X', p_fuso: 'Marte/Olimpo'}), /Fuso/);
});
test('todos os empatados em primeiro ganham o troféu, e só eles', async () => {
  const {ids: [a, b, c3], livros, ver} = await cena({semanas: 1, freq: 2}, ['Ana', 'Beto', 'Caio']);
  await db.le(a, livros[a], 10); await db.le(b, livros[b], 30); await db.le(c3, livros[c3], 3);
  await db.relogio(sp(dia(1))); await db.le(a, livros[a], 10); await db.le(b, livros[b], 10); await db.le(c3, livros[c3], 10);
  await db.relogio(sp(dia(7), '00:05'));
  const c = await ver(c3); assert.equal(c.desafio.encerrado, true);
  assert.deepEqual(c.trofeus.map(t => t.quem).sort(), [a, b].sort());
  assert.equal(c.trofeus[0].trofeu.frase, 'Qui legit, vincit'); assert.equal(c.trofeus[0].dia, dia(6));
  await ver(a); assert.equal((await ver(a)).trofeus.length, 2); // abrir de novo não entrega outra vez
});
// Cada pessoa cumpre a meta em tantos dias quantos o número dela; devolve o lugar e o metal de quem levou medalha.
const podio = async dias => {
  const nomes = ['Ana', 'Beto', 'Caio', 'Duda', 'Enzo'].slice(0, dias.length), {ids, livros, ver} = await cena({semanas: 1}, nomes);
  for (let i = 0; i < 5; i++){ await db.relogio(sp(dia(i))); for (const [k, n] of dias.entries()) if (i < n) await db.le(ids[k], livros[ids[k]], 10); }
  await db.relogio(sp(dia(8))); const c = await ver(); assert.equal(c.desafio.trofeu.metal, 'ouro'); return Object.fromEntries(c.trofeus.map(t => [nomes[ids.indexOf(t.quem)], t.lugar + ' ' + t.trofeu.metal]).sort());
};
test('pódio: ouro, prata e bronze pelo lugar; empate divide e pula o seguinte; quem não pontua fica sem', async () => {
  assert.deepEqual(await podio([4, 3, 1, 0]), {Ana: '1 ouro', Beto: '2 prata', Caio: '3 bronze'}); assert.deepEqual(await podio([4, 3, 3, 1, 0]), {Ana: '1 ouro', Beto: '2 prata', Caio: '2 prata'});
  assert.deepEqual(await podio([2, 2, 1, 0]), {Ana: '1 ouro', Beto: '1 ouro', Caio: '3 bronze'}); assert.deepEqual(await podio([4, 2, 1]), {Ana: '1 ouro', Beto: '2 prata'}); assert.deepEqual(await podio([4, 2]), {Ana: '1 ouro'}); assert.deepEqual(await podio([0, 1, 0, 0]), {Beto: '1 ouro'});
});
test('troféu de antes do pódio continua com o metal escolhido', async () => {
  const {ids: [a], livros, g, ver} = await cena({semanas: 1}, ['Ana', 'Beto', 'Caio']); await db.le(a, livros[a], 10); await db.relogio(sp(dia(8))); await ver();
  await db.sql(`update public.trofeus set lugar = null where pessoa = $1`, [a]); await db.sql(`update public.desafios set metal = 'purpura' where grupo = $1`, [g]);
  const c = await ver(); assert.equal(c.trofeus[0].trofeu.metal, 'purpura'); assert.equal(c.trofeus[0].lugar, 1); assert.equal(c.desafio.trofeu.metal, 'purpura');
});
test('se ninguém pontua, ninguém ganha troféu', async () => {
  const {ids: [a], livros, ver} = await cena({semanas: 1}, ['Ana', 'Beto']); await db.le(a, livros[a], 2);
  await db.relogio(sp(dia(9))); const c = await ver(); assert.equal(c.desafio.encerrado, true); assert.equal(c.trofeus.length, 0);
});
test('leitura enviada depois do fim não muda o resultado, não importa quando alguém abre o app', async () => {
  const {ids: [a, b], livros, ver} = await cena({semanas: 1}, ['Ana', 'Beto']); await db.le(a, livros[a], 10);
  await db.relogio(sp(dia(7), '09:00')); await db.le(b, livros[b], 10, {p_segundos_atras: 13 * 3600});
  const c = await ver(); assert.deepEqual(c.trofeus.map(t => t.quem), [a]);
});
test('resultado de desafio encerrado não muda se a leitura é apagada ou anulada depois', async () => {
  const {ids: [a, b], livros, g, ver} = await cena({semanas: 1}, ['Ana', 'Beto']); const l = await db.le(b, livros[b], 10);
  await db.relogio(sp(dia(8))); await ver(); await db.rpc(a, 'anular_leitura', {p_leitura: l, p_grupo: g});
  const c = await ver(); assert.equal(pts(c, b), 1); assert.deepEqual(c.trofeus.map(t => t.quem), [b]);
});
test('sequência conta por semana: folga não quebra, semana incompleta quebra', async () => {
  const {ids: [a, b], livros, ver} = await cena({freq: 2, semanas: 4}, ['Ana', 'Beto']);
  for (const i of [0, 3, 8, 13]){ await db.relogio(sp(dia(i))); await db.le(a, livros[a], 10); }
  for (const i of [0, 1, 8]){ if (i === 8) await db.relogio(sp(dia(13))); await db.le(b, livros[b], 10, i < 8 ? {} : {}); }
  await db.relogio(sp(dia(14), '07:00')); let c = await ver();
  assert.equal(eu(c, a).seq, 2); assert.equal(eu(c, b).seq, 0);
  await db.le(a, livros[a], 10); await db.relogio(sp(dia(15))); await db.le(a, livros[a], 10);
  assert.equal(eu(await ver(), a).seq, 3);
});
test('sequência atravessa de um desafio para o outro', async () => {
  const {ids: [a], livros, g, ver} = await cena({freq: 1, semanas: 1}); await db.le(a, livros[a], 10);
  await db.relogio(sp(dia(7))); await ver();
  const d2 = await db.rpc(a, 'salvar_desafio', {p_grupo: g, p_nome: 'Fevereiro', p_meta: 5, p_freq: 1, p_semanas: 2, p_medalha: 'pena', p_metal: 'prata', p_fita: 'azul', p_frase: ''});
  assert.equal(await db.rpc(a, 'comecar_desafio', {p_desafio: d2, p_nesta_semana: true}), dia(7));
  await db.le(a, livros[a], 5); const c = await ver(); assert.equal(eu(c, a).seq, 2); assert.equal(pts(c, a), 1);
});
test('anular tira o ponto e deixa a leitura à vista com o motivo; restaurar devolve', async () => {
  const {ids: [a, b], livros, g, ver} = await cena({}, ['Ana', 'Beto']); const l = await db.le(b, livros[b], 12);
  await db.rpc(a, 'anular_leitura', {p_leitura: l, p_grupo: g, p_motivo: 'página repetida'});
  let c = await ver(b); assert.equal(pts(c, b), 0); assert.deepEqual(c.leituras.find(x => x.id === l).anulada, {por: a, motivo: 'página repetida'});
  await assert.rejects(db.rpc(b, 'apagar_leitura', {p_id: l}), /anulada/);
  await db.rpc(a, 'restaurar_leitura', {p_leitura: l, p_grupo: g}); assert.equal(pts(await ver(b), b), 1);
});
test('anular num grupo não mexe nos pontos de outro grupo', async () => {
  const x = await cena({}, ['Ana', 'Beto']), [a, b] = x.ids;
  const y = await db.grupo(b, {nome: 'Outro'}); const l = await db.le(b, x.livros[b], 10);
  await db.rpc(a, 'anular_leitura', {p_leitura: l, p_grupo: x.g});
  assert.equal(pts(await x.ver(b), b), 0); assert.equal(pts(await db.rpc(b, 'carregar', {p_grupo: y.g}), b), 1);
});
test('com o desafio valendo, a edição não muda mais nada; o troféu ainda pode mudar', async () => {
  const {ids: [a], g, d, ver} = await cena();
  await assert.rejects(db.rpc(a, 'salvar_desafio', {p_desafio: d, p_grupo: g, p_nome: 'X', p_meta: 1, p_freq: 1, p_semanas: 1, p_medalha: 'pena', p_metal: 'prata', p_fita: 'azul', p_frase: ''}), /só a meta por dia/);
  await db.rpc(a, 'salvar_trofeu', {p_desafio: d, p_medalha: 'livro', p_metal: 'bronze', p_fita: 'verde', p_frase: 'Festina lente'});
  const c = await ver(); assert.equal(c.desafio.meta, 10); assert.equal(c.desafio.trofeu.medalha, 'livro');
});
test('desafio marcado para a próxima segunda ainda pode mudar e não conta antes', async () => {
  const {ids: [a], livros, g, d, ver} = await cena({nesta: false}); await db.le(a, livros[a], 20);
  let c = await ver(); assert.equal(c.desafio.inicio, dia(7)); assert.equal(pts(c, a), 0);
  await db.rpc(a, 'salvar_desafio', {p_desafio: d, p_grupo: g, p_nome: 'Leve', p_meta: 5, p_freq: 3, p_semanas: 2, p_medalha: 'pena', p_metal: 'prata', p_fita: 'azul', p_frase: ''});
  await db.relogio(sp(dia(7))); await db.le(a, livros[a], 5); assert.equal(pts(await ver(), a), 1);
});
test('só um desafio por vez; cancelar libera o próximo sem dar troféu', async () => {
  const {ids: [a], livros, g, d, ver} = await cena(); await db.le(a, livros[a], 10);
  const d2 = await db.rpc(a, 'salvar_desafio', {p_grupo: g, p_nome: 'B', p_meta: 5, p_freq: 1, p_semanas: 2, p_medalha: 'pena', p_metal: 'prata', p_fita: 'azul', p_frase: ''});
  await assert.rejects(db.rpc(a, 'comecar_desafio', {p_desafio: d2, p_nesta_semana: true}), /não terminou/);
  await db.rpc(a, 'cancelar_desafio', {p_desafio: d}); await db.rpc(a, 'comecar_desafio', {p_desafio: d2, p_nesta_semana: true});
  const c = await ver(); assert.equal(c.desafio.id, d2); assert.equal(c.trofeus.length, 0);
});
test('a última página leva o livro para "Terminei"; apagar a leitura desfaz', async () => {
  const {ids: [a], ver} = await cena(); const l = await db.livro(a, 'O alienista', 96, 'fila');
  const x = await db.le(a, l, 90); assert.equal((await ver()).estante.find(e => e.livro === l).lista, 'lendo');
  const y = await db.le(a, l, 6); let e = (await ver()).estante.find(e => e.livro === l); assert.equal(e.lista, 'terminei');
  await db.rpc(a, 'apagar_leitura', {p_id: y}); e = (await ver()).estante.find(e => e.livro === l); assert.equal(e.lista, 'lendo'); assert.equal(e.pag, 90); assert.ok(x);
});
test('o servidor recusa página que volta, passa do fim ou livro fora da estante', async () => {
  const {ids: [a, b], livros} = await cena({}, ['Ana', 'Beto']); await db.le(a, livros[a], 50);
  const r = p_ate => db.rpc(a, 'registrar_leitura', {p_id: randomUUID(), p_livro: livros[a], p_ate});
  await assert.rejects(r(50), /já estava na página 50/); await assert.rejects(r(10), /já estava/); await assert.rejects(r(1001), /tem 1000 páginas/);
  await assert.rejects(db.rpc(a, 'registrar_leitura', {p_id: randomUUID(), p_livro: livros[b], p_ate: 10}), /não está na sua estante/);
});
test('reenviar a mesma leitura (internet caiu) não duplica', async () => {
  const {ids: [a], livros, ver} = await cena(); const p = {p_id: randomUUID(), p_livro: livros[a], p_ate: 10};
  await db.rpc(a, 'registrar_leitura', p); await db.rpc(a, 'registrar_leitura', p);
  const c = await ver(); assert.equal(c.leituras.length, 1); assert.equal(c.minhasPaginas, 10);
});
test('leitura guardada sem internet vale no dia em que foi feita, por até dois dias', async () => {
  const {ids: [a], livros, ver} = await cena(); await db.relogio(sp(dia(1), '09:00'));
  await db.le(a, livros[a], 10, {p_segundos_atras: 11 * 3600}); await db.le(a, livros[a], 10);
  const c = await ver(); assert.equal(pts(c, a), 2); assert.equal(c.leituras.filter(l => l.depois).length, 1);
  await assert.rejects(db.le(a, livros[a], 10, {p_segundos_atras: 69 * 3600}), /dois dias/);
  const f = await db.le(a, livros[a], 1, {p_segundos_atras: -9e6}); // aparelho com o relógio adiantado: vale agora
  assert.equal((await ver()).leituras.find(l => l.id === f).dia, dia(1));
});
test('página já lida antes de usar o app não vira leitura nem ponto', async () => {
  const {ids: [a], ver} = await cena(); const l = await db.rpc(a, 'salvar_livro', {p_titulo: 'Duna', p_autor: 'Frank Herbert'});
  await db.rpc(a, 'guardar_livro', {p_livro: l, p_lista: 'lendo', p_paginas: 680, p_pagina: 300});
  const c = await ver(); assert.equal(c.leituras.length, 0); assert.equal(c.estante.find(e => e.livro === l).pag, 300); assert.equal(pts(c, a), 0);
});
test('listas: a fila guarda a ordem que a pessoa escolheu', async () => {
  const {ids: [a], ver} = await cena(); const x = await db.livro(a, 'A', 100, 'fila'), y = await db.livro(a, 'B', 100, 'fila'), z = await db.livro(a, 'C', 100, 'fila');
  const fila = async () => (await ver()).estante.filter(e => e.lista === 'fila').map(e => e.livro);
  assert.deepEqual(await fila(), [x, y, z]); await db.rpc(a, 'ordenar_fila', {p_livros: [z, x, y]}); assert.deepEqual(await fila(), [z, x, y]);
});

/* ---------- Day streak ---------- */
const dias = async (id, quem = id) => (await db.rpc(id, 'carregar', {})).dias[quem];
test('Day streak: qualquer leitura vale, hoje sem ler não quebra, um dia inteiro sem ler zera', async () => {
  await db.relogio(sp('2027-03-01', '10:00')); const a = await db.pessoa('Diana'), l = await db.livro(a); assert.deepEqual(await dias(a), {n: 0, hoje: false}); // sem grupo também conta
  await db.le(a, l, 1); assert.deepEqual(await dias(a), {n: 1, hoje: true}); await db.le(a, l, 1); assert.equal((await dias(a)).n, 1);
  await db.relogio(sp('2027-03-02', '10:00')); await db.le(a, l, 1); await db.relogio(sp('2027-03-03', '23:50')); assert.deepEqual(await dias(a), {n: 2, hoje: false});
  await db.le(a, l, 1); assert.deepEqual(await dias(a), {n: 3, hoje: true});
  await db.relogio(sp('2027-03-04', '23:59')); assert.equal((await dias(a)).n, 3); await db.relogio(sp('2027-03-05', '00:01')); assert.deepEqual(await dias(a), {n: 0, hoje: false});
  await db.le(a, l, 1); assert.equal((await dias(a)).n, 1);
});
test('Day streak: a leitura sem internet vale no dia em que foi feita', async () => {
  await db.relogio(sp('2027-03-08', '20:00')); const a = await db.pessoa('Elza'), l = await db.livro(a); await db.le(a, l, 5);
  await db.relogio(sp('2027-03-10', '08:00')); assert.equal((await dias(a)).n, 0); await db.le(a, l, 5, {p_segundos_atras: 12 * 3600}); assert.deepEqual(await dias(a), {n: 2, hoje: false});
});
test('Day streak: o grupo vê o número; anulada não conta; quem é de fora não aparece', async () => {
  await db.relogio(sp('2027-03-14', '10:00')); const a = await db.pessoa('Fred'), b = await db.pessoa('Gal'), fora = await db.pessoa('Hel'), l = await db.livro(b), lf = await db.livro(fora); await db.le(b, l, 5); await db.le(fora, lf, 5);
  await db.relogio(sp('2027-03-15', '10:00')); const g = await db.grupo(a); await db.rpc(b, 'entrar_no_grupo', {p_codigo: g.codigo}); const x = await db.le(b, l, 5);
  const r = (await db.rpc(a, 'carregar', {})).dias; assert.deepEqual(r[b], {n: 2, hoje: true}); assert.deepEqual(r[a], {n: 0, hoje: false}); assert.equal(r[fora], undefined);
  await db.rpc(a, 'anular_leitura', {p_leitura: x, p_grupo: g.g}); assert.deepEqual(await dias(a, b), {n: 1, hoje: false});
  assert.deepEqual((await db.como(fora, 'select pessoa from privado.dias_seguidos($1)', [g.g])).map(y => y.pessoa), [fora]); // pedir por um grupo alheio não mostra ninguém dele
});

/* ---------- tema do grupo: em quais grupos cada livro vale ---------- */
const tema = (q, g, t) => db.rpc(q, 'salvar_tema', {p_grupo: g, p_tema: t}), marca = (q, l, gs) => db.rpc(q, 'marcar_livro', {p_livro: l, p_grupos: gs});
const doisGrupos = async (op = {}) => { const c = await cena(op, ['Ana', 'Beto']), [a, b] = c.ids, h = await db.grupo(b, {nome: 'Sem tema', ...op}); await db.rpc(a, 'entrar_no_grupo', {p_codigo: h.codigo}); await tema(a, c.g, ' Terror '); return {...c, a, b, h: h.g, hd: h.d, noG: q => db.rpc(q || a, 'carregar', {p_grupo: c.g}), noH: q => db.rpc(q || a, 'carregar', {p_grupo: h.g})}; };

test('tema: sem resposta o livro vale; marcado como não, pontua só no outro grupo', async () => {
  const {a, b, g, h, livros, noG, noH} = await doisGrupos(); let c = await noG(); assert.equal(c.grupo.tema, 'Terror'); assert.deepEqual(c.valem, []); assert.equal(c.grupos.find(x => x.id === h).tema, null);
  await db.le(a, livros[a], 10); assert.equal(pts(await noG(), a), 1); assert.equal(pts(await noH(), a), 1);
  await marca(a, livros[a], []); await db.relogio(sp(dia(1))); const l = await db.le(a, livros[a], 10);
  c = await noG(); assert.equal(pts(c, a), 1, 'o ponto de ontem fica, o de hoje não entra'); assert.equal(pts(await noH(), a), 2); assert.equal(c.dias[a].n, 2, 'o Day streak conta qualquer leitura'); assert.equal(c.leituras.find(x => x.id === l).fora, true); assert.equal(c.leituras.find(x => x.id === l).conta, false);
  const deB = await noG(b); assert.ok(!deB.leituras.some(x => x.id === l)); assert.equal(eu(deB, a).livro, null); assert.ok((await noH(b)).leituras.some(x => x.id === l)); assert.equal(eu(await noH(b), a).livro, livros[a]); assert.ok(g);
});
test('tema: pôr, trocar ou tirar não mexe em ponto ganho; marcar de volta recupera as leituras do livro', async () => {
  const {a, g, livros, noG} = await doisGrupos(); await db.le(a, livros[a], 10); await marca(a, livros[a], []); await db.relogio(sp(dia(1))); await db.le(a, livros[a], 10);
  await tema(a, g, 'Romance'); assert.equal(pts(await noG(), a), 1); await tema(a, g, ''); assert.equal((await noG()).grupo.tema, null); assert.equal(pts(await noG(), a), 1);
  await db.relogio(sp(dia(2))); await db.le(a, livros[a], 10); assert.equal(pts(await noG(), a), 2, 'sem tema, tudo vale de novo');
  await tema(a, g, 'História'); await marca(a, livros[a], [g]); assert.equal(pts(await noG(), a), 3, 'a leitura do dia 2 voltou'); assert.deepEqual((await noG()).valem, [{livro: livros[a], grupo: g, vale: true, tema: 'História'}]);
});
test('tema: a meta do dia soma só os livros que valem ali, e a marca é de cada livro e de cada pessoa', async () => {
  const {a, b, g, livros, noG} = await doisGrupos(), outro = await db.livro(a, 'Drácula', 400); await marca(a, livros[a], []); await marca(a, outro, [g]);
  await db.le(a, livros[a], 8); await db.le(a, outro, 6); assert.equal(pts(await noG(), a), 0); await db.le(a, outro, 4); assert.equal(pts(await noG(), a), 1); await db.le(b, livros[b], 10); assert.equal(pts(await noG(), b), 1);
});
test('tema: desafio encerrado não muda, nem o troféu', async () => {
  const {a, b, g, livros, noG} = await doisGrupos({semanas: 1}); await marca(a, livros[a], []); await db.le(a, livros[a], 10); await db.le(b, livros[b], 10);
  await db.relogio(sp(dia(7), '07:00')); let c = await noG(); assert.ok(c.desafio.encerrado); assert.deepEqual(c.trofeus.map(t => t.quem), [b]); await marca(a, livros[a], [g]); await tema(a, g, ''); c = await noG(); assert.equal(pts(c, a), 0); assert.equal(pts(c, b), 1); assert.deepEqual(c.trofeus.map(t => t.quem), [b]);
});
test('tema: até 30 letras; apagar a leitura e reenviar a mesma continuam certos', async () => {
  const {a, g, livros, noG} = await doisGrupos(); await assert.rejects(tema(a, g, 'x'.repeat(31)), /até 30/); await tema(a, g, '  Ficção   científica '); assert.equal((await noG()).grupo.tema, 'Ficção científica');
  await marca(a, livros[a], []); const l = await db.le(a, livros[a], 10); await db.rpc(a, 'registrar_leitura', {p_id: l, p_livro: livros[a], p_ate: 10}); assert.equal((await db.sql('select count(*)::int n from public.leituras_fora where leitura = $1', [l]))[0].n, 1);
  await db.rpc(a, 'apagar_leitura', {p_id: l}); assert.equal((await db.sql('select count(*)::int n from public.leituras_fora where leitura = $1', [l]))[0].n, 0);
});

test('importar livros: sem ponto nem leitura, sem repetir, sem mexer no que já estava, e só com dados certos', async () => {
  await db.relogio(sp('2027-01-04')); const a = await db.pessoa('Import'), b = await db.pessoa('Outra'), g = await db.grupo(a), L = (id, x = {}) => ({id: String(id), titulo: 'T' + id, autor: 'A', lista: 'terminei', paginas: 100, quando: '2020-01-02', ...x}), manda = (p, l) => db.rpc(p, 'importar_livros', {p_livros: JSON.stringify(l)});
  const v0 = await db.livro(a, 'Meu', 50, 'terminei'); assert.equal(await manda(a, [L(1), L(1), L(2, {lista: 'lendo', pagina: 30}), L(3, {paginas: null, lista: 'quero', quando: null})]), 3); assert.equal(await manda(a, [L(1, {lista: 'nao'}), L(4)]), 1); assert.equal(await manda(b, [L(1)]), 1);
  assert.deepEqual((await db.sql(`select b.titulo t, e.lista l, e.pagina_atual p from public.estante e join public.livros b on b.id = e.livro where e.pessoa = $1 order by e.lista, e.ordem desc`, [a])).map(x => [x.t, x.l, x.p]), [['T2', 'lendo', 30], ['T3', 'quero', 0], ['Meu', 'terminei', 50], ['T1', 'terminei', 100], ['T4', 'terminei', 100]]);
  const j = await db.rpc(a, 'carregar', {p_grupo: g.g}); assert.equal(j.leituras.length, 0); assert.equal(j.dias?.[a]?.n || 0, 0); assert.ok(j.pessoas.find(p => p.id === a).pontos.every(n => !n)); assert.ok(v0);
  for (const [l, m] of [[[], /de 1 a 500/], [Array.from({length: 501}, (_, i) => L(i)), /de 1 a 500/], [[L('x')], /não consegui entender/], [[L(9, {titulo: ' '})], /não consegui entender/], [[L(9, {lista: 'fila'})], /não consegui entender/], [[L(9, {quando: '2020-02-30'})], /não consegui entender/], [[L(9, {paginas: 0})], /Confira as páginas/], [[L(9, {lista: 'lendo', paginas: null})], /Confira as páginas/], [[L(9, {lista: 'lendo', pagina: 101})], /Confira as páginas/]]) await assert.rejects(manda(a, l), m);
  assert.equal((await db.sql(`select 1 from public.livros where criado_por = $1 and google_id = 'goodreads:9'`, [a])).length, 0, 'ou entra tudo ou nada'); await assert.rejects(db.como(null, `select public.importar_livros('[]')`, [], 'anon'), /permission denied/);
  // Sem páginas: muda de lista, mas não vai para "Lendo" nem recebe leitura
  const [s] = await db.sql(`select id from public.livros where criado_por = $1 and google_id = 'goodreads:3'`, [a]); await db.rpc(a, 'guardar_livro', {p_livro: s.id, p_lista: 'fila'}); await assert.rejects(db.rpc(a, 'guardar_livro', {p_livro: s.id, p_lista: 'lendo'}), /número de páginas/); await assert.rejects(db.rpc(a, 'registrar_leitura', {p_id: crypto.randomUUID(), p_livro: s.id, p_ate: 10})); await db.rpc(a, 'guardar_livro', {p_livro: s.id, p_lista: 'lendo', p_paginas: 90, p_pagina: 3});
  const novo = await db.rpc(a, 'salvar_livro', {p_titulo: 'N', p_autor: ''}); await assert.rejects(db.rpc(a, 'guardar_livro', {p_livro: novo, p_lista: 'quero'}), /número de páginas/);
});
test('capas do Goodreads: só livro meu e sem capa, quatro por vez, uma vez cada; nada mais muda', async () => {
  const a = await db.pessoa('Capista'), b = await db.pessoa('Intrusa'), L = (id, x = {}) => ({id: String(id), titulo: 'T' + id, autor: 'A', lista: 'terminei', paginas: 100, quando: '2020-01-0' + id, ...x}), I = l => db.rpc(a, 'importar_livros', {p_livros: JSON.stringify(l)}), fila = p => db.rpc(p, 'capas_a_buscar', {}), poe = (p, l, c) => db.rpc(p, 'guardar_capa', {p_livro: l, p_capa: c}), U = 'https://covers.openlibrary.org/b/id/1-M.jpg';
  const meu = await db.livro(a, 'Digitado', 50); await assert.rejects(I([L(1, {isbn: '12'})]), /não consegui entender/); await I([L(1, {isbn: '9780439023481'}), L(2, {isbn: '043902348X'}), L(3, {lista: 'quero'}), L(4), L(5), L(6, {lista: 'lendo', pagina: 3})]);
  const antes = await db.sql('select * from public.estante where pessoa = $1 order by livro', [a]); let f = await fila(a); assert.equal(f.faltam, 6); assert.deepEqual(f.livros.map(x => x.titulo), ['T6', 'T3', 'T1', 'T2']); assert.deepEqual(f.livros.map(x => x.isbn), [null, null, '9780439023481', '043902348X']);
  assert.deepEqual(await fila(b), {livros: [], faltam: 0}); const [x, y] = f.livros; await assert.rejects(poe(b, x.id, U), /não encontrado/); await assert.rejects(poe(a, meu, U), /não encontrado/); await assert.rejects(poe(a, x.id, 'https://outro.com/a.jpg'), /desconhecida/);
  await poe(a, x.id, U); await poe(a, y.id, null); f = await fila(a); assert.equal(f.faltam, 4); assert.deepEqual(f.livros.map(x => x.titulo), ['T1', 'T2', 'T4', 'T5']); await poe(a, x.id, U.replace('/1-', '/2-'));
  const capa = async id => (await db.sql('select capa_url c from public.livros where id = $1', [id]))[0].c; assert.equal(await capa(x.id), U, 'a que já tem não troca'); assert.equal(await capa(y.id), null); assert.deepEqual(await db.sql('select * from public.estante where pessoa = $1 order by livro', [a]), antes);
  for (const s of ['public.capas_a_buscar()', 'public.guardar_capa(gen_random_uuid(), null)']) await assert.rejects(db.como(null, 'select ' + s, [], 'anon'), /permission denied/); await assert.rejects(db.como(a, 'select * from privado.capas'), /permission denied/);
});
test('mudar a meta com o desafio valendo: vale no dia seguinte, e cada dia conta pela meta que valia nele', async () => {
  await db.relogio(sp('2027-01-04', '09:00')); const a = await db.pessoa('Admina'), b = await db.pessoa('Bento'), {g, d, codigo} = await db.grupo(a); await db.rpc(b, 'entrar_no_grupo', {p_codigo: codigo}); const la = await db.livro(a, 'LA', 2000), lb = await db.livro(b, 'LB', 2000);
  const ver = async (p = a) => (await db.rpc(p, 'carregar', {p_grupo: g})), pts = async p => (await ver()).pessoas.find(x => x.id === p).pontos.reduce((s, n) => s + n, 0), muda = (p, n) => db.rpc(p, 'mudar_meta', {p_desafio: d, p_meta: n});
  await db.le(a, la, 7); await db.le(b, lb, 10); assert.equal(await pts(a), 0); assert.equal(await pts(b), 1);
  await assert.rejects(muda(b, 5), /Só um admin/); await assert.rejects(muda(a, 0), /1 a 500/); await assert.rejects(muda(a, 501), /1 a 500/); await assert.rejects(db.como(null, 'select public.mudar_meta($1, 5)', [d], 'anon'), /permission denied/); await assert.rejects(db.como(a, 'insert into public.metas values ($1, $2, 5, $3, now())', [d, '2027-01-04', a]), /permission denied/);
  await muda(a, 8); await muda(a, 5); let c = await ver(b); assert.equal(c.desafio.meta, 10); assert.equal(c.desafio.metaInicial, 10); assert.deepEqual(c.desafio.metas, [{desde: '2027-01-05', meta: 5}], 'a última escolha do dia'); assert.equal(await pts(a), 0, 'hoje ainda vale a de 10');
  await muda(a, 10); assert.deepEqual((await ver()).desafio.metas, [], 'pedir a de hoje desiste'); await muda(a, 5);
  const espia = async () => { const [{v}] = await db.como(null, 'select public.espiar_convite($1) v', [codigo], 'anon'); return [v.meta, v.meta_nova]; }; assert.deepEqual(await espia(), [10, 5]);
  await db.relogio(sp('2027-01-05', '09:00')); assert.deepEqual(await espia(), [5, null]); assert.equal(await pts(a), 0, '7 páginas de ontem não viram ponto'); assert.equal(await pts(b), 1);
  // Leitura de ontem que ficou sem internet e só chegou hoje: conta em ontem, pela meta de ontem
  await db.rpc(b, 'registrar_leitura', {p_id: crypto.randomUUID(), p_livro: lb, p_ate: 16, p_segundos_atras: 12 * 3600}); await db.rpc(a, 'registrar_leitura', {p_id: crypto.randomUUID(), p_livro: la, p_ate: 9, p_segundos_atras: 12 * 3600}); assert.equal(await pts(a), 0, '9 páginas ontem: abaixo de 10'); assert.equal(await pts(b), 1);
  const l = await db.le(a, la, 5); await db.le(b, lb, 4); assert.equal(await pts(a), 1); assert.equal(await pts(b), 1); assert.equal((await ver()).desafio.meta, 5);
  // Anular e restaurar uma leitura antiga refaz o dia dela pela meta daquele dia
  await muda(a, 20); await db.relogio(sp('2027-01-06', '09:00')); assert.equal((await ver()).desafio.meta, 20); assert.equal(await pts(a), 1); await db.rpc(a, 'anular_leitura', {p_leitura: l, p_grupo: g, p_motivo: ''}); assert.equal(await pts(a), 0); await db.rpc(a, 'restaurar_leitura', {p_leitura: l, p_grupo: g}); assert.equal(await pts(a), 1);
  // Último dia: já não há amanhã. Encerrado: o resultado guardado é o mesmo do placar
  await db.relogio(sp('2027-01-31', '09:00')); await assert.rejects(muda(a, 5), /termina hoje/); const antes = [await pts(a), await pts(b)]; await db.relogio(sp('2027-02-01', '09:00')); await ver(); assert.deepEqual([await pts(a), await pts(b)], antes); await assert.rejects(muda(a, 5), /não está valendo/);
  assert.equal((await db.sql('select count(*)::int n from public.metas where desafio = $1', [d]))[0].n, 2); const fora = await db.pessoa('Fora'); assert.equal((await db.como(fora, 'select * from public.metas')).length, 0, 'de fora ninguém vê');
});
test('adiar o começo: volta a ficar marcado e recomeça do zero, com a meta mais nova; leituras, livros e Day streak ficam', async () => {
  await db.relogio(sp('2027-01-04', '09:00')); const a = await db.pessoa('Adia'), b = await db.pessoa('Bia'), {g, d, codigo} = await db.grupo(a); await db.rpc(b, 'entrar_no_grupo', {p_codigo: codigo}); const la = await db.livro(a, 'LA', 2000), lb = await db.livro(b, 'LB', 2000);
  const ver = (p = a) => db.rpc(p, 'carregar', {p_grupo: g}), adia = (p, s) => db.rpc(p, 'adiar_desafio', {p_desafio: d, p_inicio: s}); await db.le(a, la, 10); await db.relogio(sp('2027-01-05', '09:00')); await db.le(a, la, 10); await db.le(b, lb, 10); await db.rpc(a, 'mudar_meta', {p_desafio: d, p_meta: 5}); assert.equal(pts(await ver(), a), 2);
  await assert.rejects(adia(b, '2027-01-11'), /Só um admin/); for (const s of ['2027-01-12', '2027-01-04', '2026-12-28', '2027-06-07', null]) await assert.rejects(adia(a, s), /segunda-feira/); await assert.rejects(db.como(null, 'select public.adiar_desafio($1, $2)', [d, '2027-01-11'], 'anon'), /permission denied/);
  const antes = await db.sql('select * from public.leituras where pessoa = any($1) order by id', [[a, b]]), estante = await db.sql('select * from public.estante where pessoa = any($1) order by livro', [[a, b]]);
  await adia(a, '2027-01-11'); let c = await ver(b); assert.deepEqual([c.desafio.inicio, c.desafio.meta, c.desafio.metas, c.desafio.semanas, c.desafio.adiado], ['2027-01-11', 5, [], 4, true]); assert.equal(pts(c, a), 0); assert.equal(pts(c, b), 0); assert.equal(c.dias[a].n, 2); assert.equal(c.leituras.length, 3);
  assert.deepEqual(await db.sql('select * from public.leituras where pessoa = any($1) order by id', [[a, b]]), antes); assert.deepEqual(await db.sql('select * from public.estante where pessoa = any($1) order by livro', [[a, b]]), estante);
  await assert.rejects(db.rpc(a, 'mudar_meta', {p_desafio: d, p_meta: 8}), /não está valendo/); // marcado: a meta muda em "Editar desafio", para valer desde o começo
  await db.rpc(a, 'salvar_desafio', {p_desafio: d, p_grupo: g, p_nome: 'Janeiro', p_meta: 6, p_freq: 5, p_semanas: 4, p_medalha: 'coruja', p_metal: 'ouro', p_fita: 'creme', p_frase: ''}); assert.equal((await ver()).desafio.meta, 6);
  // Quem entra pelo convite enquanto está marcado começa junto
  const n = await db.pessoa('Novata'); const [{v}] = await db.como(null, 'select public.espiar_convite($1) v', [codigo], 'anon'); assert.deepEqual([v.meta, v.comeca], [6, '2027-01-11']); await db.rpc(n, 'entrar_no_grupo', {p_codigo: codigo}); const ln = await db.livro(n, 'LN', 500); await db.le(n, ln, 30); assert.equal(pts(await ver(), n), 0);
  // Uma leitura feita no domingo e enviada na segunda não conta; as de segunda contam para todos
  await db.relogio(sp('2027-01-11', '09:00')); await db.rpc(n, 'registrar_leitura', {p_id: randomUUID(), p_livro: ln, p_ate: 60, p_segundos_atras: 12 * 3600}); assert.equal(pts(await ver(), n), 0); await db.le(n, ln, 6); await db.le(a, la, 5); c = await ver(); assert.equal(pts(c, n), 1); assert.equal(pts(c, a), 0); assert.equal(c.pessoas.find(p => p.id === a).pontos.length, 4);
  await db.relogio(sp('2027-02-08', '09:00')); c = await ver(); assert.ok(c.desafio.encerrado); assert.deepEqual(c.trofeus.map(t => [t.quem, t.dia]), [[n, '2027-02-07']]); await assert.rejects(adia(a, '2027-02-15'), /já terminou/);
});
