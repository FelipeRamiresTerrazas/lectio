// As cores de “Aparência”: todas têm os mesmos tons, são legíveis no claro e no escuro e batem com a barra do celular.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const le = f => readFileSync(new URL('../web/' + f, import.meta.url), 'utf8'), css = le('estilo.css'), js = le('aparencia.js');
const CORES = [...js.matchAll(/\['(\w+)', diz`([^`]+)`, '(#\w{6})', '(#\w{6})'\]/g)].map(m => m.slice(1));
const tons = bloco => Object.fromEntries([...bloco.matchAll(/--([\w]+):(?:light-dark\((#\w+),(#\w+)\)|(#\w+))/g)].map(m => [m[1], m[4] ? [m[4], m[4]] : [m[2], m[3]]]));
const base = tons(css.match(/:root\{color-scheme[^}]+\}/)[0]);
const hex = h => (h.length === 4 ? [...h.slice(1)].map(x => x + x) : h.slice(1).match(/../g)).map(x => parseInt(x, 16) / 255);
const luz = h => { const [r, g, b] = hex(h).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
// Texto pede 4,5; borda de campo e desenho pedem 3.
const PARES = [...['papel', 'folha', 'bloco'].flatMap(f => ['ink', 'fraco', 'vinho'].map(t => [t, f, 4.5])), ...['campo', 'tabua'].flatMap(f => ['sobre', 'sobre2', 'marca'].map(t => [t, f, 4.5])),
  ['tinta', 'marca', 4.5], ['ink', 'marcatexto', 4.5], ['erro', 'folha', 4.5], ['papel', 'ink', 4.5], ['avisob', 'ink', 4.5], ['borda', 'papel', 3], ['borda', 'folha', 3], ['vinho', 'trilho', 3]];

test('cada cor da lista tem estilo próprio e o topo é o mesmo da barra do celular', () => {
  assert.ok(CORES.length >= 6); assert.equal(CORES[0][0], 'vinho'); assert.equal(new Set(CORES.map(c => c[0])).size, CORES.length);
  assert.equal([...css.matchAll(/:root\[data-cor=/g)].length, CORES.length - 1);
});
for (const [id, nome, claro, escuro] of CORES) test('legível no claro e no escuro: ' + nome, () => {
  const proprio = id === 'vinho' ? {} : tons(css.match(new RegExp(`:root\\[data-cor=${id}\\]\\{[^}]+\\}`))[0]), c = {...base, ...proprio};
  if (id !== 'vinho') assert.deepEqual(['papel', 'ink', 'fraco', 'campo', 'tabua', 'beira', 'sobre2', 'bloco', 'linha', 'borda', 'vinho', 'cheio', 'folha', 'trilho', 'chave0', 'chave1', 'avisob'].filter(t => !proprio[t]), []);
  assert.deepEqual(c.campo, [claro, escuro]);
  for (const i of [0, 1]){
    for (const [a, b, min] of PARES) assert.ok(contraste(c[a][i], c[b][i]) >= min, `${a} em ${b}, ${i ? 'escuro' : 'claro'}: ${contraste(c[a][i], c[b][i]).toFixed(2)}`);
    assert.ok(contraste(i ? '#2a0716' : '#ffffff', c.cheio[i]) >= 4.5, 'botão cheio');
    for (const t of ['ink', 'fraco']) assert.ok(contraste(c[t][i], ['#fff6c9', '#3a2a10'][i]) >= 4.5, t + ' na sua linha da colocação');
  }
});
test('nenhum tom de vinho ficou solto fora das variáveis', () => {
  const resto = css.replace(/:root(\[data-cor=\w+\])?\{[^}]+\}/g, ''); assert.deepEqual(resto.match(/#(6b1238|410a24|480a24|260413|8d2a55|6a1c3e|8a1a4b|ff9fc3|ead9e1|4a2c3b|2a0f1c|f8edf2)\b/g), null);
});

test('cor presa pelo Premium aparece na cor dela, com o cadeado num fundo próprio, legível no claro e no escuro', () => {
  const cinza = css.match(/\.preso :is\(([^)]+)\)[^{]*\{filter:grayscale/)[1].split(','); assert.deepEqual(cinza, ['.avatar', 'img'], 'só avatar e modelo ficam em cinza');
  const c = css.match(/\n\.cadeado\{([^}]+)\}/)[1]; assert.match(c, /background:var\(--papel\);color:var\(--ink\)/); for (const m of [0, 1]) assert.ok(contraste(base.papel[m], base.ink[m]) > 7);
});
