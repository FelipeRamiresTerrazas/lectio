// Imita as partes do Supabase que o Lectio usa, em cima de um Postgres local, para testar sem tocar no projeto de verdade.
// Uso: npm run local (precisa de um Postgres; ver PGHOST/PGPORT em testes/banco.mjs). NÃO serve para produção: não confere senha nem assinatura.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';

const TIPOS = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
export const LIVROS = [['Torto arado', 'Itamar Vieira Junior', 264], ['Vidas secas', 'Graciliano Ramos', 176], ['O hobbit', 'J. R. R. Tolkien', null]]
  .map(([titulo, autor, paginas], i) => ({google_id: 'g' + i, titulo, autor, paginas, capa: null, ano: '2019', editora: 'Exemplo', idioma: 'pt'}));

export function sessaoDe(id, email){
  const exp = Math.floor(Date.now() / 1000) + 3600, user = {id, email, aud: 'authenticated', role: 'authenticated', user_metadata: {}, app_metadata: {}};
  return {access_token: `${b64({alg: 'HS256', typ: 'JWT'})}.${b64({sub: id, role: 'authenticated', exp})}.x`, refresh_token: 'r-' + id, token_type: 'bearer', expires_in: 3600, expires_at: exp, user};
}

export async function sobe(db, porta = 0){
  const est = {caiu: false, buscas: 0, falta: null, codigos: new Map(), arquivos: new Map()};
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), partes = []; for await (const p of req) partes.push(p);
    const corpo = Buffer.concat(partes), manda = (s, o) => { res.writeHead(s, {'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}); res.end(o === undefined ? '' : JSON.stringify(o)); };
    if (req.method === 'OPTIONS') return manda(200, {});
    const api = /^\/(rest|auth|storage|functions)\/v1\/(.*)/.exec(u.pathname);
    if (est.caiu && api) return req.socket.destroy();
    let eu = null; try{ eu = JSON.parse(Buffer.from((req.headers.authorization || '').split('.')[1], 'base64url')).sub; }catch{}
    try{
      if (!api){
        // o app mora numa pasta, como em github.io/lectio/: assim um caminho começado em "/" quebra aqui também
        if (u.pathname === '/' || u.pathname === '/lectio'){ res.writeHead(302, {location: '/lectio/' + u.search}); return res.end(); }
        if (!u.pathname.startsWith('/lectio/')) return manda(404, {});
        const f = decodeURIComponent(u.pathname.slice(7)).replace(/^\/$/, '/index.html'); if (f.includes('..')) return manda(400, {});
        if (f === '/config.js'){ res.writeHead(200, {'content-type': 'text/javascript'}); return res.end(`window.LECTIO = {url: location.origin, chave: 'local', semCopia: true};`); }
        const c = await readFile(new URL('../web' + f, import.meta.url)).catch(() => null); if (!c) return manda(404, {});
        res.writeHead(200, {'content-type': TIPOS[extname(f)] || 'application/octet-stream'}); return res.end(c);
      }
      const [, parte, resto] = api;
      if (parte === 'auth'){
        if (resto === 'authorize'){ // no lugar da tela do Google: escolhe uma pessoa de exemplo
          const ps = await db.sql('select id, nome from public.perfis order by nome'); res.writeHead(200, {'content-type': TIPOS['.html']});
          return res.end(`<meta name=viewport content="width=device-width"><h1>Entrar como</h1>${ps.map(p => { const c = 'c' + p.id; est.codigos.set(c, p.id); return `<p><a href="${u.searchParams.get('redirect_to')}?code=${c}">${p.nome}</a>`; }).join('')}`);
        }
        if (resto === 'token'){
          const b = JSON.parse(corpo), id = u.searchParams.get('grant_type') === 'pkce' ? b.code_verifier && est.codigos.get(b.auth_code) : b.refresh_token?.slice(2);
          return id ? manda(200, sessaoDe(id, 'exemplo@lectio')) : manda(400, {code: 'bad_code_verifier', message: 'código inválido'});
        }
        return manda(200, {});
      }
      if (parte === 'rest'){
        const fn = /^rpc\/([a-z_]+)$/.exec(resto)?.[1]; if (!fn) return manda(404, {code: 'PGRST125', message: 'só funções'});
        const a = JSON.parse(corpo.toString() || '{}'), ks = Object.keys(a).filter(k => /^p_[a-z_]+$/.test(k));
        const r = await db.como(eu, `select to_jsonb(public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as v`, ks.map(k => a[k]), eu ? 'authenticated' : 'anon');
        return manda(200, r[0]?.v ?? null);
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
    }catch(e){ manda(e.code === '42501' ? 403 : 400, {code: e.code || 'X', message: e.message}); }
  });
  await new Promise(r => srv.listen(porta, '127.0.0.1', r));
  return Object.assign(est, {url: `http://localhost:${srv.address().port}`, para: () => { srv.closeAllConnections(); return new Promise(r => srv.close(r)); }});
}

if (import.meta.url === pathToFileURL(process.argv[1]).href){
  const {novoBanco} = await import('../testes/banco.mjs'), db = await novoBanco('lectio_local');
  await db.sql(`create or replace function privado.agora() returns timestamptz language sql stable set search_path = '' as 'select now()'`);
  for (const n of ['Felipe', 'Lívia', 'Caio']) await db.pessoa(n);
  console.log('Lectio local em', (await sobe(db, 5173)).url);
}
