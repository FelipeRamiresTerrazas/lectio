// Quem pode ver e fazer o quê. Cada teste age como uma pessoa logada, com as mesmas permissões do navegador.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {novoBanco, sp} from './banco.mjs';

let db, ana, beto, caio, fora, G, D, codigo, livroBeto, leitura, foto, trecho;
const TABELAS = ['perfis', 'livros', 'estante', 'leituras', 'grupos', 'membros', 'convites', 'desafios', 'resultados', 'trofeus', 'anulacoes', 'trechos', 'comentarios', 'marcas', 'livros_no_grupo', 'leituras_fora'];
before(async () => {
  db = await novoBanco('lectio_acesso'); await db.relogio(sp('2027-01-04', '08:00'));
  [ana, beto, caio, fora] = [await db.pessoa('Ana'), await db.pessoa('Beto'), await db.pessoa('Caio'), await db.pessoa('Fora')];
  ({g: G, d: D, codigo} = await db.grupo(ana, {semanas: 1}));
  await db.rpc(beto, 'entrar_no_grupo', {p_codigo: codigo}); await db.rpc(caio, 'entrar_no_grupo', {p_codigo: codigo});
  livroBeto = await db.livro(beto); await db.livro(beto, 'Segredo', 100, 'quero');
  leitura = randomUUID(); foto = `${beto}/${leitura}.jpg`;
  await db.rpc(beto, 'registrar_leitura', {p_id: leitura, p_livro: livroBeto, p_ate: 12, p_foto: foto});
  await db.como(beto, `insert into storage.objects (bucket_id, name) values ('fotos', $1)`, [foto]);
  trecho = randomUUID(); await db.rpc(beto, 'publicar_trecho', {p_id: trecho, p_grupo: G, p_livro: livroBeto, p_trecho: 'Olhos de ressaca'});
  await db.rpc(ana, 'comentar', {p_trecho: trecho, p_texto: 'Boa'}); await db.rpc(caio, 'marcar_trecho', {p_trecho: trecho});
});
after(() => db.fim());
const falha = (p, re) => assert.rejects(p, re);

