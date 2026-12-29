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
async function aparelho(id, {memoria = {}, caminho = '/', prepara} = {}){
  const erros = [], vc = new VirtualConsole(); vc.on('jsdomError', e => { if (!/navigation|scrollTo/i.test(e.message)) erros.push(e.message); }); vc.on('error', (...a) => erros.push(a.join(' ')));
  if (id && !memoria['lectio:sessao']) memoria['lectio:sessao'] = JSON.stringify(sessaoDe(id, 'x@exemplo.com'));
  const dom = await JSDOM.fromURL(srv.url + '/lectio' + caminho, {runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w){
    w.fetch = (u, o) => fetch(new URL(u?.url || u, srv.url), o); Object.assign(w, {Headers, Request, Response, structuredClone, scrollTo(){}, TextEncoder, TextDecoder});
    Object.defineProperty(w, 'crypto', {value: crypto}); w.matchMedia = () => ({matches: false, addEventListener(){}});
    const P = w.HTMLDialogElement.prototype; P.showModal = function(){ this.setAttribute('open', ''); }; P.close = function(){ this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
    for (const [k, v] of Object.entries(memoria)) w.localStorage.setItem(k, v);
    prepara?.(w);
  }});
  const w = dom.window, d = w.document; abertas.push(w);
  const a = {
    w, d, erros, texto: (s = 'body') => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' '),
    el: (ac, v) => [...d.querySelectorAll(`[data-a="${ac}"]`)].findLast(e => v === undefined || e.dataset.v === v),
    async toca(ac, v){ const e = await espera(() => { const e = a.el(ac, v); return e && !e.disabled && !d.body.classList.contains('ocupado') && e; }, `botão ${ac} ${v ?? ''} em: ${a.texto('#folha[open]') || a.texto('#tela')}`); e.click(); await new Promise(r => setTimeout(r, 5)); await espera(() => !d.body.classList.contains('ocupado'), 'terminar ' + ac); },
    escreve(sel, v){ const e = d.querySelector(sel); assert.ok(e, sel); e.value = v; e.dispatchEvent(new w.Event('input', {bubbles: true})); },
    le: (t, s) => espera(() => a.texto(s).includes(t), `"${t}"`).catch(e => { e.message += ` | ${s || 'página'}: ${a.texto(s).slice(0, 600)} | tela: ${a.texto('#tela').slice(0, 300)} | erros: ${erros.join(' / ')}`; throw e; }),
    // Preenche e envia o formulário de entrada, como o botão ou o Enter fariam.
    async envia(campos){ await espera(() => d.querySelector('#formE'), 'formulário em: ' + a.texto('#tela')); for (const [k, v] of Object.entries(campos)) a.escreve('#' + k, v); await espera(() => !d.body.classList.contains('ocupado')); d.querySelector('#formE').requestSubmit(); await new Promise(r => setTimeout(r, 5)); await espera(() => !d.body.classList.contains('ocupado'), 'enviar'); },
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
  const a = await aparelho(null); await a.le('Continuar com o Google'); await a.toca('google'); const m = a.memoria(); assert.ok(Object.keys(m).some(k => k.includes('code-verifier')), Object.keys(m).join());
  const b = await aparelho(null, {memoria: m, caminho: '/?code=abc'}); await b.le('Leia com seus amigos'); assert.equal(b.w.location.search, ''); assert.ok(b.memoria()['lectio:sessao']);
  const c = await aparelho(null, {caminho: '/?code=abc'}); await c.le('A entrada terminou em outra janela'); // voltou num navegador que não começou a entrada
  const i = await aparelho(null, {caminho: '/index.html'}); await i.le('Continuar com o Google'); assert.equal(i.w.eval('RAIZ'), srv.url + '/lectio/'); // a volta é sempre a pasta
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
  const id = await db.pessoa('<img src=x onerror=alert(1)>'); srv.falta = 'cota'; const a = await aparelho(id, {caminho: '/#estante'}); await espera(() => a.d.querySelector('#busca')); a.escreve('#busca', 'dom casmurro'); await a.le('buscas demais agora'); assert.ok(a.el('manual')); srv.falta = null;
  await a.toca('ir', 'perfil'); assert.equal(a.d.querySelectorAll('#tela img').length, 0); assert.equal(srv.buscas > 0, true); assert.deepEqual(a.erros, []);
});

