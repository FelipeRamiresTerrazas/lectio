// Busca livros no Google Books. A chave fica no segredo GOOGLE_BOOKS_KEY do projeto e nunca chega ao navegador.
// Só responde a quem está logado.
import {withSupabase} from 'npm:@supabase/server@1';
import {arruma, endereco} from './google.ts';

export default {
  fetch: withSupabase({auth: 'user'}, async (req: Request) => {
    const {q} = await req.json().catch(() => ({}));
    const texto = String(q ?? '').trim().slice(0, 120);
    if (texto.length < 2) return Response.json({livros: []});
    const chave = Deno.env.get('GOOGLE_BOOKS_KEY');
    if (!chave) return Response.json({livros: [], falta: 'chave'});
    const r = await fetch(endereco(texto, chave), {signal: AbortSignal.timeout(8000)}).catch(() => null);
    if (!r?.ok) {
      console.error('Google Books respondeu', r?.status ?? 'nada');
      return Response.json({livros: [], falta: r?.status === 429 ? 'cota' : 'catalogo'});
    }
    return Response.json({livros: arruma(await r.json())});
  }),
};
