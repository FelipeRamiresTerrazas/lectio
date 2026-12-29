// Excluir conta, denunciar, bloquear e termos.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {novoBanco, sp} from './banco.mjs';
import {apagaFotos} from '../supabase/functions/excluir-conta/exclusao.ts';

let db; before(async () => { db = await novoBanco('lectio_protecao'); }); after(() => db.fim());
const DIA = '2027-02-03'; // quarta
async function cena(...ps){ await db.relogio(sp(DIA, '09:00')); const ids = []; for (const p of ps) ids.push(await db.pessoa(p)); const g = await db.grupo(ids[0]); for (const id of ids.slice(1)) await db.rpc(id, 'entrar_no_grupo', {p_codigo: g.codigo}); return [g, ...ids]; }
const trecho = async (id, g, l, t = 'Uma frase') => { const i = randomUUID(); await db.rpc(id, 'publicar_trecho', {p_id: i, p_grupo: g, p_livro: l, p_trecho: t}); return i; };
const tela = (id, g) => db.rpc(id, 'carregar', {p_grupo: g});
const pontos = (t, id) => t.pessoas.find(p => p.id === id)?.pontos.reduce((a, b) => a + b, 0);
const conta = async (tab, col, id) => Number((await db.sql(`select count(*) n from ${tab} where ${col} = $1`, [id]))[0].n);
const exclui = id => db.como(id, 'select public.excluir_conta($1)', [id], 'service_role');
const foto = async (id, l) => { const r = await db.le(id, l, 1), c = `${id}/${r}.jpg`; await db.como(id, `insert into storage.objects (bucket_id, name) values ('fotos', $1)`, [c]); await db.rpc(id, 'por_foto', {p_id: r, p_foto: c}); return [r, c]; };
const vejo = async (id, c) => (await db.como(id, 'select 1 from storage.objects where name = $1', [c])).length;

test('excluir a conta de quem criou o grupo passa o grupo adiante e não mexe nos pontos dos outros', async () => {
  const [g, a, b, c] = await cena('Ana', 'Bia', 'Caio'); await db.rpc(a, 'definir_admin', {p_grupo: g.g, p_pessoa: c, p_admin: true});
  const la = await db.livro(a), lb = await db.livro(b); await db.le(a, la, 12); await db.le(b, lb, 12); await trecho(a, g.g, la); const tb = await trecho(b, g.g, lb);
  await db.rpc(a, 'comentar', {p_trecho: tb, p_texto: 'Que bonito'});
  assert.deepEqual((await db.rpc(a, 'antes_de_excluir')).grupos, [{nome: 'Amici', passa: 'Caio'}]);
  await exclui(a);
  const t = await tela(b, g.g); assert.equal(t.grupo.criador, c); assert.equal(pontos(t, b), 1); assert.ok(!t.pessoas.some(p => p.id === a));
  assert.equal(t.trechos.length, 1); assert.equal(t.trechos[0].com.length, 0);
  for (const [tab, col] of [['auth.users', 'id'], ['public.perfis', 'id'], ['public.livros', 'criado_por'], ['public.estante', 'pessoa'], ['public.leituras', 'pessoa'], ['public.membros', 'pessoa'], ['public.trechos', 'pessoa'], ['public.comentarios', 'pessoa']]) assert.equal(await conta(tab, col, a), 0, tab);
  await db.rpc(c, 'renomear_grupo', {p_grupo: g.g, p_nome: 'Segue'}); assert.equal((await tela(b, g.g)).grupo.nome, 'Segue');
});

test('sem mais ninguém, o grupo vai junto; grupos de outras pessoas ficam', async () => {
  const [g, a] = await cena('Davi'), [h, b] = await cena('Eva'); await db.rpc(a, 'entrar_no_grupo', {p_codigo: h.codigo});
  await exclui(a); assert.equal(await conta('public.grupos', 'id', g.g), 0); assert.equal((await tela(b, h.g)).pessoas.length, 1);
});

test('troféu e placar dos outros ficam quando um dos vencedores vai embora', async () => {
  const [g, a, b] = await cena('Fabi', 'Gil'); await db.le(a, await db.livro(a), 12); await db.le(b, await db.livro(b), 12);
  await db.relogio(sp('2027-03-01', '09:00')); await tela(a, g.g); assert.equal(await conta('public.trofeus', 'desafio', g.d), 2);
  await exclui(a); const t = await tela(b, g.g); assert.equal(t.trofeus.length, 1); assert.equal(pontos(t, b), 1);
});

