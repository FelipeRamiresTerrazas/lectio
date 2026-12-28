// O app inteiro, do toque na tela ao banco: a página de verdade (em jsdom), a biblioteca do Supabase de verdade
// e o Postgres com as regras. O jsdom não desenha nada, então isto não confere a aparência.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM, VirtualConsole} from 'jsdom';
import {novoBanco, sp} from './banco.mjs';
import {sobe, sessaoDe} from '../ferramentas/servidor-local.mjs';

let db, srv; before(async () => { db = await novoBanco('lectio_telas'); srv = await sobe(db); }); after(async () => { for (const w of abertas) w.close(); await srv.para(); await db.fim(); });
const abertas = [];
const espera = async (f, oque = f, ms = 4000) => { const t = Date.now(); let r; while (!(r = await f())){ if (Date.now() - t > ms) assert.fail('não aconteceu: ' + oque); await new Promise(r => setTimeout(r, 15)); } return r; };

// Abre o app como o aparelho de uma pessoa. "memoria" é o que ficou guardado no aparelho entre uma abertura e outra.
async function aparelho(id, {memoria = {}, caminho = '/'} = {}){
  const erros = [], vc = new VirtualConsole(); vc.on('jsdomError', e => { if (!/navigation|scrollTo/i.test(e.message)) erros.push(e.message); }); vc.on('error', (...a) => erros.push(a.join(' ')));
  if (id && !memoria['lectio:sessao']) memoria['lectio:sessao'] = JSON.stringify(sessaoDe(id, 'x@exemplo.com'));
  const dom = await JSDOM.fromURL(srv.url + '/lectio' + caminho, {runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w){
    w.fetch = (u, o) => fetch(new URL(u?.url || u, srv.url), o); Object.assign(w, {Headers, Request, Response, structuredClone, scrollTo(){}, TextEncoder, TextDecoder});
    Object.defineProperty(w, 'crypto', {value: crypto}); w.matchMedia = () => ({matches: false, addEventListener(){}});
    const P = w.HTMLDialogElement.prototype; P.showModal = function(){ this.setAttribute('open', ''); }; P.close = function(){ this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
    for (const [k, v] of Object.entries(memoria)) w.localStorage.setItem(k, v);
  }});
  const w = dom.window, d = w.document; abertas.push(w);
  const a = {
    w, d, erros, texto: (s = 'body') => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' '),
    el: (ac, v) => [...d.querySelectorAll(`[data-a="${ac}"]`)].findLast(e => v === undefined || e.dataset.v === v),
    async toca(ac, v){ const e = await espera(() => { const e = a.el(ac, v); return e && !e.disabled && !d.body.classList.contains('ocupado') && e; }, `botão ${ac} ${v ?? ''} em: ${a.texto('#folha[open]') || a.texto('#tela')}`); e.click(); await new Promise(r => setTimeout(r, 5)); await espera(() => !d.body.classList.contains('ocupado'), 'terminar ' + ac); },
    escreve(sel, v){ const e = d.querySelector(sel); assert.ok(e, sel); e.value = v; e.dispatchEvent(new w.Event('input', {bubbles: true})); },
    le: (t, s) => espera(() => a.texto(s).includes(t), `"${t}"`).catch(e => { e.message += ` | ${s || 'página'}: ${a.texto(s).slice(0, 600)} | tela: ${a.texto('#tela').slice(0, 300)} | erros: ${erros.join(' / ')}`; throw e; }),
    memoria: () => Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)])), fecha: () => { w.close(); },
  };
  return a;
}
const HOJE = '2027-01-06'; // quarta

