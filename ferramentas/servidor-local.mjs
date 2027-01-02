// Imita as partes do Supabase que o app usa, em cima de um Postgres local, para testar sem tocar no projeto de verdade.
// Uso: npm run local (precisa de um Postgres; ver PGHOST/PGPORT em testes/banco.mjs). NÃO serve para produção: não confere senha nem assinatura.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';

const TIPOS = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const NOME = /nome: '([^']+)'/.exec(await readFile(new URL('../web/config.js', import.meta.url), 'utf8'))[1];
export const LIVROS = [['Torto arado', 'Itamar Vieira Junior', 264], ['Vidas secas', 'Graciliano Ramos', 176], ['O hobbit', 'J. R. R. Tolkien', null]]
  .map(([titulo, autor, paginas], i) => ({google_id: 'g' + i, titulo, autor, paginas, capa: null, ano: '2019', editora: 'Exemplo', idioma: 'pt'}));

export function sessaoDe(id, email, dados = {}){
  const exp = Math.floor(Date.now() / 1000) + 3600, user = {id, email, aud: 'authenticated', role: 'authenticated', user_metadata: dados, app_metadata: {}};
  return {access_token: `${b64({alg: 'HS256', typ: 'JWT'})}.${b64({sub: id, role: 'authenticated', exp})}.c2ln`, refresh_token: 'r-' + id, token_type: 'bearer', expires_in: 3600, expires_at: exp, user};
}