test('a anulação continua quando quem anulou exclui a conta', async () => {
  const [g, a, b] = await cena('Hugo', 'Iara'), l = await db.le(b, await db.livro(b), 12); await db.rpc(a, 'anular_leitura', {p_leitura: l, p_grupo: g.g, p_motivo: 'x'});
  await exclui(a); const t = await tela(b, g.g); assert.equal(pontos(t, b), 0); assert.deepEqual(t.leituras[0].anulada, {por: null, motivo: 'x'});
});

test('bloqueio vale nos dois sentidos, some o conteúdo e a foto, e os pontos ficam', async () => {
  const [g, a, b, c] = await cena('Jô', 'Kátia', 'Léo'), la = await db.livro(a), lb = await db.livro(b); await db.le(b, lb, 12);
  const ta = await trecho(a, g.g, la), tb = await trecho(b, g.g, lb), tc = await trecho(c, g.g, await db.livro(c)); await db.rpc(b, 'comentar', {p_trecho: tc, p_texto: 'oi'}); await db.rpc(b, 'marcar_trecho', {p_trecho: tc});
  const [, f] = await foto(b, lb); assert.equal(await vejo(a, f), 1);
  await db.rpc(a, 'bloquear', {p_pessoa: b}); await db.rpc(a, 'bloquear', {p_pessoa: b});
  let t = await tela(a, g.g); assert.deepEqual(t.trechos.map(x => x.id).sort(), [ta, tc].sort()); const x = t.trechos.find(x => x.id === tc); assert.deepEqual([x.com, x.gostei], [[], []]); assert.equal(pontos(t, b), 1); assert.equal(await vejo(a, f), 0);
  t = await tela(b, g.g); assert.deepEqual(t.trechos.map(x => x.id).sort(), [tb, tc].sort()); assert.equal((await tela(c, g.g)).trechos.length, 3); assert.equal(await vejo(c, f), 1);
  await assert.rejects(db.rpc(b, 'comentar', {p_trecho: ta, p_texto: 'oi'}), /não encontrado/); await assert.rejects(db.rpc(b, 'marcar_trecho', {p_trecho: ta}), /não encontrado/);
  assert.deepEqual((await db.rpc(a, 'minha_protecao')).bloqueei, [{id: b, nome: 'Kátia'}]);
  const pb = await db.rpc(b, 'minha_protecao'); assert.deepEqual([pb.bloqueei, pb.esconder], [[], [a]]);
  await db.rpc(b, 'desbloquear', {p_pessoa: a}); assert.equal((await tela(a, g.g)).trechos.length, 2); // só quem bloqueou desfaz
  await db.rpc(a, 'desbloquear', {p_pessoa: b}); assert.equal((await tela(a, g.g)).trechos.length, 3);
});

test('só bloqueia quem é de um grupo seu, e nunca a si mesmo', async () => {
  const [, a] = await cena('Mia'), x = await db.pessoa('Estranho');
  await assert.rejects(db.rpc(a, 'bloquear', {p_pessoa: x}), /nenhum grupo/); await assert.rejects(db.rpc(a, 'bloquear', {p_pessoa: a}), /si mesmo/);
});

test('denúncia: some para quem denunciou, o admin decide sem ver quem foi', async () => {
  const [g, a, b, c] = await cena('Nina', 'Otto', 'Pia'), t = await trecho(b, g.g, await db.livro(b), 'Algo ruim');
  await db.rpc(c, 'denunciar', {p_grupo: g.g, p_tipo: 'trecho', p_alvo: t, p_motivo: 'ofensa', p_detalhe: 'me ofendeu'});
  assert.equal((await tela(c, g.g)).trechos.length, 0); assert.equal((await tela(a, g.g)).trechos.length, 1);
  assert.deepEqual(await db.rpc(b, 'denuncias_abertas'), []); assert.deepEqual(await db.rpc(c, 'denuncias_abertas'), []);
  const [d] = await db.rpc(a, 'denuncias_abertas'); assert.equal(d.copia, 'Algo ruim'); assert.ok(!JSON.stringify(d).includes(c));
  await assert.rejects(db.rpc(b, 'decidir_denuncia', {p_id: d.id, p_decisao: 'manter'}), /não pode/);
  await db.rpc(a, 'decidir_denuncia', {p_id: d.id, p_decisao: 'remover'}); const z = await tela(a, g.g); assert.equal(z.trechos.length, 0); assert.equal(z.pessoas.find(p => p.id === b).ativo, false);
  assert.deepEqual(await db.rpc(a, 'denuncias_abertas'), []); await assert.rejects(db.rpc(b, 'entrar_no_grupo', {p_codigo: g.codigo}), /não vale mais/);
});

