// O formato do catálogo, com uma resposta montada à mão conforme a documentação do Google Books.
// Não prova a cobertura de edições brasileiras: isso só dá para medir com a chave.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arruma, endereco} from '../supabase/functions/buscar-livros/google.ts';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as capas from '../supabase/functions/buscar-livros/capas.ts';
import * as aberto from '../supabase/functions/buscar-livros/openlibrary.ts';

const v = (id, title, x = {}) => ({id, volumeInfo: {title, authors: ['Machado de Assis'], pageCount: 256, language: 'pt-BR', ...x}});
test('edições em português e com páginas vêm primeiro', () => {
  const r = arruma({items: [v('a', 'Dom Casmurro', {language: 'en'}), v('b', 'Dom Casmurro', {pageCount: 0}), v('c', 'Dom Casmurro')]});
  assert.deepEqual(r.map(x => x.google_id), ['c', 'b', 'a']); assert.equal(r[1].paginas, null);
});
test('repetidos viram um só e a capa vem por https', () => {
  const r = arruma({items: [v('a', 'Dom Casmurro'), v('b', 'DOM CASMURRO', {imageLinks: {thumbnail: 'http://books.google.com/books/content?id=b&zoom=1&edge=curl'}})]});
  assert.equal(r.length, 1); assert.equal(r[0].capa, 'https://books.google.com/books/content?id=b&zoom=1');
});
test('resposta vazia, item sem título e capa de outro endereço não quebram', () => {
  assert.deepEqual(arruma({}), []); assert.deepEqual(arruma({items: [{id: 'x'}]}), []);
  assert.equal(arruma({items: [v('a', 'X', {imageLinks: {thumbnail: 'https://outro.com/a.jpg'}, authors: undefined})]})[0].capa, null);
});
test('o endereço codifica o que a pessoa digitou', () => {
  const u = new URL(endereco('grande sertão & key=roubo', 'K')); assert.equal(u.searchParams.get('q'), 'grande sertão & key=roubo'); assert.deepEqual(u.searchParams.getAll('key'), ['K']);
});

/* ---------- Open Library: respostas copiadas do catálogo de verdade em 28/12/2026 ---------- */
const d = (title, autores, ed, x = {}) => ({key: '/works/OL1W', title, author_name: autores, editions: {docs: [{key: '/books/OL9M', language: ['por'], ...ed}]}, ...x});
test('Open Library: título e capa da edição em português, com código próprio', () => {
  const [b] = aberto.arruma({docs: [d("Harry Potter and the Philosopher's Stone", ['J. K. Rowling'], {key: '/books/OL123M', title: 'Harry Potter e a Pedra Filosofal', cover_i: 15155851, publisher: ['Editorial Presença'], publish_date: ['May 2002']}, {number_of_pages_median: 302, cover_i: 15155833})]}, 'harry potter e a pedra');
  assert.deepEqual(b, {google_id: 'ol:OL123M', titulo: 'Harry Potter e a Pedra Filosofal', autor: 'J. K. Rowling', paginas: 302, capa: 'https://covers.openlibrary.org/b/id/15155851-M.jpg', ano: '2002', editora: 'Editorial Presença', idioma: 'pt'});
});
test('Open Library: tira o que não tem a ver, conserta letras quebradas e autor não identificado', () => {
  const r = aberto.arruma({docs: [d('Capitães da Areia', ['Jorge Amado'], {title: 'Capita es da areia'}, {number_of_pages_median: 283}), d('Piedade Genuína', [], {title: 'Piedade Genuína'}), d('O Avesso da Areia', ['[author not identified]'], {title: 'O Avesso da Areia'}), d('Os Mist\ufffdrios da Areia', [], {})]}, 'capitaes da areia');
  assert.deepEqual(r.map(b => [b.titulo, b.autor]), [['Capitães da Areia', 'Jorge Amado'], ['O Avesso da Areia', '']]);
});
test('Open Library: português na frente, sem repetir, e sem páginas ou capa quando não há', () => {
  const r = aberto.arruma({docs: [d('Verity', ['Colleen Hoover'], {key: '/books/OL2M', language: ['eng']}), d('Verity', ['Colleen Hoover'], {key: '/books/OL3M', title: 'Verity'}, {number_of_pages_median: 330}), d('VERITY', ['Colleen Hoover'], {key: '/books/OL4M', cover_i: 7}, {number_of_pages_median: 330})]}, 'verity');
  assert.deepEqual(r.map(b => [b.google_id, b.paginas, !!b.capa]), [['ol:OL4M', 330, true], ['ol:OL2M', null, false]]);
  assert.deepEqual(aberto.arruma({}, 'x'), []); assert.deepEqual(aberto.arruma(null, 'x'), []);
});
test('Open Library: o que a pessoa digita não vira comando de busca', () => {
  const q = s => new URL(aberto.endereco(s)).searchParams.get('q');
  assert.equal(q('Grande sertão: veredas'), 'grande sertão veredas'); assert.equal(q('title:(a OR b)* -"c" & limit=1000'), 'title a or b c limit 1000'); assert.equal(q("pé-de-meia d'água"), "pé-de-meia d'água"); assert.equal(new URL(aberto.endereco('a&limit=9')).searchParams.get('limit'), '20');
});

