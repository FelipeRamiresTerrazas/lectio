// Busca livros no Google Books, quando há chave (segredo GOOGLE_BOOKS_KEY, que nunca chega ao navegador), e no Open Library
// quando não há, ou quando o Google falha, está sem cota ou não acha nada. Só responde a quem está logado.
import {withSupabase} from 'npm:@supabase/server@1';
import * as google from './google.ts';
import * as aberto from './openlibrary.ts';
import * as capas from './capas.ts';

type Resposta = {livros: google.Livro[]; fonte?: string; falta?: string};
const AGENTE = {'User-Agent': 'Lectio (clube de leitura)'}, INTERVALO = 1100;
const guardadas = new Map<string, Resposta>(); // enquanto a função está de pé, a mesma busca não sai de novo

async function pega(url: string, prazo: number, headers = {}) {
  const r = await fetch(url, {headers, signal: AbortSignal.timeout(prazo)}).catch(() => null);
  if (r?.ok) return {json: await r.json().catch(() => null)};
  console.error('Catálogo respondeu', new URL(url).hostname, r?.status ?? 'nada');
  return {status: r?.status};
}

// Procura a capa de até quatro livros trazidos do Goodreads e já guarda, em nome da pessoa: o banco só entrega e só aceita livro dela.
// Um pedido por vez e com intervalo, como o catálogo pede. Se ele falhar, o livro continua na fila para outra hora.
// deno-lint-ignore no-explicit-any
async function buscaCapas(sb: any) {
  const banco = async (fn: string, args = {}) => { const {data, error} = await sb.rpc(fn, args); if (error) throw new Error(`${fn}: ${error.message}`); return data; };
  const {livros, faltam} = await banco('capas_a_buscar') as {livros: (capas.Pedido & {id: string})[]; faltam: number};
  const achadas: Record<string, string> = {}; let feitos = 0, antes = 0;
  for (const p of livros) {
    let capa: string | null = null;
    if (capas.daParaBuscar(p)) for (const porIsbn of p.isbn ? [true, false] : [false]) {
      const espera = antes + INTERVALO - Date.now(); if (espera > 0) await new Promise(ok => setTimeout(ok, espera));
      antes = Date.now(); const r = await pega(capas.endereco(p, porIsbn), 12000, AGENTE);
      if (!r.json && [400, 404, 422].includes(r.status!)) continue; // pedido que ele não aceita: não trava a fila
      if (!r.json) return {capas: achadas, faltam: faltam - feitos, falta: r.status === 429 ? 'cota' : 'catalogo'};
      if ((capa = capas.escolhe(r.json, p, porIsbn))) break;
    }
    await banco('guardar_capa', {p_livro: p.id, p_capa: capa}); feitos++; if (capa) achadas[p.id] = capa;
  }
  return {capas: achadas, faltam: faltam - feitos};
}

async function busca(q: string, idioma: string): Promise<Resposta> {
  const chave = Deno.env.get('GOOGLE_BOOKS_KEY');
  if (chave) {
    const r = await pega(google.endereco(q, chave), 5000), livros = google.arruma(r.json, idioma);
    if (livros.length) return {livros, fonte: 'google'};
  }
  const r = await pega(aberto.endereco(q, idioma), 12000, AGENTE);
  if (!r.json) return {livros: [], falta: r.status === 429 ? 'cota' : 'catalogo'};
  return {livros: aberto.arruma(r.json, q, idioma), fonte: 'openlibrary'};
}

export default {
  fetch: withSupabase({auth: 'user'}, async (req: Request, ctx) => {
    const {q, idioma, capas: soCapas} = await req.json().catch(() => ({}));
    if (soCapas === true) try { return Response.json(await buscaCapas(ctx.supabase)); } catch (e) { console.error(e); return Response.json({erro: 'tente'}, {status: 500}); }
    const texto = String(q ?? '').trim().replace(/\s+/g, ' ').slice(0, 120), lingua = idioma === 'en' ? 'en' : 'pt', k = `${lingua} ${texto.toLowerCase()}`; // edições no idioma do app vêm primeiro
    if (!/[\p{L}\p{N}]{2}/u.test(texto)) return Response.json({livros: []});
    let r = guardadas.get(k);
    if (!r) {
      r = await busca(texto, lingua);
      if (!r.falta) { if (guardadas.size > 300) guardadas.clear(); guardadas.set(k, r); }
    }
    return Response.json(r);
  }),
};