/* ---------- conta por e-mail ---------- */
const modoServidor = o => Object.assign(srv, {google: true, autoconfirma: false, envia: true}, o);
const ultimo = () => new URL(srv.emails.at(-1).link).hash;

test('conta por e-mail sem confirmação: cria com nome, aceita o convite, sai e entra de novo', async () => {
  modoServidor({autoconfirma: true, envia: false}); await db.relogio(sp(HOJE)); const dona = await db.pessoa('Rosa'), g = await db.grupo(dona);
  const a = await aparelho(null, {caminho: '/#convite=' + g.codigo}); await a.le('Crie sua conta ou entre para ver o grupo'); await a.le('não dá para recuperar a senha');
  await a.envia({eNome: 'Téo Lima', eEmail: 'Teo@Exemplo.com ', eSenha: 'uma senha boa'}); await a.le('Rosa criou este grupo', '#folha'); await a.toca('aceitar'); await a.le('Você entrou em Amici');
  assert.equal((await db.sql(`select p.nome from public.perfis p join auth.users u on u.id = p.id where u.email = 'Teo@Exemplo.com'`))[0].nome, 'Téo Lima');
  assert.equal(srv.emails.length, 0); assert.ok(!JSON.stringify(a.memoria()).includes('uma senha boa'));
  await a.toca('ir', 'perfil'); await a.toca('sair'); await a.toca('confirmado'); await a.le('Esqueci minha senha'); // quem já entrou aqui vê "Entrar"
  await a.envia({eEmail: 'teo@exemplo.com', eSenha: 'errada'}); await a.le('E-mail ou senha não conferem', '#erroE'); assert.equal(a.d.querySelector('#eSenha').getAttribute('aria-invalid'), 'true');
  assert.equal(a.d.querySelector('#eEmail').value, 'teo@exemplo.com');
  await a.envia({eSenha: 'uma senha boa'}); await a.le('Hoje são 10 páginas');
  const b = await aparelho(null); await b.envia({eNome: 'Outro', eEmail: 'teo@exemplo.com', eSenha: 'outra senha'}); await b.le('Já existe uma conta com esse e-mail', '#erroE'); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('conta por e-mail com confirmação: o link entra em qualquer navegador e não vale duas vezes na tela', async () => {
  modoServidor(); srv.emails.length = 0; await db.relogio(sp(HOJE)); const g = await db.grupo(await db.pessoa('Sara'));
  const a = await aparelho(null, {caminho: '/#convite=' + g.codigo}); await a.envia({eNome: 'Ugo', eEmail: 'ugo@exemplo.com', eSenha: '12345678'}); await a.le('Confirme seu e-mail'); assert.equal(srv.emails.length, 1); assert.equal(srv.emails[0].email, 'ugo@exemplo.com'); assert.ok(srv.emails[0].link.startsWith(srv.url + '/lectio/#'));
  await a.toca('reenviar'); await a.le('Link enviado de novo'); assert.equal(srv.emails.length, 2);
  await a.toca('modoE', 'entrar'); await a.envia({eSenha: '12345678'}); await a.le('Confirme seu e-mail'); // ainda não abriu o link
  const outro = await aparelho(null, {caminho: '/' + ultimo()}); await outro.le('Leia com seus amigos'); assert.equal(outro.w.location.hash, ''); // outro navegador: entra, mas o convite ficou no primeiro
  await a.toca('modoE', 'entrar'); await a.envia({eSenha: '12345678'}); await a.le('Sara criou este grupo', '#folha');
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

test('entrada: erros claros, campos para o gerenciador de senhas e Google desligado', async () => {
  modoServidor({google: false, envia: false}); const a = await aparelho(null); await a.le('Crie uma senha'); const e = id => a.d.querySelector(id), erro = () => a.texto('#erroE');
  assert.deepEqual(['#eNome', '#eEmail', '#eSenha'].map(i => e(i).autocomplete), ['name', 'username', 'new-password']); assert.equal(e('#eEmail').type, 'email');
  for (const i of a.d.querySelectorAll('.entrada input')) assert.ok(a.d.querySelector(`label[for="${i.id}"]`), i.id);
  await a.envia({}); assert.match(erro(), /Escreva seu nome/); assert.equal(a.d.activeElement.id, 'eNome');
  await a.envia({eNome: 'Zé', eEmail: 'ze@exemplo'}); assert.match(erro(), /incompleto/); assert.equal(e('#eEmail').getAttribute('aria-invalid'), 'true'); assert.equal(e('#eNome').getAttribute('aria-invalid'), null);
  await a.envia({eEmail: 'ze@exemplo.com', eSenha: '1234567'}); assert.match(erro(), /pelo menos 8/);
  await a.toca('verSenha'); assert.equal(e('#eSenha').type, 'text'); assert.equal(e('#eSenha').value, '1234567');
  await a.envia({eSenha: '12345678'}); await a.le('ainda não consegue mandar e-mail', '#erroE'); assert.equal((await db.sql(`select 1 from auth.users where email = 'ze@exemplo.com'`)).length, 0);
  await a.toca('google'); await a.le('Google ainda não está pronta', '#erroE'); assert.equal(e('#eNome').value, 'Zé');
  await a.toca('modoE', 'entrar'); assert.equal(e('#eSenha').autocomplete, 'current-password'); assert.equal(e('#eEmail').value, 'ze@exemplo.com');
  srv.caiu = true; await a.envia({eSenha: '12345678'}); await a.le('Confira a internet', '#erroE'); srv.caiu = false; modoServidor(); assert.deepEqual(a.erros, []);
});

/* ---------- Day streak, notificações e instalação ---------- */
test('Day streak: aparece no Hoje e no grupo, e sobe na hora com a leitura guardada sem internet', async () => {
  await db.relogio(new Date(Date.now() - 864e5).toISOString()); const x = await db.pessoa('Nilo'), y = await db.pessoa('Olívia'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const l = await db.livro(x, 'Iracema', 144); await db.le(x, l, 3);
  await db.relogio(new Date().toISOString()); const a = await aparelho(x); await a.le('Leia hoje para chegar a 2', '.streak'); assert.equal(a.texto('.streak b'), '1');
  srv.caiu = true; await a.toca('ler'); await a.toca('lerSoma', '5'); await a.toca('salvarLer'); await a.toca('fechar'); await a.le('2 dias seguidos lendo', '.streak'); srv.caiu = false; a.w.dispatchEvent(new a.w.Event('online')); await espera(() => !a.texto('#tela').includes('guardada aqui')); await a.le('2 dias seguidos lendo', '.streak');
  const b = await aparelho(y, {caminho: '/#grupo'}); await b.le('Day streak 2'); await b.le('Day streak 0'); await b.toca('pessoa', x); await b.le('Day streak 2', '#folha'); assert.deepEqual([...a.erros, ...b.erros], []);
});

// Um navegador com notificações de mentira. "reg" fica fora da página, como o service worker de verdade.
const comAvisos = (n, permissao = 'default', resposta = 'granted') => { const reg = {sub: null, vezes: 0}; reg.pushManager = {getSubscription: async () => reg.sub, subscribe: async o => { assert.equal(o.userVisibleOnly, true); assert.equal(o.applicationServerKey.length, 65); reg.vezes++; return reg.sub = {endpoint: `https://fcm.googleapis.com/fcm/send/${n}-${reg.vezes}`, options: {applicationServerKey: o.applicationServerKey}, getKey: k => new Uint8Array(k === 'auth' ? 16 : 65).fill(7), unsubscribe: async () => { reg.sub = null; return true; }}; }};
  return {reg, prepara: w => { w.PushManager = class {}; w.Notification = {permission: permissao, requestPermission: async () => w.Notification.permission = permissao = resposta}; Object.defineProperty(w.navigator, 'serviceWorker', {value: Object.assign(new w.EventTarget(), {getRegistration: async () => reg, register: async () => reg, ready: Promise.resolve(reg)})}); }}; };
const donos = async n => (await db.sql('select pessoa from privado.aparelhos where endereco like $1', [`%/${n}-%`])).map(x => x.pessoa);

test('notificações: liga com um toque, o amigo recebe, desliga e somem ao sair da conta', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Pilar'), y = await db.pessoa('Quim'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.livro(y, 'Macunaíma', 200);
  const cel = comAvisos('pilar'), a = await aparelho(x, {prepara: cel.prepara, memoria: {'lectio:instalarNao': 'true'}}); await a.le('Saber quando alguém lê'); assert.equal(cel.reg.vezes, 0); assert.deepEqual(await donos('pilar'), []); // nada antes do toque
  await a.toca('avisos'); await a.le('Notificações ligadas'); assert.deepEqual(await donos('pilar'), [x]); assert.ok(!a.texto('#tela').includes('Saber quando alguém lê'));
  srv.avisos.length = 0; const b = await aparelho(y); await b.le('Macunaíma'); await b.toca('ler'); await b.toca('lerSoma', '10'); await b.toca('salvarLer'); await espera(() => srv.avisos.length === 1, 'avisar'); assert.equal(srv.avisos[0].corpo, 'Leu 10 páginas de Macunaíma'); assert.deepEqual(srv.avisos[0].aparelhos.map(z => z.endereco), ['https://fcm.googleapis.com/fcm/send/pilar-1']);
  const a2 = await aparelho(x, {prepara: cel.prepara, memoria: a.memoria()}); await a2.toca('ir', 'perfil'); await espera(() => a2.el('avisos').getAttribute('aria-checked') === 'true', 'continuar ligado'); await a2.toca('avisos'); await espera(() => a2.el('avisos').getAttribute('aria-checked') === 'false'); assert.deepEqual(await donos('pilar'), []); assert.equal(cel.reg.sub, null);
  await a2.toca('avisos'); assert.deepEqual(await donos('pilar'), [x]); await a2.toca('sair'); await a2.toca('confirmado'); await a2.le('Esqueci minha senha'); assert.deepEqual(await donos('pilar'), []); assert.equal(cel.reg.sub, null);
  assert.deepEqual([...a.erros, ...b.erros, ...a2.erros], []);
});

test('notificações: outra conta no mesmo aparelho não herda; negadas e sem suporte dizem o que fazer', async () => {
  const x = await db.pessoa('Raul'), y = await db.pessoa('Sofia'); await db.grupo(x); await db.grupo(y); const cel = comAvisos('raul'), a = await aparelho(x, {prepara: cel.prepara, memoria: {'lectio:instalarNao': 'true'}}); await a.toca('avisos'); assert.deepEqual(await donos('raul'), [x]);
  const m = a.memoria(); delete m['lectio:sessao']; const b = await aparelho(y, {prepara: cel.prepara, memoria: m}); await espera(() => cel.reg.sub === null, 'desfazer'); await b.toca('ir', 'perfil'); assert.equal(b.el('avisos').getAttribute('aria-checked'), 'false');
  const neg = comAvisos('neg', 'default', 'denied'), c = await aparelho(x, {prepara: neg.prepara}); await c.toca('ir', 'perfil'); await c.toca('avisos'); await c.le('ficaram bloqueadas'); await c.le('Estão bloqueadas para o Lectio'); assert.ok(c.el('avisos').disabled); assert.equal(neg.reg.vezes, 0);
  const d = await aparelho(x); await d.toca('ir', 'perfil'); await d.le('Este navegador não recebe notificações'); assert.deepEqual([...a.erros, ...b.erros, ...c.erros, ...d.erros], []);
});

const agente = ua => w => Object.defineProperty(w.navigator, 'userAgent', {value: ua});
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1', AND = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
test('instalar: pedido do navegador quando existe; senão, os passos de cada lugar; some depois de instalado', async () => {
  const id = await db.pessoa('Tina'); const a = await aparelho(id, {prepara: agente(AND)}); await a.le('Lectio na tela do celular'); await a.toca('instalar'); await a.le('Adicionar à tela inicial', '#folha'); await a.toca('fechar');
  let pedidos = 0; const e = Object.assign(new a.w.Event('beforeinstallprompt', {cancelable: true}), {prompt(){ pedidos++; }, userChoice: Promise.resolve({outcome: 'accepted'})}); a.w.dispatchEvent(e); assert.ok(e.defaultPrevented);
  await a.toca('instalar'); await a.le('Instalando'); assert.equal(pedidos, 1); assert.equal(a.el('instalar'), undefined); await a.toca('ir', 'perfil'); assert.equal(a.el('instalar'), undefined);
  const i = await aparelho(null, {prepara: agente(IOS), caminho: '/#convite=0123456789abcdef0123'}); await i.toca('instalar'); await i.le('Adicionar à Tela de Início', '#folha'); await i.le('só chegam no Lectio aberto por esse ícone', '#folha');
  const p = await aparelho(id, {prepara: agente(IOS)}); await p.toca('ir', 'perfil'); await p.le('elas só chegam com o Lectio na tela do celular'); assert.ok(p.el('avisos').disabled);
  const z = await aparelho(null, {prepara: agente(IOS.replace(/Version.*/, 'Mobile/15E148 Instagram 400.0')), caminho: '/#convite=0123456789abcdef0123'}); await z.toca('instalar'); await z.le('dentro de outro app', '#folha'); await z.le('/lectio/#convite=0123456789abcdef0123', '#folha');
  const pronto = await aparelho(id, {prepara: w => { w.matchMedia = q => ({matches: /standalone/.test(q), addEventListener(){}}); }}); await pronto.le('Day streak'); assert.equal(pronto.el('instalar'), undefined); assert.deepEqual([...a.erros, ...i.erros, ...p.erros, ...z.erros, ...pronto.erros], []);
});

test('com as notificações ainda desligadas no projeto, nada delas aparece', async () => {
  srv.notificacoes = false; const cel = comAvisos('cedo'), id = await db.pessoa('Ugo'); await db.grupo(id); const a = await aparelho(id, {prepara: cel.prepara, memoria: {'lectio:instalarNao': 'true'}}); await a.le('Day streak'); assert.equal(a.el('avisos'), undefined);
  await a.toca('ir', 'perfil'); assert.equal(a.el('avisos'), undefined); assert.ok(a.el('instalar')); srv.notificacoes = true; assert.deepEqual(a.erros, []);
});

test('avatar: tocar no nome abre a escolha; o bicho aparece no lugar da inicial para o grupo; dá para voltar', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Wanda'), y = await db.pessoa('Zeca'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); await db.livro(x, 'Quincas Borba', 200);
  const a = await aparelho(x, {caminho: '/#perfil'}); await a.le('Escolher avatar'); assert.match(a.texto('#tela h1'), /Wanda/); assert.equal(a.d.querySelector('.topo .avatar').textContent, 'W');
  await a.toca('avatar'); await a.le('Seu avatar', '#folha'); const cabe = () => a.d.querySelectorAll('.bichos button').length; assert.equal(cabe(), 16); assert.ok(a.el('bicho', 'anao')); assert.equal(a.el('bicho', 'capivara'), undefined); assert.equal(a.el('bicho', '').getAttribute('aria-pressed'), 'true');
  await a.toca('grupoAvatar', '1'); assert.equal(cabe(), 16); assert.equal(a.el('bicho', 'anao'), undefined); await a.toca('bicho', 'capivara'); assert.equal(a.el('bicho', 'capivara').getAttribute('aria-pressed'), 'true'); await a.toca('salvarAvatar'); await a.le('Avatar salvo: capivara'); await a.le('Trocar avatar', '#tela'); assert.ok(a.d.querySelector('.topo .avatar svg'));
  const b = await aparelho(y, {caminho: '/#grupo'}); await b.le('Quincas Borba'); const linha = b.el('pessoa', x); assert.ok(linha.querySelector('.quem .avatar svg')); assert.ok(linha.querySelector('.quem .capa')); await b.toca('pessoa', x); assert.ok(b.d.querySelector('#folha .avatar.g svg')); assert.equal(b.el('avatar'), undefined); await b.toca('fechar');
  await b.toca('pessoa', y); await b.toca('avatar'); await b.le('Seu avatar', '#folha'); await b.toca('fechar'); // o próprio nome, na colocação
  await a.toca('avatar'); assert.equal(a.el('grupoAvatar', '1').getAttribute('aria-pressed'), 'true'); // abre no grupo do avatar atual
  await a.toca('grupoAvatar', '0'); await a.toca('bicho', 'bruxa'); await a.toca('salvarAvatar'); await a.le('Avatar salvo: bruxa');
  await a.toca('avatar'); assert.ok(a.el('bicho', 'bruxa')); await a.toca('bicho', ''); await a.toca('salvarAvatar'); await a.le('Voltou para a inicial'); assert.equal(a.d.querySelector('.topo .avatar').textContent, 'W'); assert.deepEqual([...a.erros, ...b.erros], []);
});

test('avatar: enquanto o banco não tem a novidade, fica tudo como antes', async () => {
  const id = await db.pessoa('Abel'); await db.grupo(id); const antes = await db.rpc(id, 'carregar', {}); delete antes.avatares;
  const a = await aparelho(id, {caminho: '/#perfil', prepara: w => { const f = w.fetch; w.fetch = async (u, o) => String(u?.url || u).includes('/rpc/carregar') ? new Response(JSON.stringify(antes), {headers: {'content-type': 'application/json'}}) : f(u, o); }}); await a.le('Abel'); assert.equal(a.el('avatar'), undefined); assert.equal(a.d.querySelector('.topo .avatar').textContent, 'A'); assert.deepEqual(a.erros, []);
});

/* ---------- post para as redes ---------- */
// O jsdom não desenha: aqui a tela de pintura é de mentira e anota os textos. A aparência é vista à parte.
const comPost = (envia = true) => { const p = {textos: [], enviados: [], baixados: []}; p.prepara = w => {
  const ctx = new Proxy({font: '', fillStyle: ''}, {get: (o, k) => k === 'measureText' ? s => ({width: [...s].length * (Number(/([\d.]+)px/.exec(o.font)?.[1]) || 10) * .5}) : k === 'fillText' ? s => p.textos.push(s) : k === 'createLinearGradient' ? () => ({addColorStop(){}}) : k === 'drawImage' ? () => { p.desenhos = (p.desenhos || 0) + 1; } : k in o ? o[k] : () => {}, set: (o, k, v) => (o[k] = v, true)});
  const C = w.HTMLCanvasElement.prototype; C.getContext = () => ctx; C.toDataURL = () => 'data:image/png;base64,AA=='; C.toBlob = function(f){ p.medida = [this.width, this.height]; f(new w.Blob([p.textos.join('|')], {type: 'image/png'})); };
  Object.defineProperty(w.HTMLImageElement.prototype, 'src', {set(v){ if (v.startsWith('data:image/svg')) setTimeout(() => this.onload?.()); else this.setAttribute('src', v); }, get(){ return this.getAttribute('src'); }});
  if (envia){ w.navigator.canShare = d => d.files?.length > 0; w.navigator.share = async d => { p.enviados.push(d); if (p.falha) throw Object.assign(new Error('x'), {name: p.falha}); }; }
  w.URL.createObjectURL = f => { p.baixados.push(f.name); return 'blob:x'; }; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = function(){ if (!this.download) assert.fail('link inesperado'); };
}; return p; };

test('post: sai do registro da leitura com a frase, sem mandar nada ao servidor nem ao mural', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Bento'), g = await db.grupo(x), l = await db.livro(x, 'Memórias Póstumas de Brás Cubas', 200); assert.ok(g && l);
  const p = comPost(), a = await aparelho(x, {prepara: p.prepara}); await a.le('Memórias'); await a.toca('ler'); await a.toca('lerSoma', '10'); await a.toca('postDaLeitura'); await a.le('Criar post', '#fTitulo'); assert.equal(a.d.querySelectorAll('.fundos button').length, 14); assert.equal(a.d.querySelectorAll('.tintas button').length, 11);
  await espera(() => [...a.d.querySelectorAll('[data-mini]')].every(i => i.src.startsWith('data:image/png')), 'amostras'); p.textos.length = 0; a.escreve('#postFrase', '"Ao verme que primeiro roeu"'); assert.ok(a.el('postEnviar').disabled); await espera(() => !a.el('postEnviar').disabled, 'imagem pronta'); assert.equal(p.textos.filter(t => t !== 'Lectio').slice(0, 9).join(' ').includes('“Ao verme que primeiro roeu”'), true); assert.ok(p.textos.includes('Lectio')); assert.ok(!p.textos.some(t => /hoje|streak/i.test(t)));
  assert.deepEqual(p.medida, [1080, 1920]); await a.toca('postTamanho', 'quadrado'); await espera(() => p.medida[1] === 1080 && !a.el('postEnviar').disabled); await a.toca('postModelo', 'ficha'); await a.le('Ficha da biblioteca', '#folha'); await a.le('a do modelo', '#folha'); await a.toca('postCor', 'mar'); await a.le('Cor: Mar', '#folha'); p.textos.length = 0; await a.toca('postVer', 'verPaginas'); await a.toca('postVer', 'verStreak'); await espera(() => p.textos.includes('10 páginas hoje · Day streak 1'), 'extras'); assert.ok(p.textos.some(t => /^\d{1,2} [A-Z]{3} \d{4}$/.test(t)), 'carimbo com o dia'); await espera(() => !a.el('postEnviar').disabled);
  await a.toca('postEnviar'); assert.equal(p.enviados.length, 1); assert.deepEqual(Object.keys(p.enviados[0]), ['files']); assert.equal(p.enviados[0].files[0].name, 'lectio-memorias-postumas-de-bras-cubas.png'); assert.equal(p.enviados[0].files[0].type, 'image/png');
  p.falha = 'AbortError'; await a.toca('postEnviar'); assert.ok(!a.texto('#aviso').includes('Não deu')); await a.toca('postBaixar'); assert.equal(p.baixados.length, 1);
  await a.toca('voltar'); await a.le('Registrar leitura', '#fTitulo'); assert.equal(a.d.querySelector('#trechoLer').value, ''); await a.toca('salvarLer'); await a.le('Criar post com uma frase', '#folha'); assert.equal((await db.sql('select 1 from public.trechos where pessoa = $1', [x])).length, 0); // a frase não foi ao mural
  await a.toca('postPronto'); await a.le('Criar post', '#fTitulo'); assert.match(a.d.querySelector('#postFrase').value, /Ao verme/); assert.equal(a.el('postModelo', 'ficha').getAttribute('aria-pressed'), 'true'); assert.equal(a.el('postCor', 'mar').getAttribute('aria-pressed'), 'true'); await a.toca('postCor', ''); assert.equal(a.el('postCor', '').getAttribute('aria-pressed'), 'true'); assert.equal(a.el('postTamanho', 'quadrado').getAttribute('aria-pressed'), 'true'); await a.le('Mostrar 10 páginas de hoje', '#folha'); assert.deepEqual(a.erros, []);
});

test('post: do meu trecho no mural, frase longa cortada com aviso, e sem envio de arquivo só dá para baixar', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Cora'), y = await db.pessoa('Davi'), g = await db.grupo(x); await db.rpc(y, 'entrar_no_grupo', {p_codigo: g.codigo}); const l = await db.livro(x, 'Vidas', 100), m = await db.livro(y, 'Outro', 100);
  const {randomUUID} = await import('node:crypto'); for (const [q, b, t] of [[x, l, 'palavra '.repeat(70).trim()], [y, m, 'trecho do Davi']]) await db.rpc(q, 'publicar_trecho', {p_id: randomUUID(), p_grupo: g.g, p_livro: b, p_trecho: t, p_pagina: 1});
  const p = comPost(false), a = await aparelho(x, {caminho: '/#mural', prepara: p.prepara}); await a.le('trecho do Davi'); assert.equal(a.d.querySelectorAll('[data-a=postDoMural]').length, 1); await a.toca('postDoMural'); await a.le('No post entram as primeiras 320', '#folha'); assert.equal(a.el('postEnviar'), undefined);
  await espera(() => !a.el('postBaixar').disabled); assert.ok(p.textos.some(t => t.endsWith('…”'))); await a.toca('postBaixar'); assert.deepEqual(p.baixados, ['lectio-vidas.png']); p.textos.length = 0; a.escreve('#postFrase', ''); await espera(() => p.textos.includes('Estou lendo')); assert.deepEqual(a.erros, []);
});

test('post: preferência antiga ou estranha não quebra, e o modelo Avatar usa o bicho da pessoa', async () => {
  await db.relogio(new Date().toISOString()); const x = await db.pessoa('Elza'); await db.grupo(x); await db.livro(x, 'Livro', 100); await db.rpc(x, 'salvar_avatar', {p_avatar: 'sapo'});
  const p = comPost(), a = await aparelho(x, {prepara: p.prepara, memoria: {'lectio:post': JSON.stringify({fundo: 'grifo', modelo: 'constructor', cor: 'toString', tamanho: 'story'})}}); await a.toca('ler'); await a.toca('lerSoma', '5'); await a.toca('postDaLeitura'); await a.le('Modelo: Estante', '#folha'); await espera(() => [...a.d.querySelectorAll('[data-mini]')].every(i => i.src.startsWith('data:image/png')), 'amostras');
  p.desenhos = 0; await a.toca('postModelo', 'avatar'); await espera(() => !a.el('postEnviar').disabled); assert.ok(p.desenhos >= 1); for (const c of ['noite', 'papel', 'sol']) await a.toca('postCor', c); await espera(() => !a.el('postEnviar').disabled); assert.deepEqual(a.erros, []);
});

test('aparência: a cor escolhida vale no app todo, fica no aparelho e não vai ao servidor', async () => {
  await db.relogio(sp(HOJE)); const n = await db.pessoa('Nara'); await db.grupo(n); const a = await aparelho(n); await a.le('Hoje são 10 páginas'); const raiz = a.d.documentElement, barra = x => [...x.d.querySelectorAll('meta[name=theme-color]')].map(m => m.content);
  assert.equal(raiz.dataset.cor, 'vinho'); assert.deepEqual(barra(a), ['#6b1238', '#410a24']);
  await a.toca('ir', 'perfil'); const marcada = () => [...a.d.querySelectorAll('[data-a=corApp][aria-pressed=true]')].map(e => e.dataset.v); assert.deepEqual(marcada(), ['vinho']);
  await a.toca('corApp', 'floresta'); assert.equal(raiz.dataset.cor, 'floresta'); assert.deepEqual(marcada(), ['floresta']); assert.deepEqual(barra(a), ['#014826', '#012c15']); assert.ok(a.el('avatar')); 
  await a.toca('modo', 'escuro'); assert.deepEqual(barra(a), ['#012c15', '#012c15']); assert.equal(raiz.style.colorScheme, 'dark');
  // Na próxima abertura a cor já vale antes do resto da página, e também na tela de entrada
  const b = await aparelho(null, {memoria: {'lectio:cor': '"floresta"', 'lectio:modo': '"claro"'}}); await b.le('Crie uma senha'); assert.equal(b.d.documentElement.dataset.cor, 'floresta'); assert.deepEqual(barra(b), ['#014826', '#014826']);
  const c = await aparelho(n, {memoria: {'lectio:cor': '"xadrez"'}}); await c.le('Hoje são 10 páginas'); assert.equal(c.d.documentElement.dataset.cor, 'vinho'); assert.deepEqual([...a.erros, ...b.erros, ...c.erros], []);
});

test('foto: desistir de escolher não fecha o registro nem perde o que foi escrito; o Esc na folha ainda fecha', async () => {
  await db.relogio(sp(HOJE)); const id = await db.pessoa('Otto'); await db.grupo(id); await db.livro(id, 'Vidas secas', 176); const a = await aparelho(id); await a.le('Hoje são 10 páginas');
  await a.toca('ler'); a.escreve('#valorLer', '12'); a.escreve('#trechoLer', 'Uma frase'); const folha = a.d.querySelector('#folha');
  a.d.querySelector('#foto').dispatchEvent(new a.w.Event('cancel', {bubbles: true})); assert.ok(folha.open); assert.equal(a.d.querySelector('#trechoLer').value, 'Uma frase'); assert.equal(a.d.querySelector('#valorLer').value, '12');
  folha.dispatchEvent(new a.w.Event('cancel', {cancelable: true})); assert.ok(!folha.open); assert.deepEqual(a.erros, []);
});
