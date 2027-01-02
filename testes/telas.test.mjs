// O app inteiro, do toque na tela ao banco: a página de verdade (em jsdom), a biblioteca do Supabase de verdade
// e o Postgres com as regras. O jsdom não desenha nada, então isto não confere a aparência.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM, VirtualConsole} from 'jsdom';
import {novoBanco, sp} from './banco.mjs';
import {sobe, sessaoDe} from '../ferramentas/servidor-local.mjs';

let db, srv; before(async () => { db = await novoBanco('lectio_telas'); srv = await sobe(db); }); after(async () => { for (const w of abertas) w.close(); await srv.para(); await db.fim(); });
const abertas = [];
const espera = async (f, oque = f, ms = 4000) => { const t = Date.now(); let r; while (!(r = await f())){ if (Date.now() - t > ms) assert.fail('não aconteceu: ' + oque); await new Promise(r => setTimeout(r, 15)); } return r; };

// Abre o app como o aparelho de uma pessoa. "memoria" é o que ficou guardado no aparelho entre uma abertura e outra.
// Livro ainda na página 0 pergunta, uma vez, se a pessoa já o estava lendo. Aqui ela já respondeu "estou começando"; pergunta: true deixa a pergunta aparecer.
async function aparelho(id, {memoria = {}, caminho = '/', prepara, idioma = 'pt-BR', pergunta} = {}){
  if (id && !pergunta) memoria['lectio:partida'] ??= JSON.stringify(Object.fromEntries((await db.sql('select livro from public.estante where pessoa = $1 and pagina_atual = 0', [id])).map(e => [e.livro, 0])));
  const erros = [], vc = new VirtualConsole(); vc.on('jsdomError', e => { if (/navigation/i.test(e.message)) a.trocas++; else if (!/scrollTo/i.test(e.message)) erros.push(e.message); }); vc.on('error', (...a) => erros.push(a.join(' ')));
  if (id && !memoria['lectio:sessao']) memoria['lectio:sessao'] = JSON.stringify(sessaoDe(id, 'x@exemplo.com'));
  const dom = await JSDOM.fromURL(srv.url + '/lectio' + caminho, {runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w){
    Object.defineProperty(w.navigator, 'language', {value: idioma, configurable: true});
    w.fetch = (u, o) => fetch(new URL(u?.url || u, srv.url), o); Object.assign(w, {Headers, Request, Response, structuredClone, scrollTo(){}, TextEncoder, TextDecoder});
    Object.defineProperty(w, 'crypto', {value: crypto}); w.matchMedia = q => ({matches: /reduced-motion/.test(q), addEventListener(){}}); // sem confetes, a não ser no teste deles
    const P = w.HTMLDialogElement.prototype; P.showModal = function(){ this.setAttribute('open', ''); }; P.close = function(){ this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
    for (const [k, v] of Object.entries(memoria)) w.localStorage.setItem(k, v);
    prepara?.(w);
  }});
  const w = dom.window, d = w.document; abertas.push(w);
  const a = {
    w, d, erros, toques: 0, trocas: 0, texto: (s = 'body') => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' '),
    el: (ac, v) => [...d.querySelectorAll(`[data-a="${ac}"]`)].findLast(e => v === undefined || e.dataset.v === v),
    async toca(ac, v){ const e = await espera(() => { const e = a.el(ac, v); return e && !e.disabled && !d.body.classList.contains('ocupado') && e; }, `botão ${ac} ${v ?? ''} em: ${a.texto('#folha[open]') || a.texto('#tela')}`); a.toques++; e.click(); await new Promise(r => setTimeout(r, 5)); await espera(() => !d.body.classList.contains('ocupado'), 'terminar ' + ac); },
    // Registrar outra leitura: abre os livros que está lendo e toca em um deles (sem dizer qual, no primeiro).
    async outra(v){ await a.toca('outraLeitura'); await a.toca('lerEscolhe', v ?? d.querySelector('#folha [data-a=lerEscolhe]')?.dataset.v); },
    ajustes: async () => { await a.toca('ir', 'perfil'); await a.toca('ajustes'); await a.le('Ajustes', '#fTitulo'); },
    imagem: () => espera(() => { const b = a.el('postEnviar') || a.el('postBaixar'); return b && !b.disabled; }, 'imagem pronta'),
    escreve(sel, v){ const e = d.querySelector(sel); assert.ok(e, sel); e.value = v; e.dispatchEvent(new w.Event('input', {bubbles: true})); },
    le: (t, s) => espera(() => a.texto(s).includes(t), `"${t}"`).catch(e => { e.message += ` | ${s || 'página'}: ${a.texto(s).slice(0, 600)} | tela: ${a.texto('#tela').slice(0, 300)} | erros: ${erros.join(' / ')}`; throw e; }),
    // A pessoa toca em Foto e escolhe uma imagem do celular.
    async poeFoto(){ const e = await espera(() => d.querySelector('#foto'), 'campo da foto'); assert.ok(d.querySelector('label[for=foto]')); a.toques++; Object.defineProperty(e, 'files', {value: [{}], configurable: true}); e.dispatchEvent(new w.Event('change', {bubbles: true})); await espera(() => !d.querySelector('#foto') && !d.body.classList.contains('ocupado'), 'guardar a foto'); },
    // Preenche e envia o formulário de entrada, como o botão ou o Enter fariam.
    async envia(campos){ await espera(() => d.querySelector('#formE'), 'formulário em: ' + a.texto('#tela')); for (const [k, v] of Object.entries(campos)) a.escreve('#' + k, v); await espera(() => !d.body.classList.contains('ocupado')); d.querySelector('#formE').requestSubmit(); await new Promise(r => setTimeout(r, 5)); await espera(() => !d.body.classList.contains('ocupado'), 'enviar'); },
    memoria: () => Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)])), fecha: () => { w.close(); },
  };
  return a;
}
const HOJE = '2027-01-06'; // quarta
const comFoto = (w, temTela) => { w.createImageBitmap = async () => ({width: 2000, height: 1000}); const C = w.HTMLCanvasElement.prototype, url = C.toDataURL; if (temTela !== true) C.getContext = () => ({drawImage(){}}); C.toDataURL = function(tipo, q){ return tipo === 'image/jpeg' ? 'data:image/jpeg;base64,/9j/4AAQ' : url.call(this, tipo, q); }; };

test('do convite ao troféu: duas pessoas, pela tela', async () => {
  await db.relogio(sp(HOJE, '09:00')); const lia = await db.pessoa('Lia'), davi = await db.pessoa('Davi');
  const a = await aparelho(lia); await a.le('Leia com seus amigos'); assert.equal(a.el('ir', 'mural'), undefined);
  // Lia cria grupo e desafio de uma vez, mexendo no que quer
  await a.toca('novoGrupo'); await a.toca('salvarGrupo'); await a.le('Dê um nome ao grupo', '#erroF'); a.escreve('#gNome', 'Amici Librorum'); await a.toca('gAbre'); await a.le('restam 5 dias', '#folha');
  for (let i = 0; i < 3; i++) await a.toca('menos', 'semanas'); for (let i = 0; i < 4; i++) await a.toca('menos', 'freq'); await a.toca('gQuando', 'nesta'); await a.toca('salvarGrupo'); await a.le('Convidar amigos', '#folha');
  const link = a.texto('#folha .link'); assert.match(link, /^http:\/\/localhost:\d+\/lectio\/#convite=[0-9a-f]{20}/); await a.toca('fechar'); await a.le('Semana 1 de 1, faltam 4 dias'); 
  // O troféu, atrás da medalha
  await a.toca('trofeuVer'); await a.le('vale', '#folha'); await a.toca('trofeu', 'atual'); await a.toca('tset', 'medalha:pena'); assert.equal(a.el('tset', 'metal:prata'), undefined, 'o metal vem do lugar'); a.escreve('#frase', 'Ler é resistir'); await a.toca('salvarTrofeu'); await a.le('Troféu atualizado'); await a.le('Ler é resistir', '#folha'); await a.toca('fechar');
  // Davi abre o link sem conta aberta: vê quem chamou, e só isso
  const b0 = await aparelho(null, {caminho: '/' + link.slice(link.indexOf('#'))}); await b0.le('Lia chamou você para ler junto'); await b0.le('Amici Librorum, com 1 leitor. Meta: 10 páginas por dia.'); assert.equal(b0.w.location.hash, '');
  // Com a conta já aberta no aparelho, o link sozinho não põe ninguém no grupo
  const b = await aparelho(davi, {memoria: b0.memoria()}); await b.le('Lia criou este grupo', '#folha'); await b.toca('aceitar'); await b.toca('ir', 'grupo'); await b.le('Primeiro desafio'); assert.equal(b.el('convidar'), undefined);
  // Davi acha um livro no catálogo, registra 12 páginas e manda uma frase
  await b.toca('ir', 'hoje'); await b.toca('escolher'); b.escreve('#buscaLer', 'torto'); await b.toca('doCatalogo', '0'); await b.le('Você já estava lendo este livro?'); assert.equal(b.d.querySelector('#regAte'), null, 'antes da resposta, nenhum número'); assert.equal(b.el('registrar'), undefined); await b.toca('partidaNao'); await b.le('Hoje li até a página'); assert.equal(b.d.querySelector('#regAte').value, '10');
  await b.toca('regMais'); await b.toca('regMais'); await b.le('Registrar 12 páginas'); await b.toca('registrar'); await b.le('Meta de hoje cumprida'); await b.le('Sua primeira leitura aqui já valeu 1 ponto.');
  await b.toca('frase'); b.escreve('#aFrase', 'Quando retirei a faca da mala'); assert.equal(b.el('frasePublica').textContent, 'Publicar no mural'); await b.toca('frasePublica'); await b.le('A frase está no mural');
  // Lia cadastra um livro à mão, lê 10 e empata
  await a.toca('ir', 'hoje'); await a.toca('escolher'); a.escreve('#buscaLer', 'livro raro'); await a.toca('manual'); a.escreve('#mAutor', 'Alguém'); a.escreve('#mPag', '90'); await a.toca('salvarManual'); await a.le('livro raro', '.cartao'); await a.toca('partidaNao'); await a.toca('registrar');
  await a.le('Todo o grupo já leu hoje'); await a.toca('ir', 'grupo'); await a.le('Quando retirei a faca'); assert.ok(!a.texto('#tela ol').includes('semana'), 'semanas seguidas ficam na página da pessoa');
  const post = a.el('comentar').dataset.v; await a.toca('gostar', post); await a.toca('comentar', post); a.escreve('#com', 'Que começo!'); await a.toca('enviarCom'); await a.le('Que começo!', '#folha');
  // O desafio acaba: os dois levam o troféu
  await db.relogio(sp('2027-01-11', '07:00')); const c = await aparelho(davi, {memoria: b.memoria()}); await c.le('Davi e Lia venceram', '#folha'); await c.toca('irFechar', 'perfil'); await c.le('Ler é resistir');
  await c.toca('ir', 'grupo'); assert.ok(c.el('comentar', post).getAttribute('aria-label').includes('1 comentário')); await c.toca('pessoa', lia); await c.le('meta completa há 1 semana', '#folha'); assert.deepEqual([...a.erros, ...b0.erros, ...b.erros, ...c.erros], []);
});

test('toques: os mesmos do estudo que ele aprovou', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Ada'), y = await db.pessoa('Bia'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.livro(x, 'Vidas secas', 176);
  const p = comPost(), a = await aparelho(x, {prepara: w => { p.prepara(w); comFoto(w, true); }}), conta = async (n, oque, f) => { const t = a.toques; await f(); assert.equal(a.toques - t, n, oque); };
  await a.le('Vidas secas'); await conta(1, 'leitura do dia', async () => { await a.toca('registrar'); await a.le('Meta de hoje cumprida'); }); assert.equal((await db.sql('select paginas from public.leituras where pessoa = $1', [x]))[0].paginas, 10);
  await conta(1, 'a foto, depois de registrar (o segundo toque é no celular, ao escolher)', async () => { await a.poeFoto(); await a.le('Ver foto'); });
  await conta(2, 'frase no mural', async () => { await a.toca('frase'); a.escreve('#aFrase', 'Mudou-se'); await a.toca('frasePublica'); await a.le('no mural'); });
  await conta(3, 'post', async () => { await a.toca('frase'); assert.equal(a.d.querySelector('#aFrase').value, 'Mudou-se'); await a.toca('frasePost'); await espera(() => !a.el('postEnviar').disabled); await a.toca('postEnviar'); assert.equal(p.enviados.length, 1); }); await a.toca('fechar');
  await conta(2, 'post do livro, sem frase', async () => { await a.toca('compartilhar'); await a.imagem(); await a.toca('postEnviar'); assert.equal(p.enviados.length, 2); }); assert.equal(a.d.querySelector('#postFrase').value, 'Mudou-se', 'a frase que já escreveu vem junto'); await a.toca('fechar');
  await a.outra(); await conta(3, 'começar livro novo', async () => { await a.toca('escolher'); a.escreve('#buscaLer', 'torto'); await a.toca('doCatalogo', '0'); await a.le('Torto arado', '.cartao'); await a.toca('partidaNao'); await a.le('Registrar 10 páginas'); });
  await conta(1, 'ver colocação e mural', async () => { await a.toca('ir', 'grupo'); await a.le('Mudou-se'); await a.le('Bia'); });
  const n = await aparelho(await db.pessoa('Caio')); await n.le('Criar grupo'); let t = n.toques; await n.toca('novoGrupo'); n.escreve('#gNome', 'Dois'); await n.toca('salvarGrupo'); await n.le('Convidar amigos', '#folha'); await n.le('/lectio/#convite=', '#folha'); assert.equal(n.toques - t, 2, 'criar grupo com desafio já valendo'); assert.equal((await db.sql(`select count(*)::int n from public.desafios d join public.grupos g on g.id = d.grupo where g.nome = 'Dois' and d.inicio is not null`))[0].n, 1);
  modoServidor({autoconfirma: true}); const c = await aparelho(null, {caminho: '/#convite=' + g.codigo}); await c.le('Ada chamou você'); await c.envia({eNome: 'Dora', eEmail: 'dora@exemplo.com', eSenha: '12345678'}); await c.le('Você entrou em Amici'); await c.le('Que livro você está lendo?'); assert.equal((await db.sql(`select 1 from public.membros m join public.perfis p on p.id = m.pessoa where p.nome = 'Dora' and m.grupo = $1`, [g.g])).length, 1, 'entrou sem perguntar de novo');
  assert.deepEqual([...a.erros, ...n.erros, ...c.erros], []);
});

test('corrigir: desfaz leitura, página, pontos e foto, e volta com o número para ajustar', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Eva'), y = await db.pessoa('Fred'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const l = await db.livro(x, 'Iracema', 144);
  const a = await aparelho(x, {prepara: comFoto}); await a.le('Iracema', '.cartao'); a.escreve('#regAte', '100'); await a.le('Sim, li 100 hoje'); await a.toca('registrar'); await a.le('Sua primeira leitura aqui já valeu 1 ponto.'); await a.poeFoto(); await a.le('Ver foto');
  const foto = (await db.sql('select foto from public.leituras where pessoa = $1', [x]))[0].foto; assert.match(foto, new RegExp(`^${x}/[0-9a-f-]{36}-[0-9a-f]{8}\\.jpg$`)); assert.ok(a.el('corrigir').textContent.includes('Corrigir'));
  await a.toca('corrigir'); await a.le('Leitura desfeita'); assert.equal(a.d.querySelector('#regAte').value, '100'); assert.equal((await db.sql('select 1 from public.leituras where pessoa = $1', [x])).length, 0); assert.equal((await db.sql('select pagina_atual from public.estante where livro = $1', [l]))[0].pagina_atual, 0);
  await espera(async () => (await db.sql('select 1 from storage.objects where name = $1', [foto])).length === 0, 'apagar a foto'); const b = await aparelho(y, {caminho: '/#grupo'}); await b.le('0pontos'); assert.ok(!b.texto('#tela').includes('1ponto'));
  a.escreve('#regAte', '9'); await a.le('Hoje: 9 de 10 páginas.'); await a.toca('registrar'); await a.le('Falta 1 página hoje'); await a.le('O primeiro ponto vem com a meta do dia'); await a.outra(); assert.equal(a.d.querySelector('#regAte').value, '10'); await a.toca('registrar'); await a.le('Meta de hoje cumprida');
  assert.deepEqual([...a.erros, ...b.erros], []);
});

test('registro: número errado não passa, terminar o livro, livro da vez e virada do dia', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Gil'); await db.grupo(x); const l1 = await db.livro(x, 'Um', 50), l2 = await db.livro(x, 'Dois', 300); await db.le(x, l1, 30);
  const a = await aparelho(x); await a.outra(); await a.le('Um', '.cartao'); const n = () => a.d.querySelector('#regAte').value; assert.equal(n(), '40'); // o último em que mexeu, não o último guardado
  a.escreve('#regAte', '51'); await a.le('Este livro tem 50 páginas'); assert.ok(a.el('registrar').disabled); a.escreve('#regAte', '30'); await a.le('Você parou na 30'); assert.ok(a.el('registrar').disabled); a.escreve('#regAte', ''); assert.ok(a.el('registrar').disabled); a.escreve('#regAte', '3x'); assert.ok(a.el('registrar').disabled);
  await a.toca('regFim'); await a.le('Você termina o livro. A meta de hoje já valeu ponto.'); await a.toca('registrar'); await a.le('até o fim do livro'); assert.equal((await db.sql('select lista from public.estante where livro = $1', [l1]))[0].lista, 'terminei'); assert.deepEqual((await db.sql('select count(*)::int n from public.leituras where pessoa = $1', [x]))[0].n, 2);
  await a.outra(); await a.le('Dois', '.cartao'); assert.ok(l2); assert.equal(a.el('partidaSim').textContent, 'Mudar onde eu estava'); await a.toca('partidaSim'); a.escreve('#regOnde', '120'); await a.toca('partidaGuarda'); await a.le('Parou na 120 de 300'); assert.equal(n(), '130');
  await db.relogio(sp('2027-01-07', '08:00')); const b = await aparelho(x, {memoria: a.memoria()}); await b.le('Parou na 120 de 300'); await b.le('Cumpre a meta de hoje.'); assert.equal(b.el('corrigir'), undefined);
  assert.deepEqual([...a.erros, ...b.erros], []);
});

test('foto depois: sem internet vai junto com a leitura; dá para tirar; desistir de escolher não mexe em nada', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Hugo'); await db.grupo(x); await db.livro(x, 'Senhora', 200); const a = await aparelho(x, {prepara: comFoto}); await a.le('Senhora'); srv.caiu = true; await a.toca('registrar'); await a.le('Guardada no aparelho'); await a.poeFoto(); await a.le('Foto guardada com a leitura'); await a.le('Ver foto');
  srv.caiu = false; a.w.dispatchEvent(new a.w.Event('online')); await espera(async () => (await db.sql('select foto from public.leituras where pessoa = $1', [x]))[0]?.foto, 'enviar com a foto'); await espera(() => !a.texto('#tela').includes('guardada aqui')); await a.le('Meta de hoje cumprida');
  await a.toca('verFoto'); await a.toca('tirarFoto'); await a.le('Foto retirada'); assert.equal((await db.sql('select foto from public.leituras where pessoa = $1', [x]))[0].foto, null);
  a.d.querySelector('#foto').dispatchEvent(new a.w.Event('cancel', {bubbles: true})); await a.le('Meta de hoje cumprida');
  await a.toca('frase'); const folha = a.d.querySelector('#folha'); a.escreve('#aFrase', 'Uma frase'); folha.querySelector('#aFrase').dispatchEvent(new a.w.Event('cancel', {bubbles: true})); assert.ok(folha.open); assert.equal(a.d.querySelector('#aFrase').value, 'Uma frase'); folha.dispatchEvent(new a.w.Event('cancel', {cancelable: true})); assert.ok(!folha.open); assert.deepEqual(a.erros, []);
});