test('denúncia contra o admin ou o grupo só chega a quem cuida do app', async () => {
  const [g, a, b, c] = await cena('Quim', 'Rui', 'Sol'), op = await db.pessoa('Dono'); await db.sql('insert into privado.operadores values ($1)', [op]);
  await db.rpc(a, 'definir_admin', {p_grupo: g.g, p_pessoa: c, p_admin: true}); const t = await trecho(a, g.g, await db.livro(a));
  await db.rpc(b, 'denunciar', {p_grupo: g.g, p_tipo: 'trecho', p_alvo: t, p_motivo: 'golpe'}); await db.rpc(b, 'denunciar', {p_grupo: g.g, p_tipo: 'grupo', p_alvo: g.g, p_motivo: 'menor'});
  for (const x of [a, c]) assert.deepEqual(await db.rpc(x, 'denuncias_abertas'), []);
  const ds = await db.rpc(op, 'denuncias_abertas'); assert.equal(ds.length, 2); assert.equal((await db.rpc(op, 'minha_protecao')).cuido, true);
  await db.rpc(op, 'decidir_denuncia', {p_id: ds.find(d => d.tipo === 'trecho').id, p_decisao: 'apagar'}); assert.equal(await conta('public.trechos', 'id', t), 0);
  await db.rpc(op, 'decidir_denuncia', {p_id: ds.find(d => d.tipo === 'grupo').id, p_decisao: 'remover'}); assert.equal(await conta('public.grupos', 'id', g.g), 0);
  await db.sql('delete from privado.operadores');
});

test('foto denunciada: quem decide apaga o arquivo, e a leitura e os pontos ficam', async () => {
  const [g, a, b, c] = await cena('Téo', 'Uma', 'Vic'), l = await db.livro(b); await db.le(b, l, 12); const [r] = await foto(b, l), f = `${b}/${r}-0a1b2c3d.jpg`; // foto trocada: o nome novo tem mais oito letras
  await db.como(b, `insert into storage.objects (bucket_id, name) values ('fotos', $1)`, [f]); await db.rpc(b, 'por_foto', {p_id: r, p_foto: f});
  await db.rpc(c, 'denunciar', {p_grupo: g.g, p_tipo: 'foto', p_alvo: r, p_motivo: 'sexual'}); assert.equal(await vejo(c, f), 0); assert.ok((await db.rpc(c, 'minha_protecao')).denunciei.includes(r));
  const del = id => db.como(id, `delete from storage.objects where name = $1 returning 1`, [f]);
  assert.equal((await del(a)).length, 0); const [d] = await db.rpc(a, 'denuncias_abertas'); await db.rpc(a, 'decidir_denuncia', {p_id: d.id, p_decisao: 'apagar'});
  assert.equal((await del(c)).length, 0); assert.equal((await del(a)).length, 1); const t = await tela(a, g.g); assert.equal(t.leituras.find(x => x.id === r).foto, null); assert.equal(pontos(t, b), 1);
});

test('foto de livro que não vale no grupo com tema não é denunciada por lá', async () => {
  const [g, a, b] = await cena('Ravi', 'Tati'); await db.rpc(a, 'salvar_tema', {p_grupo: g.g, p_tema: 'Terror'}); const l = await db.livro(b); await db.rpc(b, 'marcar_livro', {p_livro: l, p_grupos: []}); const [r] = await foto(b, l);
  await assert.rejects(db.rpc(a, 'denunciar', {p_grupo: g.g, p_tipo: 'foto', p_alvo: r, p_motivo: 'outro'}), /não está mais/);
});

test('denúncia recusada: de fora, do que é seu, do que não existe; repetida não duplica; some depois de 90 dias', async () => {
  const [g, a, b] = await cena('Wil', 'Xis'), x = await db.pessoa('Fora'), t = await trecho(b, g.g, await db.livro(b)), arg = {p_grupo: g.g, p_tipo: 'trecho', p_alvo: t, p_motivo: 'outro'};
  await assert.rejects(db.rpc(x, 'denunciar', arg), /não está neste grupo/); await assert.rejects(db.rpc(b, 'denunciar', arg), /É seu|é seu/); await assert.rejects(db.rpc(a, 'denunciar', {...arg, p_alvo: randomUUID()}), /não está mais/);
  await assert.rejects(db.rpc(a, 'denunciar', {...arg, p_tipo: 'xyz'}), /não está mais/); await assert.rejects(db.rpc(a, 'denunciar', {...arg, p_motivo: 'xyz'}), /motivo/);
  await db.rpc(a, 'denunciar', arg); await db.rpc(a, 'denunciar', arg); assert.equal(await conta('privado.denuncias', 'grupo', g.g), 1);
  const op = await db.pessoa('Dono2'); await db.sql('insert into privado.operadores values ($1)', [op]); const meu = (await db.rpc(op, 'denuncias_abertas')).find(d => d.grupo === g.g); await db.rpc(op, 'decidir_denuncia', {p_id: meu.id, p_decisao: 'manter'});
  assert.equal(await conta('public.trechos', 'id', t), 1); await db.relogio(sp('2027-06-03')); const t2 = await trecho(b, g.g, await db.livro(b, 'Outro')); await db.rpc(a, 'denunciar', {...arg, p_alvo: t2});
  const d2 = (await db.rpc(op, 'denuncias_abertas')).find(d => d.alvo === t2); await db.rpc(op, 'decidir_denuncia', {p_id: d2.id, p_decisao: 'manter'}); assert.equal(await conta('privado.denuncias', 'grupo', g.g), 1);
});

