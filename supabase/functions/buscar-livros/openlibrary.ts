// Traduz a resposta do Open Library (catálogo aberto, sem chave) para o que o Lectio usa. Sem rede aqui, para poder ser testado.
// Uso combinado com eles: pedidos feitos por pessoas, sem baixar em massa, com o app identificado e respostas guardadas.
import type {Livro} from './google.ts';

const limpa = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const letras = (s: string) => limpa(s).replace(/[^\p{L}\p{N}]/gu, '');
const palavras = (s: string) => limpa(s).match(/[\p{L}\p{N}]+/gu) ?? [];
const VAZIAS = new Set(['the', 'and', 'dos', 'das', 'uma', 'com', 'que', 'por', 'para', 'los', 'las']);

export function endereco(q: string, idioma = 'pt'): string {
  // Sinais têm sentido especial na busca deles; quem digita um título não quer isso.
  const texto = q.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/(^|\s)-+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  return 'https://openlibrary.org/search.json?' + new URLSearchParams({
    q: texto, lang: idioma, limit: '20',
    fields: 'key,title,author_name,number_of_pages_median,cover_i,editions,editions.key,editions.title,editions.language,editions.cover_i,editions.publisher,editions.publish_date',
  });
}

// deno-lint-ignore no-explicit-any
export function arruma(r: any, q: string, idioma = 'pt'): Livro[] {
  const sigla = idioma === 'en' ? 'eng' : 'por';
  const pedidas = palavras(q), fortes = pedidas.filter(p => p.length > 2 && !VAZIAS.has(p)), alvo = fortes.length ? fortes : pedidas;
  const vistos = new Map<string, Livro>();
  for (const d of r?.docs ?? []) {
    const e = d.editions?.docs?.[0] ?? {}, id = String(e.key ?? d.key ?? '').split('/').pop();
    if (!id || !d.title) continue;
    // Título da edição (no idioma do app, quando existe); se for o mesmo da obra com letras quebradas, vale o da obra.
    const titulo = String(!e.title || letras(e.title) === letras(d.title) ? d.title : e.title).trim();
    const autor = (d.author_name ?? []).filter((a: string) => !/not identified/i.test(a)).slice(0, 2).join(', ');
    if (titulo.includes('\ufffd')) continue;
    // O catálogo devolve livros que só citam as palavras em outro lugar: fica o que tem alguma delas no título ou no autor.
    const tem = new Set(palavras(`${titulo} ${d.title} ${autor}`));
    if (!alvo.some(p => tem.has(p))) continue;
    const pg = d.number_of_pages_median, capa = e.cover_i ?? d.cover_i;
    const b: Livro = {
      google_id: 'ol:' + id, titulo: titulo.slice(0, 200), autor: autor.slice(0, 200), paginas: pg > 0 && pg <= 20000 ? Math.round(pg) : null,
      capa: capa > 0 ? `https://covers.openlibrary.org/b/id/${Number(capa)}-M.jpg` : null,
      ano: String(e.publish_date?.[0] ?? '').match(/\d{4}/)?.[0] ?? '', editora: String(e.publisher?.[0] ?? '').slice(0, 80), idioma: e.language?.includes(sigla) ? idioma : String(e.language?.[0] ?? ''),
    };
    const k = [letras(b.titulo), letras(b.autor), b.paginas].join('|'), a = vistos.get(k);
    if (!a || (!a.capa && b.capa)) vistos.set(k, b);
  }
  // A ordem deles já é boa; só o que está no idioma do app passa na frente.
  const l = [...vistos.values()];
  return [...l.filter(b => b.idioma === idioma), ...l.filter(b => b.idioma !== idioma)].slice(0, 12);
}