test('do convite ao troféu: duas pessoas, pela tela', async () => {
  await db.relogio(sp(HOJE, '09:00')); const lia = await db.pessoa('Lia'), davi = await db.pessoa('Davi');
  const a = await aparelho(lia); await a.le('Leia com seus amigos'); assert.ok(!a.texto('#tela').includes('Colocação'));
  // Lia cria o grupo e o desafio, com troféu montado por ela
  await a.toca('novoGrupo'); a.escreve('#gNome', 'Amici Librorum'); await a.toca('salvarGrupo'); await a.le('Convidar amigos', '#folha');
  const link = a.texto('#folha .link'); assert.match(link, /^http:\/\/localhost:\d+\/lectio\/#convite=[0-9a-f]{20}/); await a.toca('fechar');
  await a.toca('novoDesafio'); a.escreve('#dNome', 'Desafio de janeiro'); await a.toca('trofeu', 'novo'); await a.toca('tset', 'medalha:pena'); await a.toca('tset', 'metal:prata'); a.escreve('#frase', 'Ler é resistir'); await a.toca('salvarTrofeu');
  for (let i = 0; i < 3; i++) await a.toca('menos', 'semanas'); for (let i = 0; i < 4; i++) await a.toca('menos', 'freq'); await a.toca('salvarDesafio');
  await a.le('Quando começa?', '#folha'); await a.le('Restam 5 dias', '#folha'); await a.toca('iniciar', 'nesta'); await a.le('Semana 1 de 1'); await a.le('Ler é resistir', '#tela');
  // Davi abre o link, sem conta aberta, entra e aceita
  const b0 = await aparelho(null, {caminho: '/' + link.slice(link.indexOf('#'))}); await b0.le('Você recebeu um convite'); assert.equal(b0.w.location.hash, '');
  const b = await aparelho(davi, {memoria: b0.memoria()}); await b.le('Lia criou este grupo', '#folha'); await b.toca('aceitar'); await b.le('Desafio de janeiro'); assert.equal(b.el('convidar'), undefined);
  // Davi acha um livro no catálogo, guarda e registra 12 páginas
  await b.toca('ir', 'estante'); b.escreve('#busca', 'torto'); await b.toca('doCatalogo', '0'); await b.toca('guardar', 'lendo'); await b.le('Quantas páginas', '#folha'); await b.toca('salvarEdicao'); await b.toca('lerEste');
  b.escreve('#valorLer', '12'); await b.le('Com isso você cumpre a meta de hoje', '#folha'); b.escreve('#trechoLer', 'Quando retirei a faca da mala'); await b.toca('salvarLer'); await b.le('Meta cumprida', '#folha'); await b.le('+1 com a leitura', '#folha'); await b.toca('fechar');
  // Lia cadastra um livro à mão, lê 10 e empata
  await a.toca('ler'); a.escreve('#buscaLer', 'livro raro'); await a.toca('manual'); a.escreve('#mAutor', 'Alguém'); a.escreve('#mPag', '90'); await a.toca('salvarManual'); await a.toca('salvarEdicao'); await a.toca('lerSoma', '10'); await a.toca('salvarLer');
  await a.le('com Davi', '#folha'); await a.toca('fechar'); await a.toca('ir', 'mural'); await a.le('Quando retirei a faca');
  const post = a.el('comentar').dataset.v; await a.toca('gostar', post); await a.toca('comentar', post); a.escreve('#com', 'Que começo!'); await a.toca('enviarCom'); await a.le('Que começo!', '#folha');
  // O desafio acaba: os dois levam o troféu
  await db.relogio(sp('2027-01-11', '07:00')); const c = await aparelho(davi, {memoria: b.memoria()}); await c.le('Davi e Lia venceram', '#folha'); await c.toca('irFechar', 'perfil'); await c.le('Ler é resistir');
  await c.toca('ir', 'mural'); await c.le('1 comentário'); assert.deepEqual([...a.erros, ...b0.erros, ...b.erros, ...c.erros], []);
});

test('sem internet: o app abre, guarda a leitura e envia sozinho depois', async () => {
  await db.relogio(new Date().toISOString()); const id = await db.pessoa('Nara'); const g = await db.grupo(id, {freq: 1}); const l = await db.livro(id, 'Vidas secas', 176);
  const a = await aparelho(id); await a.le('Hoje são 10 páginas'); srv.caiu = true;
  await a.toca('ler'); await a.toca('lerSoma', '10'); await a.toca('salvarLer'); await a.le('Guardada no aparelho', '#folha'); await a.toca('fechar'); await a.le('1 leitura guardada aqui');
  const b = await aparelho(id, {memoria: a.memoria()}); await b.le('1 leitura guardada aqui'); await b.le('página 10 de 176'); assert.equal((await db.sql('select 1 from public.leituras where pessoa = $1', [id])).length, 0);
  srv.caiu = false; b.w.dispatchEvent(new b.w.Event('online')); await espera(async () => (await db.sql('select 1 from public.leituras where pessoa = $1', [id])).length === 1, 'enviar');
  await espera(() => !b.texto('#tela').includes('guardada aqui'), 'sumir a faixa'); await b.le('Meta de hoje cumprida');
  a.w.dispatchEvent(new a.w.Event('online')); await espera(() => !a.texto('#tela').includes('guardada aqui')); assert.equal((await db.sql('select 1 from public.leituras where livro = $1', [l])).length, 1); assert.ok(g);
});

test('entrada: volta do Google com o código e a sessão fica guardada', async () => {
  const id = await db.pessoa('Olga'); srv.codigos.set('abc', id);
  const a = await aparelho(null); await a.le('Entrar com o Google'); await a.toca('entrar'); const m = a.memoria(); assert.ok(Object.keys(m).some(k => k.includes('code-verifier')), Object.keys(m).join());
  const b = await aparelho(null, {memoria: m, caminho: '/?code=abc'}); await b.le('Leia com seus amigos'); assert.equal(b.w.location.search, ''); assert.ok(b.memoria()['lectio:sessao']);
  const c = await aparelho(null, {caminho: '/?code=abc'}); await c.le('A entrada terminou em outra janela'); // voltou num navegador que não começou a entrada
  const i = await aparelho(null, {caminho: '/index.html'}); await i.le('Entrar com o Google'); assert.equal(i.w.eval('RAIZ'), srv.url + '/lectio/'); // a volta é sempre a pasta
  const d = await aparelho(null, {caminho: '/?error=access_denied&error_description=x'}); await d.le('O Google não concluiu a entrada');
});

test('membro comum não vê botões de admin; admin anula e restaura', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Iris'), y = await db.pessoa('Joel'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo});
  const l = await db.livro(y, 'Iracema', 144); await db.le(y, l, 11);
  const m = await aparelho(y, {caminho: '/#grupo'}); await m.le('Administrar grupo'.replace('Administrar grupo', 'Ver quem é admin')); for (const b of ['trofeu', 'novoDesafio', 'convidar']) assert.equal(m.el(b), undefined, b);
  await m.toca('admin'); assert.ok(m.el('todos').disabled); assert.equal(m.el('remover'), undefined); assert.equal(m.el('cancelar'), undefined);
  const a = await aparelho(x, {caminho: '/#grupo'}); await a.le('Administrar grupo'); await a.toca('pessoa', y); await a.toca('anular'); a.escreve('#motivo', '<b>repetida</b>'); await a.toca('confirmaAnular'); await a.le('Anulada por Iris: <b>repetida</b>', '#folha');
  await a.toca('restaurar'); await espera(() => a.el('anular'), 'restaurar'); await a.toca('fechar');
  await a.toca('admin'); await a.toca('todos'); await espera(() => a.el('todos').getAttribute('aria-checked') === 'true'); assert.ok(a.el('admTroca', y).disabled); await a.toca('remover', y); await a.toca('confirmado'); await a.le('Joel saiu do grupo');
  const m2 = await aparelho(y, {memoria: m.memoria()}); await m2.le('Leia com seus amigos'); assert.deepEqual([...m.erros, ...a.erros, ...m2.erros], []);
});