/* ---------- capas dos livros do Goodreads ---------- */
const doc = (title, author_name, x = {}, e = {}) => ({title, author_name, cover_i: 1, ...x, editions: {docs: [{title, cover_i: 2, ...e}]}}), acha = (titulo, autor, ...docs) => capas.escolhe({docs}, {titulo, autor}, false), C = n => `https://covers.openlibrary.org/b/id/${n}-M.jpg`;
test('capas: vale quando autor e título inteiro batem', () => {
  assert.equal(acha('Animal Farm', 'George Orwell', doc('Animal Farm', ['George Orwell'])), C(2)); assert.equal(acha('Animal Farm', 'George Orwell', doc('Animal Farm', ['George Orwell'], {}, {title: 'A Revolução dos Bichos'})), C(1), 'a edição devolvida tem outro nome: vale a capa da obra');
  assert.equal(acha('1984', 'George Orwell', doc('Nineteen Eighty-Four', ['George Orwell'], {}, {title: '1984'})), C(2)); assert.equal(acha('Harry Potter and the Goblet of Fire', 'J.K. Rowling', doc('Harry Potter and the Goblet of Fire', ['J. K. Rowling'])), C(2));
  assert.equal(acha('Crime and Punishment', 'Fyodor Dostoevsky', doc('Crime and Punishment', ['Фёдор Достоевский'], {author_alternative_name: ['F. M. Dostoievski', 'Fyodor Dostoevsky']})), C(2)); assert.equal(acha('Don Quixote', 'Miguel de Cervantes Saavedra', doc('Don Quixote', ['Miguel de Cervantes'])), C(2));
  assert.equal(acha('Moby-Dick or, The Whale', 'Herman Melville', doc('Moby Dick', ['Herman Melville'])), C(2)); assert.equal(acha('The Hobbit, or There and Back Again', 'J.R.R. Tolkien', doc('The Hobbit', ['J.R.R. Tolkien'])), C(2)); assert.equal(acha('Les Misérables', 'Victor Hugo', doc('Les Miserables', ['Victor Hugo'])), C(2));
  assert.equal(acha('Sapiens: A Brief History of Humankind', 'Yuval Noah Harari', doc('Sapiens', ['Yuval Noah Harari'], {subtitle: 'a brief history of humankind'}, {cover_i: undefined})), C(1));
});
test('capas: na dúvida, fica a desenhada', () => {
  assert.equal(acha('Duna: Messias', 'Frank Herbert', doc('Duna', ['Frank Herbert'])), null, 'outro livro da série'); assert.equal(acha('Duna', 'Frank Herbert', doc('Duna: Messias', ['Frank Herbert'])), null); assert.equal(acha('Sapiens: A Brief History', 'Yuval Noah Harari', doc('Sapiens', ['Yuval Noah Harari'], {subtitle: 'A Graphic History'})), null);
  assert.equal(acha('It', 'Stephen King', doc('It', ['Alexa Chung'])), null, 'outro autor'); assert.equal(acha('It', 'Stephen King', doc('It', ['Stephen King'], {cover_i: undefined}, {cover_i: -1})), null, 'sem capa'); assert.equal(acha('It', 'Stephen King', doc('It', ['Tabitha King']), doc('It', ['Stephen King'], {cover_i: 7}, {cover_i: 8})), C(8));
  assert.equal(acha('Trick or Treat', 'Ana Lima', doc('Trick', ['Ana Lima'])), null); assert.equal(capas.escolhe(null, {titulo: 'A', autor: 'B'}, false), null); assert.equal(capas.daParaBuscar({titulo: 'A', autor: ''}), false); assert.equal(capas.daParaBuscar({titulo: '?!', autor: 'Machado'}), false);
});
test('capas: com ISBN vale a edição exata, e só ela; o que vem do arquivo não vira comando de busca', () => {
  const p = {titulo: 'Jogos Vorazes', autor: 'Suzanne Collins', isbn: '9780439023481'}, r = (isbn, a = 'Suzanne Collins') => capas.escolhe({docs: [doc('The Hunger Games', [a], {}, {isbn})]}, p, true);
  assert.equal(r(['0439023483', '9780439023481']), C(2)); assert.equal(r(['111']), null); assert.equal(r(undefined), null); assert.equal(r(['9780439023481'], 'Outra Pessoa'), null);
  const q = (x, i) => new URL(capas.endereco({autor: 'J.K. Rowling', ...x}, i)).searchParams.get('q'); assert.equal(q(p, true), 'isbn:9780439023481'); assert.equal(q({titulo: 'A" OR key:(x)*'}, false), 'title:"a or key" author:(rowling)');
  assert.equal(q({titulo: 'Alice’s Adventures in Wonderland / Through the Looking-Glass'}, false), `title:"alice's adventures in wonderland" author:(rowling)`);
});
test('capas: a função guarda em nome da pessoa, um pedido por vez, e para sem marcar quando o catálogo falha', async () => {
  const src = readFileSync(new URL('../supabase/functions/buscar-livros/index.ts', import.meta.url), 'utf8').replace(/import \{withSupabase\} from [^;]+;/, 'const withSupabase = (o, f) => req => f(req, {supabase: globalThis.SB});').replace('INTERVALO = 1100', 'INTERVALO = 40')
    .replace(/'\.\/(\w+\.ts)'/g, (_, f) => `'${new URL('../supabase/functions/buscar-livros/' + f, import.meta.url)}'`);
  const {stripTypeScriptTypes} = await import('node:module'), arq = join(mkdtempSync(join(tmpdir(), 'capas-')), 'index.mjs'); writeFileSync(arq, stripTypeScriptTypes(src)); const mod = (await import(arq)).default;
  const guardou = [], idas = [], antes = globalThis.fetch, erro = console.error, livros = [{id: 'a', titulo: 'Animal Farm', autor: 'George Orwell', isbn: '1111111111'}, {id: 'b', titulo: 'Sem autor', autor: ''}, {id: 'c', titulo: 'It', autor: 'Stephen King'}, {id: 'd', titulo: 'Último', autor: 'Ana Lima'}];
  globalThis.SB = {rpc: async (fn, a) => fn === 'capas_a_buscar' ? {data: {livros, faltam: 9}} : (guardou.push([a.p_livro, a.p_capa]), {data: null})}; globalThis.Deno = {env: {get: () => undefined}}; console.error = () => {};
  globalThis.fetch = async u => { idas.push(Date.now()); return Response.json({docs: idas.length === 2 ? [doc('Animal Farm', ['George Orwell'])] : []}, {status: idas.length > 3 ? 429 : 200}); };
  try{
    const chama = b => mod.fetch(new Request('http://x', {method: 'POST', body: JSON.stringify(b)})).then(r => r.json());
    assert.deepEqual(await chama({capas: true}), {capas: {a: C(2)}, faltam: 6, falta: 'cota'}); assert.deepEqual(guardou, [['a', C(2)], ['b', null], ['c', null]]); assert.equal(idas.length, 4); for (let i = 1; i < 4; i++) assert.ok(idas[i] - idas[i - 1] >= 38, 'com intervalo');
    globalThis.SB = {rpc: async () => ({error: {message: 'x'}})}; assert.deepEqual(await chama({capas: true}), {erro: 'tente'}); assert.deepEqual(await chama({q: '?'}), {livros: []});
  } finally { globalThis.fetch = antes; console.error = erro; delete globalThis.SB; delete globalThis.Deno; }
});

test('app em inglês: as edições em inglês vêm primeiro, nos dois catálogos', () => {
  assert.equal(new URL(aberto.endereco('emma', 'en')).searchParams.get('lang'), 'en'); assert.equal(new URL(aberto.endereco('emma')).searchParams.get('lang'), 'pt');
  const docs = [['OL1M', 'Emma por', 'por'], ['OL2M', 'Emma eng', 'eng']].map(([k, title, l]) => ({title, author_name: ['Jane Austen'], editions: {docs: [{key: '/books/' + k, title, language: [l]}]}}));
  assert.deepEqual(aberto.arruma({docs}, 'emma', 'en').map(b => b.titulo), ['Emma eng', 'Emma por']); assert.deepEqual(aberto.arruma({docs}, 'emma').map(b => b.titulo), ['Emma por', 'Emma eng']);
  const items = [['a', 'pt-BR'], ['b', 'en']].map(([id, language]) => ({id, volumeInfo: {title: 'Emma ' + id, language}})); assert.deepEqual(arruma({items}, 'en').map(b => b.google_id), ['b', 'a']); assert.deepEqual(arruma({items}).map(b => b.google_id), ['a', 'b']);
});