test('curtir: o coração muda na hora, o número abre quem curtiu, e volta se o servidor não receber', async () => {
  await db.relogio(sp(HOJE, '09:00')); const eu = await db.pessoa('Rui'), bia = await db.pessoa('Bia'), ivo = await db.pessoa('Ivo'), g = await db.grupo(eu); for (const x of [bia, ivo]) await db.rpc(x, 'entrar_no_grupo', {p_codigo: g.codigo});
  const l = await db.livro(bia, 'Emma', 200), t = crypto.randomUUID(); await db.rpc(bia, 'publicar_trecho', {p_id: t, p_grupo: g.g, p_livro: l, p_trecho: 'Uma frase boa', p_texto: '', p_pagina: 3});
  await db.rpc(ivo, 'marcar_trecho', {p_trecho: t}); const conta = async () => (await db.sql('select count(*)::int n from public.marcas where trecho = $1', [t]))[0].n;
  const a = await aparelho(eu, {caminho: '/#grupo'}); await a.le('Uma frase boa'); const cor = () => a.el('gostar', t).getAttribute('aria-pressed');
  assert.deepEqual([a.el('curtiram', t).textContent, cor(), a.el('curtiram', t).getAttribute('aria-label')], ['1', 'false', '1 curtida, ver quem curtiu']);
  a.el('gostar', t).click(); assert.deepEqual([a.el('curtiram', t).textContent, cor()], ['2', 'true'], 'antes de o servidor responder'); await espera(() => !a.d.body.classList.contains('ocupado')); assert.deepEqual([a.el('curtiram', t).textContent, cor(), await conta()], ['2', 'true', 2]);
  await a.toca('curtiram', t); await a.le('Quem curtiu', '#fTitulo'); assert.deepEqual([...a.d.querySelectorAll('#folha .atos b')].map(e => e.textContent), ['Você', 'Ivo']); assert.equal(a.d.querySelectorAll('#folha .atos .avatar').length, 2); await a.toca('fechar');
  // Sem internet, o coração não finge que ficou
  const rede = a.w.fetch; a.w.fetch = async () => { throw new TypeError('Failed to fetch'); }; await a.toca('gostar', t); assert.deepEqual([a.el('curtiram', t).textContent, cor(), await conta()], ['2', 'true', 2]); assert.ok(a.texto('#aviso').length > 5); a.w.fetch = rede;
  await a.toca('gostar', t); assert.deepEqual([a.el('curtiram', t).textContent, cor(), await conta()], ['1', 'false', 1]);
  // Quem não curtiu nada vê a palavra; quem bloqueou não vê a curtida do outro
  await db.rpc(ivo, 'marcar_trecho', {p_trecho: t}); const b = await aparelho(bia, {caminho: '/#grupo'}); await b.le('Uma frase boa'); assert.equal(b.el('curtiram', t), undefined); assert.equal(b.el('gostar', t).textContent, 'Curtir');
  await db.rpc(ivo, 'marcar_trecho', {p_trecho: t}); await db.rpc(eu, 'bloquear', {p_pessoa: ivo}); const c = await aparelho(eu, {caminho: '/#grupo'}); await c.le('Uma frase boa'); assert.equal(c.el('curtiram', t), undefined); assert.deepEqual([...a.erros, ...b.erros, ...c.erros], []);
});

test('endereços antigos: a aba Mural virou parte do Grupo; o convite velho avisa', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Ivo'); await db.grupo(x); const a = await aparelho(x, {caminho: '/#mural'}); await a.le('Compartilhar frase'); assert.equal(a.el('ir', 'grupo').getAttribute('aria-current') || a.d.querySelector('#nav [aria-current]')?.dataset.v, a.el('ir', 'grupo').getAttribute('aria-current') || 'grupo'); assert.equal(a.d.querySelectorAll('#nav button').length, 3);
  const b = await aparelho(null, {caminho: '/#convite=0123456789abcdef0123'}); await b.le('Esse convite não vale mais'); assert.equal(b.memoria()['lectio:convite'] ?? 'null', 'null'); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('sem internet: o app abre, guarda a leitura e envia sozinho depois', async () => {
  await db.relogio(new Date().toISOString()); const id = await db.pessoa('Nara'); const g = await db.grupo(id, {freq: 1}); const l = await db.livro(id, 'Vidas secas', 176);
  const a = await aparelho(id); await a.le('Cumpre a meta de hoje'); srv.caiu = true;
  await a.toca('registrar'); await a.le('Guardada no aparelho'); await a.le('1 leitura guardada aqui');
  const b = await aparelho(id, {memoria: a.memoria()}); await b.le('1 leitura guardada aqui'); await b.le('até a 10'); assert.equal((await db.sql('select 1 from public.leituras where pessoa = $1', [id])).length, 0);
  srv.caiu = false; b.w.dispatchEvent(new b.w.Event('online')); await espera(async () => (await db.sql('select 1 from public.leituras where pessoa = $1', [id])).length === 1, 'enviar');
  await espera(() => !b.texto('#tela').includes('guardada aqui'), 'sumir a faixa'); await b.le('Meta de hoje cumprida');
  a.w.dispatchEvent(new a.w.Event('online')); await espera(() => !a.texto('#tela').includes('guardada aqui')); assert.equal((await db.sql('select 1 from public.leituras where livro = $1', [l])).length, 1); assert.ok(g);
  // Corrigir sem internet: a leitura nem chega a sair do aparelho
  srv.caiu = true; await a.outra(); await a.toca('registrar'); await a.le('1 leitura guardada aqui'); await a.toca('corrigir'); await a.le('Leitura desfeita'); assert.ok(!a.texto('#tela').includes('guardada aqui')); srv.caiu = false; a.w.dispatchEvent(new a.w.Event('online')); await new Promise(r => setTimeout(r, 100)); assert.equal((await db.sql('select 1 from public.leituras where pessoa = $1', [id])).length, 1);
});

test('entrada: volta do Google com o código e a sessão fica guardada', async () => {
  const id = await db.pessoa('Olga'); srv.codigos.set('abc', id);
  const a = await aparelho(null); await a.le('Continuar com o Google'); await a.toca('google'); const m = a.memoria(); assert.ok(Object.keys(m).some(k => k.includes('code-verifier')), Object.keys(m).join());
  const b = await aparelho(null, {memoria: m, caminho: '/?code=abc'}); await b.le('Leia com seus amigos'); assert.equal(b.w.location.search, ''); assert.ok(b.memoria()['lectio:sessao']);
  const c = await aparelho(null, {caminho: '/?code=abc'}); await c.le('A entrada terminou em outra janela'); // voltou num navegador que não começou a entrada
  const i = await aparelho(null, {caminho: '/index.html'}); await i.le('Continuar com o Google'); assert.equal(i.w.eval('RAIZ'), srv.url + '/lectio/'); // a volta é sempre a pasta
  const d = await aparelho(null, {caminho: '/?error=access_denied&error_description=x'}); await d.le('O Google não concluiu a entrada');
});

test('membro comum não vê botões de admin; admin anula e restaura', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Iris'), y = await db.pessoa('Joel'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo});
  const l = await db.livro(y, 'Iracema', 144); await db.le(y, l, 11);
  const m = await aparelho(y, {caminho: '/#grupo'}); await m.toca('trofeuVer'); await m.le('valem 1 ponto', '#folha'); assert.equal(m.el('trofeu'), undefined); await m.toca('fechar'); await m.toca('cuidar'); await m.le('Quem é admin', '#folha'); for (const b of ['novoDesafio', 'convidar', 'nomeGrupo']) assert.equal(m.el(b), undefined, b);
  await m.toca('admin'); assert.ok(m.el('todos').disabled); assert.equal(m.el('remover'), undefined); assert.equal(m.el('cancelar'), undefined); assert.ok(m.el('sairGrupo'));
  const a = await aparelho(x, {caminho: '/#grupo'}); await a.toca('pessoa', y); await a.toca('anular'); a.escreve('#motivo', '<b>repetida</b>'); await a.toca('confirmaAnular'); await a.le('Anulada por Iris: <b>repetida</b>', '#folha');
  await a.toca('restaurar'); await espera(() => a.el('anular'), 'restaurar'); await a.toca('fechar');
  await a.toca('cuidar'); for (const b of ['novoDesafio', 'convidar', 'nomeGrupo']) assert.ok(a.el(b), b); await a.toca('admin'); await a.toca('todos'); await espera(() => a.el('todos').getAttribute('aria-checked') === 'true'); assert.ok(a.el('admTroca', y).disabled); await a.toca('remover', y); await a.toca('confirmado'); await a.le('Joel saiu do grupo');
  const m2 = await aparelho(y, {memoria: m.memoria()}); await m2.le('Leia com seus amigos'); assert.deepEqual([...m.erros, ...a.erros, ...m2.erros], []);
});

const livroDe = async x => (await db.sql('select lista, pagina_atual from public.estante where livro = $1', [x]))[0], lidas = async x => (await db.sql('select paginas from public.leituras where livro = $1 order by lida_em', [x])).map(r => r.paginas);
const PERGUNTA = 'Você já estava lendo este livro?', ONDE = 'Em que página você estava antes de hoje?';
test('primeiro livro: novo ou já começado, a pergunta vem uma vez, antes de qualquer número', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Caio'), l = await db.livro(x, 'Torto arado', 264); await db.grupo(x);
  // Novo: responde, fecha e abre sem registrar, e a pergunta não volta
  const a = await aparelho(x, {pergunta: true}); await a.le(PERGUNTA, '.cartao'); assert.equal(a.d.querySelector('#regAte'), null); assert.equal(a.el('registrar'), undefined); await a.toca('partidaNao'); await a.le('Ainda não leu hoje? Volte aqui quando ler.'); await a.le('Mudar onde eu estava');
  const a2 = await aparelho(x, {memoria: a.memoria(), pergunta: true}); await a2.le('Hoje li até a página', '.cartao'); await a2.toca('registrar'); await a2.le('Meta de hoje cumprida'); assert.deepEqual(await lidas(l), [10]); await a2.outra(); await a2.le('Parou na 10 de 264'); assert.ok(!a2.texto('.cartao').includes('Mudar onde eu estava')); assert.ok(!a2.texto('.cartao').includes('Ainda não leu hoje?'));
  // Errou e registrou: Corrigir desfaz, e dá para dizer onde estava
  a2.w.close(); const a3 = await aparelho(x, {memoria: a2.memoria(), pergunta: true}); await a3.toca('corrigir'); await a3.le('Leitura desfeita'); assert.equal(a3.d.querySelector('#regAte').value, '10'); await a3.toca('partidaSim'); a3.escreve('#regOnde', '4'); await a3.toca('partidaGuarda'); await a3.le('Parou na 4 de 264'); assert.equal(a3.d.querySelector('#regAte').value, '10', 'o número de hoje fica'); await a3.toca('registrar'); await a3.le('Faltam 4 páginas hoje'); assert.deepEqual(await lidas(l), [6]);
  // Já lendo, e ainda não leu hoje: só a página muda. Nenhuma leitura, ponto ou dia seguido
  const y = await db.pessoa('Ula'), m = await db.livro(y, 'Dois irmãos', 200), b = await aparelho(y, {pergunta: true}); await b.toca('partidaSim'); await b.le(ONDE, '.cartao'); assert.equal(b.d.querySelector('#regOnde').value, ''); assert.ok(b.el('partidaGuarda').disabled, 'sem número não continua'); await b.toca('partidaVolta'); await b.le(PERGUNTA, '.cartao'); await b.toca('partidaSim');
  b.escreve('#regOnde', '201'); await b.le('Este livro tem 200 páginas.'); assert.ok(b.el('partidaGuarda').disabled); b.escreve('#regOnde', '9x0'); await b.toca('partidaGuarda'); await b.le('Parou na 90 de 200', '.cartao'); assert.equal(b.d.querySelector('#regAte').value, '100'); assert.deepEqual(await livroDe(m), {lista: 'lendo', pagina_atual: 90}); assert.deepEqual(await lidas(m), []); assert.equal(b.texto('.chama b'), '0'); await b.le('Mudar onde eu estava');
  // Mudou de ideia: volta sem mexer em nada, ou corrige até para o começo
  await b.toca('partidaSim'); assert.equal(b.d.querySelector('#regOnde').value, '90'); await b.toca('partidaVolta'); await b.le('Parou na 90 de 200'); await b.toca('partidaSim'); b.escreve('#regOnde', '0'); await b.toca('partidaGuarda'); await b.le('200 páginas, do início'); assert.equal((await livroDe(m)).pagina_atual, 0);
  // Já terminou: vai para Terminei, sem leitura
  await b.toca('partidaSim'); b.escreve('#regOnde', '200'); await b.le('É a última página: o livro vai para “Terminei”, sem ponto.'); await b.toca('partidaGuarda'); await b.le('Guardado em “Terminei”'); assert.deepEqual(await livroDe(m), {lista: 'terminei', pagina_atual: 200}); assert.deepEqual(await lidas(m), []);
  assert.deepEqual([...a.erros, ...a2.erros, ...a3.erros, ...b.erros], []);
});

test('primeiro livro: quem já tem livro em andamento não vê pergunta nem perde nada; o número digitado é daquele livro', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Wes'), l = await db.livro(x, 'Til', 300); await db.le(x, l, 40); await db.relogio(sp('2027-01-07', '09:00'));
  const a = await aparelho(x, {pergunta: true}); await a.le('Parou na 40 de 300', '.cartao'); assert.ok(!a.texto('.cartao').includes('já estava lendo')); assert.equal(a.el('partidaSim'), undefined); const t = a.toques; await a.toca('registrar'); await a.le('até a 50'); assert.equal(a.toques - t, 1, 'o dia continua em um toque');
  // Leitura feita antes desta versão e desfeita agora: volta com o número, sem perguntar
  const y = await db.pessoa('Xis'), m = await db.livro(y, 'Um', 100); await db.grupo(y); await db.le(y, m, 12); const b = await aparelho(y, {pergunta: true}); await b.toca('corrigir'); await b.le('Leitura desfeita'); assert.equal(b.d.querySelector('#regAte').value, '12');
  // Escreveu a página de um livro e depois o tirou de Lendo: o número não passa para o outro
  await db.livro(y, 'Dois', 100); b.w.dispatchEvent(new b.w.Event('online')); const da = async id => { await b.toca('escolher'); await b.toca('lerEscolhe', id); }; await da(m); await b.toca('partidaSim'); b.escreve('#regOnde', '55'); await b.toca('ir', 'estante'); await b.toca('livro', m); await b.toca('guardar', 'quero'); await b.toca('fechar'); await b.toca('ir', 'hoje'); await b.le(PERGUNTA, '.cartao'); await b.le('Dois', '.cartao');
  // Sair da conta apaga a resposta do aparelho
  await b.toca('partidaNao'); assert.ok(b.memoria()['lectio:partida']); await b.ajustes(); await b.toca('sair'); await b.toca('confirmado'); await b.le('Esqueci minha senha'); assert.equal(b.memoria()['lectio:partida'], undefined); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('livro já começado: número grande na primeira vez pergunta antes, e só o que é de hoje conta', async () => {
  await db.relogio(sp(HOJE)); const id = await db.pessoa('Teo'), l = await db.livro(id, 'Torto arado', 264), a = await aparelho(id, {pergunta: true}); await db.grupo(id);
  await a.toca('partidaNao'); a.escreve('#regAte', '50'); await a.le('Registrar 50 páginas', '.cartao'); a.escreve('#regAte', '120'); await a.le('Você leu 120 páginas hoje?', '.cartao'); assert.equal(a.el('registrar').textContent, 'Sim, li 120 hoje'); assert.equal(a.el('partidaSim').textContent, 'Não, já estava lendo');
  await a.toca('partidaSim'); await a.le(ONDE, '.cartao'); a.escreve('#regOnde', '112'); await a.toca('partidaGuarda'); await a.le('Parou na 112 de 264', '.cartao'); assert.equal(a.d.querySelector('#regAte').value, '120', 'o que digitou continua ali'); await a.le('Registrar 8 páginas'); await a.toca('registrar'); await a.le('até a 120'); assert.deepEqual(await lidas(l), [8]); assert.deepEqual(await livroDe(l), {lista: 'lendo', pagina_atual: 120});
  // Leu mesmo tudo hoje: um toque a mais, e vale
  const z = await db.pessoa('Vito'), n = await db.livro(z, 'A hora da estrela', 88), c = await aparelho(z); await c.toca('regFim'); await c.le('Você leu 88 páginas hoje?', '.cartao'); await c.toca('registrar'); await c.le('até o fim do livro'); assert.deepEqual(await lidas(n), [88]); assert.deepEqual([...a.erros, ...c.erros], []);
});

test('outra edição e catálogo sem total: o app pede só o número da última página', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Zoé'), l = await db.livro(x, 'Torto arado', 264), a = await aparelho(x, {pergunta: true}); await a.toca('partidaSim'); a.escreve('#regOnde', '300'); await a.le('Este livro tem 264 páginas.'); await a.toca('outroTotal', l); await a.le('É o número da última página do livro.', '#folha'); assert.equal(a.d.querySelector('#eAtual'), null);
  a.escreve('#ePag', '320'); await a.toca('salvarEdicao'); await a.le(ONDE, '.cartao'); assert.equal(a.d.querySelector('#regOnde').value, '300'); await a.toca('partidaGuarda'); await a.le('Parou na 300 de 320'); a.escreve('#regAte', '330'); await a.toca('outroTotal', l); a.escreve('#ePag', '300'); await a.toca('salvarEdicao'); await a.le('Se já terminou, guarde em “Terminei”.', '#erroF'); a.escreve('#ePag', '340'); await a.toca('salvarEdicao'); await a.le('Parou na 300 de 340'); assert.equal(a.d.querySelector('#regAte').value, '330'); await a.le('Registrar 30 páginas');
  // Só quer guardar para ler: não passa pela pergunta
  await a.toca('ir', 'estante'); a.escreve('#busca', 'vidas'); await a.toca('doCatalogo', '0'); await a.le('Guardar em uma lista', '#folha'); assert.equal(a.el('lerAgora').textContent, 'Estou lendo este'); await a.toca('guardar', 'quero'); await a.le('Guardado em “Quero ler”'); await a.toca('livro'); await a.toca('lerAgora'); await a.le(PERGUNTA, '.cartao'); assert.deepEqual(a.erros, []);
});

test('primeiro livro sem internet: "estou começando" não depende dela; a página avisa e não se perde', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Rui'); await db.livro(x, 'Til', 300); let sem = false; const a = await aparelho(x, {pergunta: true, prepara: w => { const f = w.fetch; w.fetch = (...p) => sem ? Promise.reject(new TypeError('Failed to fetch')) : f(...p); }}); await a.le(PERGUNTA); sem = true;
  await a.toca('partidaSim'); a.escreve('#regOnde', '80'); await a.toca('partidaGuarda'); await a.le('internet', '#aviso'); assert.equal(a.d.querySelector('#regOnde').value, '80'); a.escreve('#regOnde', '0'); await a.toca('partidaGuarda'); await a.le('Hoje li até a página'); sem = false; await a.toca('partidaSim'); a.escreve('#regOnde', '80'); await a.toca('partidaGuarda'); await a.le('Parou na 80 de 300');
});

test('dois livros no mesmo dia: o botão abre os livros em leitura, as páginas somam na meta e Corrigir desfaz só a última', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Lia'), g = await db.grupo(x), um = await db.livro(x, 'Regras', 400), dois = await db.livro(x, 'Til', 300), fila = await db.livro(x, 'Depois', 100, 'fila'); await db.sql('update public.estante set pagina_atual = 164 where livro = $1', [um]); await db.sql('update public.estante set pagina_atual = 50 where livro = $1', [dois]);
  const a = await aparelho(x), livros = () => [...a.d.querySelectorAll('#folha [data-a=lerEscolhe]')].map(e => e.dataset.v), pts = async () => (await db.rpc(x, 'carregar', {p_grupo: g.g})).pessoas.find(p => p.id === x).pontos.reduce((s, n) => s + n, 0); await a.toca('escolher'); assert.equal(a.d.activeElement.id, 'buscaLer', 'Trocar continua abrindo na busca'); await a.toca('lerEscolhe', um); a.escreve('#regAte', '172'); await a.toca('registrar'); await a.le('Faltam 2 páginas hoje');
  // Abre sem subir o teclado, com o que acabou de registrar entre os livros; fechar deixa o cartão como estava
  assert.equal(a.el('outraLeitura').textContent, 'Registrar outra leitura'); await a.toca('outraLeitura'); assert.equal(a.d.activeElement.id, 'fTitulo'); assert.ok(a.d.querySelector('#buscaLer')); assert.deepEqual(livros(), [um, dois, fila]); await a.le('página 172 de 400', '#folha'); await a.le('página 50 de 300', '#folha'); await a.toca('fechar'); await a.le('Faltam 2 páginas hoje', '.cartao'); await a.le('8 páginas, até a 172'); assert.ok(a.el('corrigir'));
  // O outro livro já sugere o que falta, e os dois somam na meta
  const t = a.toques; await a.outra(dois); await a.le('Parou na 50 de 300', '.cartao'); assert.equal(a.d.querySelector('#regAte').value, '52'); await a.toca('registrar'); assert.equal(a.toques - t, 3, 'três toques'); await a.le('Meta de hoje cumprida'); await a.le('2 páginas, até a 52'); assert.equal(await pts(), 1); assert.deepEqual([await lidas(um), await lidas(dois)], [[8], [2]]);
  // Corrigir tira só a última; a do primeiro livro fica
  await a.toca('corrigir'); await a.le('Leitura desfeita'); await a.le('Til', '.cartao'); assert.deepEqual([await lidas(um), await lidas(dois)], [[8], []]); assert.equal((await livroDe(um)).pagina_atual, 172); assert.equal((await livroDe(dois)).pagina_atual, 50); assert.equal(await pts(), 0); await a.toca('registrar'); await a.le('Meta de hoje cumprida');
  // Mais do mesmo livro, e um livro novo pela busca
  await a.outra(um); await a.le('Parou na 172 de 400'); await a.toca('registrar'); await a.le('10 páginas, até a 182'); await a.toca('outraLeitura'); a.escreve('#buscaLer', 'torto'); await a.toca('doCatalogo', '0'); await a.le(PERGUNTA, '.cartao'); assert.deepEqual(a.erros, []);
});

