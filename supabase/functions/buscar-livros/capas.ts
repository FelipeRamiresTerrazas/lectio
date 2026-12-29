// Acha a capa de um livro trazido do Goodreads. Capa errada é pior que capa desenhada: só vale quando autor e título inteiro batem.
// Sem rede aqui, para poder ser testado.
export type Pedido = {titulo: string; autor: string; isbn?: string | null};

const limpa = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/&/g, ' and ');
const letras = (s: unknown) => limpa(s).replace(/[^\p{L}\p{N}]/gu, '');
const palavras = (s: unknown) => limpa(s).match(/[\p{L}\p{N}]+/gu) ?? [];
const longas = (s: unknown) => palavras(s).filter(p => p.length > 2);

// "Moby-Dick or, The Whale" e "The Hobbit, or There and Back Again" são o mesmo livro sem o segundo nome. Já "Duna: Messias" não é "Duna".
const semOutroNome = (t: string) => t.replace(/(,\s*(or|ou)\s|\s(or|ou),\s).*$/i, '').trim();
const semArtigo = (s: string) => s.replace(/^(the|a|an|o|os|as)\s+/i, '');

export function endereco(p: Pedido, porIsbn: boolean): string {
  const nome = limpa(semOutroNome(p.titulo).split(/:| \/ /)[0]).replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim();
  const q = porIsbn ? `isbn:${p.isbn}` : `title:"${nome}" author:(${longas(p.autor).join(' OR ')})`;
  return 'https://openlibrary.org/search.json?' + new URLSearchParams({
    q, lang: 'pt', limit: porIsbn ? '2' : '20',
    fields: 'key,title,subtitle,author_name,author_alternative_name,cover_i,editions,editions.key,editions.title,editions.subtitle,editions.cover_i,editions.isbn',
  });
}
export const daParaBuscar = (p: Pedido) => longas(p.autor).length > 0 && letras(p.titulo).length > 0;

// Mesma pessoa: as palavras do nome mais curto estão no outro e a primeira letra é igual. "J.K. Rowling" é "J. K. Rowling"; "Joe Hill King" não é "Stephen King".
function mesmoAutor(a: string, b: string) {
  const x = longas(a), y = longas(b), [menor, maior] = x.length <= y.length ? [x, y] : [y, x];
  return menor.length > 0 && menor.every(p => maior.includes(p)) && palavras(a)[0][0] === palavras(b)[0][0];
}
const chave = (t: string) => letras(semArtigo(semOutroNome(t)));
const mesmoTitulo = (nosso: string, t?: string, sub?: string) => !!t && [t, sub ? `${t}: ${sub}` : t].some(x => chave(x) === chave(nosso));
const foto = (n: unknown) => Number(n) > 0 ? `https://covers.openlibrary.org/b/id/${Number(n)}-M.jpg` : null;

// deno-lint-ignore no-explicit-any
export function escolhe(r: any, p: Pedido, porIsbn: boolean): string | null {
  for (const d of r?.docs ?? []) {
    const e = d.editions?.docs?.[0] ?? {}, autores: string[] = [...(d.author_name ?? []), ...(d.author_alternative_name ?? [])];
    if (!autores.some(a => mesmoAutor(p.autor, a))) continue;
    // Com o ISBN, a edição é aquela mesma; o título pode estar escrito de outro jeito.
    if (porIsbn) { if ((e.isbn ?? []).includes(p.isbn) && foto(e.cover_i)) return foto(e.cover_i); continue; }
    const capa = (mesmoTitulo(p.titulo, e.title, e.subtitle) ? foto(e.cover_i) : null) ?? (mesmoTitulo(p.titulo, d.title, d.subtitle) ? foto(d.cover_i) : null);
    if (capa) return capa;
  }
  return null;
}
