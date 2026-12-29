// Lê o código do app e devolve, em JSON, os textos marcados com diz`…` e os que parecem português e estão sem a marca.
// Usa o leitor de JavaScript que vem dentro do Node: node --expose-internals testes/textos.cjs
const acorn = require('internal/deps/acorn/acorn/dist/acorn'), fs = require('fs'), path = require('path');
const pasta = path.join(__dirname, '../web/'), usados = {}, soltos = [];
const PT = /[ãõáéíóúâêôçÃÕÁÉÍÓÚÂÊÔÇ]|\b(?:de|do|da|dos|das|não|para|que|com|seu|sua|uma?|ou|em|no|na|os|as|você|hoje|ontem|livros?|leituras?|grupos?|páginas?|metas?|pontos?|lugar|dias?|semanas?|sem|foi|já|mais|novo|nova)\b/i;
for (const arq of fs.readdirSync(pasta).filter(f => f.endsWith('.js') && !['ingles.js', 'idioma.js', 'sw.js'].includes(f))){
  const src = fs.readFileSync(pasta + arq, 'utf8'), linha = n => src.slice(0, n.start).split('\n').length;
  const solto = (n, t) => { if (/^\s[a-zà-ú]{1,3}\s$/.test(t)) soltos.push(`${arq}:${linha(n)} [${t}]`); const s = t.replace(/<[^>]*>/g, m => (m.match(/(?:aria-label|placeholder|alt|title)="[^"]*"/g) || []).join(' ').replace(/[\w-]+=/g, '')).trim(); if (PT.test(s) && (/\s/.test(s) || /^[A-ZÀ-Ú]/.test(s) || /[À-ú]/.test(s))) soltos.push(`${arq}:${linha(n)} ${s}`); };
  (function anda(n, pai, papel){
    if (n.type === 'TaggedTemplateExpression' && n.tag.name === 'diz'){ usados[n.quasi.quasis.reduce((s, q, i) => s + (i ? `{${i - 1}}` : '') + q.value.cooked, '')] = `${arq}:${linha(n)}`; n.quasi.expressions.forEach(e => anda(e, n)); return; }
    if (n.type === 'TemplateLiteral'){
      const t = n.quasis.map(q => q.value.cooked).join('\u0001'); solto(n, t);
      if (/^\s*<|<\/\w+>/.test(t)) for (const x of t.split(/<[^>]*>/)) if (/[A-Za-zÀ-ú]/.test(x)) soltos.push(`${arq}:${linha(n)} ${x.trim()}`); // entre as marcas do HTML, toda palavra conta
    }
    if (n.type === 'Literal' && typeof n.value === 'string' && !(pai.type === 'Property' && papel === 'key')) solto(n, n.value);
    for (const k in n){ const v = n[k]; if (Array.isArray(v)) v.forEach(c => c?.type && anda(c, n, k)); else if (v?.type) anda(v, n, k); }
  })(acorn.parse(src, {ecmaVersion: 'latest'}), {}, '');
}
console.log(JSON.stringify({usados, soltos}));