test('confetes: só na hora em que a meta é cumprida, uma vez por dia; a tela Hoje mostra quem já leu', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Aya'), g = await db.grupo(x), gente = []; for (const n of ['Beto', 'Caco', 'Dudu', 'Enzo', 'Fá', 'Gil']){ const p = await db.pessoa(n); gente.push(p); await db.rpc(p, 'entrar_no_grupo', {p_codigo: g.codigo}); }
  const l = await db.livro(x, 'Til', 300), a = await aparelho(x); await a.le('Ninguém leu ainda hoje'); a.w.eval('soltos = []; Confetes.solta = c => soltos.push(c)'); const soltos = () => a.w.eval('soltos.length');
  a.escreve('#regAte', '4'); await a.toca('registrar'); await a.le('Faltam 6 páginas hoje'); await espera(() => a.texto('.quemleu button>span:last-child') === 'Você', 'eu em quem já leu'); assert.equal(soltos(), 0); await a.outra(); await a.toca('registrar'); await a.le('Meta de hoje cumprida'); assert.equal(soltos(), 1); assert.ok(a.w.eval('soltos[0].includes("#6b1238")'));
  await a.toca('corrigir'); await a.toca('registrar'); await a.le('Meta de hoje cumprida'); await a.outra(); await a.toca('registrar'); await a.le('Meta de hoje cumprida'); assert.equal(soltos(), 1, 'uma vez por dia'); assert.ok(l);
  const ler = async p => db.le(p, await db.livro(p, 'L', 100), 3), ve = async t => { a.w.dispatchEvent(new a.w.Event('online')); await a.le(t); }; const nomesQ = () => [...a.d.querySelectorAll('.quemleu button>span:last-child')].map(e => e.textContent); await ler(gente[0]); await ve('Beto'); await espera(() => nomesQ().join() === 'Você,Beto'); for (const p of gente.slice(1, 5)) await ler(p); a.w.dispatchEvent(new a.w.Event('online')); await espera(() => nomesQ().length === 6); assert.equal(a.d.querySelectorAll('.quemleu button').length, 6); await ler(gente[5]); await ve('Todo o grupo já leu hoje.');
  // Grupo com sete: os cinco primeiros e quem abriu; o resto num toque
  const c = await aparelho(gente[5], {caminho: '/#grupo'}); await c.le('Ver os 7'); const nomes = () => [...c.d.querySelectorAll('.lugar')].map(e => e.dataset.v); assert.equal(nomes().length, 6); assert.equal(nomes().at(-1), gente[5]); await c.toca('verRanking'); assert.equal(nomes().length, 7); assert.equal(c.el('verRanking'), undefined); assert.deepEqual([...a.erros, ...c.erros], []);
});

test('listas: mover, desfazer, fila, terminar o livro e acertar as páginas', async () => {
  await db.relogio(sp(HOJE)); const id = await db.pessoa('Kai'), l = await db.livro(id, 'O alienista', 96), f1 = await db.livro(id, 'Um', 100, 'fila'), f2 = await db.livro(id, 'Dois', 100, 'fila');
  const a = await aparelho(id, {caminho: '/#estante'}); await a.toca('lista', 'fila'); await a.toca('sobe', f2); await espera(() => a.texto('#resultados').indexOf('Dois') < a.texto('#resultados').indexOf('Um'), 'ordem'); assert.ok(f1);
  await a.toca('lista', 'lendo'); await a.toca('livro', l); await a.toca('guardar', 'nao'); await a.le('Guardado em “Não terminei”'); await a.toca('desfazer'); await espera(async () => (await db.sql('select lista from public.estante where livro = $1', [l]))[0].lista === 'lendo', 'desfazer'); await espera(() => a.el('acertar'));
  await a.toca('acertar', l); a.escreve('#ePag', '80'); await a.toca('salvarEdicao'); await a.le('Páginas acertadas'); await a.toca('lerAgora'); await a.le('O alienista', '.cartao'); await a.toca('regFim'); await a.toca('registrar'); await a.le('até o fim do livro');
  assert.deepEqual((await db.sql('select lista, pagina_atual from public.estante where livro = $1', [l]))[0], {lista: 'terminei', pagina_atual: 80});
  await a.toca('ir', 'estante'); a.escreve('#busca', 'torto'); await a.toca('doCatalogo', '0'); await a.toca('guardar', 'quero'); await a.le('Guardado em “Quero ler”'); assert.deepEqual(a.erros, []);
});

test('catálogo fora do ar: avisa e deixa cadastrar à mão; nome com código não vira página', async () => {
  const id = await db.pessoa('<img src=x onerror=alert(1)>'); srv.falta = 'cota'; const a = await aparelho(id, {caminho: '/#estante'}); await espera(() => a.d.querySelector('#busca')); a.escreve('#busca', 'dom casmurro'); await a.le('buscas demais agora'); assert.ok(a.el('manual')); srv.falta = null;
  await a.toca('ir', 'perfil'); assert.equal(a.d.querySelectorAll('#tela img').length, 0); assert.equal(srv.buscas > 0, true); assert.deepEqual(a.erros, []);
});

/* ---------- conta por e-mail ---------- */
const modoServidor = o => Object.assign(srv, {google: true, autoconfirma: false, envia: true}, o);
const ultimo = () => new URL(srv.emails.at(-1).link).hash;

