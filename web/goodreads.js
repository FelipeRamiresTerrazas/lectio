// Lê o arquivo que o site do Goodreads exporta (goodreads_library_export.csv), inteiro no aparelho. Daqui só saem título, autor, ISBN, páginas, lista e data:
// notas, resenhas e anotações particulares nem são guardadas. O arquivo é texto de fora: tudo é conferido aqui, de novo no banco, e escapado na tela.
const Goodreads = (() => {
  // CSV com aspas, vírgulas e quebras de linha dentro das células. Se alguém salvou pelo Excel em português, o separador vira ponto e vírgula.
  function linhas(t){
    t = t.replace(/^\uFEFF/, ''); const topo = t.slice(0, t.search(/[\r\n]|$/)), sep = topo.split(';').length > topo.split(',').length ? ';' : ',';
    const saida = []; let l = [], c = '', dentro = false;
    for (let i = 0; i < t.length; i++){
      const x = t[i];
      if (dentro){ if (x !== '"') c += x; else if (t[i + 1] === '"'){ c += '"'; i++; } else dentro = false; }
      else if (x === '"' && !c) dentro = true;
      else if (x === sep){ l.push(c); c = ''; }
      else if (x === '\n' || x === '\r'){ if (x === '\r' && t[i + 1] === '\n') i++; l.push(c); saida.push(l); l = []; c = ''; }
      else c += x;
    }
    if (c || l.length){ l.push(c); saida.push(l); }
    return saida.filter(l => l.some(c => c.trim()));
  }
  const limpa = (s, n) => [...String(s || '').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()].slice(0, n).join('').trim(); // por letra inteira, sem cortar um emoji ao meio
  const NAO = /did-?not-?finish|\bdnf\b|abandon|nao-?termin|não-?termin|unfinished|gave-?up|desisti/;
  function data(s){ // 2024/01/31, ou 31/01/2024 se passou pelo Excel. O banco só quer a ordem, então o dia para no 28.
    const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(s) || (([, d, m, a]) => a && [0, a, m, d])(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s) || []);
    if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31 || +m[1] < 1900 || +m[1] > 2200) return null;
    return `${m[1]}-${String(+m[2]).padStart(2, '0')}-${String(Math.min(28, +m[3])).padStart(2, '0')}`;
  }
  const PESO = {lendo: 3, terminei: 2, nao: 1, quero: 0};
  // Devolve {livros} ou {erro}. "de" é o nome de uma lista que a pessoa criou lá; chave junta duas edições do mesmo livro.
  function le(texto, chave){
    const [topo, ...resto] = linhas(texto); if (!topo) return {erro: 'vazio'};
    const onde = n => topo.findIndex(c => c.trim().toLowerCase() === n), I = {id: onde('book id'), titulo: onde('title'), autor: onde('author'), lista: onde('exclusive shelf'), paginas: onde('number of pages'), lido: onde('date read'), posto: onde('date added'), vezes: onde('read count'), isbn: onde('isbn'), isbn13: onde('isbn13')};
    if (I.id < 0 || I.titulo < 0 || I.lista < 0) return {erro: 'outro'};
    const livros = new Map();
    for (const l of resto){
      const v = k => I[k] < 0 ? '' : String(l[I[k]] ?? '').trim(), id = v('id'), shelf = v('lista').toLowerCase();
      const titulo = limpa(v('titulo').replace(/\s*\([^()]*#[^()]*\)\s*$/, '') || v('titulo'), 200); // sem "(Série, #1)" no fim
      if (!/^\d{1,20}$/.test(id) || !titulo) continue;
      const lido = data(v('lido')), n = Number(v('paginas')), b = {id, titulo, autor: limpa(v('autor'), 200), paginas: Number.isInteger(n) && n >= 1 && n <= 20000 ? n : null};
      b.lista = shelf === 'read' ? 'terminei' : shelf === 'currently-reading' ? 'lendo' : shelf === 'to-read' ? 'quero' : NAO.test(shelf) ? 'nao' : lido || Number(v('vezes')) > 0 ? 'terminei' : 'quero';
      if (!['read', 'currently-reading', 'to-read'].includes(shelf) && b.lista !== 'nao') b.de = limpa(shelf, 40) || 'sem lista';
      const isbn = [v('isbn13'), v('isbn')].map(x => x.replace(/[^\dXx]/g, '').toUpperCase()).find(x => /^(\d{9}[\dX]|\d{13})$/.test(x)); if (isbn) b.isbn = isbn; // vem como ="978…"
      b.quando = b.lista === 'terminei' ? lido : data(v('posto'));
      const k = chave(b), a = livros.get(k); if (!a || PESO[b.lista] > PESO[a.lista]) livros.set(k, b);
    }
    // O mais recente primeiro; sem data, no fim. É a ordem em que aparecem.
    const todos = [...livros.values()].sort((a, b) => (b.quando || '').localeCompare(a.quando || ''));
    return {livros: todos};
  }
  // UTF-8, como o Goodreads manda; se vier quebrado, é porque alguém salvou de novo no Windows.
  async function abre(arquivo){
    const b = await arquivo.arrayBuffer(); try{ return new TextDecoder('utf-8', {fatal: true}).decode(b); }catch{ return new TextDecoder('windows-1252').decode(b); }
  }
  return {le, abre, LOTE: 500, MAXIMO: 15e6};
})();