test('excluir a conta apaga as denúncias contra a pessoa e solta as que ela fez', async () => {
  const [g, , b, c] = await cena('Zé', 'Yan', 'Zoe'), tb = await trecho(b, g.g, await db.livro(b)), tc = await trecho(c, g.g, await db.livro(c));
  await db.rpc(c, 'denunciar', {p_grupo: g.g, p_tipo: 'trecho', p_alvo: tb, p_motivo: 'outro'}); await db.rpc(b, 'denunciar', {p_grupo: g.g, p_tipo: 'trecho', p_alvo: tc, p_motivo: 'outro'});
  await exclui(b); const r = await db.sql('select quem, acusado from privado.denuncias where grupo = $1', [g.g]); assert.deepEqual(r, [{quem: null, acusado: c}]);
});

test('termos: guarda a versão aceita mais nova', async () => {
  const a = await db.pessoa('Leitor'); assert.equal((await db.rpc(a, 'minha_protecao')).termos, null); await db.rpc(a, 'aceitar_termos', {p_versao: '2027-01'}); await db.rpc(a, 'aceitar_termos', {p_versao: '2027-01'}); assert.equal((await db.rpc(a, 'minha_protecao')).termos, '2027-01');
});

test('o aplicativo não alcança a exclusão direta, as tabelas nem as contas alheias', async () => {
  const [g, a, b] = await cena('Alê', 'Bel');
  for (const papel of ['anon', 'authenticated']){
    for (const s of ['public', 'privado']) await assert.rejects(db.como(a, `select ${s}.excluir_conta($1)`, [b], papel), /permission denied/);
    for (const q of ['public.bloqueios', 'privado.denuncias', 'privado.operadores', 'privado.aceites']) await assert.rejects(db.como(a, `select * from ${q}`, [], papel), /permission denied/, q);
    for (const q of ['posso_decidir(null)', `herdeiro('${g.g}', '${a}')`]) await assert.rejects(db.como(a, `select privado.${q}`, [], papel), /permission denied/);
  }
  await assert.rejects(db.como(null, 'select public.minha_protecao()', [], 'anon'), /permission denied/);
});

test('fotos: apaga em lotes, para no erro e só na pasta da pessoa', async () => {
  let l = Array.from({length: 250}, (_, i) => ({name: i % 2 ? i + '.jpg' : i + '-0a1b2c3d.jpg'})); const idas = [];
  const p = {list: async (id, {limit}) => ({data: l.slice(0, limit), error: null}), remove: async c => { idas.push(c); l = l.slice(c.length); return {error: null}; }};
  assert.equal(await apagaFotos(p, 'eu'), 250); assert.deepEqual(idas.map(x => x.length), [100, 100, 50]); assert.ok(idas.flat().every(c => c.startsWith('eu/')));
  await assert.rejects(apagaFotos({...p, list: async () => ({data: null, error: {message: 'x'}})}, 'eu'), /listar/); l = [{name: 'a'}]; await assert.rejects(apagaFotos({...p, remove: async () => ({error: {message: 'x'}})}, 'eu'), /apagar/);
});