test('conta por e-mail sem confirmação: vê quem convidou, cria com nome e já entra no grupo, sai e entra de novo', async () => {
  modoServidor({autoconfirma: true, envia: false}); await db.relogio(sp(HOJE)); const dona = await db.pessoa('Rosa'), g = await db.grupo(dona);
  const a = await aparelho(null, {caminho: '/#convite=' + g.codigo}); await a.le('Rosa chamou você para ler junto'); await a.le('Criar conta e entrar no grupo'); await a.le('não dá para recuperar a senha');
  await a.envia({eNome: 'Téo Lima', eEmail: 'Teo@Exemplo.com ', eSenha: 'uma senha boa'}); await a.le('Você entrou em Amici');
  assert.equal((await db.sql(`select p.nome from public.perfis p join auth.users u on u.id = p.id where u.email = 'Teo@Exemplo.com'`))[0].nome, 'Téo Lima');
  assert.equal(srv.emails.length, 0); assert.ok(!JSON.stringify(a.memoria()).includes('uma senha boa'));
  await a.ajustes(); await a.toca('sair'); await a.toca('confirmado'); await a.le('Esqueci minha senha'); // quem já entrou aqui vê "Entrar"
  await a.envia({eEmail: 'teo@exemplo.com', eSenha: 'errada'}); await a.le('E-mail ou senha não conferem', '#erroE'); assert.equal(a.d.querySelector('#eSenha').getAttribute('aria-invalid'), 'true');
  assert.equal(a.d.querySelector('#eEmail').value, 'teo@exemplo.com');
  await a.envia({eSenha: 'uma senha boa'}); await a.le('Que livro você está lendo?');
  const b = await aparelho(null); await b.envia({eNome: 'Outro', eEmail: 'teo@exemplo.com', eSenha: 'outra senha'}); await b.le('Já existe uma conta com esse e-mail', '#erroE'); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('conta por e-mail com confirmação: o link entra em qualquer navegador e não vale duas vezes na tela', async () => {
  modoServidor(); srv.emails.length = 0; await db.relogio(sp(HOJE)); const g = await db.grupo(await db.pessoa('Sara'));
  const a = await aparelho(null, {caminho: '/#convite=' + g.codigo}); await a.envia({eNome: 'Ugo', eEmail: 'ugo@exemplo.com', eSenha: '12345678'}); await a.le('Confirme seu e-mail'); assert.equal(srv.emails.length, 1); assert.equal(srv.emails[0].email, 'ugo@exemplo.com'); assert.ok(srv.emails[0].link.startsWith(srv.url + '/lectio/#'));
  await a.toca('reenviar'); await a.le('Link enviado de novo'); assert.equal(srv.emails.length, 2);
  await a.toca('modoE', 'entrar'); await a.envia({eSenha: '12345678'}); await a.le('Confirme seu e-mail'); // ainda não abriu o link
  const outro = await aparelho(null, {caminho: '/' + ultimo()}); await outro.le('Você entrou em Amici'); assert.ok(!outro.w.location.href.includes('token')); // outro navegador: o convite veio com a conta
  const conta = srv.contas.get('ugo@exemplo.com').id; await espera(() => !srv.dados.get(conta).convite, 'largar o convite da conta'); assert.equal(srv.dados.get(conta).nome, 'Ugo');
  await a.toca('modoE', 'entrar'); await a.envia({eSenha: '12345678'}); await a.le('Você já está em Amici');
  // Saiu do grupo: abrir de novo não o põe de volta
  await db.rpc(conta, 'sair_do_grupo', {p_grupo: g.g}); const depois = await aparelho(null, {memoria: outro.memoria()}); await depois.le('Leia com seus amigos'); assert.equal(depois.el('aceitar'), undefined);
  // mesmo e-mail outra vez: a tela não revela que a conta existe
  const n = srv.emails.length, b = await aparelho(null); await b.envia({eNome: 'X', eEmail: 'ugo@exemplo.com', eSenha: '87654321'}); await b.le('Se você já tinha uma conta'); assert.equal(srv.emails.length, n);
  const v = await aparelho(null, {caminho: '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid'}); await v.le('Esse link já foi usado ou venceu', '#erroE'); assert.equal(v.w.location.hash, '');
  assert.deepEqual([...a.erros, ...outro.erros, ...b.erros, ...v.erros], []);
});

test('esqueci a senha: com envio troca pelo link; sem envio a tela diz que não dá', async () => {
  modoServidor({autoconfirma: true}); srv.emails.length = 0; const a = await aparelho(null); await a.envia({eNome: 'Vera', eEmail: 'vera@exemplo.com', eSenha: 'primeira1'}); await a.le('Leia com seus amigos');
  const b = await aparelho(null); await b.toca('modoE', 'entrar'); await b.toca('modoE', 'esqueci'); await b.envia({eEmail: 'ninguem@exemplo.com'}); await b.le('Se existe uma conta com'); assert.equal(srv.emails.length, 0);
  await b.toca('modoE', 'esqueci'); await b.envia({eEmail: 'vera@exemplo.com'}); await b.le('Se existe uma conta com'); assert.equal(srv.emails[0].tipo, 'recovery');
  const c = await aparelho(null, {caminho: '/' + ultimo()}); await c.le('Escolha uma senha nova'); await c.envia({eSenha: 'curta'}); await c.le('pelo menos 8', '#erroE'); await c.envia({eSenha: 'primeira1'}); await c.le('Essa já é a sua senha', '#erroE');
  await c.envia({eSenha: 'segunda22'}); await c.le('Leia com seus amigos'); assert.equal(srv.contas.get('vera@exemplo.com').senha, 'segunda22');
  modoServidor({envia: false}); const d = await aparelho(null); await d.toca('modoE', 'entrar'); await d.toca('modoE', 'esqueci'); await d.le('Ainda não dá para trocar a senha'); assert.equal(d.d.querySelector('#formE'), null);
  assert.deepEqual([...a.erros, ...b.erros, ...c.erros, ...d.erros], []);
});

test('erros: e-mail que não sai, servidor com problema e falta de internet têm avisos diferentes', async () => {
  modoServidor({remetente: true}); srv.emails.length = 0; const a = await aparelho(null); await a.envia({eNome: 'Caio', eEmail: 'caio@exemplo.com', eSenha: '12345678'}); await a.le('não conseguiu mandar o e-mail agora', '#erroE'); assert.ok(!/internet/i.test(a.texto('#erroE'))); assert.equal(a.d.querySelector('#eNome').value, 'Caio');
  modoServidor({remetente: false}); await a.envia({eSenha: '12345678'}); await a.le('Confirme seu e-mail'); srv.remetente = true; await a.toca('reenviar'); await a.le('não conseguiu mandar o e-mail', '#erroE');
  await a.toca('modoE', 'entrar'); await a.toca('modoE', 'esqueci'); await a.envia({eEmail: 'caio@exemplo.com'}); await a.le('não conseguiu mandar o e-mail', '#erroE'); srv.remetente = false;
  const b = await aparelho(null); srv.falha = true; await b.envia({eNome: 'Bia', eEmail: 'bia@exemplo.com', eSenha: '12345678'}); await b.le('Não é a sua internet', '#erroE'); srv.falha = false; srv.caiu = true; await b.envia({eSenha: '12345678'}); await b.le('Confira a internet', '#erroE'); srv.caiu = false;
  // Com a conta aberta: a leitura espera no aparelho e sobe quando o servidor volta
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Iris'); await db.grupo(x); await db.livro(x, 'Til', 100); const c = await aparelho(x); await c.le('Til', '.cartao'); srv.falha = 'banco'; await c.toca('registrar'); await c.le('1 leitura guardada aqui'); srv.falha = false; assert.equal((await db.sql('select 1 from public.leituras where pessoa = $1', [x])).length, 0);
  const d = await aparelho(x, {memoria: c.memoria()}); await espera(async () => (await db.sql('select 1 from public.leituras where pessoa = $1', [x])).length === 1, 'subir a leitura guardada'); srv.falha = 'banco'; const e = await aparelho(x, {memoria: d.memoria()}); await e.le('Paginatim não respondeu: você vê a última cópia'); srv.falha = false;
});

test('entrada: erros claros, campos para o gerenciador de senhas e Google desligado', async () => {
  modoServidor({google: false, envia: false}); const a = await aparelho(null); await a.le('Crie uma senha'); const e = id => a.d.querySelector(id), erro = () => a.texto('#erroE');
  assert.deepEqual(['#eNome', '#eEmail', '#eSenha'].map(i => e(i).autocomplete), ['name', 'username', 'new-password']); assert.equal(e('#eEmail').type, 'email');
  for (const i of a.d.querySelectorAll('.entrada input')) assert.ok(a.d.querySelector(`label[for="${i.id}"]`), i.id);
  await a.envia({}); assert.match(erro(), /Escreva seu nome/); assert.equal(a.d.activeElement.id, 'eNome');
  await a.envia({eNome: 'Zé', eEmail: 'ze@exemplo'}); assert.match(erro(), /incompleto/); assert.equal(e('#eEmail').getAttribute('aria-invalid'), 'true'); assert.equal(e('#eNome').getAttribute('aria-invalid'), null);
  await a.envia({eEmail: 'ze@exemplo.com', eSenha: '1234567'}); assert.match(erro(), /pelo menos 8/);
  await a.toca('verSenha'); assert.equal(e('#eSenha').type, 'text'); assert.equal(e('#eSenha').value, '1234567');
  await a.envia({eSenha: '12345678'}); await a.le('ainda não consegue mandar e-mail', '#erroE'); assert.equal((await db.sql(`select 1 from auth.users where email = 'ze@exemplo.com'`)).length, 0);
  assert.equal(a.el('google'), undefined, 'o botão do Google só aparece quando funciona'); assert.ok(!/Google/.test(a.texto()));
  await a.toca('modoE', 'entrar'); assert.equal(e('#eSenha').autocomplete, 'current-password'); assert.equal(e('#eEmail').value, 'ze@exemplo.com');
  srv.caiu = true; await a.envia({eSenha: '12345678'}); await a.le('Confira a internet', '#erroE'); srv.caiu = false; modoServidor(); assert.deepEqual(a.erros, []);
});

/* ---------- Day streak, notificações e instalação ---------- */
test('Day streak: aparece no topo e no grupo, e sobe na hora com a leitura guardada sem internet', async () => {
  await db.relogio(new Date(Date.now() - 864e5).toISOString()); const x = await db.pessoa('Nilo'), y = await db.pessoa('Olívia'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const l = await db.livro(x, 'Iracema', 144); await db.le(x, l, 3);
  await db.relogio(new Date().toISOString()); const a = await aparelho(x), chama = () => a.d.querySelector('.chama'); await a.le('Iracema'); assert.equal(chama().getAttribute('aria-label'), 'Day streak: 1 dia seguido lendo. Leia hoje para continuar'); assert.ok(!chama().classList.contains('on'));
  srv.caiu = true; await a.toca('registrar'); await a.le('Guardada'); assert.equal(chama().getAttribute('aria-label'), 'Day streak: 2 dias seguidos lendo'); assert.ok(chama().classList.contains('on')); srv.caiu = false; a.w.dispatchEvent(new a.w.Event('online')); await espera(() => !a.texto('#tela').includes('guardada aqui')); assert.equal(a.texto('.chama b'), '2');
  const b = await aparelho(y, {caminho: '/#grupo'}); await espera(() => b.d.querySelector('[aria-label="Day streak 2"]')); assert.equal(b.d.querySelectorAll('.lugar .fg').length, 1); await b.toca('pessoa', x); await b.le('Day streak 2', '#folha'); assert.deepEqual([...a.erros, ...b.erros], []);
});

// Um navegador com notificações de mentira. "reg" fica fora da página, como o service worker de verdade.
const comAvisos = (n, permissao = 'default', resposta = 'granted') => { const reg = {sub: null, vezes: 0}; reg.pushManager = {getSubscription: async () => reg.sub, subscribe: async o => { assert.equal(o.userVisibleOnly, true); assert.equal(o.applicationServerKey.length, 65); reg.vezes++; return reg.sub = {endpoint: `https://fcm.googleapis.com/fcm/send/${n}-${reg.vezes}`, options: {applicationServerKey: o.applicationServerKey}, getKey: k => new Uint8Array(k === 'auth' ? 16 : 65).fill(7), unsubscribe: async () => { reg.sub = null; return true; }}; }};
  return {reg, prepara: w => { w.PushManager = class {}; w.Notification = {permission: permissao, requestPermission: async () => w.Notification.permission = permissao = resposta}; Object.defineProperty(w.navigator, 'serviceWorker', {value: Object.assign(new w.EventTarget(), {getRegistration: async () => reg, register: async () => reg, ready: Promise.resolve(reg)})}); }}; };
const donos = async n => (await db.sql('select pessoa from privado.aparelhos where endereco like $1', [`%/${n}-%`])).map(x => x.pessoa);

test('notificações: ligadas por padrão; registrar uma leitura pede a permissão uma vez, sem esperar por ela', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Pilar'), g = await db.grupo(x), marcado = (b, v) => espera(() => b.el('avisos')?.getAttribute('aria-checked') === v, `chave ${v}`), l = await db.livro(x, 'Pilares', 200);
  let pediu = 0, noToque = true, responde; const cel = comAvisos('pilar'), prepara = w => { cel.prepara(w); w.Notification.requestPermission = () => { pediu++; noToque &&= w.document.documentElement.dataset.toque === '1'; return new Promise(r => { responde = v => { w.Notification.permission = v; r(v); }; }); }; };
  // Quem tocou em "Agora não" no cartão antigo também é perguntado
  const a = await aparelho(x, {prepara, memoria: {'lectio:instalarNao': 'true', 'lectio:avisosNao': 'true'}}); await a.le('Pilares'); assert.equal(pediu, 0); assert.deepEqual(await donos('pilar'), []);
  const raiz = a.w.document.documentElement; a.w.addEventListener('click', () => { raiz.dataset.toque = '1'; }, true); a.w.addEventListener('click', () => { raiz.dataset.toque = '0'; });
  await a.toca('registrar'); await a.le('Meta de hoje cumprida'); assert.equal(pediu, 1); assert.ok(noToque, 'dentro do toque, senão o iPhone recusa'); assert.deepEqual(await lidas(l), [10], 'a leitura não espera a resposta'); assert.ok(!a.texto('#tela').includes('Saiba quando')); assert.equal(cel.reg.vezes, 0);
  responde('granted'); await espera(async () => (await donos('pilar')).length === 1, 'ligar'); assert.deepEqual(await donos('pilar'), [x]); await a.outra(); await a.toca('registrar'); await a.le('até a 20'); assert.equal(pediu, 1);
  // Desligar em Ajustes e religar; sair da conta também desliga
  const b = await aparelho(x, {prepara: w => { cel.prepara(w); w.Notification.permission = 'granted'; }, memoria: a.memoria()}); await b.ajustes(); await marcado(b, 'true'); await b.toca('avisos'); await marcado(b, 'false'); assert.deepEqual(await donos('pilar'), []); assert.equal(cel.reg.sub, null);
  await b.toca('avisos'); await marcado(b, 'true'); assert.deepEqual(await donos('pilar'), [x]); await b.toca('sair'); await b.toca('confirmado'); await b.le('Esqueci minha senha'); assert.deepEqual(await donos('pilar'), []); assert.equal(cel.reg.sub, null); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('notificações: quem nega, ou fecha o pedido, registra igual e não é perguntado de novo; sem suporte, nada muda', async () => {
  await db.relogio(new Date().toISOString());
  for (const [n, resposta] of [['nega', 'denied'], ['fecha', 'default']]){
    const x = await db.pessoa('Nega ' + n); await db.grupo(x); await db.livro(x, 'Til', 300); let pediu = 0; const cel = comAvisos(n), prepara = w => { cel.prepara(w); w.Notification.requestPermission = async () => { pediu++; return w.Notification.permission = resposta; }; };
    const a = await aparelho(x, {prepara}); await a.toca('registrar'); await a.le('Meta de hoje cumprida'); assert.equal(a.texto('#aviso'), ''); await a.outra(); await a.toca('registrar'); await a.le('até a 20'); assert.equal(pediu, 1); a.w.close();
    const b = await aparelho(x, {prepara, memoria: a.memoria()}); await b.outra(); await b.toca('registrar'); await b.le('até a 30'); assert.equal(pediu, 1); assert.equal(cel.reg.vezes, 0); assert.deepEqual(await donos(n), []); assert.deepEqual([...a.erros, ...b.erros], []);
  }
  const y = await db.pessoa('Sem'); await db.grupo(y); await db.livro(y, 'Til', 300); const c = await aparelho(y); await c.toca('registrar'); await c.le('Meta de hoje cumprida'); assert.equal(c.texto('#aviso'), ''); assert.deepEqual(c.erros, []);
});

test('notificações: com a permissão já dada, ligam sozinhas ao abrir, sem pergunta', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Ivo'); await db.grupo(x); await db.livro(x, 'Til', 300); let pediu = 0; const cel = comAvisos('ivo', 'granted'), prepara = w => { cel.prepara(w); w.Notification.requestPermission = async () => { pediu++; return 'granted'; }; };
  const a = await aparelho(x, {prepara}); await espera(async () => (await donos('ivo')).length === 1, 'ligar'); assert.deepEqual(await donos('ivo'), [x]); await a.toca('registrar'); await a.le('Meta de hoje cumprida'); assert.equal(pediu, 0); assert.equal(cel.reg.vezes, 1); assert.deepEqual(a.erros, []);
});

test('notificações: cada leitura salva pede o aviso ao grupo, sem travar nem reclamar se falhar', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Rosa'); await db.grupo(x); await db.livro(x, 'Til', 300); srv.leituras = []; const a = await aparelho(x), minhas = async () => (await db.sql('select id from public.leituras where pessoa = $1 order by ate', [x])).map(l => l.id); await a.toca('registrar'); await a.le('Meta de hoje cumprida'); await espera(() => srv.leituras.length === 1, 'pedir o aviso'); assert.deepEqual(srv.leituras, await minhas());
  try{ srv.avisarFalha = true; await a.outra(); await a.toca('registrar'); await a.le('até a 20'); assert.equal(a.texto('#aviso'), ''); assert.equal((await minhas()).length, 2); }finally{ srv.avisarFalha = false; }
  // Recusada pelo banco: não há o que avisar
  await a.outra(); await db.sql('update public.estante set pagina_atual = 200 where pessoa = $1', [x]); await a.toca('registrar'); await a.le('Você já estava na página 200', '#aviso'); assert.equal(srv.leituras.length, 1); assert.deepEqual(a.erros, []);
});

test('notificações: voltam sozinhas para a mesma pessoa, sem pedir permissão; quem desligou em Ajustes fica desligado', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Vera'); await db.grupo(x); await db.livro(x, 'Til', 300); const cel = comAvisos('vera'), ligado = b => espera(() => b.el('avisos')?.getAttribute('aria-checked') === 'true', 'religar'), a = await aparelho(x, {prepara: cel.prepara}); await a.ajustes(); await a.toca('avisos'); assert.deepEqual(await donos('vera'), [x]);
  let pediu = 0; const prepara = w => { cel.prepara(w); w.Notification.requestPermission = async () => { pediu++; return 'granted'; }; };
  // Saiu e entrou de novo com a mesma conta
  await a.toca('sair'); await a.toca('confirmado'); await a.le('Esqueci minha senha'); assert.deepEqual(await donos('vera'), []); const b = await aparelho(x, {prepara, memoria: a.memoria()}); await b.ajustes(); await ligado(b); assert.deepEqual(await donos('vera'), [x]); b.w.close();
  // O navegador perdeu a inscrição
  cel.reg.sub = null; await db.sql('delete from privado.aparelhos where pessoa = $1', [x]); const c = await aparelho(x, {prepara, memoria: b.memoria()}); await c.ajustes(); await ligado(c); assert.deepEqual(await donos('vera'), [x]);
  // Desligou de propósito, saiu e voltou
  await c.toca('avisos'); assert.deepEqual(await donos('vera'), []); await c.toca('sair'); await c.toca('confirmado'); await c.le('Esqueci minha senha'); const vezes = cel.reg.vezes, d = await aparelho(x, {prepara, memoria: c.memoria()}); await d.ajustes(); await new Promise(r => setTimeout(r, 150)); assert.equal(d.el('avisos').getAttribute('aria-checked'), 'false'); assert.equal(cel.reg.vezes, vezes); assert.equal(pediu, 0); assert.deepEqual([...a.erros, ...b.erros, ...c.erros, ...d.erros], []);
});

test('notificações: no mesmo aparelho, só a conta aberta recebe, e a escolha de cada uma fica; negadas e sem suporte dizem o que fazer', async () => {
  const x = await db.pessoa('Raul'), y = await db.pessoa('Sofia'); await db.grupo(x); await db.grupo(y); await db.livro(x, 'Raízes', 100); const cel = comAvisos('raul'), chave = (b, v) => espera(() => b.el('avisos')?.getAttribute('aria-checked') === v, `chave ${v}`), semSessao = b => { const m = b.memoria(); delete m['lectio:sessao']; return m; };
  const endereco = async p => (await db.sql('select endereco from privado.aparelhos where pessoa = $1', [p])).map(l => l.endereco), a = await aparelho(x, {prepara: cel.prepara}); await a.ajustes(); await a.toca('avisos'); await chave(a, 'true'); const antigo = cel.reg.sub.endpoint; assert.deepEqual(await endereco(x), [antigo]);
  // Outra conta: a inscrição antiga morre e nasce outra, dela
  const b = await aparelho(y, {prepara: cel.prepara, memoria: semSessao(a)}); await b.ajustes(); await chave(b, 'true'); assert.notEqual(cel.reg.sub.endpoint, antigo); assert.deepEqual(await endereco(y), [cel.reg.sub.endpoint]); await b.toca('avisos'); await chave(b, 'false'); assert.deepEqual(await endereco(y), []);
  // Sofia desligou; Raul, não
  const a2 = await aparelho(x, {prepara: cel.prepara, memoria: semSessao(b)}); await a2.ajustes(); await chave(a2, 'true'); const b2 = await aparelho(y, {prepara: cel.prepara, memoria: semSessao(a2)}); await b2.ajustes(); await espera(() => cel.reg.sub === null, 'desfazer a do outro'); assert.equal(b2.el('avisos').getAttribute('aria-checked'), 'false'); assert.deepEqual(await endereco(y), []);
  const neg = comAvisos('neg', 'default', 'denied'), c = await aparelho(x, {prepara: neg.prepara}); await c.ajustes(); await c.toca('avisos'); await c.le('ficaram bloqueadas'); await c.le('Estão bloqueadas para o Paginatim'); assert.ok(c.el('avisos').disabled); assert.equal(neg.reg.vezes, 0);
  const d = await aparelho(x); await d.ajustes(); await d.le('Este navegador não recebe notificações'); assert.deepEqual([...a.erros, ...b.erros, ...c.erros, ...d.erros], []);
});

const agente = ua => w => Object.defineProperty(w.navigator, 'userAgent', {value: ua});
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1', AND = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
test('instalar: pedido do navegador quando existe; senão, os passos de cada lugar; some depois de instalado', async () => {
  const id = await db.pessoa('Tina'), {codigo} = await db.grupo(await db.pessoa('Tom')); await db.livro(id, 'Til', 100); const a = await aparelho(id, {prepara: agente(AND)}); await a.le('Til', '.cartao'); assert.equal(a.el('instalar'), undefined, 'o convite para instalar só vem depois da primeira leitura'); await a.toca('registrar'); await a.le('Paginatim na tela do celular'); await a.toca('instalar'); await a.le('Adicionar à tela inicial', '#folha'); await a.toca('fechar');
  let pedidos = 0; const e = Object.assign(new a.w.Event('beforeinstallprompt', {cancelable: true}), {prompt(){ pedidos++; }, userChoice: Promise.resolve({outcome: 'accepted'})}); a.w.dispatchEvent(e); assert.ok(e.defaultPrevented);
  await a.toca('instalar'); await a.le('Instalando'); assert.equal(pedidos, 1); assert.equal(a.el('instalar'), undefined); await a.ajustes(); assert.equal(a.el('instalar'), undefined);
  const i = await aparelho(null, {prepara: agente(IOS), caminho: '/#convite=0123456789abcdef0123'}); await i.toca('instalar'); await i.le('Adicionar à Tela de Início', '#folha'); await i.le('só chegam no Paginatim aberto por esse ícone', '#folha');
  const p = await aparelho(id, {prepara: agente(IOS)}); await p.ajustes(); await p.le('elas só chegam com o Paginatim na tela do celular'); assert.ok(p.el('avisos').disabled);
  const z = await aparelho(null, {prepara: agente(IOS.replace(/Version.*/, 'Mobile/15E148 Instagram 400.0')), caminho: '/#convite=' + codigo}); await z.toca('instalar'); await z.le('dentro de outro app', '#folha'); await z.le('/lectio/#convite=' + codigo, '#folha');
  const pronto = await aparelho(id, {prepara: w => { w.matchMedia = q => ({matches: /standalone/.test(q), addEventListener(){}}); }}); await espera(() => pronto.d.querySelector('.chama')); assert.equal(pronto.el('instalar'), undefined); assert.deepEqual([...a.erros, ...i.erros, ...p.erros, ...z.erros, ...pronto.erros], []);
});

test('com as notificações ainda desligadas no projeto, nada delas aparece', async () => {
  srv.notificacoes = false; const cel = comAvisos('cedo'), id = await db.pessoa('Ugo'); await db.grupo(id); await db.livro(id, 'Ubirajara', 100); const a = await aparelho(id, {prepara: cel.prepara, memoria: {'lectio:instalarNao': 'true'}}); await a.toca('registrar'); assert.equal(a.el('avisos'), undefined);
  await a.ajustes(); assert.equal(a.el('avisos'), undefined); assert.ok(a.el('instalar')); srv.notificacoes = true; assert.deepEqual(a.erros, []);
});

test('avatar: tocar no nome abre a escolha; o bicho aparece no lugar da inicial para o grupo; dá para voltar', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Wanda'), y = await db.pessoa('Zeca'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.livro(x, 'Quincas Borba', 200);
  const a = await aparelho(x, {caminho: '/#perfil'}); await a.le('Escolher avatar'); assert.match(a.texto('#tela h1'), /Wanda/); assert.equal(a.d.querySelector('.topo .avatar').textContent, 'W');
  await a.toca('avatar'); await a.le('Seu avatar', '#folha'); const cabe = () => a.d.querySelectorAll('.bichos button').length; assert.equal(cabe(), 16); assert.ok(a.el('bicho', 'anao')); assert.equal(a.el('bicho', 'capivara'), undefined); assert.equal(a.el('bicho', '').getAttribute('aria-pressed'), 'true');
  await a.toca('grupoAvatar', '1'); assert.equal(cabe(), 16); assert.equal(a.el('bicho', 'anao'), undefined); await a.toca('bicho', 'capivara'); assert.equal(a.el('bicho', 'capivara').getAttribute('aria-pressed'), 'true'); await a.toca('salvarAvatar'); await a.le('Avatar salvo: capivara'); await a.le('Trocar avatar', '#tela'); assert.ok(a.d.querySelector('.topo .avatar svg'));
  const b = await aparelho(y, {caminho: '/#grupo'}); await b.le('Quincas Borba'); const linha = b.el('pessoa', x); assert.ok(linha.querySelector('.avatar svg')); await b.toca('pessoa', x); assert.ok(b.d.querySelector('#folha .avatar.g svg')); assert.equal(b.el('avatar'), undefined); await b.toca('fechar');
  await b.toca('pessoa', y); await b.toca('avatar'); await b.le('Seu avatar', '#folha'); await b.toca('fechar'); // o próprio nome, na colocação
  await a.toca('avatar'); assert.equal(a.el('grupoAvatar', '1').getAttribute('aria-pressed'), 'true'); // abre no grupo do avatar atual
  await a.toca('grupoAvatar', '0'); await a.toca('bicho', 'bruxa'); await a.toca('salvarAvatar'); await a.le('Avatar salvo: bruxa');
  await a.toca('avatar'); assert.ok(a.el('bicho', 'bruxa')); await a.toca('bicho', ''); await a.toca('salvarAvatar'); await a.le('Voltou para a inicial'); assert.equal(a.d.querySelector('.topo .avatar').textContent, 'W'); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('avatar: enquanto o banco não tem a novidade, fica tudo como antes', async () => {
  const id = await db.pessoa('Abel'); await db.grupo(id); const antes = await db.rpc(id, 'carregar', {}); delete antes.avatares;
  const a = await aparelho(id, {caminho: '/#perfil', prepara: w => { const f = w.fetch; w.fetch = async (u, o) => String(u?.url || u).includes('/rpc/carregar') ? new Response(JSON.stringify(antes), {headers: {'content-type': 'application/json'}}) : f(u, o); }}); await a.le('Abel'); assert.equal(a.d.querySelector('.topo .avatar').textContent, 'A'); assert.deepEqual(a.erros, []);
});

/* ---------- post para as redes ---------- */
// O jsdom não desenha: aqui a tela de pintura é de mentira e anota os textos. A aparência é vista à parte.
const comPost = (envia = true) => { const p = {textos: [], enviados: [], baixados: []}; p.prepara = w => {
  const ctx = new Proxy({font: '', fillStyle: ''}, {get: (o, k) => k === 'measureText' ? s => ({width: [...s].length * (Number(/([\d.]+)px/.exec(o.font)?.[1]) || 10) * .5}) : k === 'fillText' ? s => p.textos.push(s) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({addColorStop(){}}) : k === 'drawImage' ? () => { p.desenhos = (p.desenhos || 0) + 1; } : k in o ? o[k] : () => {}, set: (o, k, v) => (o[k] = v, true)});
  const C = w.HTMLCanvasElement.prototype; C.getContext = () => ctx; C.toDataURL = () => 'data:image/png;base64,AA=='; C.toBlob = function(f){ p.medida = [this.width, this.height]; f(new w.Blob([p.textos.join('|')], {type: 'image/png'})); };
  Object.defineProperty(w.HTMLImageElement.prototype, 'src', {set(v){ if (v.startsWith('data:image/svg')) setTimeout(() => this.onload?.()); else this.setAttribute('src', v); }, get(){ return this.getAttribute('src'); }});
  if (envia){ w.navigator.canShare = d => d.files?.length > 0; w.navigator.share = async d => { p.enviados.push(d); if (p.falha) throw Object.assign(new Error('x'), {name: p.falha}); }; }
  w.URL.createObjectURL = f => { p.baixados.push(f.name); return 'blob:x'; }; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = function(){ if (!this.download) assert.fail('link inesperado'); };
}; return p; };

test('post: sai da frase da leitura, sem mandar nada ao servidor nem ao mural', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Bento'), g = await db.grupo(x), l = await db.livro(x, 'Memórias Póstumas de Brás Cubas', 200); assert.ok(g && l);
  const p = comPost(), a = await aparelho(x, {prepara: p.prepara}); await a.le('Memórias'); await a.toca('registrar'); await a.toca('frase'); await a.toca('frasePost'); await a.le('Criar post', '#fTitulo'); assert.equal(a.d.querySelector('.fundos'), null); await a.le('Estante, cor do modelo, story', '#folha'); await a.toca('postVisual'); await a.le('Visual do post', '#fTitulo'); assert.equal(a.d.querySelectorAll('.fundos button').length, 14); assert.equal(a.d.querySelectorAll('.tintas button').length, 11);
  await espera(() => [...a.d.querySelectorAll('[data-mini]')].every(i => i.src.startsWith('data:image/png')), 'amostras'); await a.toca('voltar'); await a.le('Criar post', '#fTitulo'); await a.imagem(); p.textos.length = 0; a.escreve('#postFrase', '"Ao verme que primeiro roeu"'); assert.ok(a.el('postEnviar').disabled); await espera(() => !a.el('postEnviar').disabled, 'imagem pronta'); assert.equal(p.textos.filter(t => t !== 'Paginatim').slice(0, 9).join(' ').includes('“Ao verme que primeiro roeu”'), true); assert.ok(p.textos.includes('Paginatim')); assert.ok(!p.textos.some(t => /hoje|streak/i.test(t)));
  assert.deepEqual(p.medida, [1080, 1920]); await a.toca('postVisual'); await a.toca('postTamanho', 'quadrado'); await espera(() => p.medida[1] === 1080, 'quadrado'); await a.toca('postModelo', 'ficha'); await a.le('Ficha da biblioteca', '#folha'); await a.le('a do modelo', '#folha'); await a.toca('postCor', 'mar'); await a.le('Cor: Mar', '#folha'); p.textos.length = 0; await a.toca('postVer', 'verPaginas'); await a.toca('postVer', 'verStreak'); await espera(() => p.textos.includes('10 páginas hoje · Day streak 1'), 'extras'); assert.ok(p.textos.some(t => /^\d{1,2} [A-Z]{3} \d{4}$/.test(t)), 'carimbo com o dia'); await a.toca('voltar'); await a.le('Ficha da biblioteca, mar, quadrado', '#folha'); await a.imagem();
  await a.toca('postEnviar'); assert.equal(p.enviados.length, 1); assert.deepEqual(Object.keys(p.enviados[0]), ['files']); assert.equal(p.enviados[0].files[0].name, 'paginatim-memorias-postumas-de-bras-cubas.png'); assert.equal(p.enviados[0].files[0].type, 'image/png');
  p.falha = 'AbortError'; await a.toca('postEnviar'); assert.ok(!a.texto('#aviso').includes('Não deu')); await a.toca('postBaixar'); assert.equal(p.baixados.length, 1);
  await a.toca('voltar'); await a.le('Frase do livro', '#fTitulo'); assert.match(a.d.querySelector('#aFrase').value, /Ao verme/); assert.equal((await db.sql('select 1 from public.trechos where pessoa = $1', [x])).length, 0); // a frase não foi ao mural
  await a.toca('frasePost'); assert.match(a.d.querySelector('#postFrase').value, /Ao verme/); await a.toca('postVisual'); assert.equal(a.el('postModelo', 'ficha').getAttribute('aria-pressed'), 'true'); assert.equal(a.el('postCor', 'mar').getAttribute('aria-pressed'), 'true'); await a.toca('postCor', ''); assert.equal(a.el('postCor', '').getAttribute('aria-pressed'), 'true'); assert.equal(a.el('postTamanho', 'quadrado').getAttribute('aria-pressed'), 'true'); await a.le('Mostrar 10 páginas de hoje', '#folha'); assert.deepEqual(a.erros, []);
});

test('post: do meu trecho no mural, frase longa cortada com aviso, e sem envio de arquivo só dá para baixar', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Cora'), y = await db.pessoa('Davi'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const l = await db.livro(x, 'Vidas', 100), m = await db.livro(y, 'Outro', 100);
  const {randomUUID} = await import('node:crypto'); for (const [q, b, t] of [[x, l, 'palavra '.repeat(70).trim()], [y, m, 'trecho do Davi']]) await db.rpc(q, 'publicar_trecho', {p_id: randomUUID(), p_grupo: g.g, p_livro: b, p_trecho: t, p_pagina: 1});
  const p = comPost(false), a = await aparelho(x, {caminho: '/#mural', prepara: p.prepara}); await a.le('trecho do Davi'); const abre = async (de) => { for (const c of [...a.d.querySelectorAll('.post')]) if (c.textContent.includes(de)) return a.toca('comentar', c.querySelector('[data-a=comentar]').dataset.v); assert.fail(de); }; await abre('trecho do Davi'); assert.equal(a.el('postDoMural'), undefined); await a.toca('fechar'); await abre('palavra'); await a.toca('postDoMural'); await a.le('No post entram as primeiras 320', '#folha'); assert.equal(a.el('postEnviar'), undefined);
  await espera(() => !a.el('postBaixar').disabled); assert.ok(p.textos.some(t => t.endsWith('…”'))); await a.toca('postBaixar'); assert.deepEqual(p.baixados, ['paginatim-vidas.png']); p.textos.length = 0; a.escreve('#postFrase', ''); await espera(() => p.textos.includes('Estou lendo')); assert.deepEqual(a.erros, []);
});