test('listas: mover, desfazer, fila, terminar o livro e acertar as páginas', async () => {
  await db.relogio(sp(HOJE)); const id = await db.pessoa('Kai'), l = await db.livro(id, 'O alienista', 96), f1 = await db.livro(id, 'Um', 100, 'fila'), f2 = await db.livro(id, 'Dois', 100, 'fila');
  const a = await aparelho(id, {caminho: '/#estante'}); await a.toca('lista', 'fila'); await a.toca('sobe', f2); await espera(() => a.texto('#resultados').indexOf('Dois') < a.texto('#resultados').indexOf('Um'), 'ordem'); assert.ok(f1);
  await a.toca('lista', 'lendo'); await a.toca('livro', l); await a.toca('guardar', 'nao'); await a.le('Guardado em “Não terminei”'); await a.toca('desfazer'); await espera(async () => (await db.sql('select lista from public.estante where livro = $1', [l]))[0].lista === 'lendo', 'desfazer'); await espera(() => a.el('acertar'));
  await a.toca('acertar', l); a.escreve('#ePag', '80'); await a.toca('salvarEdicao'); await a.le('Páginas acertadas'); await a.toca('lerEste'); await a.toca('lerFim'); await a.toca('salvarLer'); await a.le('Você terminou O alienista', '#folha'); await a.toca('fechar');
  assert.deepEqual((await db.sql('select lista, pagina_atual from public.estante where livro = $1', [l]))[0], {lista: 'terminei', pagina_atual: 80}); assert.deepEqual(a.erros, []);
});

test('catálogo fora do ar: avisa e deixa cadastrar à mão; nome com código não vira página', async () => {
  const id = await db.pessoa('<img src=x onerror=alert(1)>'); srv.falta = 'cota'; const a = await aparelho(id, {caminho: '/#estante'}); await espera(() => a.d.querySelector('#busca')); a.escreve('#busca', 'dom casmurro'); await a.le('atingiu o limite'); assert.ok(a.el('manual')); srv.falta = null;
  await a.toca('ir', 'perfil'); assert.equal(a.d.querySelectorAll('#tela img').length, 0); assert.equal(srv.buscas > 0, true); assert.deepEqual(a.erros, []);
});