test('notificação da denúncia: só a quem pode decidir, uma vez, sem dizer quem, de quem nem o quê', async () => {
  const [g, a, b, c, d] = await cena('Ara', 'Ben', 'Cid', 'Dea'), op = await db.pessoa('Responde'), n = (id, x) => db.rpc(id, 'ligar_avisos', {p_endereco: 'https://fcm.googleapis.com/fcm/send/' + x, p_chave: 'B' + 'a'.repeat(86), p_segredo: 's'.repeat(22)});
  await db.sql('insert into privado.operadores values ($1)', [op]); for (const [i, x] of [[a, 'ara'], [b, 'ben'], [c, 'cid'], [d, 'dea'], [op, 'op']]) await n(i, x);
  const avisa = async q => (await db.como(q, 'select public.preparar_aviso_denuncia($1) v', [q], 'service_role'))[0].v, quem = v => v?.aparelhos.map(x => x.endereco.split('/').at(-1)).sort();
  assert.equal(await avisa(c), null); const t = await trecho(b, g.g, await db.livro(b), 'Palavrão'); await db.rpc(c, 'denunciar', {p_grupo: g.g, p_tipo: 'trecho', p_alvo: t, p_motivo: 'ofensa'});
  const v = await avisa(c); assert.deepEqual(quem(v), ['ara', 'op']); assert.equal(v.abre, 'denuncias'); assert.equal(v.corpo, 'No grupo Amici. Toque para decidir.'); assert.ok(!/Cid|Ben|Palavr/.test(v.titulo + v.corpo)); assert.equal(await avisa(c), null, 'a mesma denúncia não avisa de novo');
  await db.rpc(b, 'denunciar', {p_grupo: g.g, p_tipo: 'pessoa', p_alvo: a, p_motivo: 'outro'}); assert.deepEqual(quem(await avisa(b)), ['op'], 'contra um admin, só quem cuida do app');
  for (const p of ['anon', 'authenticated']) await assert.rejects(db.como(c, 'select public.preparar_aviso_denuncia($1)', [c], p), /permission denied/); await db.sql('delete from privado.operadores');
});
test('bloqueio: a leitura de um não vira notificação para o outro, e a tela recebe só o que é de cada um', async () => {
  const [g, a, b, c] = await cena('Eli', 'Flor', 'Guto'), n = (id, x) => db.rpc(id, 'ligar_avisos', {p_endereco: 'https://fcm.googleapis.com/fcm/send/' + x, p_chave: 'B' + 'a'.repeat(86), p_segredo: 's'.repeat(22)}); for (const [i, x] of [[a, 'eli'], [b, 'flor'], [c, 'guto']]) await n(i, x);
  await db.rpc(a, 'bloquear', {p_pessoa: b}); const prep = async (q, l) => (await db.como(q, 'select public.preparar_aviso($1, $2) v', [l, q], 'service_role'))[0].v?.aparelhos.map(x => x.endereco.split('/').at(-1)).sort();
  assert.deepEqual(await prep(b, await db.le(b, await db.livro(b), 12)), ['guto']); assert.deepEqual(await prep(a, await db.le(a, await db.livro(a), 12)), ['guto']);
  assert.deepEqual((await tela(a, g.g)).protecao, {bloqueei: [{id: b, nome: 'Flor'}], esconder: [b], denunciei: [], termos: null, cuido: false, denuncias: []}); const pb = (await tela(b, g.g)).protecao; assert.deepEqual([pb.bloqueei, pb.esconder], [[], [a]]);
  await db.rpc(c, 'denunciar', {p_grupo: g.g, p_tipo: 'pessoa', p_alvo: b, p_motivo: 'golpe'}); assert.deepEqual((await tela(a, g.g)).protecao.denuncias, [g.g]); for (const x of [b, c]) assert.deepEqual((await tela(x, g.g)).protecao.denuncias, []);
});
test('excluir: desafio valendo continua com os pontos e os livros dos outros, inclusive com tema, em mais de um grupo', async () => {
  const [g, a, b] = await cena('Hera', 'Ivan'), h = await db.grupo(a, {nome: 'Outro'}); await db.rpc(b, 'entrar_no_grupo', {p_codigo: h.codigo}); await db.rpc(a, 'salvar_tema', {p_grupo: h.g, p_tema: 'Terror'}); const lb = await db.livro(b); await db.rpc(b, 'marcar_livro', {p_livro: lb, p_grupos: []}); await db.le(b, lb, 12); const antes = [pontos(await tela(b, g.g), b), pontos(await tela(b, h.g), b)];
  await exclui(a); assert.deepEqual([pontos(await tela(b, g.g), b), pontos(await tela(b, h.g), b)], antes); assert.deepEqual(antes, [1, 0]); for (const x of [g.g, h.g]){ const t = await tela(b, x); assert.equal(t.grupo.criador, b); assert.equal(t.desafio.encerrado, false); assert.equal(t.pessoas.length, 1); }
  const novo = await db.pessoa('Jade'); await db.rpc(novo, 'entrar_no_grupo', {p_codigo: g.codigo}); assert.equal((await tela(novo, g.g)).pessoas.length, 2);
});
