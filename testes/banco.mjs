// Cria um banco novo com o esquema do Lectio e dá um jeito curto de agir como cada pessoa.
import pg from 'pg';
import {readFileSync, readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

pg.types.setTypeParser(1082, x => x); // datas como texto
const raiz = new URL('..', import.meta.url);
const conexao = {host: process.env.PGHOST || '/tmp', port: Number(process.env.PGPORT || 5499), user: process.env.PGUSER || 'postgres'};

export async function novoBanco(nome){
  if (nome !== 'lectio_local') nome += '_' + process.pid; // vários testes ao mesmo tempo
  const adm = new pg.Client({...conexao, database: 'postgres'}); await adm.connect();
  await adm.query(`drop database if exists ${nome} with (force)`); await adm.query(`create database ${nome}`); await adm.end();
  const pool = new pg.Pool({...conexao, database: nome, max: 5});
  pool.on('error', e => { if (e.code !== '57P01') throw e; }); // a conexão parada cai quando o banco de teste é apagado no fim
  await pool.query(readFileSync(new URL('testes/base-local.sql', raiz), 'utf8'));
  const pasta = new URL('supabase/migrations/', raiz);
  for (const f of readdirSync(pasta).filter(f => f.endsWith('.sql')).sort()) await pool.query(readFileSync(new URL(f, pasta), 'utf8'));
  // relógio de teste
  await pool.query(`create table privado.relogio (t timestamptz); insert into privado.relogio values (now());
    create or replace function privado.agora() returns timestamptz language sql stable security definer set search_path = '' as 'select t from privado.relogio'`);
  const db = {
    pool,
    sql: (q, v) => pool.query(q, v).then(r => r.rows),
    relogio: t => pool.query('update privado.relogio set t = $1', [t]),
    async como(id, q, v, papel = 'authenticated'){
      const c = await pool.connect();
      try{
        await c.query('begin'); await c.query(`set local role ${papel}`);
        await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(id ? {sub: id, role: papel} : {role: papel})]);
        const r = await c.query(q, v); await c.query('commit'); return r.rows;
      }catch(e){ await c.query('rollback'); throw e; }finally{ c.release(); }
    },
    async rpc(id, fn, args = {}){
      args = Object.fromEntries(Object.entries(args).map(([k, v]) => [k, Array.isArray(v) && v.some(x => x && typeof x === 'object') ? JSON.stringify(v) : v])); // lista de objetos é jsonb, como no PostgREST
      const ks = Object.keys(args);
      const r = await db.como(id, `select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`, ks.map(k => args[k]));
      return r[0]?.v;
    },
    async pessoa(nome, email){
      const id = randomUUID(); await pool.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, email || nome.toLowerCase() + '@exemplo.com', {full_name: nome}]);
      return id;
    },
    async livro(id, titulo = 'Dom Casmurro', paginas = 1000, lista = 'lendo'){
      const l = await db.rpc(id, 'salvar_livro', {p_titulo: titulo, p_autor: 'Autor'}); await db.rpc(id, 'guardar_livro', {p_livro: l, p_lista: lista, p_paginas: paginas}); return l;
    },
    async le(id, livro, n, extra = {}){
      const [e] = await db.sql('select pagina_atual from public.estante where pessoa = $1 and livro = $2', [id, livro]), lid = randomUUID();
      await db.rpc(id, 'registrar_leitura', {p_id: lid, p_livro: livro, p_ate: e.pagina_atual + n, ...extra}); return lid;
    },
    async grupo(criador, {meta = 10, freq = 5, semanas = 4, nesta = true, comecar = true, nome = 'Amici'} = {}){
      const g = await db.rpc(criador, 'criar_grupo', {p_nome: nome});
      const d = await db.rpc(criador, 'salvar_desafio', {p_grupo: g, p_nome: 'Janeiro', p_meta: meta, p_freq: freq, p_semanas: semanas, p_medalha: 'coruja', p_metal: 'ouro', p_fita: 'creme', p_frase: 'Qui legit, vincit'});
      if (comecar) await db.rpc(criador, 'comecar_desafio', {p_desafio: d, p_nesta_semana: nesta});
      const {codigo} = (await db.sql('select codigo from public.convites where grupo = $1', [g]))[0];
      return {g, d, codigo};
    },
    async fim(){ await pool.end(); const c = new pg.Client({...conexao, database: 'postgres'}); await c.connect(); await c.query(`drop database if exists ${nome} with (force)`); await c.end(); },
  };
  return db;
}
export const sp = (dia, hora = '12:00') => `${dia}T${hora}:00-03:00`;
