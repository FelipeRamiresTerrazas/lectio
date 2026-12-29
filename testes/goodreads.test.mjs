// O leitor do arquivo do Goodreads, sem tela nem servidor.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const G = new Function(readFileSync(new URL('../web/goodreads.js', import.meta.url), 'utf8') + '\nreturn Goodreads;')(), chave = b => (b.titulo + '|' + b.autor).toLowerCase(), le = t => G.le(t, chave);
const T = 'Book Id,Title,Author,Number of Pages,Date Read,Date Added,Exclusive Shelf,My Review,Read Count\n';

test('células com vírgula, aspas e quebra de linha; série no fim do título sai', () => {
  const {livros: [a, b]} = le(T + '7,"Um, dois ""três"" (Saga, #1)",J.K.  Rowling,320,2024/02/29,2024/01/01,read,"linha 1\nlinha 2, fim",1\r\n8,Ensaio (reedição),,,,2023/01/01,to-read,,0');
  assert.deepEqual(a, {id: '7', titulo: 'Um, dois "três"', autor: 'J.K. Rowling', paginas: 320, lista: 'terminei', quando: '2024-02-28'}); assert.deepEqual(b, {id: '8', titulo: 'Ensaio (reedição)', autor: '', paginas: null, lista: 'quero', quando: '2023-01-01'});
});
test('salvo pelo Excel em português: ponto e vírgula, data ao contrário e letra do Windows', async () => {
  const t = T.replace(/,/g, ';') + '9;Memórias;Machado;200;31/12/2023;01/01/2023;read;;1'; assert.equal(le(t).livros[0].quando, '2023-12-28');
  for (const c of ['latin1', 'utf8']) assert.equal(await G.abre({arrayBuffer: async () => Uint8Array.from(Buffer.from('Memórias', c)).buffer}), 'Memórias');
});
test('listas: as três do site, abandonados, e as criadas pela pessoa', () => {
  const l = (s, lido = '', v = 0) => le(T + `1,A,B,10,${lido},,${s},,${v}`).livros[0]; assert.equal(l('currently-reading').lista, 'lendo'); for (const s of ['did-not-finish', 'dnf', 'abandonados', 'não-terminei']) assert.equal(l(s).lista, 'nao', s);
  assert.deepEqual([l('na-praia').lista, l('na-praia').de], ['quero', 'na-praia']); assert.equal(l('na-praia', '2020/01/01').lista, 'terminei'); assert.equal(l('na-praia', '', 1).lista, 'terminei'); assert.equal(l('read').de, undefined);
});
test('duas edições do mesmo livro viram uma, a mais adiantada; páginas impossíveis viram nenhuma; linha estranha é pulada', () => {
  const r = le(T + '1,A,B,10,,,to-read,,0\n2,A,B,10,,,currently-reading,,0\n3,C,D,99999,,,read,,1\nx,E,F,10,,,read,,1\n4,,F,10,,,read,,1\n5,G,H,0,2024/13/01,,read,,1');
  assert.deepEqual(r.livros.map(b => [b.id, b.lista, b.paginas]), [['2', 'lendo', 10], ['3', 'terminei', null], ['5', 'terminei', null]]);
});
test('outro arquivo ou vazio não passa; colunas em outra ordem passam; arquivo grande é rápido', () => {
  assert.equal(le('').erro, 'vazio'); assert.equal(le('a,b\n1,2').erro, 'outro'); assert.equal(le('PK\u0003\u0004lixo').erro, 'outro'); assert.equal(le('Exclusive Shelf,Title,Book Id\nread,A,1').livros[0].titulo, 'A');
  const g = T + Array.from({length: 5000}, (_, i) => `${i + 1},"T${i}, x",A,10,,,read,"${'r'.repeat(400)}",1`).join('\n'), t0 = Date.now(); assert.equal(le(g).livros.length, 5000); assert.ok(Date.now() - t0 < 1500);
});
test('o ISBN vem limpo, para achar a capa da edição certa', () => {
  const t = 'Book Id,Title,Author,ISBN,ISBN13,Exclusive Shelf\n1,A,B,"=""0439023483""","=""9780439023481""",read\n2,C,D,"=""043902348X""","=""""",read\n3,E,F,"=""""","=""""",read\n4,G,H,12,abc,read';
  assert.deepEqual(le(t).livros.map(b => b.isbn), ['9780439023481', '043902348X', undefined, undefined]);
});