test('post: preferência antiga ou estranha não quebra, e o modelo Avatar usa o bicho da pessoa', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Elza'); await db.grupo(x); await db.livro(x, 'Livro', 100); await db.rpc(x, 'salvar_avatar', {p_avatar: 'sapo'});
  const p = comPost(), a = await aparelho(x, {prepara: p.prepara, memoria: {'lectio:post': JSON.stringify({fundo: 'grifo', modelo: 'constructor', cor: 'toString', tamanho: 'story'})}}); await a.toca('registrar'); await a.toca('frase'); await a.toca('frasePost'); await a.toca('postVisual'); await a.le('Modelo: Estante', '#folha'); await espera(() => [...a.d.querySelectorAll('[data-mini]')].every(i => i.src.startsWith('data:image/png')), 'amostras');
  p.desenhos = 0; await a.toca('postModelo', 'avatar'); await espera(() => p.desenhos >= 1, 'o bicho'); for (const c of ['noite', 'papel', 'sol']) await a.toca('postCor', c); await a.toca('voltar'); await a.imagem(); assert.deepEqual(a.erros, []);
});

test('post do troféu: quem venceu compartilha na hora e depois; só com o que é da pessoa', async () => {
  await db.relogio(sp('2027-01-04', '09:00')); const x = await db.pessoa('Ravena'), y = await db.pessoa('Olavo'), g = await db.grupo(x, {nome: 'Casa Verde', semanas: 1}); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const l = await db.livro(x, 'Um', 300), m = await db.livro(y, 'Dois', 300); await db.livro(x, 'Três', 100);
  await db.le(x, l, 10); await db.relogio(sp('2027-01-05', '09:00')); await db.le(x, l, 20); await db.le(y, m, 12); await db.relogio(sp('2027-01-12', '09:00'));
  const p = comPost(), a = await aparelho(x, {prepara: p.prepara}); await a.le('Ravena venceu', '#folha'); await a.toca('postTrofeu'); await a.le('Post do troféu', '#fTitulo'); assert.equal(a.d.querySelector('#postFrase'), null);
  await espera(() => !a.el('postEnviar').disabled, 'imagem pronta'); const junto = () => p.textos.join(' '); assert.ok(p.desenhos >= 1, 'medalha desenhada'); for (const t of ['1º lugar', 'Casa Verde', '2 pontos em 1 semana', 'Paginatim']) assert.ok(junto().includes(t), t); assert.ok(!/Olavo|Ravena/.test(junto()));
  await a.toca('postVisual'); assert.equal(a.d.querySelectorAll('.fundos button').length, 6); assert.equal(a.d.querySelectorAll('.tintas button').length, 11); await espera(() => [...a.d.querySelectorAll('[data-mini]')].every(i => i.src.startsWith('data:image/png')), 'amostras'); await a.toca('postVer', 'verGrupo'); await a.toca('postVer', 'verPontos'); await a.toca('voltar'); await a.imagem(); await a.toca('postVisual'); await new Promise(r => setTimeout(r, 60)); p.textos.length = 0; await a.toca('postTamanho', 'vertical'); await espera(() => p.textos.includes('1º lugar'), 'desenho vertical'); assert.ok(!/Casa Verde|pontos/.test(junto()));
  for (const k of ['podio', 'confete', 'diploma', 'manchete', 'louros']) await a.toca('postModelo', k); await a.toca('postCor', 'mar'); await a.toca('postTamanho', 'quadrado'); await a.le('Modelo: Folhas', '#folha'); await espera(() => p.medida[1] === 1080); await a.toca('voltar'); await a.imagem(); await a.toca('postEnviar'); assert.match(p.enviados[0].files[0].name, /^paginatim-trofeu-.+\.png$/);
  await a.toca('voltar'); await a.toca('irFechar', 'perfil'); await a.toca('postTrofeu'); await a.le('Folhas, mar, quadrado', '#folha'); await a.toca('fechar');
  await a.toca('ir', 'hoje'); await a.toca('registrar'); await a.toca('frase'); await a.toca('frasePost'); await a.le('Estante, cor do modelo', '#folha'); await a.toca('fechar'); // a escolha do troféu não muda a do post da leitura
  const b = await aparelho(y, {prepara: comPost().prepara}); await b.le('Ravena venceu', '#folha'); assert.equal(b.el('postTrofeu'), undefined); await b.toca('fechar'); await b.toca('ir', 'grupo'); await b.toca('pessoa', x); await b.le('Troféus', '#folha'); assert.equal(b.el('postTrofeu'), undefined, 'troféu dos outros não se compartilha'); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('pódio: o resultado mostra os três lugares e quem ficou em 2º compartilha a prata', async () => {
  await db.relogio(sp('2027-01-04', '09:00')); const n = ['Ravi', 'Sara', 'Téo', 'Ugo'], q = {}, l = {}; for (const x of n) q[x] = await db.pessoa(x); const g = await db.grupo(q.Ravi, {semanas: 1}); for (const x of n.slice(1)) await db.rpc(q[x], 'entrar_no_grupo', {p_codigo: g.codigo}); for (const x of n) l[x] = await db.livro(q[x], 'Livro ' + x, 300);
  for (const [d, quem] of [['04', ['Ravi', 'Sara', 'Téo']], ['05', ['Ravi', 'Sara']], ['06', ['Ravi']]]){ await db.relogio(sp('2027-01-' + d, '09:00')); for (const x of quem) await db.le(q[x], l[x], 10); }
  const antes = await aparelho(q.Sara); await antes.toca('ir', 'grupo'); await antes.toca('trofeuVer'); await antes.le('Ouro para o 1º lugar, prata para o 2º e bronze para o 3º.', '#folha');
  await db.relogio(sp('2027-01-12', '09:00')); const p = comPost(), a = await aparelho(q.Sara, {prepara: p.prepara}); await a.le('Ravi venceu', '#folha'); assert.match(a.texto('.podio'), /Sara2º lugar.*Téo3º lugar/); assert.deepEqual([...a.d.querySelectorAll('#folha .medalha')].map(m => m.getAttribute('aria-label').split(',')[0]), ['Medalha ouro', 'Medalha prata', 'Medalha bronze']);
  await a.toca('postTrofeu'); await espera(() => !a.el('postEnviar').disabled && p.textos.includes('2º lugar'), 'post da prata'); await a.toca('postVisual'); for (const [m, t] of [['podio', 'Prata no desafio'], ['manchete', 'Prata!']]){ p.textos.length = 0; await a.toca('postModelo', m); await espera(() => p.textos.includes(t), t); assert.ok(!p.textos.some(x => /Venci|1º/.test(x))); }
  await a.toca('voltar'); await a.toca('voltar'); await a.toca('irFechar', 'perfil'); await a.le('2º lugar', '#tela'); const u = await aparelho(q.Ugo); await u.le('Ravi venceu', '#folha'); assert.equal(u.el('postTrofeu'), undefined); assert.deepEqual([...antes.erros, ...a.erros, ...u.erros], []);
});

test('aparência: a cor escolhida vale no app todo, fica no aparelho e não vai ao servidor', async () => {
  await db.relogio(sp(HOJE)); const n = await db.pessoa('Nara'); await db.grupo(n); const a = await aparelho(n); await a.le('Que livro você está lendo?'); const raiz = a.d.documentElement, barra = x => [...x.d.querySelectorAll('meta[name=theme-color]')].map(m => m.content);
  assert.equal(raiz.dataset.cor, 'vinho'); assert.deepEqual(barra(a), ['#6b1238', '#410a24']);
  await a.ajustes(); const marcada = () => [...a.d.querySelectorAll('[data-a=corApp][aria-pressed=true]')].map(e => e.dataset.v); assert.deepEqual(marcada(), ['vinho']);
  await a.toca('corApp', 'floresta'); assert.equal(raiz.dataset.cor, 'floresta'); assert.deepEqual(marcada(), ['floresta']); assert.deepEqual(barra(a), ['#014826', '#012c15']); assert.ok(a.el('avatar')); 
  await a.toca('modo', 'escuro'); assert.deepEqual(barra(a), ['#012c15', '#012c15']); assert.equal(raiz.style.colorScheme, 'dark');
  // Na próxima abertura a cor já vale antes do resto da página, e também na tela de entrada
  const b = await aparelho(null, {memoria: {'lectio:cor': '"floresta"', 'lectio:modo': '"claro"'}}); await b.le('Crie uma senha'); assert.equal(b.d.documentElement.dataset.cor, 'floresta'); assert.deepEqual(barra(b), ['#014826', '#014826']);
  const c = await aparelho(n, {memoria: {'lectio:cor': '"xadrez"'}}); await c.le('Que livro você está lendo?'); assert.equal(c.d.documentElement.dataset.cor, 'vinho'); assert.deepEqual([...a.erros, ...b.erros, ...c.erros], []);
});


/* ---------- tema do grupo ---------- */
test('tema: criar grupo com tema, a pergunta aparece uma vez por livro, e o que não vale diz por quê', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Yara'), y = await db.pessoa('Zeno'), livre = await db.grupo(y, {nome: 'Livre'}); await db.rpc(x, 'entrar_no_grupo', {p_codigo: livre.codigo});
  const a = await aparelho(x); await a.toca('escolher'); a.escreve('#buscaLer', 'torto'); await a.toca('doCatalogo', '0'); await a.le('Torto arado', '.cartao'); assert.equal(a.d.querySelector('#folha').open, false, 'sem grupo com tema, ninguém vê a pergunta'); await a.toca('ir', 'estante'); await a.toca('livro'); assert.equal(a.el('vale'), undefined); await a.toca('fechar');
  await a.ajustes(); await a.toca('novoGrupo'); a.escreve('#gNome', 'Noites de medo'); await a.toca('temaGrupo', 'novo'); await a.toca('temaOutro'); await a.toca('salvarTema'); await a.le('Escreva o tema', '#erroF'); a.escreve('#tOutro', 'Mitologia'); await a.toca('salvarTema'); await a.le('Mitologia', '#folha'); await a.toca('temaGrupo', 'novo'); assert.equal(a.d.querySelector('#tOutro').value, 'Mitologia'); await a.toca('temaSet', 'Terror'); await a.toca('salvarTema'); assert.equal(a.d.querySelector('#gNome').value, 'Noites de medo'); await a.toca('salvarGrupo'); await a.le('Convidar amigos', '#folha'); const link = a.texto('#folha .link'); await a.toca('fechar'); await a.le('Noites de medo, tema: Terror');
  // Livro já aberto: um cartão no Hoje, sem travar o registro
  await a.toca('ir', 'hoje'); await a.le('Torto arado vale em Noites de medo (Terror)?'); await a.toca('vale'); assert.equal(a.d.querySelectorAll('[data-a=valeTroca]').length, 1); assert.equal(a.el('valeTroca').getAttribute('aria-checked'), 'true'); await a.toca('valeTroca'); await a.toca('salvarVale'); await a.le('Resposta salva'); assert.equal(a.el('vale'), undefined, 'respondida, a pergunta some'); await a.toca('partidaNao');
  await a.le('Não vale em Noites de medo: conta no livro e no Day streak.'); await a.toca('registrar'); await a.le('10 páginas registradas'); await a.le('Este livro não vale em Noites de medo'); assert.equal(a.texto('.chama b'), '1'); await a.toca('ir', 'grupo'); assert.ok(!a.texto('#tela ol').includes('leu 10')); await a.toca('trocaGrupo', livre.g); await a.le('leu 10 hoje');
  // Livro novo: a pergunta vem ao escolher, já marcada; depois não volta
  await a.toca('ir', 'hoje'); await a.outra(); await a.toca('escolher'); a.escreve('#buscaLer', 'vidas'); await a.le('Graciliano', '#folha'); await a.toca('doCatalogo', '0'); await a.le('Onde este livro vale?', '#folha'); await a.toca('salvarVale'); await a.le('Você já estava lendo este livro?', '.cartao'); await a.toca('partidaNao'); await a.toca('ir', 'estante'); await a.toca('ir', 'hoje'); assert.equal(a.el('vale'), undefined);
  await a.toca('ir', 'estante'); await a.toca('livro'); await a.le('Nos grupos com tema', '#folha'); await a.toca('fechar');
  // O admin troca o tema: pergunta de novo. Quem recebe o convite vê o tema.
  await a.toca('ir', 'grupo'); const [{id: tg}] = await db.sql(`select id from public.grupos where nome = 'Noites de medo'`); await a.toca('trocaGrupo', tg); await a.toca('cuidar'); await a.toca('temaGrupo'); assert.equal(a.el('temaSet', 'Terror').getAttribute('aria-pressed'), 'true'); await a.toca('temaSet', 'Fantasia'); await a.toca('salvarTema'); await a.le('Tema do grupo: Fantasia'); await a.toca('fechar'); await a.toca('ir', 'hoje'); await a.le('vale em Noites de medo (Fantasia)?');
  const b = await aparelho(null, {caminho: '/' + link.slice(link.indexOf('#'))}); await b.le('Noites de medo, com 1 leitor. Tema: Fantasia.');
  const z = await aparelho(y, {caminho: '/#grupo'}); await z.toca('cuidar'); await z.le('Tema do grupo', '#folha'); await z.toca('temaGrupo'); await z.toca('temaSet', ''); await z.toca('salvarTema'); await z.le('Grupo sem tema'); assert.deepEqual([...a.erros, ...b.erros, ...z.erros], []);
});
test('tema: leitura sem internet de um livro que não vale já aparece certa; membro comum não muda o tema', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Ruth'), y = await db.pessoa('Saul'), g = await db.grupo(x, {nome: 'Versos'}); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.rpc(x, 'salvar_tema', {p_grupo: g.g, p_tema: 'Poesia'}); const l = await db.livro(y, 'Senhora', 200); await db.rpc(y, 'marcar_livro', {p_livro: l, p_grupos: []});
  const a = await aparelho(y); await a.le('Não vale em Versos'); srv.caiu = true; await a.toca('registrar'); await a.le('10 páginas registradas'); await a.le('Guardada no aparelho'); assert.ok(!a.texto('#tela').includes('Meta de hoje cumprida')); srv.caiu = false; a.w.dispatchEvent(new a.w.Event('online')); await espera(() => !a.texto('#tela').includes('guardada aqui')); await a.le('Este livro não vale em Versos'); assert.ok(!a.texto('#tela ol').includes('leu 10'));
  await a.toca('ir', 'grupo'); await a.toca('cuidar'); assert.equal(a.el('temaGrupo'), undefined); assert.deepEqual(a.erros, []);
});

test('o nome: nada do que se lê diz o antigo, e o que é técnico não mudou', async () => {
  const {readFile} = await import('node:fs/promises'), web = f => readFile(new URL('../web/' + f, import.meta.url), 'utf8');
  for (const f of ['index.html', 'app.js', 'dados.js', 'post.js', 'desenhos.js', 'avatares.js', 'estilo.css', 'sw.js', 'manifest.webmanifest', 'icones/lectio.svg']) assert.ok(!(await web(f)).includes('Lectio'), f);
  const m = JSON.parse(await web('manifest.webmanifest')); assert.equal(m.name, 'Paginatim'); assert.equal(m.short_name, 'Paginatim'); assert.equal(m.start_url, './'); assert.equal(m.scope, './'); assert.equal(m.id, undefined); assert.match(await web('sw.js'), /'lectio-[0-9a-f]{12}'/);
  const a = await aparelho(null, {memoria: {'lectio:cor': '"oliva"'}}); await a.le('Desafio de leitura entre amigos, página por página.'); assert.equal(a.d.title, 'Paginatim'); assert.equal(a.texto('.entrada h1'), 'Paginatim'); assert.equal(a.d.documentElement.dataset.cor, 'oliva');
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Nina'), b = await aparelho(x); await b.le('Que livro'); for (const t of ['hoje', 'grupo', 'estante', 'perfil']){ await b.toca('ir', t); assert.ok(!/lectio(?!\/)/i.test(b.texto()), t); } assert.equal(b.texto('.topo .marca'), 'Paginatim');
});

/* ---------- denunciar, bloquear e excluir a conta ---------- */
const mural = async (...ps) => { await db.relogio(sp(HOJE, '09:00')); const {randomUUID} = await import('node:crypto'), ids = [], livros = []; for (const n of ps) ids.push(await db.pessoa(n)); const g = await db.grupo(ids[0]); for (const id of ids.slice(1)) await db.rpc(id, 'entrar_no_grupo', {p_codigo: g.codigo}); for (const id of ids) livros.push(await db.livro(id)); const frase = async (i, t) => { const id = randomUUID(); await db.rpc(ids[i], 'publicar_trecho', {p_id: id, p_grupo: g.g, p_livro: livros[i], p_trecho: t}); return id; }; return {g, ids, livros, frase}; };

