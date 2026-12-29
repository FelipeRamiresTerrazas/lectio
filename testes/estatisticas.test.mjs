// As contas de "Suas estatísticas", sem tela nem servidor.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const le = f => readFileSync(new URL('../web/' + f, import.meta.url), 'utf8');
const datas = le('dados.js').match(/^function (data|texto|somaDias|segunda|entre)\(.*$/gm).join('\n');
const {conta, somaDias} = new Function(datas + '\n' + le('estatisticas.js') + '\nreturn {conta: Estatisticas.conta, somaDias};')();
const L = (dia, paginas, livro = 'a') => ({dia, paginas, livro}), base = {hoje: '2027-01-20', terminados: 0, livros: [{id: 'a', total: 300, pag: 100}]};

test('sem leitura nenhuma: zeros, e nada inventado', () => {
  const e = conta([], base); assert.deepEqual([e.paginas, e.dias, e.meses.length, e.media.falta, e.melhor.falta, e.previsoes[0].falta], [0, 0, 0, 14, 14, 'leitura']);
  assert.equal(conta([], {...base, livros: []}).previsoes[0].falta, 'livro');
});
test('primeiro dia: páginas e previsão já aparecem; média e dia da semana dizem quantos dias faltam', () => {
  const e = conta([L('2027-01-20', 20)], base); assert.equal(e.paginas, 20); assert.deepEqual(e.previsoes[0], {id: 'a', dias: 1, resta: 200, longe: false, dia: '2027-01-30'}); assert.equal(e.media.falta, 13); assert.deepEqual(e.melhor, {falta: 13, de: 'dias'}); assert.equal(e.meses.length, 1);
});
test('previsão: ritmo só deste livro, últimas duas semanas, com os dias em branco', () => {
  const v = [L('2026-12-01', 500), L('2027-01-10', 30), L('2027-01-12', 40), L('2027-01-13', 90, 'b')];
  assert.deepEqual(conta(v, base).previsoes[0], {id: 'a', dias: 14, resta: 200, longe: false, dia: '2027-03-01'}); // 70 páginas em 14 dias: 40 dias
  assert.equal(conta([L('2026-12-01', 50)], base).previsoes[0].falta, 'parado'); assert.equal(conta([L('2027-01-10', 1)], {...base, livros: [{id: 'a', total: 9000, pag: 1}]}).previsoes[0].longe, true);
  assert.equal(conta([L('2027-01-10', 300)], {...base, livros: [{id: 'a', total: 300, pag: 300}]}).previsoes[0].falta, 'livro');
});
test('média: aparece no 14º dia e olha no máximo os últimos 30', () => {
  assert.equal(conta([L('2027-01-08', 26)], base).media.falta, 1); assert.deepEqual(conta([L('2027-01-07', 28)], base).media, {n: 2, janela: 14});
  assert.deepEqual(conta([L('2026-10-01', 900), L('2027-01-10', 60)], base).media, {n: 2, janela: 30});
});
test('dia que mais lê: precisa de 5 dias com leitura, usa a média de cada dia e mostra empate', () => {
  const ini = '2027-01-04'; /* segunda */ const v = [L(ini, 10), L('2027-01-06', 30), L('2027-01-13', 30), L('2027-01-20', 30)];
  assert.deepEqual(conta(v, base).melhor, {falta: 1, de: 'lidos'}); assert.deepEqual(conta([...v, L('2027-01-10', 45)], base).melhor, {quais: [2], n: 30}); // domingo: 45 em dois domingos
  assert.deepEqual(conta([...v, L('2027-01-17', 60)], base).melhor, {quais: [2, 6], n: 30});
});
test('meses: do primeiro com leitura até hoje, no máximo seis, com o mês vazio no meio', () => {
  assert.deepEqual(conta([L('2026-11-30', 7), L('2027-01-02', 5), L('2027-01-03', 5)], base).meses, [{mes: '2026-11', n: 7}, {mes: '2026-12', n: 0}, {mes: '2027-01', n: 10}]);
  assert.equal(conta(Array.from({length: 400}, (_, i) => L(somaDias('2027-01-20', -i), 1)), base).meses.length, 6);
});
test('vários livros: cada um no seu ritmo, a data mais próxima primeiro, e os sem data no fim', () => {
  const livros = ['longo', 'parado', 'curto', 'novo', 'acabado'].map(id => ({id, total: 300, pag: {novo: 0, acabado: 300}[id] ?? 100}));
  const p = conta([L('2027-01-20', 5, 'longo'), L('2027-01-20', 50, 'curto'), L('2026-12-20', 100, 'parado')], {...base, livros}).previsoes;
  assert.deepEqual(p.map(x => [x.id, x.dia || x.falta]), [['curto', '2027-01-24'], ['longo', '2027-03-01'], ['novo', 'leitura'], ['parado', 'parado']]);
});
