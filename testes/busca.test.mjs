// O formato do catálogo, com uma resposta montada à mão conforme a documentação do Google Books.
// Não prova a cobertura de edições brasileiras: isso só dá para medir com a chave.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arruma, endereco} from '../supabase/functions/buscar-livros/google.ts';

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