test('denunciar uma frase: some para quem denunciou, o admin decide pela tela, e nada disso está no Hoje', async () => {
  const {ids: [adm, autor, lia], frase} = await mural('Alba', 'Bruno', 'Clara'), t = await frase(1, 'Frase ruim'); await frase(2, 'Frase da Clara'); srv.avisos.length = 0;
  const a = await aparelho(lia); await a.le('Dom Casmurro'); assert.ok(!/[Dd]enunci|[Bb]loque/.test(a.texto('#tela'))); await a.toca('ir', 'grupo'); assert.equal(a.d.querySelectorAll('[data-a=opcoes]').length, 1, 'só no que é dos outros'); await a.toca('opcoes', 'trecho:' + t); assert.equal(a.el('apagarPost'), undefined);
  await a.toca('denunciar'); assert.ok(a.el('mandaDenuncia').disabled); await a.toca('motivo', 'ofensa'); a.escreve('#dDet', 'Me ofendeu'); await a.toca('mandaDenuncia'); await a.le('não aparece mais para você', '#folha'); await a.toca('fechar'); assert.ok(!a.texto('#tela').includes('Frase ruim'));
  const b = await aparelho(adm, {caminho: '/#denuncias'}); await b.le('Frase de Bruno', '#folha'); await b.le('Me ofendeu', '#folha'); assert.ok(!b.texto('#folha').includes('Clara')); await b.toca('fechar'); assert.ok(b.el('cuidar').getAttribute('aria-label').includes('1 denúncia para ver')); await b.toca('cuidar'); await b.toca('denuncias'); await b.toca('decide'); // o último botão: tirar do grupo
  await b.le('Tirar Bruno do grupo', '#folha'); await b.toca('voltar'); await b.toca('decide', b.d.querySelector('[data-v$=":apagar"]').dataset.v); await b.le('Apagado para todos'); assert.ok(!b.texto('#tela').includes('Frase ruim')); assert.equal(b.d.querySelector('.ponto'), null);
  const c = await aparelho(autor, {caminho: '/#grupo'}); await c.le('Mural'); assert.ok(!c.texto('#tela').includes('Frase ruim')); await c.toca('cuidar'); assert.ok(c.el('denunciar')); assert.equal(c.el('denuncias'), undefined); assert.deepEqual([...a.erros, ...b.erros, ...c.erros], []);
});
test('bloquear: some o que é um do outro, os pontos ficam, dá para desfazer; comentário tem as mesmas opções', async () => {
  const {ids: [x, y], livros, frase} = await mural('Dário', 'Elis'), t = await frase(1, 'Frase da Elis'); await db.rpc(x, 'comentar', {p_trecho: t, p_texto: 'Comentário do Dário'}); await db.le(y, livros[1], 12);
  const a = await aparelho(y, {caminho: '/#grupo'}); await a.toca('comentar', t); await a.toca('opcoes'); await a.le('Comentário de Dário', '#folha'); await a.toca('fechar');
  const b = await aparelho(x, {caminho: '/#grupo'}); await b.toca('pessoa', y); await b.toca('bloquear', y); await b.le('Elis não recebe aviso', '#folha'); await b.toca('confirmado'); await b.le('Elis: bloqueio feito'); assert.ok(!b.texto('#tela').includes('Frase da Elis')); await b.le('leu 12 hoje'); await b.ajustes(); await b.toca('bloqueados'); await b.toca('desbloquear', y); await b.le('Você não bloqueou ninguém', '#folha'); await b.toca('voltar'); assert.equal(b.el('bloqueados'), undefined); await b.toca('fechar'); await b.toca('ir', 'grupo'); await b.le('Frase da Elis'); assert.deepEqual([...a.erros, ...b.erros], []);
});
test('excluir a conta: diz o que vai, só com a palavra escrita, e a pessoa volta à entrada com o aparelho limpo', async () => {
  const {g, ids: [x, y], livros} = await mural('Fábio', 'Gina'); await db.le(x, livros[0], 12); await db.le(y, livros[1], 12); const cel = comAvisos('fabio'), a = await aparelho(x, {caminho: '/#excluir', prepara: cel.prepara});
  await a.le('1 leitura', '#folha'); await a.le('O grupo Amici continua e passa para Gina.', '#folha'); assert.ok(a.el('excluirConta').disabled); a.escreve('#xConf', 'exclui'); assert.ok(a.el('excluirConta').disabled); a.escreve('#xConf', ' excluir '); assert.ok(!a.el('excluirConta').disabled);
  srv.exclusaoFalha = true; await a.toca('excluirConta'); await a.le('Sua conta continua aqui', '#erroF'); assert.equal((await db.sql('select 1 from auth.users where id = $1', [x])).length, 1); srv.exclusaoFalha = false; a.escreve('#xConf', 'EXCLUIR'); await a.toca('excluirConta'); await a.le('Sua conta foi excluída.');
  assert.equal((await db.sql('select 1 from auth.users where id = $1', [x])).length, 0); const m = a.memoria(); for (const k of ['sessao', 'painel', 'fila', 'conta']) assert.ok(!m['lectio:' + k] || ['null', '[]'].includes(m['lectio:' + k]), k + ' ' + m['lectio:' + k]);
  const b = await aparelho(y, {caminho: '/#grupo'}); await b.le('Gina'); assert.ok(!b.texto('#tela').includes('Fábio')); await b.le('1ponto'); await b.toca('cuidar'); assert.ok(b.el('convidar'), 'Gina agora cuida do grupo');
  const c = await aparelho(null, {caminho: '/#excluir'}); await c.le('Entre na conta que você quer excluir.'); assert.equal(c.d.querySelector('#eNome'), null); assert.ok(g); assert.deepEqual([...a.erros, ...b.erros, ...c.erros], []);
});

/* ---------- Premium (prévia) e estatísticas ---------- */
test('premium: só quem cuida do app vê a chave e os cadeados; para os outros, tudo aberto', async () => {
  await db.relogio(sp(HOJE)); const op = await db.pessoa('Dona'), x = await db.pessoa('Otto'), g = await db.grupo(op); await db.rpc(x, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.sql('insert into privado.operadores values ($1)', [op]);
  const lv = await db.livro(op, 'Til', 100); await db.livro(x, 'Til', 100); await db.rpc(op, 'salvar_avatar', {p_avatar: 'dragao'}); const presos = (q, t) => [...q.d.querySelectorAll('[data-a="premium"]' + (t ? `[data-v="${t}"]` : ''))];
  const o = await aparelho(x, {caminho: '/#perfil', memoria: {'lectio:acesso': '"gratis"'}}); assert.ok(!o.texto('#tela').includes('Aparência')); await o.ajustes(); await o.le('Aparência'); assert.equal(o.el('acesso'), undefined); assert.equal(presos(o).length, 0); assert.equal(o.el('numeros'), undefined, 'as estatísticas ainda não aparecem para os outros'); await o.toca('fechar'); await o.toca('avatar'); assert.equal(presos(o).length, 0); await o.toca('fechar');
  const a = await aparelho(op, {caminho: '/#perfil', memoria: {'lectio:cor': '"mar"'.replace('mar', 'marinho')}}); await a.ajustes(); await a.le('Ver o app como'); assert.equal(presos(a).length, 0, 'começa como Premium'); assert.equal(a.el('acesso', 'premium').getAttribute('aria-pressed'), 'true');
  await a.toca('acesso', 'gratis'); assert.equal(presos(a, 'cor').length, 6, '8 cores, menos o vinho e a que já usa'); assert.ok(a.el('corApp', 'marinho')); assert.equal(presos(a, 'numeros').length, 1); assert.equal(a.el('numeros'), undefined);
  assert.match(presos(a, 'cor')[0].getAttribute('aria-label'), /, do Premium$/); await a.toca('premium', 'cor'); await a.le('8 cores do app', '#folha'); assert.ok(!/R\$|assin|compr/i.test(a.texto('#folha'))); await a.toca('voltar'); assert.equal(a.d.documentElement.dataset.cor, 'marinho');
  await a.toca('fechar'); await a.toca('avatar'); await a.toca('grupoAvatar', '0'); assert.equal(a.d.querySelectorAll('[data-a=bicho][data-v]:not([data-v=""])').length, 8); assert.equal(presos(a, 'avatar').length, 8); await a.toca('grupoAvatar', '1'); assert.equal(presos(a, 'avatar').length, 7); assert.ok(a.el('bicho', 'dragao'), 'o avatar que já usa fica'); await a.toca('fechar');
  await a.ajustes(); assert.ok(a.el('novoGrupo'), 'grupos não têm limite'); const m = a.memoria(); const b = await aparelho(op, {caminho: '/#perfil', memoria: m}); await b.ajustes(); await b.le('Ver o app como'); assert.equal(presos(b, 'cor').length, 6, 'a escolha fica no aparelho'); await b.toca('acesso', 'premium'); assert.equal(presos(b).length, 0);
  await b.toca('acesso', 'gratis'); await b.toca('sair'); await b.toca('confirmado'); await b.le('Entrar'); assert.ok(!b.memoria()['lectio:acesso'] || b.memoria()['lectio:acesso'] === 'null'); await db.sql('delete from privado.operadores'); assert.ok(lv); assert.deepEqual([...o.erros, ...a.erros, ...b.erros], []);
});
test('estatísticas: do primeiro dia aos números de duas semanas, com a leitura que espera a internet e sem as dos outros', async () => {
  const x = await db.pessoa('Vera'), y = await db.pessoa('Zeca'); await db.sql('insert into privado.operadores values ($1)', [x]); await db.relogio(sp('2026-12-07')); const g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const b1 = await db.livro(x, 'Til', 400), b2 = await db.livro(y, 'Til', 400);
  const n = await aparelho(x, {caminho: '/#perfil'}); await n.toca('numeros'); await n.le('0páginas lidas', '#folha'); await n.le('Registre uma leitura de Til', '#folha'); await n.toca('fechar');
  await db.le(y, b2, 99); await db.le(x, b1, 20); const a = await aparelho(x, {caminho: '/#perfil'}); await a.toca('numeros'); await a.le('20páginas lidas', '#folha'); await a.le('Por volta de 26 dez', '#folha'); await a.le('Conta feita com só 1 dia', '#folha'); await a.le('Faltam 13 dias para aparecer', '#folha'); await a.le('leituras em dois meses', '#folha');
  for (const d of ['2026-12-14', '2026-12-16', '2026-12-21', '2026-12-28', '2027-01-04']){ await db.relogio(sp(d)); await db.le(x, b1, 20); }
  const c = await aparelho(x, {caminho: '/#hoje'}); await c.le('Til', '.cartao'); srv.caiu = true; await c.toca('registrar'); await c.le('1 leitura guardada aqui'); await c.toca('ir', 'perfil'); await c.toca('numeros'); await espera(() => /internet/i.test(c.texto('#aviso')), 'aviso sem internet'); assert.equal(c.d.querySelector('#folha[open] .numeros'), null); srv.caiu = false;
  await c.toca('numeros'); await c.le('Segunda', '#folha'); await c.le('Últimos 29 dias', '#folha'); await c.le('até hoje', '#folha'); assert.equal(c.d.querySelectorAll('.meses p').length, 2); assert.match(c.texto('.numeros'), /13\dpáginas lidas/); await c.toca('fechar');
  // Vários livros abertos: uma linha para cada um, os quatro primeiros à vista
  for (const n of ['Curto', 'Parado', 'Novo', 'Outro']) await db.livro(x, n, 100); const [curto] = await db.sql(`select id from public.livros where titulo = 'Curto' and criado_por = $1`, [x]); await db.le(x, curto.id, 60); const m = await aparelho(x, {caminho: '/#perfil'}); await m.toca('numeros'); await m.le('Quando os livros terminam', '#folha');
  const linhas = () => [...m.d.querySelector('#folha .bloco').querySelectorAll('li')].map(e => e.textContent); assert.equal(linhas().length, 4); assert.match(linhas()[0], /^CurtoFaltam 40 páginas. Pode mudar bastante/); assert.match(linhas()[1], /^TilFaltam/); assert.match(linhas()[2], /Sem data: ainda não tem leitura aqui/); await m.toca('verPrevisoes'); assert.equal(linhas().length, 5); assert.equal(m.el('verPrevisoes'), undefined); assert.deepEqual(m.erros, []);
  await db.sql('delete from privado.operadores'); assert.deepEqual([...n.erros, ...a.erros, ...c.erros], []);
});

test('cor de fundo do avatar: só na conta de quem cuida, com cadeado no grátis, e o grupo vê a cor nova', async () => {
  await db.relogio(sp(HOJE)); const op = await db.pessoa('Iara'), x = await db.pessoa('Joel'), g = await db.grupo(op); await db.rpc(x, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.sql('insert into privado.operadores values ($1)', [op]); await db.sql(`update public.perfis set cor = '#8fd0d2' where id = $1`, [op]);
  const cor = async q => (await db.sql('select cor from public.perfis where id = $1', [q]))[0].cor, antes = await cor(x);
  const o = await aparelho(x, {caminho: '/#perfil'}); await o.toca('avatar'); assert.equal(o.el('fundo'), undefined); assert.ok(!o.texto('#folha').includes('Cor de fundo')); await o.toca('fechar');
  const a = await aparelho(op, {caminho: '/#perfil'}); await a.toca('avatar'); assert.equal(a.el('fundo', '#8fd0d2').getAttribute('aria-pressed'), 'true'); assert.equal(a.d.querySelectorAll('[data-a=fundo]').length, 8);
  await a.toca('fundo', '#c9b8ee'); assert.match(a.d.querySelector('#folha .trofeu .avatar').getAttribute('style'), /c9b8ee|201, 184, 238/); assert.equal(await cor(op), '#8fd0d2', 'só muda ao salvar'); await a.toca('salvarAvatar'); await a.le('Cor de fundo salva', '#aviso'); assert.equal(await cor(op), '#c9b8ee');
  await a.toca('avatar'); await a.toca('fundo', '#b5d99c'); await a.toca('grupoAvatar', '1'); await a.toca('bicho', 'gato'); await a.toca('salvarAvatar'); await a.le('Avatar salvo: gato', '#aviso'); assert.equal(await cor(op), '#b5d99c');
  const b = await aparelho(x, {caminho: '/#grupo'}); await espera(() => /b5d99c|181, 217, 156/.test(b.d.querySelector(`[data-a=pessoa][data-v="${op}"] .avatar`)?.getAttribute('style')), 'o amigo vê a cor');
  await a.ajustes(); await a.toca('acesso', 'gratis'); await a.toca('fechar'); await a.toca('avatar'); assert.equal(a.d.querySelectorAll('[data-a=premium][data-v=fundo]').length, 7); assert.ok(a.el('fundo', '#b5d99c'), 'a cor que já usa fica'); await a.toca('premium', 'fundo'); await a.le('cor de fundo do seu avatar', '#folha');
  // O servidor confere: nem outra pessoa, nem cor fora da lista, nem quem não entrou
  await assert.rejects(db.rpc(x, 'salvar_cor', {p_cor: '#ffd93b'}), /ainda não pode ser escolhida/); await assert.rejects(db.rpc(op, 'salvar_cor', {p_cor: '#000000'}), /não existe/); await assert.rejects(db.rpc(op, 'salvar_cor', {p_cor: null}), /não existe/); await assert.rejects(db.como(null, `select public.salvar_cor('#ffd93b')`, [], 'anon'), /permission denied/);
  assert.equal(await cor(x), antes); await db.sql('delete from privado.operadores'); assert.deepEqual([...o.erros, ...a.erros, ...b.erros], []);
});

/* ---------- trazer do Goodreads ---------- */
const TOPO = 'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies';
const linhaG = (id, titulo, autor, pag, lista, {lido = '', posto = '2024/01/01', resenha = ''} = {}) => [id, `"${titulo.replace(/"/g, '""')}"`, autor, '', '', '"=""8535902775"""', '"=""9788535902778"""', 5, 'Ed', 'Paperback', pag, 2000, 1899, lido, posto, '', '', lista, `"${resenha}"`, '', 'segredo', lista === 'read' ? 1 : 0, 0].join(',');
const escolheG = (a, texto) => { const e = a.d.querySelector('#arquivoG'), b = Buffer.from(texto); Object.defineProperty(e, 'files', {value: [{size: b.length, arrayBuffer: async () => Uint8Array.from(b).buffer}], configurable: true}); e.dispatchEvent(new a.w.Event('change', {bubbles: true})); };
test('goodreads: do arquivo à estante, perguntando só a página do que está lendo, sem ponto, sem repetir e sem mandar resenha', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Nara'), y = await db.pessoa('Olavo'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const til = await db.livro(x, 'Til', 100); await db.le(x, til, 12);
  const arq = [TOPO, linhaG(1, 'Dom Casmurro (Coleção, #3)', 'Machado de Assis', 256, 'currently-reading', {resenha: 'não conte, por favor'}), linhaG(2, 'Sem páginas', 'Autora', '', 'currently-reading'), linhaG(3, 'O "tal", o livro', 'Autor', 300, 'read', {lido: '2024/05/01'}), linhaG(4, 'Mais antigo', 'Autor', 200, 'read', {lido: '2020/05/01'}), linhaG(5, '<img src=x onerror=alert(1)>', 'Autor', '', 'to-read'), linhaG(6, 'Parei', 'Autor', 90, 'did-not-finish'), linhaG(7, 'Til', 'Autor', 100, 'read'), linhaG(8, 'Da lista dele', 'Autor', 100, 'na-praia')].join('\r\n');
  const pedidos = [], a = await aparelho(x, {caminho: '/#estante', prepara: w => { const f = w.fetch; w.fetch = async (u, o) => { if (String(u?.url || u).includes('importar_livros')) pedidos.push(String(o?.body || '')); return f(u, o); }; }});
  await a.toca('goodreads'); await a.le('não valem pontos', '#folha'); assert.equal(a.d.querySelector('#folha a').rel, 'noopener'); escolheG(a, 'nome,idade\nAna,3'); await a.le('Esse não parece o arquivo do Goodreads', '#erroF'); escolheG(a, TOPO); await a.le('sem nenhum livro', '#erroF');
  escolheG(a, arq); await a.le('7 livros para trazer', '#folha'); await a.le('1 já está na sua estante', '#folha'); await a.le('Lendo2', '#folha'); await a.le('na-praia (1)', '#folha'); await a.le('1 veio sem o número de páginas', '#folha'); assert.equal(a.d.querySelectorAll('#folha input[type=number]').length, 3);
  a.escreve('#gp1', '256'); await a.toca('trazer'); await a.le('Confira a página de “Dom Casmurro”', '#erroF'); a.escreve('#gp1', '40'); await a.toca('trazer'); await a.le('7 livros entraram na sua estante', '#aviso');
  const linhas = await db.sql(`select b.id, b.titulo, e.lista, e.paginas, e.pagina_atual p from public.estante e join public.livros b on b.id = e.livro where e.pessoa = $1`, [x]), de = t => { const {id, ...l} = linhas.find(l => l.titulo === t); return l; }; assert.equal(linhas.length, 8);
  assert.deepEqual(de('Dom Casmurro'), {titulo: 'Dom Casmurro', lista: 'lendo', paginas: 256, p: 40}); assert.deepEqual(de('Sem páginas'), {titulo: 'Sem páginas', lista: 'quero', paginas: null, p: 0}); assert.equal(de('O "tal", o livro').lista, 'terminei'); assert.equal(de('Parei').lista, 'nao'); assert.equal(de('Da lista dele').lista, 'quero'); assert.equal(de('Til').p, 12);
  assert.ok(pedidos.length === 1 && !/por favor|segredo|8535902775/.test(pedidos[0]), 'resenha, nota e o resto não saem do aparelho');
  assert.equal((await db.sql('select 1 from public.leituras where pessoa = $1', [x])).length, 1); await a.toca('ir', 'hoje'); await a.outra().catch(() => {}); await a.le('Parou na 12 de 100', '.cartao'); // o livro da vez continua o mesmo
  await a.toca('ir', 'estante'); await a.toca('lista', 'terminei'); assert.deepEqual([...a.d.querySelectorAll('#resultados .livro h3')].map(e => e.textContent), ['O "tal", o livro', 'Mais antigo']); await a.toca('lista', 'quero'); await a.le('Páginas a informar'); await a.le('<img src=x'); assert.equal(a.d.querySelector('#resultados img[src=x]'), null);
  // Um livro sem páginas muda de lista, mas pede o número antes de abrir
  const sem = linhas.find(l => l.titulo === 'Sem páginas').id; await a.toca('livro', sem); await a.toca('guardar', 'terminei'); await a.le('Guardado em “Terminei”', '#aviso'); await a.toca('guardar', 'lendo'); await a.le('Quantas páginas tem a sua edição?', '#folha'); assert.equal(a.d.querySelector('#eAtual'), null, 'a página se pergunta num lugar só'); a.escreve('#ePag', '80'); await a.toca('salvarEdicao'); await a.le('Você já estava lendo este livro?', '.cartao'); await a.toca('partidaSim'); a.escreve('#regOnde', '5'); await a.toca('partidaGuarda'); await a.le('Parou na 5 de 80', '.cartao');
  await a.toca('ir', 'estante'); await a.toca('goodreads'); escolheG(a, '\uFEFF' + arq.replace(/\r/g, '')); await a.le('Nada novo para trazer', '#folha'); assert.equal(a.el('trazer'), undefined); await a.toca('fechar');
  const b = await aparelho(y, {caminho: '/#grupo'}); await b.le('Nara'); assert.ok(!b.texto('#tela').includes('Mais antigo')); assert.deepEqual([...a.erros, ...b.erros], []);
});
test('goodreads: biblioteca grande vai em partes e a lista mostra 60 de cada vez', async () => {
  const x = await db.pessoa('Quel'); const arq = [TOPO, ...Array.from({length: 1201}, (_, i) => linhaG(i + 1, 'Livro ' + (i + 1), 'Autor', 100, 'read', {lido: `20${10 + i % 14}/02/${String(1 + i % 28).padStart(2, '0')}`}))].join('\n');
  const a = await aparelho(x, {caminho: '/#estante'}); await a.toca('goodreads'); escolheG(a, arq); await a.le('1.201 livros para trazer', '#folha'); await a.toca('trazer'); await a.le('1.201 livros entraram', '#aviso'); await a.le('Terminei 1201');
  assert.equal(a.d.querySelectorAll('#resultados .livro').length, 60); await a.toca('verTodos'); assert.equal(a.d.querySelectorAll('#resultados .livro').length, 1201); const o = (await db.sql('select count(distinct ordem) n, max(ordem) m from public.estante where pessoa = $1', [x]))[0]; assert.deepEqual([Number(o.n), o.m], [1201, -1]); assert.deepEqual(a.erros, []);
});
test('capas do Goodreads: chegam sozinhas, também para quem já trouxe, sem mexer no que a pessoa digita; o que não tem não é procurado de novo', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Rute'), C = n => `https://covers.openlibrary.org/b/id/${n}-M.jpg`; await db.grupo(x); srv.pedidosCapa = 0; srv.capas = null;
  await db.rpc(x, 'importar_livros', {p_livros: JSON.stringify(Array.from({length: 6}, (_, i) => ({id: String(i + 1), titulo: 'Livro ' + i, autor: 'Autor', lista: i ? 'terminei' : 'lendo', paginas: 100})))});
  // Catálogo fora do ar: um pedido só, e fica para a próxima abertura
  const a0 = await aparelho(x, {caminho: '/#estante'}); await a0.le('Livro 0'); await espera(() => srv.pedidosCapa === 1); await new Promise(r => setTimeout(r, 60)); assert.equal(srv.pedidosCapa, 1); assert.equal(a0.d.querySelector('.capa img'), null); assert.deepEqual(a0.erros, []); a0.fecha();
  srv.capas = {'Livro 0': C(10), 'Livro 5': C(15)}; const a = await aparelho(x, {memoria: a0.memoria()}); await espera(() => a.d.querySelector(`.cartao .capa img[src="${C(10)}"]`), 'capa no cartão de hoje'); await espera(() => a.memoria()['lectio:semCapa'] === '4', 'marcou os que ficaram');
  assert.equal(srv.pedidosCapa, 3); await a.toca('ir', 'estante'); await a.toca('lista', 'terminei'); assert.equal(a.d.querySelectorAll(`#resultados img[src="${C(15)}"]`).length, 1); assert.equal(a.d.querySelectorAll('#resultados .capa img').length, 1); const m = a.memoria(); assert.deepEqual(a.erros, []); a.fecha();
  const b = await aparelho(x, {memoria: m}); await b.le('Livro 0'); await new Promise(r => setTimeout(r, 80)); assert.equal(srv.pedidosCapa, 3, 'nada a procurar, nenhum pedido'); srv.capas = null;
});

