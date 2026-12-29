// Busca livros no Google Books, quando há chave (segredo GOOGLE_BOOKS_KEY, que nunca chega ao navegador), e no Open Library
// quando não há, ou quando o Google falha, está sem cota ou não acha nada. Só responde a quem está logado.
import {withSupabase} from 'npm:@supabase/server@1';
import * as google from './google.ts';
import * as aberto from './openlibrary.ts';

type Resposta = {livros: google.Livro[]; fonte?: string; falta?: string};
const guardadas = new Map<string, Resposta>(); // enquanto a função está de pé, a mesma busca não sai de novo

async function pega(url: string, prazo: number, headers = {}) {
  const r = await fetch(url, {headers, signal: AbortSignal.timeout(prazo)}).catch(() => null);
  if (r?.ok) return {json: await r.json().catch(() => null)};
  console.error('Catálogo respondeu', new URL(url).hostname, r?.status ?? 'nada');
  return {status: r?.status};
}

async function busca(q: string): Promise<Resposta> {
  const chave = Deno.env.get('GOOGLE_BOOKS_KEY');
  if (chave) {
    const r = await pega(google.endereco(q, chave), 5000), livros = google.arruma(r.json);
    if (livros.length) return {livros, fonte: 'google'};
  }
  const r = await pega(aberto.endereco(q), 12000, {'User-Agent': 'Lectio (clube de leitura)'});
  if (!r.json) return {livros: [], falta: r.status === 429 ? 'cota' : 'catalogo'};
  return {livros: aberto.arruma(r.json, q), fonte: 'openlibrary'};
}

export default {
  fetch: withSupabase({auth: 'user'}, async (req: Request) => {
    const {q} = await req.json().catch(() => ({}));
    const texto = String(q ?? '').trim().replace(/\s+/g, ' ').slice(0, 120), k = texto.toLowerCase();
    if (!/[\p{L}\p{N}]{2}/u.test(texto)) return Response.json({livros: []});
    let r = guardadas.get(k);
    if (!r) {
      r = await busca(texto);
      if (!r.falta) { if (guardadas.size > 300) guardadas.clear(); guardadas.set(k, r); }
    }
    return Response.json(r);
  }),
};