test('toda tabela tem RLS ligada e nenhuma aceita gravação direta', async () => {
  const semRls = await db.sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`); assert.deepEqual(semRls, []);
  for (const t of TABELAS) for (const p of ['insert', 'update', 'delete', 'truncate'])
    for (const r of ['anon', 'authenticated']) assert.equal((await db.sql(`select has_table_privilege($1, 'public.' || $2, $3) ok`, [r, t, p]))[0].ok, false, `${r} ${p} ${t}`);
});
test('sem login não se lê nem se chama nada', async () => {
  for (const t of TABELAS) await falha(db.como(null, `select * from public.${t}`, [], 'anon'), /permission denied/);
  const fns = await db.sql(`select p.oid::regprocedure::text f from pg_proc p where p.pronamespace in ('public'::regnamespace, 'privado'::regnamespace) and has_function_privilege('anon', p.oid, 'execute') and p.proname <> 'agora'`);
  assert.deepEqual(fns, [{f: 'espiar_convite(text)'}]); // a única aberta: o convite se apresenta a quem tem o código
  await falha(db.como(null, 'select public.carregar()', []), /Entre na sua conta/);
});
test('convite sem conta: só com o código certo, e só o necessário', async () => {
  const cod = (await db.sql('select codigo from public.convites where grupo = $1', [G]))[0].codigo, espia = async (c, papel = 'anon') => (await db.como(null, 'select public.espiar_convite($1) v', [c], papel))[0].v;
  const v = await espia(cod); assert.deepEqual(Object.keys(v).sort(), ['avatar', 'comeca', 'cor', 'criador', 'meta', 'meta_nova', 'nome', 'pessoas', 'so_quem_criou', 'tema']); assert.ok(!JSON.stringify(v).match(/[0-9a-f]{8}-[0-9a-f]{4}/), 'nenhum código interno');
  assert.deepEqual(await espia(` ${cod.toUpperCase()} `), v); for (const c of ['', null, cod.slice(0, 19), '%', cod.replace(/.$/, x => x === '0' ? '1' : '0')]) assert.equal(await espia(c), null, String(c));
  await falha(db.como(null, 'select privado.por_foto(gen_random_uuid(), null)', [], 'anon'), /permission denied/); await falha(db.como(null, 'select public.por_foto(gen_random_uuid(), null)', [], 'anon'), /permission denied/);
  const dono = (await db.sql('select criador from public.grupos where id = $1', [G]))[0].criador; assert.equal(v.criador, (await db.sql('select nome from public.perfis where id = $1', [dono]))[0].nome);
});
test('foto depois da leitura: só na própria, só na própria pasta, e nunca numa anulada', async () => {
  const [{pessoa: q}] = await db.sql('select pessoa from public.leituras where id = $1', [leitura]), p = f => db.rpc(q, 'por_foto', {p_id: leitura, p_foto: f}), ve = async () => (await db.sql('select foto from public.leituras where id = $1', [leitura]))[0].foto, antes = await ve();
  await p(`${q}/${leitura}-0a1b2c3d.jpg`); assert.equal(await ve(), `${q}/${leitura}-0a1b2c3d.jpg`); await p(`${q}/${leitura}.jpg`); await p(null); assert.equal(await ve(), null);
  for (const f of ['', 'x', `${fora}/${leitura}.jpg`, `${q}/${fora}.jpg`, `${q}/${leitura}.png`, `${q}/${leitura}-0a1b2c3d.jpg/../x`, `${q}/${leitura}.jpg\n`, `${q}/../${fora}/${leitura}.jpg`]) await falha(p(f), /Foto inválida/);
  await falha(db.rpc(fora, 'por_foto', {p_id: leitura, p_foto: null}), /não encontrada/); await db.sql('update public.leituras set foto = $2 where id = $1', [leitura, antes]);
});
test('quem não é do grupo não vê nada dele', async () => {
  for (const t of TABELAS){ const r = await db.como(fora, `select * from public.${t}`); assert.equal(r.length, t === 'perfis' ? 1 : 0, t); }
  const c = await db.rpc(fora, 'carregar', {p_grupo: G}); assert.equal(c.grupo, null); assert.deepEqual(c.pessoas, []); assert.deepEqual(c.leituras, []); assert.deepEqual(c.trechos, []);
});
test('quem não é do grupo não age nele', async () => {
  const D2 = {p_nome: 'X', p_meta: 1, p_freq: 1, p_semanas: 1, p_medalha: 'pena', p_metal: 'ouro', p_fita: 'azul', p_frase: ''};
  for (const [f, a] of [['anular_leitura', {p_leitura: leitura, p_grupo: G}], ['renomear_grupo', {p_grupo: G, p_nome: 'x'}], ['trocar_convite', {p_grupo: G}], ['remover_pessoa', {p_grupo: G, p_pessoa: beto}],
    ['definir_admin', {p_grupo: G, p_pessoa: fora, p_admin: true}], ['definir_todos_admins', {p_grupo: G, p_todos: true}], ['salvar_desafio', {p_grupo: G, ...D2}], ['salvar_trofeu', {p_desafio: D, p_medalha: 'pena', p_metal: 'ouro', p_fita: 'azul', p_frase: ''}],
    ['cancelar_desafio', {p_desafio: D}], ['comentar', {p_trecho: trecho, p_texto: 'x'}], ['marcar_trecho', {p_trecho: trecho}], ['apagar_trecho', {p_id: trecho}], ['apagar_leitura', {p_id: leitura}],
    ['guardar_livro', {p_livro: livroBeto, p_lista: 'lendo', p_paginas: 100}], ['entrar_no_grupo', {p_codigo: 'chute'}], ['sair_do_grupo', {p_grupo: G}]])
    await assert.rejects(db.rpc(fora, f, a), e => e.code === "P0001" || assert.fail(f + ": " + e.message));
});
test('um membro comum não faz o que é de admin', async () => {
  for (const [f, a] of [['anular_leitura', {p_leitura: leitura, p_grupo: G}], ['restaurar_leitura', {p_leitura: leitura, p_grupo: G}], ['renomear_grupo', {p_grupo: G, p_nome: 'x'}], ['trocar_convite', {p_grupo: G}], ['remover_pessoa', {p_grupo: G, p_pessoa: beto}],
    ['definir_admin', {p_grupo: G, p_pessoa: beto, p_admin: true}], ['definir_todos_admins', {p_grupo: G, p_todos: true}], ['cancelar_desafio', {p_desafio: D}], ['apagar_trecho', {p_id: trecho}],
    ['salvar_trofeu', {p_desafio: D, p_medalha: 'pena', p_metal: 'ouro', p_fita: 'azul', p_frase: ''}]]) await falha(db.rpc(caio, f, a), /Só |não pode/);
  assert.equal((await db.rpc(caio, 'carregar', {p_grupo: G})).grupo.convite, null); // o convite é só dos admins
  assert.equal((await db.rpc(ana, 'carregar', {p_grupo: G})).grupo.convite, codigo);
});
test('só quem criou o grupo escolhe os admins, um a um ou todos', async () => {
  await db.rpc(ana, 'definir_admin', {p_grupo: G, p_pessoa: beto, p_admin: true});
  await db.rpc(beto, 'renomear_grupo', {p_grupo: G, p_nome: 'Amici Librorum'});
  await falha(db.rpc(beto, 'definir_admin', {p_grupo: G, p_pessoa: caio, p_admin: true}), /Só quem criou/);
  await falha(db.rpc(beto, 'remover_pessoa', {p_grupo: G, p_pessoa: ana}), /não pode ser removido/);
  await db.rpc(ana, 'definir_todos_admins', {p_grupo: G, p_todos: true}); await db.rpc(caio, 'renomear_grupo', {p_grupo: G, p_nome: 'Amici'});
  await db.rpc(ana, 'definir_todos_admins', {p_grupo: G, p_todos: false}); await falha(db.rpc(caio, 'renomear_grupo', {p_grupo: G, p_nome: 'x'}), /Só um admin/);
  await db.rpc(ana, 'definir_admin', {p_grupo: G, p_pessoa: beto, p_admin: false}); await falha(db.rpc(beto, 'trocar_convite', {p_grupo: G}), /Só um admin/);
});
test('as listas de cada um são só dele; os amigos veem o que ele está lendo agora', async () => {
  const c = await db.rpc(ana, 'carregar', {p_grupo: G}); assert.equal(c.pessoas.find(p => p.id === beto).livro, livroBeto); assert.equal(c.pessoas.find(p => p.id === beto).pag, 12);
  assert.ok(!c.livros.some(l => l.titulo === 'Segredo')); assert.ok((await db.rpc(beto, 'carregar', {})).livros.some(l => l.titulo === 'Segredo'));
  assert.deepEqual((await db.como(ana, 'select distinct lista from public.estante where pessoa = $1', [beto])).map(x => x.lista), ['lendo']);
});
test('a foto só abre para quem vê a leitura, e só a dona envia ou apaga', async () => {
  const ve = q => db.como(q, `select name from storage.objects`).then(r => r.length);
  assert.equal(await ve(ana), 1); assert.equal(await ve(beto), 1); assert.equal(await ve(fora), 0);
  await falha(db.como(caio, `insert into storage.objects (bucket_id, name) values ('fotos', $1)`, [`${beto}/x.jpg`]), /row-level security/);
  assert.equal((await db.como(ana, `delete from storage.objects returning 1`)).length, 0); assert.equal(await ve(beto), 1);
  await falha(db.rpc(caio, 'registrar_leitura', {p_id: randomUUID(), p_livro: await db.livro(caio), p_ate: 3, p_foto: foto}), /Foto inválida/);
});
test('quem entra depois não mostra ao grupo o que leu antes', async () => {
  const dora = await db.pessoa('Dora'), l = await db.livro(dora); const antiga = await db.le(dora, l, 15);
  await db.relogio(sp('2027-01-05', '08:00')); await db.rpc(dora, 'entrar_no_grupo', {p_codigo: codigo}); const nova = await db.le(dora, l, 10);
  const c = await db.rpc(ana, 'carregar', {p_grupo: G}), ids = c.leituras.map(x => x.id); assert.ok(ids.includes(nova)); assert.ok(!ids.includes(antiga));
  assert.equal(c.pessoas.find(p => p.id === dora).pontos[0], 1);
  assert.equal((await db.rpc(dora, 'carregar', {p_grupo: G})).leituras.find(x => x.id === antiga).conta, false);
});
test('quem é removido perde o acesso, some da colocação e não volta pelo link antigo', async () => {
  const eva = await db.pessoa('Eva'); await db.rpc(eva, 'entrar_no_grupo', {p_codigo: codigo}); await db.rpc(ana, 'remover_pessoa', {p_grupo: G, p_pessoa: eva});
  assert.equal((await db.como(eva, 'select * from public.leituras')).length, 0); assert.equal((await db.rpc(eva, 'carregar', {p_grupo: G})).grupo, null);
  await falha(db.rpc(eva, 'entrar_no_grupo', {p_codigo: codigo}), /não vale mais/); await falha(db.rpc(eva, 'ver_convite', {p_codigo: codigo}), /não vale mais/);
  assert.equal((await db.rpc(ana, 'carregar', {p_grupo: G})).pessoas.find(p => p.id === eva).ativo, false);
});
test('quem sai e volta mantém os pontos; se o criador sai, o grupo passa a outro', async () => {
  await db.relogio(sp('2027-01-04', '08:00')); const u = await db.pessoa('Ugo'), v = await db.pessoa('Vera'); const x = await db.grupo(u);
  await db.rpc(v, 'entrar_no_grupo', {p_codigo: x.codigo}); const l = await db.livro(v); await db.le(v, l, 10);
  await db.rpc(v, 'sair_do_grupo', {p_grupo: x.g}); await db.relogio(sp('2027-01-06')); await db.rpc(v, 'entrar_no_grupo', {p_codigo: x.codigo});
  assert.equal((await db.rpc(v, 'carregar', {p_grupo: x.g})).pessoas.find(p => p.id === v).pontos[0], 1);
  await db.rpc(u, 'sair_do_grupo', {p_grupo: x.g}); const c = await db.rpc(v, 'carregar', {p_grupo: x.g}); assert.equal(c.grupo.criador, v); assert.ok(c.grupo.convite);
});
test('comentários e trechos: o autor e os admins apagam, os outros não', async () => {
  const t = randomUUID(); await db.rpc(beto, 'publicar_trecho', {p_id: t, p_grupo: G, p_livro: livroBeto, p_trecho: 'Outro'}); await db.rpc(caio, 'comentar', {p_trecho: t, p_texto: 'oi'});
  const [{id}] = await db.sql('select id from public.comentarios where trecho = $1', [t]);
  await falha(db.rpc(beto, 'apagar_comentario', {p_id: id}), /não pode/); await db.rpc(caio, 'apagar_comentario', {p_id: id});
  await falha(db.rpc(caio, 'apagar_trecho', {p_id: t}), /não pode/); await db.rpc(ana, 'apagar_trecho', {p_id: t});
});
test('o nome da conta do Google vira o nome no app', async () => {
  const [p] = await db.sql(`select nome from public.perfis where id = $1`, [ana]); assert.equal(p.nome, 'Ana');
  const id = randomUUID(); await db.sql(`insert into auth.users (id, email) values ($1, 'ze@exemplo.com')`, [id]); assert.equal((await db.sql('select nome from public.perfis where id = $1', [id]))[0].nome, 'ze');
});

test('capa só de catálogo conhecido, e o mesmo código não duplica o livro', async () => {
  const id = await db.pessoa('Capista'), salva = (t, g, c) => db.rpc(id, 'salvar_livro', {p_titulo: t, p_autor: 'A', p_google_id: g, p_capa_url: c}), capa = async l => (await db.sql('select capa_url from public.livros where id = $1', [l]))[0].capa_url;
  const ol = await salva('Torto arado', 'ol:OL1M', 'https://covers.openlibrary.org/b/id/12369648-M.jpg'); assert.equal(await capa(ol), 'https://covers.openlibrary.org/b/id/12369648-M.jpg');
  assert.equal(await salva('Torto arado', 'ol:OL1M', null), ol); assert.notEqual(await salva('Torto arado', 'OL1M', null), ol);
  for (const c of ['https://outro.com/a.jpg', 'https://covers.openlibrary.org.outro.com/a.jpg', 'http://covers.openlibrary.org/a.jpg']) assert.equal(await capa(await salva('X', null, c)), null);
});

test('avatar: cada um troca só o seu, só entre os que existem, e só quem é do grupo vê', async () => {
  const a = await db.pessoa('Vera'), b = await db.pessoa('Xico'), fora = await db.pessoa('Yara'), g = await db.grupo(a); await db.rpc(b, 'entrar_no_grupo', {p_codigo: g.codigo});
  const {readFileSync} = await import('node:fs'), ids = Object.keys(new Function(readFileSync(new URL('../web/idioma.js', import.meta.url), 'utf8') + readFileSync(new URL('../web/avatares.js', import.meta.url), 'utf8') + ';return AVATARES')()); assert.equal(ids.length, 32);
  const ve = async q => (await db.rpc(q, 'carregar', {})).avatares;
  assert.deepEqual(await ve(a), {}); for (const id of ids) await db.rpc(a, 'salvar_avatar', {p_avatar: id}); // todo desenho do app é aceito pelo banco
  assert.deepEqual(await ve(a), {[a]: ids.at(-1)}); assert.deepEqual(await ve(b), {[a]: ids.at(-1)}); assert.deepEqual(await ve(fora), {});
  await assert.rejects(db.rpc(a, 'salvar_avatar', {p_avatar: '<svg onload=1>'}), /não existe/); await assert.rejects(db.como(b, `update public.perfis set avatar = 'gato' where id = $1`, [a]), /permission denied/);
  await db.rpc(a, 'salvar_avatar', {p_avatar: null}); assert.deepEqual(await ve(b), {});
});
test('tema: só admin muda, só o dono marca o livro, e a leitura de fora do tema não aparece nem com a foto', async () => {
  await db.relogio(sp('2027-03-01', '09:00')); const [a, b, c] = [await db.pessoa('Tita'), await db.pessoa('Tadeu'), await db.pessoa('Tomé')], g = await db.grupo(a); for (const x of [b]) await db.rpc(x, 'entrar_no_grupo', {p_codigo: g.codigo});
  for (const x of [b, c]) await falha(db.rpc(x, 'salvar_tema', {p_grupo: g.g, p_tema: 'Terror'}), /Só um admin/); await db.rpc(a, 'salvar_tema', {p_grupo: g.g, p_tema: 'Terror'}); assert.equal((await db.rpc(c, 'ver_convite', {p_codigo: g.codigo})).tema, 'Terror');
  const l = await db.livro(b, 'Iracema', 200); for (const x of [a, c]) await falha(db.rpc(x, 'marcar_livro', {p_livro: l, p_grupos: []}), /não está na sua estante/);
  const h = await db.grupo(c); await db.rpc(c, 'salvar_tema', {p_grupo: h.g, p_tema: 'Romance'}); await db.rpc(b, 'marcar_livro', {p_livro: l, p_grupos: [h.g]}); // grupo alheio na lista não cria nada nele
  assert.deepEqual((await db.sql('select grupo, vale from public.livros_no_grupo where livro = $1', [l])), [{grupo: g.g, vale: false}]);
  const x = randomUUID(), f = `${b}/${x}.jpg`; await db.rpc(b, 'registrar_leitura', {p_id: x, p_livro: l, p_ate: 12, p_foto: f}); await db.como(b, `insert into storage.objects (bucket_id, name) values ('fotos', $1)`, [f]);
  const ve = async q => [(await db.como(q, 'select 1 from public.leituras where id = $1', [x])).length, (await db.como(q, 'select 1 from storage.objects where name = $1', [f])).length]; assert.deepEqual(await ve(b), [1, 1]); assert.deepEqual(await ve(a), [0, 0]); assert.deepEqual(await ve(c), [0, 0]);
  await db.rpc(b, 'marcar_livro', {p_livro: l, p_grupos: [g.g]}); assert.deepEqual(await ve(a), [1, 1]); assert.deepEqual(await ve(c), [0, 0]);
});