export async function sobe(db, porta = 0){
  const est = {caiu: false, buscas: 0, falta: null, codigos: new Map(), arquivos: new Map(),
    // entrada: google ligado?, confirmação de e-mail desligada?, envia para qualquer endereço?; contas e e-mails enviados
    google: true, autoconfirma: false, envia: true, contas: new Map(), dados: new Map(), emails: [], avisos: [], notificacoes: true};
  const recusa = (s, code, extra) => Object.assign(new Error(code), {conta: s, corpo: {code: s, error_code: code, msg: code, ...extra}});
  function manda_email(email, tipo, id, volta){ if (est.remetente) throw recusa(500, 'unexpected_failure', {msg: tipo === 'signup' ? 'Error sending confirmation email' : 'Error sending recovery email'}); if (!est.envia) throw recusa(400, 'email_address_not_authorized'); const x = sessaoDe(id, email, est.dados.get(id)); est.emails.push({email, tipo, link: `${volta}#access_token=${x.access_token}&expires_in=3600&refresh_token=${x.refresh_token}&token_type=bearer&type=${tipo}`}); }
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), partes = []; for await (const p of req) partes.push(p);
    const corpo = Buffer.concat(partes), manda = (s, o) => { res.writeHead(s, {'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}); res.end(o === undefined ? '' : JSON.stringify(o)); };
    if (req.method === 'OPTIONS') return manda(200, {});
    const api = /^\/(rest|auth|storage|functions)\/v1\/(.*)/.exec(u.pathname);
    if (est.caiu && api) return req.socket.destroy();
    if (est.falha && api) return est.falha === 'banco' ? manda(503, {code: 'PGRST002', message: 'Could not query the database for the schema cache. Retrying.'}) : manda(500, {});
    let eu = null; try{ eu = JSON.parse(Buffer.from((req.headers.authorization || '').split('.')[1], 'base64url')).sub; }catch{}
    try{
      if (!api){
        // o app mora numa pasta, como em github.io/lectio/: assim um caminho começado em "/" quebra aqui também
        if (u.pathname === '/' || u.pathname === '/lectio'){ res.writeHead(302, {location: '/lectio/' + u.search}); return res.end(); }
        if (!u.pathname.startsWith('/lectio/')) return manda(404, {});
        const f = decodeURIComponent(u.pathname.slice(7)).replace(/^\/$/, '/index.html'); if (f.includes('..')) return manda(400, {});
        if (f === '/config.js'){ res.writeHead(200, {'content-type': 'text/javascript'}); return res.end(`window.LECTIO = {nome: '${NOME}', url: location.origin, chave: 'local', semCopia: true, pausaCapas: 5, esperaSessao: 800, google: ${est.google}, notificacoes: ${est.notificacoes}, enviaEmail: ${est.envia}};`); }
        const c = await readFile(new URL('../web' + f, import.meta.url)).catch(() => null); if (!c) return manda(404, {});
        res.writeHead(200, {'content-type': TIPOS[extname(f)] || 'application/octet-stream'}); return res.end(c);
      }
      const [, parte, resto] = api;
      if (parte === 'auth'){
        const b = corpo.length ? JSON.parse(corpo) : {}, volta = u.searchParams.get('redirect_to'), c = est.contas.get(b.email?.toLowerCase());
        if (resto === 'settings') return manda(200, {external: {google: est.google, email: true}, disable_signup: false, mailer_autoconfirm: est.autoconfirma});
        if (resto === 'signup'){
          if (b.password.length < 6) throw recusa(422, 'weak_password', {weak_password: {reasons: ['length']}});
          if (c && est.autoconfirma) throw recusa(422, 'user_already_exists');
          if (c?.ok) return manda(200, {id: randomUUID(), email: b.email, aud: 'authenticated', identities: []}); // não conta que a conta existe
          const id = c?.id || randomUUID(); if (!c) est.dados.set(id, b.data || {});
          if (!est.autoconfirma) manda_email(b.email, 'signup', id, volta);
          if (!c) await db.sql('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, b.email, b.data]);
          est.contas.set(b.email.toLowerCase(), {id, senha: b.password, ok: est.autoconfirma});
          return manda(200, est.autoconfirma ? sessaoDe(id, b.email, est.dados.get(id)) : {id, email: b.email, aud: 'authenticated', identities: [{}], confirmation_sent_at: new Date().toISOString()});
        }
        if (resto === 'resend'){ if (c && !c.ok) manda_email(b.email, 'signup', c.id, volta); return manda(200, {}); }
        if (resto === 'recover'){ if (c) manda_email(b.email, 'recovery', c.id, volta); return manda(200, {}); }
        if (resto === 'user'){
          const x = [...est.contas].find(([, x]) => x.id === eu); if (!eu) throw recusa(401, 'bad_jwt');
          if (req.method === 'PUT' && b.data) est.dados.set(eu, Object.fromEntries(Object.entries({...est.dados.get(eu), ...b.data}).filter(([, v]) => v !== null)));
          if (req.method === 'PUT' && x && b.password){ if (x[1].senha === b.password) throw recusa(422, 'same_password'); x[1].senha = b.password; }
          if (x) x[1].ok = true; // abrir o link confirma o e-mail
          return manda(200, sessaoDe(eu, x?.[0] || 'exemplo@lectio', est.dados.get(eu)).user);
        }
        if (resto === 'token' && u.searchParams.get('grant_type') === 'password'){
          if (!c || c.senha !== b.password) throw recusa(400, 'invalid_credentials');
          if (!c.ok) throw recusa(400, 'email_not_confirmed');
          return manda(200, sessaoDe(c.id, b.email, est.dados.get(c.id)));
        }
        if (resto === 'authorize'){ // no lugar da tela do Google: escolhe uma pessoa de exemplo
          const ps = await db.sql('select id, nome from public.perfis order by nome'); res.writeHead(200, {'content-type': TIPOS['.html']});
          return res.end(`<meta name=viewport content="width=device-width"><h1>Entrar como</h1>${ps.map(p => { const c = 'c' + p.id; est.codigos.set(c, p.id); return `<p><a href="${u.searchParams.get('redirect_to')}?code=${c}">${p.nome}</a>`; }).join('')}`);
        }
        if (resto === 'token'){
          const id = u.searchParams.get('grant_type') === 'pkce' ? b.code_verifier && est.codigos.get(b.auth_code) : b.refresh_token?.slice(2);
          return id ? manda(200, sessaoDe(id, 'exemplo@lectio')) : manda(400, {code: 'bad_code_verifier', message: 'código inválido'});
        }
        return manda(200, {});
      }
      if (parte === 'rest'){
        if (resto === 'trofeus' && u.searchParams.get('select') === 'pontos,desafios(semanas,grupos(nome))'){ // uma das duas leituras diretas do app; como o PostgREST, com as regras de leitura da pessoa
          const [d, p] = ['desafio', 'pessoa'].map(k => u.searchParams.get(k)?.replace(/^eq\./, '')); if (est.semTrofeu) return manda(500, {message: 'fora'});
          return manda(200, await db.como(eu, `select t.pontos, (select jsonb_build_object('semanas', d.semanas, 'grupos', (select jsonb_build_object('nome', g.nome) from public.grupos g where g.id = d.grupo)) from public.desafios d where d.id = t.desafio) as desafios from public.trofeus t where t.desafio = $1 and t.pessoa = $2`, [d, p]));
        }
        if (resto === 'estante' && u.searchParams.get('select') === 'livro,pag:pagina_atual,total:paginas'){ // o que um colega está lendo
          return manda(200, await db.como(eu, 'select livro, pagina_atual as pag, paginas as total from public.estante where pessoa = $1 and lista = $2 order by atualizado_em desc', ['pessoa', 'lista'].map(k => u.searchParams.get(k).slice(3))));
        }
        if (resto === 'leituras' && u.searchParams.get('select') === 'id,livro,paginas,lida_em'){ // as estatísticas: as minhas leituras, de mil em mil
          const p = u.searchParams.get('pessoa').slice(3), de = Number(u.searchParams.get('offset') || 0), n = Math.min(1000, Number(u.searchParams.get('limit') || 1000));
          return manda(200, await db.como(eu, 'select id, livro, paginas, lida_em from public.leituras where pessoa = $1 order by lida_em, id offset $2 limit $3', [p, de, n]));
        }
        const fn = /^rpc\/([a-z_]+)$/.exec(resto)?.[1]; if (!fn) return manda(404, {code: 'PGRST125', message: 'só funções'});
        const a = JSON.parse(corpo.toString() || '{}'), ks = Object.keys(a).filter(k => /^p_[a-z_]+$/.test(k));
        const r = await db.como(eu, `select to_jsonb(public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as v`, ks.map(k => Array.isArray(a[k]) && a[k].some(x => x && typeof x === 'object') ? JSON.stringify(a[k]) : a[k]), eu ? 'authenticated' : 'anon');
        return manda(200, r[0]?.v ?? null);
      }
      if (parte === 'functions' && resto === 'avisar'){
        const b = JSON.parse(corpo); if (b.denuncia){ const [{v}] = await db.como(eu, 'select public.preparar_aviso_denuncia($1) v', [eu], 'service_role'); if (v) est.avisos.push(v); return manda(202, {espera: 0}); }
        if (b.acao === 'chave') return manda(200, {chave: 'B' + 'k'.repeat(86)});
        if (est.avisarFalha) return manda(500, {erro: 'tente'}); (est.leituras ??= []).push(b.leitura); return manda(202, {espera: 30}); // a espera e o envio são da função; aqui só fica anotado o pedido
      }
      if (parte === 'functions' && resto === 'excluir-conta'){
        if (JSON.parse(corpo).confirmo !== 'EXCLUIR') return manda(400, {erro: 'confirmar'}); if (est.exclusaoFalha) return manda(500, {erro: 'tente'});
        await db.sql('delete from storage.objects where name like $1', [eu + '/%']); await db.como(eu, 'select public.excluir_conta($1)', [eu], 'service_role');
        for (const [k, c] of est.contas) if (c.id === eu) est.contas.delete(k); return manda(200, {ok: true});
      }
      if (parte === 'functions' && JSON.parse(corpo).capas){ // aqui o catálogo é est.capas: título e a capa dele
        est.pedidosCapa = (est.pedidosCapa || 0) + 1; if (!est.capas) return manda(200, {capas: {}, faltam: 1, falta: 'catalogo'});
        const [{v}] = await db.como(eu, 'select public.capas_a_buscar() v'), capas = {}; for (const b of v.livros){ const c = est.capas[b.titulo] || null; await db.como(eu, 'select public.guardar_capa($1, $2)', [b.id, c]); if (c) capas[b.id] = c; }
        return manda(200, {capas, faltam: v.faltam - v.livros.length});
      }
      if (parte === 'functions'){ est.buscas++; const {q} = JSON.parse(corpo); return manda(200, {livros: est.falta ? [] : LIVROS.filter(b => (b.titulo + b.autor).toLowerCase().includes(q.toLowerCase())), falta: est.falta}); }
      // fotos
      if (resto.startsWith('object/sign/fotos/')){ const c = resto.slice(18).split('?')[0]; res.writeHead(200, {'content-type': 'image/jpeg'}); return res.end(est.arquivos.get(c)); }
      if (resto === 'object/sign/fotos'){
        const {paths} = JSON.parse(corpo), ve = new Set((await db.como(eu, 'select name from storage.objects where name = any($1)', [paths])).map(x => x.name));
        return manda(200, paths.map(p => ve.has(p) ? {path: p, signedURL: `/object/sign/fotos/${p}?token=x`, error: null} : {path: p, signedURL: null, error: 'not_found'}));
      }
      if (resto === 'object/fotos' && req.method === 'DELETE'){ for (const p of JSON.parse(corpo).prefixes) await db.como(eu, 'delete from storage.objects where name = $1', [p]); return manda(200, []); }
      if (resto.startsWith('object/fotos/') && req.method === 'POST'){ const c = resto.slice(13); await db.como(eu, `insert into storage.objects (bucket_id, name) values ('fotos', $1)`, [c]); est.arquivos.set(c, corpo); return manda(200, {Key: 'fotos/' + c}); }
      return manda(404, {message: 'não imitado'});
    }catch(e){ if (e.conta) return manda(e.conta, e.corpo); manda(e.code === '42501' ? 403 : 400, {code: e.code || 'X', message: e.message}); }
  });
  await new Promise(r => srv.listen(porta, '127.0.0.1', r));
  return Object.assign(est, {url: `http://localhost:${srv.address().port}`, para: () => { srv.closeAllConnections(); return new Promise(r => srv.close(r)); }});
}

if (import.meta.url === pathToFileURL(process.argv[1]).href){
  const {novoBanco} = await import('../testes/banco.mjs'), db = await novoBanco('lectio_local');
  await db.sql(`create or replace function privado.agora() returns timestamptz language sql stable set search_path = '' as 'select now()'`);
  for (const n of ['Felipe', 'Lívia', 'Caio']) await db.pessoa(n);
  console.log('App local em', (await sobe(db, 5173)).url);
}
