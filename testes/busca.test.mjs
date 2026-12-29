// O formato do catálogo, com uma resposta montada à mão conforme a documentação do Google Books.
// Não prova a cobertura de edições brasileiras: isso só dá para medir com a chave.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arruma, endereco} from '../supabase/functions/buscar-livros/google.ts';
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
