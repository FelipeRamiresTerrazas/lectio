// Traduz a resposta do Google Books para o que o Lectio usa. Sem rede aqui, para poder ser testado.
export type Livro = {google_id: string; titulo: string; autor: string; paginas: number | null; capa: string | null; ano: string; editora: string; idioma: string};

const limpa = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function endereco(q: string, chave: string): string {
  const p = new URLSearchParams({
    q, key: chave, printType: 'books', maxResults: '30', country: 'BR',
    fields: 'items(id,volumeInfo(title,subtitle,authors,publisher,publishedDate,pageCount,language,imageLinks/thumbnail))',
  });
  return 'https://www.googleapis.com/books/v1/volumes?' + p;
}

function capa(u?: string): string | null {
  if (!u) return null;
  const x = new URL(u);
  if (x.hostname !== 'books.google.com') return null;
  x.protocol = 'https:'; x.searchParams.delete('edge');
  return x.href.length <= 500 ? x.href : null;
}

// deno-lint-ignore no-explicit-any
export function arruma(r: any, idioma = 'pt'): Livro[] {
  const vistos = new Map<string, Livro>();
  for (const i of r?.items ?? []) {
    const v = i.volumeInfo ?? {};
    if (!i.id || !v.title) continue;
    const b: Livro = {
      google_id: i.id, titulo: String(v.title).slice(0, 200), autor: (v.authors ?? []).join(', ').slice(0, 200),
      paginas: v.pageCount > 0 && v.pageCount <= 20000 ? v.pageCount : null, capa: capa(v.imageLinks?.thumbnail),
      ano: String(v.publishedDate ?? '').slice(0, 4), editora: String(v.publisher ?? '').slice(0, 80), idioma: v.language ?? '',
    };
    // Edições iguais no título, autor, páginas e idioma viram uma só; fica a que tem capa.
    const k = [limpa(b.titulo), limpa(b.autor), b.paginas, b.idioma.slice(0, 2)].join('|'), a = vistos.get(k);
    if (!a || (!a.capa && b.capa)) vistos.set(k, b);
  }
  const nota = (b: Livro) => (b.idioma.startsWith(idioma) ? 2 : 0) + (b.paginas ? 1 : 0);
  return [...vistos.values()].map((b, n) => ({b, n})).sort((x, y) => nota(y.b) - nota(x.b) || x.n - y.n).map(x => x.b).slice(0, 12);
}