test('quem já leu hoje: tocar na pessoa mostra o que ela leu e tudo o que está lendo, e só a lista "Lendo"', async () => {
  await db.relogio(sp(HOJE, '10:00')); const x = await db.pessoa('Ugo'), y = await db.pessoa('Vera'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo});
  const l1 = await db.livro(y, 'Iracema', 100), l2 = await db.livro(y, 'O cortiço', 300); await db.livro(y, 'Segredo da fila', 90, 'quero'); await db.le(y, l2, 40); await db.relogio(sp(HOJE, '11:00')); await db.le(y, l1, 12);
  const a = await aparelho(x); await espera(() => a.el('pessoa', y), 'Vera em quem já leu'); assert.match(a.el('pessoa', y).getAttribute('aria-label'), /^Vera: ver o que leu/); await a.toca('pessoa', y); assert.equal(a.texto('#fTitulo'), 'Vera'); await a.le('12 páginas de Iracema, até a 12', '#folha'); await a.le('40 páginas de O cortiço', '#folha');
  await a.le('página 40 de 300', '#folha'); assert.deepEqual([...a.d.querySelectorAll('#folha .livro h3')].map(e => e.textContent), ['Iracema', 'O cortiço']); assert.ok(!a.texto('#folha').includes('Segredo')); await a.toca('fechar');
  const b = await aparelho(y); await b.toca('pessoa', y); await b.le('Leu hoje', '#folha'); await b.le('página 40 de 300', '#folha'); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('mudar a meta: o admin acha na engrenagem e nas regras, o grupo vê, e a semana conta cada dia pela meta dele', async () => {
  await db.relogio(sp('2027-01-05', '10:00')); const x = await db.pessoa('Wanda'), y = await db.pessoa('Yago'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const lx = await db.livro(x, 'Til', 500), ly = await db.livro(y, 'Emma', 500); await db.le(y, ly, 6);
  const a = await aparelho(x, {caminho: '/#grupo'}); await a.toca('cuidar'); await a.le('10 páginas por dia', '#folha'); await a.toca('mudaMeta'); assert.ok(a.el('salvarMeta').disabled, 'igual a hoje não muda nada');
  for (let i = 0; i < 5; i++) await a.toca('menos', 'meta'); await a.le('Vale a partir de amanhã, qua, 6 jan. Hoje ainda conta com 10 páginas', '#folha'); await a.toca('salvarMeta'); await a.le('A partir de amanhã, 5 páginas por dia', '#aviso'); await a.le('Amanhã a meta muda: de 10 para 5 páginas por dia.', '#tela');
  const b = await aparelho(y); await b.le('Amanhã a meta muda: de 10 para 5 páginas por dia.', '.metas:last-of-type').catch(() => b.le('Amanhã a meta muda')); assert.equal(b.d.querySelector('#regAte').value, '10', 'hoje ainda pede 10'); await b.toca('ir', 'grupo'); await b.toca('trofeuVer'); assert.equal(b.el('mudaMeta'), undefined); await b.le('Amanhã a meta passa de 10 para 5 páginas.', '#folha'); b.fecha();
  // No dia seguinte: 6 páginas de ontem continuam abaixo; 5 de hoje cumprem
  await db.relogio(sp('2027-01-06', '10:00')); const c = await aparelho(y); await c.le('Hoje a meta mudou: de 10 para 5 páginas por dia.'); await c.le('0 de 5 metas'); assert.equal(c.d.querySelector('#regAte').value, '11'); await c.toca('registrar'); await c.le('Meta de hoje cumprida'); await c.le('1 de 5 metas'); assert.equal(c.d.querySelectorAll('.mini i.ok').length, 1); assert.equal(c.d.querySelectorAll('.mini i.meio').length, 1);
  await c.toca('pessoa', y); await c.le('meta: 5 páginas por dia, antes 10', '#folha'); assert.match(c.d.querySelector('#folha .semana').innerHTML, /6 páginas, abaixo da meta/); await c.toca('fechar');
  const e = await aparelho(x, {caminho: '/#grupo'}); await e.toca('trofeuVer'); await e.le('Em 6 jan a meta passou de 10 para 5 páginas.', '#folha'); await e.toca('mudaMeta'); await e.toca('mais', 'meta'); await e.toca('salvarMeta'); await e.le('Amanhã a meta muda: de 5 para 6'); await e.toca('cuidar'); await e.le('5 páginas por dia, 6 a partir de amanhã', '#folha'); await e.toca('mudaMeta'); await e.toca('menos', 'meta'); await e.le('A mudança de amanhã deixa de valer', '#folha'); await e.toca('salvarMeta'); await e.le('A meta continua em 5 páginas', '#aviso'); await e.le('Hoje a meta mudou: de 10 para 5');
  const f = await aparelho(null, {caminho: '/#convite=' + g.codigo}); await f.le('Meta: 5 páginas por dia.'); assert.deepEqual([...a.erros, ...c.erros, ...e.erros, ...f.erros], []); assert.ok(lx);
});

test('adiar o começo: avisa que os pontos saem, volta a ficar marcado, o grupo vê a data e a meta dá para trocar', async () => {
  await db.relogio(sp('2027-01-05', '10:00')); const x = await db.pessoa('Xênia'), y = await db.pessoa('Zeca'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const lx = await db.livro(x, 'Til', 500); await db.le(x, lx, 10);
  const a = await aparelho(x, {caminho: '/#grupo'}); await a.toca('cuidar'); await a.le('Começou ontem', '#folha'); await a.toca('adiar'); await a.le('O ponto de agora sai da colocação. Todos começam do zero em 11 jan', '#folha'); await a.le('até 7 fev', '#folha'); await a.toca('adiarSet', '2027-01-18'); await a.le('até 14 fev', '#folha'); await a.toca('adiarSet', '2027-01-11'); await a.toca('salvarAdiar'); await a.le('O desafio começa seg, 11 jan', '#aviso'); await a.le('Começa seg, 11 jan');
  await a.toca('cuidar'); assert.equal(a.el('mudaMeta'), undefined); await a.toca('editarMarcado'); for (let i = 0; i < 5; i++) await a.toca('menos', 'meta'); await a.toca('salvarDesafio'); await a.le('5 páginas por dia, 5× por semana'); await a.toca('ir', 'hoje'); await a.le('O começo de Janeiro mudou para seg, 11 jan. A colocação começa do zero nesse dia.');
  const b = await aparelho(y); await b.le('O começo de Janeiro mudou para seg, 11 jan'); await b.toca('ir', 'grupo'); await b.toca('cuidar'); assert.equal(b.el('adiar'), undefined); const f = await aparelho(null, {caminho: '/#convite=' + g.codigo}); await f.le('Meta: 5 páginas por dia. Começa segunda, 11 jan.'); assert.deepEqual([...a.erros, ...b.erros, ...f.erros], []);
});

/* ---------- teclado do celular ---------- */
// Um celular de mentira: no Android a página encolhe junto (tudo muda), no iPhone só encolhe o que se vê. O jsdom não desenha: as posições são inventadas.
const comTeclado = iphone => { const t = {}; t.prepara = w => { const v = t.v = Object.assign(new w.EventTarget(), {width: 390, height: 800, offsetTop: 0, scale: 1}); Object.defineProperty(w, 'visualViewport', {value: v}); w.innerHeight = 800; w.scrollBy = (x, y) => { t.rolou = y; };
  t.abre = (n = 350, desce = 0) => { v.height = 800 - n; v.offsetTop = desce; if (!iphone) w.innerHeight = 800 - n; v.dispatchEvent(new w.Event('resize')); }; t.var = n => w.document.documentElement.style.getPropertyValue(n); t.tem = c => w.document.body.classList.contains(c); t.poe = (sel, top, bottom) => { w.document.querySelector(sel).getBoundingClientRect = () => ({top, bottom}); }; }; return t; };
test('teclado: painel, barra e botões sobem com ele, no Android e no iPhone, e tudo volta quando fecha', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Tina'); await db.grupo(x); await db.livro(x, 'Til', 100);
  for (const iphone of [false, true]){
    const t = comTeclado(iphone), a = await aparelho(x, {prepara: t.prepara}); await a.le('Til', '.cartao'); assert.equal(t.tem('digitando'), false);
    // Hoje: o campo da página e o botão Registrar ficam os dois à vista
    t.poe('label[for=regAte]', 470, 495); t.poe('#regAte', 500, 552); t.poe('#regBotoes .bt', 600, 656); a.d.querySelector('#regAte').focus(); assert.equal(t.tem('digitando'), false, 'só o foco não é teclado'); t.abre(); assert.ok(t.tem('digitando')); assert.equal(t.var('--alto'), '450px'); assert.equal(t.var('--teclado'), iphone ? '350px' : '0px');
    await espera(() => t.rolou, 'rolou'); assert.equal(t.rolou, 656 - 438); t.rolou = 0; a.d.querySelector('#regAte').blur(); assert.ok(t.tem('digitando'), 'nada pula enquanto o dedo ainda está no botão'); t.abre(0); assert.equal(t.tem('digitando'), false); assert.equal(t.var('--teclado'), '');
    // A página em que estava: o campo já abre com o cursor, e o Continuar fica à vista
    await a.toca('partidaSim'); assert.equal(a.d.activeElement.id, 'regOnde'); t.poe('label[for=regOnde]', 470, 495); t.poe('#regOnde', 500, 552); t.poe('#ondeBotoes .bt', 600, 656); t.rolou = 0; t.abre(); await espera(() => t.rolou, 'rolou'); assert.equal(t.rolou, 656 - 438); t.rolou = 0; a.d.querySelector('#regOnde').blur(); t.abre(0); await a.toca('partidaVolta'); await a.toca('partidaNao');
    // Painel da busca: a caixa rola dentro do painel, não a página
    await a.toca('escolher'); assert.equal(a.d.activeElement.id, 'buscaLer'); t.abre(300, iphone ? 40 : 0); assert.equal(t.var('--teclado'), iphone ? '260px' : '0px'); const c = a.d.querySelector('.fcorpo'); c.getBoundingClientRect = () => ({top: 100, bottom: 400}); c.scrollTop = 200; t.poe('#buscaLer', 60, 108); t.poe('#folha', 0, 500); a.d.querySelector('#buscaLer').dispatchEvent(new a.w.Event('focusin', {bubbles: true}));
    await espera(() => c.scrollTop !== 200, 'painel rolou'); assert.equal(c.scrollTop, 200 + 60 - 112); assert.equal(t.rolou, 0); t.abre(620); assert.ok(t.tem('apertado')); t.v.scale = 2; t.v.dispatchEvent(new a.w.Event('scroll')); assert.equal(t.var('--alto'), '', 'ampliar com os dedos não mexe nos tamanhos'); t.v.scale = 1; t.abre(0); assert.equal(t.tem('apertado'), false);
    await a.toca('fechar'); assert.deepEqual(a.erros, []); a.fecha();
  }
  // Tela dividida: encolheu e não volta. Não pode esconder a barra para sempre.
  const t = comTeclado(false), a = await aparelho(x, {prepara: t.prepara}); await a.le('Til', '.cartao'); a.d.querySelector('#regAte').focus(); t.abre(); assert.ok(t.tem('digitando')); a.d.querySelector('#regAte').blur(); await espera(() => !t.tem('digitando'), 'barra de volta');
});
test('teclado: todo campo de digitar está num lugar que sobe com ele', () => {
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../web/estilo.css', import.meta.url), 'utf8'), html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.match(html, /interactive-widget=resizes-content/); assert.ok(!/position:fixed/.test(css.replace(/#(nav|aviso)\{position:fixed/g, '')), 'outra coisa presa na tela precisa saber do teclado'); assert.ok(app.includes('id="folha"') === false);
});

/* ---------- versão nova com o app aberto ---------- */
// O service worker de mentira avisa que outra versão assumiu; o jsdom não recarrega, então contamos os pedidos de recarregar.
const comVersao = (controla = true) => { const v = {}; v.prepara = w => { v.sw = Object.assign(new w.EventTarget(), {controller: controla ? {} : null, getRegistration: async () => null, register: async () => null, ready: Promise.resolve()}); Object.defineProperty(w.navigator, 'serviceWorker', {value: v.sw}); v.chega = () => v.sw.dispatchEvent(new w.Event('controllerchange')); }; return v; };
const calma = (ms = 3300) => new Promise(r => setTimeout(r, ms));

test('versão nova: entra na hora se a pessoa só abriu o app, uma vez só; a primeira visita não recarrega', async () => {
  await db.relogio(sp(HOJE)); const x = await db.pessoa('Ravi'); await db.grupo(x); await db.livro(x, 'Til', 100);
  const v = comVersao(), a = await aparelho(x, {prepara: v.prepara}); await a.le('Til', '.cartao'); await espera(() => a.w.eval('Dados.parado')); v.chega(); assert.equal(a.trocas, 1); v.chega(); await calma(1200); assert.equal(a.trocas, 1, 'nunca fica recarregando');
  const p = comVersao(false), b = await aparelho(null, {prepara: p.prepara}); await b.le('Crie uma senha'); p.chega(); await calma(1200); assert.equal(b.trocas, 0); p.chega(); assert.equal(b.trocas, 1, 'depois da primeira, a seguinte é versão nova');
  const c = await aparelho(x, {memoria: {'lectio:trocou': String(Date.now() - 5000)}, prepara: v.prepara}); await c.le('Til', '.cartao'); v.chega(); await calma(1200); assert.equal(c.trocas, 0, 'no máximo uma por minuto'); assert.deepEqual([...a.erros, ...b.erros, ...c.erros], []);
});
test('versão nova: espera quem mexeu no número, está com uma folha aberta, enviando foto ou escrevendo', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Sol'); await db.grupo(x); await db.livro(x, 'Um', 300); await db.relogio(sp(HOJE, '09:01')); await db.livro(x, 'Dois', 300);
  const v = comVersao(), a = await aparelho(x, {prepara: w => { v.prepara(w); comFoto(w); }}), pode = () => a.w.eval('daParaTrocar()'); await a.le('Dois', '.cartao'); await espera(pode, 'livre');
  await a.toca('regMais'); v.chega(); await calma(); assert.equal(a.trocas, 0); assert.equal(a.d.querySelector('#regAte').value, '11'); assert.equal(pode(), false, 'número mexido');
  const m = await aparelho(x, {prepara: v.prepara}); await m.le('Dois', '.cartao'); await m.toca('partidaSim'); m.escreve('#regOnde', '12'); m.d.activeElement.blur(); assert.equal(m.w.eval('daParaTrocar()'), false, 'página de onde parte digitada'); m.fecha();
  await a.toca('escolher'); assert.equal(pode(), false, 'folha aberta'); const outro = a.d.querySelector('.cartao h3, .cartao .qual b').textContent === 'Dois' ? 'Um' : 'Dois'; a.escreve('#buscaLer', outro.toLowerCase()); await a.toca('lerEscolhe'); assert.equal(pode(), false, 'livro trocado à mão');
  await a.toca('registrar'); await a.le('Meta de hoje cumprida'); assert.equal(pode(), true); let solta; a.w.createImageBitmap = () => new Promise(r => { solta = () => r({width: 100, height: 100}); }); const indo = a.poeFoto(); await calma(60); assert.equal(pode(), false, 'foto a caminho'); await calma(200); solta(); await indo; await a.le('Ver foto'); await a.toca('frase'); a.escreve('#aFrase', 'Meia frase'); await calma(); assert.equal(a.trocas, 0); await a.toca('fechar');
  await calma(); await espera(() => a.trocas === 1, 'trocar no momento quieto', 2500);
  const w = comVersao(), b = await aparelho(null, {prepara: w.prepara}); await b.le('Crie uma senha'); b.escreve('#eNome', 'Ana'); w.chega(); await calma(); assert.equal(b.trocas, 0, 'formulário pela metade'); assert.equal(b.d.querySelector('#eNome').value, 'Ana'); assert.deepEqual([...a.erros, ...b.erros], []);
});

/* ---------- inglês ---------- */
// Tudo o que se lê e o que o leitor de tela fala, sem nada em português. Os dados do teste estão em inglês, para o que sobrar ser do app.
const PT = /[ãõáéíóúâêôçÃÕÁÉÍÓÚÂÊÔÇº]|\b(de|da|dos|das|para|que|com|seu|sua|uma|em|na|os|hoje|ontem|livros?|leituras?|grupos?|metas?|pontos?|lugar|dias?|semanas?|sem|mais|nov[oa]|frases?|ler|leu|lendo|voltar|salvar|criar|mudar|conta|entrar|sair|apagar|denunciar?)\b/i;
const soIngles = (a, onde, raiz = 'body') => {
  const falas = [a.d.querySelector(raiz)?.cloneNode(true)].filter(Boolean); for (const s of falas[0]?.querySelectorAll('script,q') || []) s.remove();
  const partes = falas.flatMap(r => [r.innerHTML.replace(/<[^>]*>/g, '\n'), ...[...r.querySelectorAll('*')].flatMap(e => ['aria-label', 'placeholder', 'alt', 'title'].map(k => e.getAttribute(k)).filter(Boolean))]).flatMap(t => t.split('\n')).map(t => t.trim()).filter(t => t && t !== 'Português');
  assert.deepEqual(partes.filter(t => PT.test(t)), [], onde); assert.deepEqual([...a.w.eval('[...Idioma.faltou]')], [], onde);
};
test('inglês: todas as telas e folhas, do convite ao troféu, sem nada em português; a troca fica em Ajustes', async () => {
  await db.relogio(sp(HOJE, '09:00')); const ann = await db.pessoa('Ann'), bob = await db.pessoa('Bob'), eve = await db.pessoa('Eve'), g = await db.grupo(ann, {nome: 'Book Club'}), en = {idioma: 'en-US'}; await db.sql(`update public.desafios set nome = 'January' where grupo = $1`, [g.g]); await db.rpc(ann, 'salvar_tema', {p_grupo: g.g, p_tema: 'Terror'});
  // a entrada, com o convite
  const c = await aparelho(null, {...en, caminho: '/#convite=' + g.codigo}); await c.le('Ann invited you to read together'); await c.le('Book Club, with 1 reader. Theme: Horror. Goal: 10 pages a day.'); assert.equal(c.d.documentElement.lang, 'en');
  await c.envia({eNome: '', eEmail: ''}); await c.le('Enter your name', '#erroE'); for (const m of ['entrar', 'esqueci', 'linkSenha', 'confira', 'nova', 'criar']){ c.w.eval(`modoEntrada('${m}')`); soIngles(c, 'entrada ' + m); } await c.toca('modoE', 'entrar'); await c.envia({eEmail: 'x@y.com', eSenha: 'errada123'}); await c.le('Email or password doesn’t match', '#erroE');
  for (const p of [bob, eve]) await db.rpc(p, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.sql('insert into privado.operadores values ($1)', [ann]);
  const l = await db.livro(ann, 'Emma', 300), l2 = await db.livro(ann, 'Dracula', 200, 'fila'), lb = await db.livro(bob, 'Emma', 300); await db.sql(`update public.livros set autor = 'Jane Austen'`); const {randomUUID} = await import('node:crypto'), t = randomUUID(); assert.ok(l2);
  const lbob = await db.le(bob, lb, 12); await db.rpc(bob, 'publicar_trecho', {p_id: t, p_grupo: g.g, p_livro: lb, p_trecho: 'It is a truth', p_pagina: 3}); await db.rpc(eve, 'denunciar', {p_grupo: g.g, p_tipo: 'trecho', p_alvo: t, p_motivo: 'golpe', p_detalhe: ''});
  const p = comPost(), a = await aparelho(ann, {...en, prepara: w => { p.prepara(w); comFoto(w, true); }}); await a.le('Today I read up to page'); await a.le('0 of 5 goals this week'); soIngles(a, 'hoje');
  await a.toca('vale', l); soIngles(a, 'vale'); await a.toca('salvarVale'); await a.le('Answer saved'); await a.toca('registrar'); await a.le('Today’s goal met'); await a.le('Your first reading here already earned 1 point.'); soIngles(a, 'feito');
  const gus = await db.pessoa('Gus'); await db.livro(gus, 'Persuasion', 250); const q = await aparelho(gus, {...en, pergunta: true}); await q.le('Were you already reading this book?'); soIngles(q, 'já começado?'); await q.toca('partidaSim'); await q.le('What page were you on before today?'); soIngles(q, 'onde estava'); for (const n of ['300', '250', '90']){ q.escreve('#regOnde', n); soIngles(q, 'onde estava, ' + n); } await q.toca('partidaGuarda'); await q.le('Stopped on 90 of 250'); await q.le('Change where I was'); soIngles(q, 'antes do primeiro registro'); q.escreve('#regAte', '300'); await q.le('My edition has a different total'); await q.toca('outroTotal'); soIngles(q, 'outro total', '#folha'); assert.deepEqual(q.erros, []);
  for (const aba of ['grupo', 'estante', 'perfil']){ await a.toca('ir', aba); soIngles(a, aba); } for (const v of ['fila', 'quero', 'terminei', 'nao']){ await a.toca('ir', 'estante'); await a.toca('lista', v); soIngles(a, v); } a.escreve('#busca', 'zz'); soIngles(a, 'busca curta'); a.escreve('#busca', 'zzzz'); await a.le('No results for “zzzz”'); soIngles(a, 'busca'); a.escreve('#busca', '');
  const folha = async (tipo, dados, texto) => { a.w.eval(`troca(${JSON.stringify(tipo)}, ${JSON.stringify(dados || {})})`); if (texto) await a.le(texto, '#folha'); soIngles(a, tipo, '#folha'); };
  const d = {nome: 'January', meta: 10, freq: 5, semanas: 4, trofeu: {medalha: 'coruja', metal: 'ouro', fita: 'creme', frase: 'Qui legit, vincit'}};
  await folha('escolher', {}, 'Which book?'); await folha('livro', {id: l}, 'page 10 of 300'); await folha('livro', {novo: {titulo: 'Ulysses', autor: '', paginas: 700}}); await folha('tema', {tema: ''}, 'Science fiction'); await folha('tema', {tema: '', outro: true, novo: true}); await folha('goodreads', {}, 'Export Library');
  await folha('goodreads', {r: {novos: [{id: 'g1', titulo: 'Ulysses', autor: '', lista: 'lendo', paginas: null}, {id: 'g2', titulo: 'It', autor: 'King', lista: 'terminei', paginas: 9, de: 'x'}, {id: 'g3', titulo: 'Up', autor: 'King', lista: 'quero', paginas: null, de: 'x'}], ja: 2, outras: {x: 2}}}, '3 books to import'); await folha('edicao', {id: l, para: 'lendo'}); await folha('edicao', {id: l, acerta: true}); await folha('manual', {});
  await folha('pessoa', {id: ann}, '1st place with 1 point'); await folha('pessoa', {id: bob}, '12 pages of Emma, up to 12'); await folha('avatar', {bicho: 'coruja', cor: '#8fd0d2', grupo: 0}, 'Phoenix'); await folha('avatar', {bicho: null, cor: '#8fd0d2', grupo: 1}); await folha('foto', {id: lbob}); await folha('opcoes', {alvoTipo: 'trecho', alvo: t, quem: bob}, 'Bob’s quote'); await folha('opcoes', {alvoTipo: 'comentario', alvo: t, quem: bob});
  for (const x of ['trecho', 'comentario', 'foto', 'pessoa', 'grupo']){ await folha('denunciar', {alvoTipo: x, alvo: x === 'pessoa' ? bob : t, quem: bob}, 'Report'); await folha('denunciado', {alvoTipo: x, quem: bob}); }
  await folha('bloqueados'); await folha('excluir', {d: {leituras: 2, fotos: 1, trechos: 1, trofeus: 1, grupos: [{nome: 'A', passa: 'Bob'}, {nome: 'B'}]}}, 'along with 2 readings, 1 photo, 1 quote on the wall and 1 trophy'); await folha('anular', {id: lbob}); await folha('frase', {livro: l}); await folha('trofeuVer', {}, 'Gold for 1st place'); await folha('cuidar'); await folha('post', {id: t}); await folha('curtiram', {id: t}, 'No likes yet.'); await db.rpc(ann, 'marcar_trecho', {p_trecho: t}); await db.rpc(bob, 'marcar_trecho', {p_trecho: t}); await folha('trofeu', {alvo: 'atual', t: d.trofeu}, 'Who reads, wins');
  await folha('adiar', {dia: '2027-01-11'}, 'Everyone starts from zero on Jan 11'); await folha('mudaMeta', {d: {meta: 5}}, 'Applies from tomorrow, Thu, Jan 7'); await folha('mudaMeta', {d: {meta: 10}}); await folha('desafio', {d, quando: 'nesta'}); await folha('desafio', {d, id: 'x'}); await folha('admin'); await folha('convidar'); await folha('novoGrupo', {d, quando: 'proxima', abre: true, tema: 'História'}, 'History'); await folha('novoGrupo', {d, quando: 'nesta'});
  await folha('instalar'); await folha('tenhoConvite'); await folha('convite', {v: {nome: 'Book Club', criador: 'Ann', pessoas: 2, tema: 'Terror'}}, 'which has 2 people'); await folha('nome', {grupo: true}); await folha('nome', {}); for (const q of ['avatar', 'fundo', 'cor', 'modelo', 'numeros', 'corPost']) await folha('premium', {que: q});
  await a.toca('fechar'); await a.toca('ir', 'perfil'); await a.toca('numeros'); await a.le('Your statistics', '#folha'); soIngles(a, 'numeros', '#folha'); await a.toca('fechar'); await a.toca('ir', 'grupo'); await a.toca('cuidar'); await a.toca('denuncias'); await a.le('Quote by Bob', '#folha'); soIngles(a, 'denuncias', '#folha'); await a.toca('fechar');
  // o post sai em inglês, também dentro da imagem
  await a.toca('ir', 'hoje'); p.textos.length = 0; await a.toca('compartilhar'); await a.imagem(); soIngles(a, 'post', '#folha'); assert.ok(p.textos.includes('I’m reading')); await a.toca('postVisual'); soIngles(a, 'visual', '#folha'); p.textos.length = 0; await a.toca('postVer', 'verPaginas'); await espera(() => p.textos.includes('10 pages today'), 'páginas no post'); await a.toca('postModelo', 'ficha'); await espera(() => p.textos.includes('AUTHOR') || p.textos.includes('TITLE'), 'ficha'); await a.toca('fechar');
  // recusa do banco e resultado
  const b = await aparelho(bob, en); await b.le('Emma'); await db.sql('update public.membros set admin = false where pessoa = $1', [bob]); b.w.eval(`Dados.rpc('renomear_grupo', {p_grupo: '${g.g}', p_nome: 'X'}).catch(e => avisa(e.message))`); await b.le('Only an admin can change the name.', '#aviso'); soIngles(b, 'membro'); await b.toca('ir', 'grupo'); soIngles(b, 'grupo do membro');
  await db.relogio(sp('2027-02-01', '08:00')); const f = await aparelho(ann, {...en, memoria: a.memoria(), prepara: w => { p.prepara(w); comFoto(w, true); }}); await f.le('Ann and Bob won', '#folha'); soIngles(f, 'resultado', '#folha'); await f.toca('postTrofeu'); await f.le('Trophy post', '#fTitulo'); soIngles(f, 'post do troféu', '#folha'); await f.toca('fechar'); await f.toca('ir', 'perfil'); await f.le('1st place'); soIngles(f, 'troféus'); await f.toca('ir', 'grupo'); assert.equal(f.el('curtiram', t).getAttribute('aria-label'), '2 likes, see who liked it'); await f.toca('curtiram', t); assert.deepEqual([...f.d.querySelectorAll('#folha .atos b')].map(e => e.textContent), ['You', 'Bob']); soIngles(f, 'quem curtiu', '#folha'); await f.toca('fechar'); await f.toca('ir', 'perfil');
  // Ajustes: a escolha vale mais que o idioma do aparelho e recarrega a página
  await f.ajustes().catch(() => {}); await f.le('Language', '#folha'); soIngles(f, 'ajustes', '#folha'); assert.equal(f.el('idioma', 'auto').getAttribute('aria-pressed'), 'true'); await f.toca('idioma', 'pt'); await espera(() => f.trocas === 1, 'recarregar'); assert.equal(f.memoria()['lectio:idioma'], '"pt"');
  const h = await aparelho(ann, {...en, memoria: f.memoria()}); await h.le('Hoje', '#nav'); assert.equal(h.d.documentElement.lang, 'pt-BR'); await db.sql('delete from privado.operadores'); assert.deepEqual([...c.erros, ...a.erros, ...b.erros, ...f.erros, ...h.erros].filter(e => !/errada/.test(e)), []);
});
test('inglês: quem cria a conta em inglês recebe a marca para os e-mails; trocar para português a tira', async () => {
  const a = await aparelho(null, {idioma: 'en-GB'}); await a.envia({eNome: 'Zoe', eEmail: 'zoe@exemplo.com', eSenha: 'umasenhaboa'}); await a.le('Confirm your email'); const id = srv.contas.get('zoe@exemplo.com').id; assert.equal(srv.dados.get(id).ingles, true); await db.sql('select 1');
  const b = await aparelho(null, {caminho: '/' + srv.emails.at(-1).link.replace(/^[^#]*/, ''), idioma: 'pt-BR'}); await b.le('Leia com seus amigos'); await espera(() => !srv.dados.get(id).ingles, 'tirar a marca'); assert.deepEqual([...a.erros, ...b.erros], []);
});

/* ---------- a internet falha no meio ---------- */
// Uma rede que cai quando o teste manda. "como" recebe o endereço e diz o que acontece: nada (passa), 'cai' (nem chega), 'perde' (chega, e a resposta se perde), ou uma resposta pronta.
const comRede = () => { const r = {como: () => null, pedidos: []}; r.prepara = w => { const f = w.fetch; w.fetch = async (u, o) => {
  const url = String(u?.url || u); r.pedidos.push(url); const x = r.como(url); if (x === 'cai') throw new TypeError('Load failed'); if (x instanceof Response){ await new Promise(r => setTimeout(r, 30)); return x.clone(); }
  const resp = await f(u, o); if (x === 'perde'){ await resp.arrayBuffer(); throw new TypeError('Load failed'); } return resp; }; }; return r; };
const acervo = async p => (await db.sql('select l.titulo, l.autor, e.paginas, e.lista from public.livros l left join public.estante e on e.livro = l.id and e.pessoa = $1 where l.criado_por = $1 order by l.criado_em, l.id', [p])).map(l => [l.titulo, l.autor, l.paginas, l.lista]);
const SUBTITULO = 'Sapiens: uma breve história da humanidade — edição “revista” & ampliada (2ª ed.)';

test('cadastro à mão: se a internet falha em qualquer passo, tocar de novo salva o que foi digitado, uma vez só', async () => {
  const passos = [['salvar_livro', 'cai'], ['salvar_livro', 'perde'], ['guardar_livro', 'cai'], ['guardar_livro', 'perde'], ['carregar', 'cai']];
  for (const [passo, falha] of passos){
    const x = await db.pessoa('Gui ' + passo + falha), rede = comRede(), a = await aparelho(x, {prepara: rede.prepara, pergunta: true});
    await a.toca('escolher'); a.escreve('#buscaLer', 'sapiens'); await a.toca('manual'); a.escreve('#mTitulo', SUBTITULO); a.escreve('#mAutor', 'Yuval Noah Harari'); a.escreve('#mPag', '464');
    rede.como = u => u.includes('/rpc/' + passo) ? falha : null; await a.toca('salvarManual'); await a.le('Sem internet agora', '#erroF');
    await a.toca('salvarManual'); await a.le('Sem internet agora', '#erroF'); assert.ok(!/Falta o título|número de páginas\./.test(a.texto('#erroF')), passo);
    assert.deepEqual(['#mTitulo', '#mAutor', '#mPag'].map(s => a.d.querySelector(s).value), [SUBTITULO, 'Yuval Noah Harari', '464']);
    rede.como = () => null; await a.toca('salvarManual'); await a.le('Sapiens', '.cartao'); assert.equal(a.d.querySelector('#folha').open, false);
    assert.deepEqual(await acervo(x), [[SUBTITULO, 'Yuval Noah Harari', 464, 'lendo']], `${passo} ${falha}`); assert.deepEqual(a.erros, []); a.w.close();
  }
});

test('cadastro à mão: depois da falha dá para voltar, corrigir o título e cadastrar dois livros com o mesmo nome', async () => {
  const x = await db.pessoa('Guilhermina'), rede = comRede(), a = await aparelho(x, {prepara: rede.prepara, pergunta: true}), preenche = (t, n) => { a.escreve('#mTitulo', t); a.escreve('#mPag', n); };
  await a.toca('escolher'); a.escreve('#buscaLer', 'poemas'); await a.toca('manual'); preenche('Poemas', '90'); rede.como = u => u.includes('/rpc/') ? 'cai' : null; await a.toca('salvarManual'); await a.le('Sem internet', '#erroF');
  await a.toca('voltar'); await a.le('Que livro', '#fTitulo'); assert.equal(a.d.querySelector('#buscaLer').value, 'poemas'); await a.toca('manual'); preenche('Poemas: um subtítulo', '90'); await a.toca('salvarManual'); await a.le('Sem internet', '#erroF');
  // Mudou o título depois da falha: vale o que está escrito agora
  a.escreve('#mTitulo', 'Poemas'); rede.como = () => null; await a.toca('salvarManual'); await a.le('Poemas', '.cartao'); assert.deepEqual(await acervo(x), [['Poemas', '', 90, 'lendo']]);
  // Outro cadastro, de propósito igual, é outro livro
  await a.toca('partidaNao'); await a.toca('escolher'); a.escreve('#buscaLer', 'poemas'); await a.toca('manual'); preenche('Poemas', '120'); await a.toca('salvarManual'); await espera(async () => (await acervo(x)).length === 2); assert.deepEqual((await acervo(x)).map(l => l[2]).sort(), [120, 90]); assert.deepEqual(a.erros, []);
});

test('apagar leitura: se a internet falha, o botão continua valendo', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Apaga'); await db.grupo(x); const l = await db.livro(x, 'Til', 300), rede = comRede(), a = await aparelho(x, {prepara: rede.prepara}); await a.toca('registrar'); await a.le('Meta de hoje cumprida');
  await a.toca('ir', 'grupo'); await a.toca('pessoa', x); await a.toca('apagar'); rede.como = u => u.includes('/rpc/') ? 'cai' : null; await a.toca('confirmado'); await a.le('Sem internet agora', '#aviso'); await a.le('Apagar leitura', '#fTitulo'); rede.como = () => null; await a.toca('confirmado'); await a.le('Leitura apagada'); assert.deepEqual(await lidas(l), []); assert.deepEqual(a.erros, []);
});

// Uma sessão que venceu há uma hora, como a de quem reabre o app no dia seguinte.
const comVencida = (id, memoria = {}) => { const s = sessaoDe(id, 'x@exemplo.com'); s.expires_at -= 7200; return {...memoria, 'lectio:sessao': JSON.stringify(s)}; };
const renova = u => u.includes('/auth/v1/token');

test('sessão vencida e a renovação sem rede: a pessoa fica dentro, com a última cópia, e o app renova quando a rede volta', async () => {
  await db.relogio(sp(HOJE, '09:00')); const x = await db.pessoa('Noite'); await db.grupo(x); const l = await db.livro(x, 'Serões', 300), antes = await aparelho(x); await antes.le('Serões'); const memoria = antes.memoria(); antes.w.close();
  const rede = comRede(); rede.como = u => renova(u) ? 'cai' : null; const a = await aparelho(x, {memoria: comVencida(x, memoria), prepara: rede.prepara});
  // A cópia aparece na hora, sem esperar a renovação; a senha não é pedida, e nenhum pedido vai ao banco sem dono
  await a.le('Serões', '.cartao'); await a.le('Sem internet', '.faixa'); assert.ok(!a.d.querySelector('#formE')); assert.ok(!rede.pedidos.some(u => u.includes('/rpc/'))); assert.ok(a.memoria()['lectio:sessao']);
  await a.toca('registrar'); await a.le('1 leitura guardada aqui'); assert.ok(!a.d.querySelector('#formE')); assert.deepEqual(await lidas(l), []);
  rede.como = () => null; a.w.dispatchEvent(new a.w.Event('online')); await espera(async () => (await lidas(l)).length === 1, 'mandar a leitura', 20000); await espera(() => !a.d.querySelector('.faixa'), 'tirar a faixa'); assert.deepEqual(await lidas(l), [10]); assert.ok(JSON.parse(a.memoria()['lectio:sessao']).expires_at > Date.now() / 1000); assert.deepEqual(a.erros, []);
});

test('sessão vencida: o servidor fora do ar não pede senha; a recusa de verdade, sim', async () => {
  const x = await db.pessoa('Fora'); await db.grupo(x); await db.livro(x, 'Til', 300); const antes = await aparelho(x); await antes.le('Til'); const memoria = antes.memoria(); antes.w.close();
  const fora = comRede(); fora.como = u => renova(u) ? new Response('{"message":"fora"}', {status: 503, headers: {'content-type': 'application/json'}}) : null; const a = await aparelho(x, {memoria: comVencida(x, memoria), prepara: fora.prepara}); await a.le('Til', '.cartao'); await espera(() => a.d.querySelector('.faixa'), 'faixa'); assert.ok(!a.d.querySelector('#formE')); a.w.close();
  const nao = comRede(); nao.como = u => renova(u) ? new Response('{"code":"refresh_token_not_found","message":"Invalid Refresh Token"}', {status: 400, headers: {'content-type': 'application/json'}}) : null; const b = await aparelho(x, {memoria: comVencida(x, memoria), prepara: nao.prepara}); await b.le('Sua sessão terminou. Entre de novo.'); assert.ok(b.d.querySelector('#formE')); assert.equal(b.memoria()['lectio:sessao'], undefined);
  // Com a rede boa, renova sozinha e ninguém percebe
  const c = await aparelho(x, {memoria: comVencida(x, memoria)}); await c.le('Til', '.cartao'); await espera(() => JSON.parse(c.memoria()['lectio:sessao']).expires_at > Date.now() / 1000, 'renovar'); assert.ok(!c.d.querySelector('.faixa')); assert.deepEqual([...a.erros, ...c.erros], []);
});
