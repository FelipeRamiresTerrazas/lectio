// Telas do Lectio. As regras e os pontos vêm prontos do banco; aqui só se mostra e se pede.
{
const $ = s => document.querySelector(s);
const plural = (n,um,varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const pgs = n => plural(n,'página','páginas');
const lista = nomes => nomes.length < 2 ? nomes.join('') : nomes.slice(0,-1).join(', ') + ' e ' + nomes.at(-1);
const SEMANA = ['seg','ter','qua','qui','sex','sáb','dom'];
const PANOS = ['#f4b9cb','#ee7f5f','#8fd0d2','#f5ead5','#c9b8ee','#f2a93b','#9fc3e8'];
const LISTAS = [['lendo','Lendo'],['fila','Próximos na fila'],['quero','Quero ler'],['terminei','Terminei'],['nao','Não terminei']];
const nomeLista = k => LISTAS.find(l => l[0] === k)[1];
const FRASES = [['Qui legit, vincit','Quem lê, vence'],['Festina lente','Apressa-te devagar'],['Ad astra per paginas','Às estrelas, pelas páginas']];
const PADRAO = {nome:'Primeiro desafio', meta:10, freq:5, semanas:4, trofeu:{medalha:'coruja', metal:'ouro', fita:'creme', frase:'Qui legit, vincit'}};
const uuid = () => crypto.randomUUID();
const instalado = () => matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
const {Avisos} = Dados;
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let S = null, EU = null, estado = 'abrindo', erroEntrada = '', semRede = false, ocupado = false, pedeInstalar = null;
let ui = {aba:'hoje', lista:'lendo', busca:'', pilha:[]}, modo = Guarda.le('modo') || 'auto', corApp = Aparencia.valida(Guarda.le('cor'));
const ent = {modo:null, nome:'', email:''}; // tela de entrada: o que já foi digitado (a senha nunca fica guardada)
let desfaz = null, relogio = 0, novo = false;

/* ---------- o que veio do servidor, arrumado para as telas ---------- */
function monta(j){
  const s = {...j, livros:Object.fromEntries(j.livros.map(b => [b.id,b])), meu:{}, estante:Object.fromEntries(LISTAS.map(([k]) => [k,[]]))};
  for (const e of j.estante){ s.meu[e.livro] = e; s.estante[e.lista].push(e.livro); }
  s.estante.terminei.reverse(); s.dias ??= {}; // uma cópia guardada por uma versão antiga não tem o campo
  // Leituras ainda no aparelho aparecem na hora, mas sem ponto: ponto só depois que o servidor confere.
  for (const x of Dados.minhaFila()){
    const e = s.meu[x.livro]; if (!e || x.ate <= e.pag || s.leituras.some(l => l.id === x.id)) continue;
    s.leituras.unshift({id:x.id, quem:j.eu, livro:x.livro, dia:diaNoFuso(x.quando, j.grupo?.fuso || 'America/Sao_Paulo'), de:e.pag, ate:x.ate, paginas:x.ate-e.pag, quando:x.quando, conta:true, pendente:true, fotoLocal:x.foto});
    if (diaNoFuso(x.quando, j.grupo?.fuso || 'America/Sao_Paulo') === j.hoje && !s.dias[j.eu]?.hoje) s.dias[j.eu] = {n:(s.dias[j.eu]?.n || 0) + 1, hoje:true};
    e.pag = x.ate; const para = x.ate === e.total ? 'terminei' : 'lendo';
    if (e.lista !== para){ s.estante[e.lista] = s.estante[e.lista].filter(id => id !== x.livro); s.estante[para].push(x.livro); e.lista = para; }
  }
  return s;
}
const pessoa = id => S.pessoas.find(p => p.id === id) || {id, nome:id === EU ? 'Você' : 'Alguém', cor:'#cccccc', pontos:[], seq:0};
const livro = id => S.livros[id] || {id, titulo:'Livro', autor:''};
const paginasDe = id => S.meu[id]?.total || 0;
const progresso = id => S.meu[id]?.pag || 0;
const listaDe = id => S.meu[id]?.lista;
const ativos = () => S.pessoas.filter(p => p.ativo);
const ehAdmin = p => p.ativo && (p.admin || S.grupo.todosAdmin || p.id === S.grupo.criador);
const euAdmin = () => !!S.grupo && ehAdmin(pessoa(EU));
const euCriador = () => S.grupo?.criador === EU;
const fimDe = d => somaDias(d.inicio, d.semanas*7 - 1);
const fase = () => !S.desafio ? 'nenhum' : S.desafio.encerrado ? 'encerrado' : S.hoje < S.desafio.inicio ? 'marcado' : 'valendo';
const pagsDia = (q,dia) => S.leituras.reduce((n,l) => n + (l.quem === q && l.dia === dia && !l.anulada && (l.conta || !S.grupo) ? l.paginas : 0), 0);
const metasSemana = (q,seg) => [0,1,2,3,4,5,6].filter(i => pagsDia(q, somaDias(seg,i)) >= S.desafio.meta).length;
const pontos = p => p.pontos.reduce((a,b) => a+b, 0);
function ranking(){
  const r = (fase() === 'encerrado' ? S.pessoas.filter(p => p.pontos.length) : ativos()).map(p => ({p, pts:pontos(p)})).sort((a,b) => b.pts - a.pts || a.p.nome.localeCompare(b.p.nome,'pt-BR'));
  r.forEach(x => x.pos = 1 + r.filter(y => y.pts > x.pts).length);
  return r;
}
const lugar = q => ranking().find(x => x.p.id === q) || {p:pessoa(q), pts:0, pos:0};
const trofeusDe = q => S.trofeus.filter(t => t.quem === q);
const linkConvite = () => `${RAIZ}#convite=${S.grupo.convite}`;
const leCodigo = t => (/convite=([0-9a-z]+)/i.exec(t)?.[1] || t).trim().toLowerCase();

/* ---------- formatos ---------- */
const diaCurto = s => { const d = data(s); return `${d.getDate()} ${d.toLocaleDateString('pt-BR',{month:'short'}).replace('.','')}`; };
const dia = s => s === S.hoje ? 'hoje' : s === somaDias(S.hoje,-1) ? 'ontem' : `${SEMANA[(data(s).getDay()+6)%7]}, ${diaCurto(s)}`;
// O bicho que a pessoa escolheu ou, enquanto não escolhe, a inicial. S.avatares só existe depois da migração lectio_avatares.
const bolinha = (p, bicho, cls='') => `<span class="avatar ${cls}" style="background:${esc(p.cor)}" aria-hidden="true">${temAvatar(bicho) ? desenhoAvatar(bicho) : esc([...p.nome][0].toUpperCase())}</span>`;
const bichoDe = id => S.avatares?.[id] || null;
const avatar = (q, cls) => bolinha(pessoa(q), bichoDe(q), cls);
const bt = (a,txt,cls='',v='',extra='') => `<button class="bt ${cls}" data-a="${a}" data-v="${esc(v)}" ${extra}>${txt}</button>`;
const icone = (a,n,rot,v='',extra='') => `<button class="redondo" data-a="${a}" data-v="${esc(v)}" aria-label="${esc(rot)}" ${extra}>${ic(n)}</button>`;
// Duas contas diferentes: o Day streak são dias seguidos com alguma leitura; a outra, semanas seguidas com a meta do grupo completa.
const diasDe = id => S.dias[id] || {n:0, hoje:false};
const streakTexto = id => `Day streak ${diasDe(id).n}`;
const semanasTexto = n => n ? `meta completa há ${plural(n,'semana','semanas')}` : '';
function streakVisual(){
  const {n,hoje} = diasDe(EU);
  return `<p class="streak ${n ? 'on' : ''}">${ic('fogo')}<b>${n}</b><span>Day streak<small>${hoje ? (n === 1 ? 'Você leu hoje' : `${n} dias seguidos lendo`) : n ? `Leia hoje para chegar a ${n + 1}` : 'Leia hoje para começar'}</small></span></p>`;
}
const falta = (n,um,varios) => `${n === 1 ? 'Falta' : 'Faltam'} ${plural(n,um,varios)}`;
const barra = (n,total) => `<span class="barra" style="display:block"><i style="width:${Math.min(100, n/total*100)}%"></i></span>`;

/* ---------- peças ---------- */
const escuro = () => modo === 'auto' ? matchMedia('(prefers-color-scheme:dark)').matches : modo === 'escuro';
const topo = () => `<div class="topo"><span class="marca">Lectio</span>${icone('modoRapido', escuro()?'sol':'lua', escuro()?'Mudar para modo claro':'Mudar para modo escuro')}<button class="redondo" data-a="ir" data-v="perfil" aria-label="Seu perfil">${avatar(EU)}</button></div>`;
const faixa = () => { const n = S.leituras.filter(l => l.pendente).length; return n ? `<p class="faixa">${n === 1 ? '1 leitura guardada aqui' : `${n} leituras guardadas aqui`}, esperando a internet</p>` : semRede ? '<p class="faixa">Sem internet: você vê a última cópia</p>' : ''; };

function semanaVisual(q){
  const seg = segunda(S.hoje), max = 2.3, alvo = 100/max, vale = ['valendo','encerrado'].includes(fase()), meta = S.desafio?.meta || 10;
  const cols = SEMANA.map((_,i) => {
    const d = somaDias(seg,i), n = pagsDia(q,d), ok = !vale || n >= meta, ehHoje = d === S.hoje;
    const h = n ? Math.min(100, n/(meta*max)*100) : alvo;
    const rot = `${SEMANA[i]}: ${d > S.hoje ? 'ainda não chegou' : n ? pgs(n) + (!vale ? '' : ok ? ', meta cumprida' : ', abaixo da meta') : 'sem leitura'}`;
    return `<div class="lombada ${n ? ok ? '' : 'falta' : 'vazia'} ${ehHoje?'hoje':''} ${ehHoje && novo && n?'cresceu':''}" style="height:${h}%;min-height:34px;background:${PANOS[i]}" role="img" aria-label="${rot}">${n?`<b>${n}</b><i></i>`:''}</div>`;
  }).join('');
  return `${vale ? `<p class="legenda">meta: ${pgs(meta)} por dia</p>` : ''}<div class="semana">${vale ? `<div class="regua" style="bottom:${alvo}%"></div>` : ''}${cols}</div>
  <div class="tabua"><div class="dias">${SEMANA.map((s,i) => somaDias(seg,i) === S.hoje ? '<b>hoje</b>' : `<span>${s}</span>`).join('')}</div></div>`;
}
function linhaRanking(x){
  const {p,pts,pos} = x, b = p.livro && livro(p.livro), d = S.desafio;
  const fio = d ? p.pontos.map((n,s) => Array.from({length:d.freq},(_,i) => `<i class="${i<n?'on':''} ${s && !i?'corte':''}"></i>`).join('')).join('') : '';
  return `<li><button class="lugar ${p.id===EU?'eu':''}" data-a="pessoa" data-v="${p.id}"><span class="pos" aria-label="${pts?`${pos}º lugar`:'sem pontos ainda'}">${pts?pos+'º':'·'}</span><span class="quem">${avatar(p.id)}${b ? capa(b,18) : ''}</span><span><strong>${esc(p.nome)}<small>${streakTexto(p.id)}</small></strong><small class="uma">${b ? esc(b.titulo) : 'sem livro aberto'}</small>${p.seq ? `<small class="uma">${semanasTexto(p.seq)}</small>` : ''}<span class="fio" aria-hidden="true">${fio}</span></span><span class="pts">${pts}<small>${pts===1?'ponto':'pontos'}</small></span></button></li>`;
}
function livroLinha(id, sub, a='livro'){
  const b = livro(id), n = progresso(id), t = paginasDe(id);
  return `<button class="livro" data-a="${a}" data-v="${esc(id)}">${capa(b,72)}<span><h3>${esc(b.titulo)}</h3><small>${esc(b.autor)}</small>${sub ?? (n ? `${barra(n,t)}<small>página ${n} de ${t}</small>` : `<br><small>${pgs(t)}</small>`)}</span></button>`;
}
function ato(l, comAcoes){
  const p = pessoa(l.quem), b = livro(l.livro), url = l.fotoLocal || (l.foto && Dados.foto(l.foto));
  let acao = '';
  if (comAcoes && !l.pendente && l.conta && euAdmin() && l.anulada) acao = bt('restaurar','Restaurar','texto',l.id);
  else if (comAcoes && !l.anulada && l.quem === EU) acao = bt('apagar','Apagar','texto',l.id);
  else if (comAcoes && !l.anulada && euAdmin() && l.conta) acao = bt('anular','Anular','texto',l.id);
  return `<li>${comAcoes ? '' : avatar(l.quem)}<span class="cresce"><span class="${l.anulada?'anulada':''}">${comAcoes ? `<b>${pgs(l.paginas)}</b>` : `<b>${esc(p.nome)}</b> leu ${pgs(l.paginas)}`}</span><br><small>${dia(l.dia)}, da ${l.de} à ${l.ate}, ${esc(b.titulo)}</small>${l.pendente ? '<br><span class="pendente">esperando a internet</span>' : l.depois ? '<br><small>feita sem internet, enviada depois</small>' : ''}${l.anulada?`<br><small>Anulada por ${esc(pessoa(l.anulada.por).nome)}${l.anulada.motivo?`: ${esc(l.anulada.motivo)}`:''}</small>`:''}${url?`<br><button data-a="verFoto" data-v="${l.id}" aria-label="Abrir foto da leitura"><img src="${esc(url)}" alt="Foto da leitura" style="max-width:96px;border-radius:8px;margin-top:6px;display:block"></button>`:''}</span>${acao}</li>`;
}
const semGrupo = () => `<div class="bloco"><h2>Leia com seus amigos</h2><p>Crie um grupo e mande o link, ou entre com o convite que você recebeu.</p>${bt('novoGrupo','Criar grupo','vinho largo')}${bt('tenhoConvite','Tenho um convite','fino largo')}</div>`;
// Onde a pessoa está decide como se instala. Dentro do Instagram, do WhatsApp e afins não dá: antes é preciso abrir no navegador.
const dentroDeApp = /Instagram|FBAN|FBAV|FB_IAB|Line\/|WhatsApp|; wv\)/.test(navigator.userAgent) || (iphone && !instalado() && !/Safari\//.test(navigator.userAgent));
const podeInstalar = () => !instalado() && !Guarda.le('instalado');
const botaoInstalar = cls => podeInstalar() ? bt('instalar',`${ic('celular')}Pôr na tela do celular`,cls) : '';
const enderecoApp = () => { const c = Guarda.le('convite'); return RAIZ + (c ? '#convite=' + c : ''); };
function passosInstalar(){
  const so = l => `<ol class="passos">${l.map(x => `<li><span>${x}</span></li>`).join('')}</ol>`;
  if (dentroDeApp) return `<p>Você abriu o Lectio dentro de outro app, e daqui não dá para instalar.</p>${so(['Copie o endereço no botão abaixo.', `Abra o ${iphone ? 'Safari' : 'Chrome'} e cole o endereço.`, 'Lá, toque de novo em “Pôr na tela do celular”.'])}`;
  if (iphone) return `${so(['Toque em <b>Compartilhar</b>, o quadrado com a seta para cima. Se não aparecer, procure no menu dos três pontinhos.', 'Escolha <b>Adicionar à Tela de Início</b> e confirme.', 'Abra o Lectio pelo ícone novo e entre com a mesma conta.'])}${window.LECTIO.notificacoes ? '<p class="fraco">No iPhone, as notificações só chegam no Lectio aberto por esse ícone.</p>' : ''}`;
  if (/Android/.test(navigator.userAgent)) return `${so(['Abra o menu do navegador, os três pontinhos.', 'Escolha <b>Adicionar à tela inicial</b> ou <b>Instalar app</b>.', 'Confirme e abra o Lectio pelo ícone novo.'])}<p class="fraco">Se já instalou, é só abrir pelo ícone.</p>`;
  return `<p>Abra este endereço no celular e toque em “Pôr na tela do celular”. No computador, o Chrome e o Edge mostram o botão de instalar na barra de endereço.</p>`;
}
function cartaoAvisos(){
  if (!S.grupo || Guarda.le('avisosNao') || Avisos.situacao(iphone, instalado()) !== 'desligados') return '';
  return `<section class="bloco"><h2>Saber quando alguém lê</h2><p>Receba uma notificação quando um amigo do grupo registrar uma leitura.</p>${bt('avisos','Ligar notificações','vinho largo')}${bt('avisosNao','Agora não','texto largo')}</section>`;
}
function secaoAparelho(){
  const s = Avisos.situacao(iphone, instalado()), liga = ['ligados','desligados'].includes(s);
  const nota = {ligados:'Chega uma quando alguém do grupo registra uma leitura, no máximo uma por hora de cada pessoa.', desligados:'Uma quando alguém do grupo registra uma leitura.', bloqueados:`Estão bloqueadas para o Lectio neste aparelho. Para receber, libere nas ${iphone ? 'Notificações dos Ajustes do iPhone' : 'configurações do site, no navegador, ou nas notificações do app, nos ajustes do celular'}.`, instalar:'No iPhone, elas só chegam com o Lectio na tela do celular.', nao:'Este navegador não recebe notificações.'}[s];
  if (s === 'embreve') return podeInstalar() ? `<section class="sec"><h2>Neste aparelho</h2>${botaoInstalar('fino largo')}</section>` : '';
  return `<section class="sec"><h2>Neste aparelho</h2><button class="chave" role="switch" aria-checked="${s === 'ligados'}" data-a="avisos" ${liga ? '' : 'disabled'}><span><b>Notificações</b><br><small>${nota}</small></span></button>${botaoInstalar('fino largo')}</section>`;
}
function cartaoInstalar(){
  if (!podeInstalar() || Guarda.le('instalarNao')) return cartaoAvisos();
  return `<section class="bloco"><h2>Lectio na tela do celular</h2><p>Fica com ícone próprio e abre como um app, sem a barra do navegador.</p>${botaoInstalar('vinho largo')}${bt('instalarNao','Agora não','texto largo')}</section>`;
}

/* ---------- entrada ---------- */
const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const erroE = () => `<p class="erro" id="erroE" role="alert">${esc(erroEntrada)}</p>`;
const cEmail = () => `<div class="pilha"><label for="eEmail">E-mail</label><input id="eEmail" name="email" type="email" value="${esc(ent.email)}" data-i="ent" data-c="email" autocomplete="username" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="254" required aria-describedby="erroE"></div>`;
const cSenha = (rot, nova) => `<div class="pilha"><label for="eSenha">${rot}</label><div class="senha"><input id="eSenha" name="password" type="password" autocomplete="${nova ? 'new' : 'current'}-password" autocapitalize="none" spellcheck="false" maxlength="72" ${nova ? 'minlength="8"' : ''} required aria-describedby="erroE${nova ? ' dSenha' : ''}"><button type="button" data-a="verSenha" aria-pressed="false" aria-label="Mostrar a senha">Mostrar</button></div>${nova ? `<small id="dSenha">Pelo menos 8 caracteres.${window.LECTIO.enviaEmail ? '' : ' Guarde bem: por enquanto não dá para recuperar a senha.'}</small>` : ''}</div>`;
const formE = (dentro, botao) => `<form id="formE" class="pilha" novalidate>${dentro}${erroE()}<button class="bt cheio largo">${botao}</button></form>`;
const escolhas = m => `<div class="seg" role="group" aria-label="Como entrar">${[['criar','Criar conta'],['entrar','Entrar']].map(([k,t]) => `<button data-a="modoE" data-v="${k}" aria-pressed="${k === m}">${t}</button>`).join('')}</div>`;
const comGoogle = () => `<p class="ou"><span>ou</span></p><button class="google" data-a="google">${G}<span>Continuar com o Google</span></button>`;
const titulo = t => `<h2 id="tituloE" tabindex="-1">${t}</h2>`;
const modoAtual = () => ent.modo || (Guarda.le('conta') ? 'entrar' : 'criar'); // quem já entrou neste aparelho vê “Entrar” primeiro
const entradas = {
  criar: () => `${escolhas('criar')}${formE(`<div class="pilha"><label for="eNome">Seu nome</label><input id="eNome" name="name" type="text" value="${esc(ent.nome)}" data-i="ent" data-c="nome" autocomplete="name" maxlength="40" required aria-describedby="erroE"></div>${cEmail()}${cSenha('Crie uma senha', true)}`, 'Criar conta')}${comGoogle()}<small>O grupo vê seu nome, o que você está lendo e suas leituras. Seu e-mail e as outras listas ficam só com você.</small>`,
  entrar: () => `${escolhas('entrar')}${formE(`${cEmail()}${cSenha('Senha')}`, 'Entrar')}<div>${bt('modoE','Esqueci minha senha','texto','esqueci')}</div>${comGoogle()}`,
  esqueci: () => window.LECTIO.enviaEmail
    ? `${titulo('Trocar a senha')}<p>Digite o e-mail da sua conta. Vamos mandar um link para você escolher outra senha.</p>${formE(cEmail(), 'Mandar o link')}<div>${bt('modoE','Voltar','texto','entrar')}</div>`
    : `${titulo('Ainda não dá para trocar a senha')}<p>O Lectio ainda não envia e-mails, então não consegue mandar o link para uma senha nova. Fale com quem te convidou.</p>${bt('modoE','Voltar','cheio largo','entrar')}`,
  linkSenha: () => `${titulo('Veja seu e-mail')}<p>Se existe uma conta com <b class="link">${esc(ent.email)}</b>, o link chega em alguns minutos. Ele abre o Lectio para você escolher a senha nova.</p>${erroE()}${bt('modoE','Voltar','cheio largo','entrar')}<div>${bt('modoE','Mandar de novo','texto','esqueci')}</div>`,
  confira: () => `${titulo('Confirme seu e-mail')}<p>Abra o link que mandamos para <b class="link">${esc(ent.email)}</b>. Depois é só entrar aqui.</p><p>Não chegou? Veja também o spam. Se você já tinha uma conta com esse e-mail, entre com ela: nesse caso não mandamos nada.</p>${erroE()}${bt('modoE','Já confirmei, entrar','cheio largo','entrar')}<div class="linhaflex" style="flex-wrap:wrap">${bt('reenviar','Mandar de novo','texto')}${bt('modoE','Usar outro e-mail','texto','criar')}</div>`,
  nova: () => `${titulo('Escolha uma senha nova')}${formE(`<input name="email" type="email" value="${esc(Dados.email || '')}" autocomplete="username" readonly hidden>${cSenha('Senha nova', true)}`, 'Salvar e entrar')}`,
};
function modoEntrada(m, erro = ''){ ent.modo = m; erroEntrada = erro; pinta(); scrollTo(0,0); ($('#tituloE') || $(`[data-a=modoE][data-v="${m}"]`))?.focus({preventScroll:true}); }
function falhaCampo(id, m){ $('#erroE').textContent = m; const e = $('#' + id); e.setAttribute('aria-invalid','true'); e.focus(); }
async function enviaEntrada(){
  const modo = modoAtual(), v = id => $('#' + id)?.value ?? null, nome = v('eNome')?.trim(), email = v('eEmail')?.trim(), senha = v('eSenha');
  erroEntrada = ''; $('#erroE').textContent = ''; document.querySelectorAll('#formE [aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  if (nome === '') return falhaCampo('eNome','Escreva seu nome. É assim que o grupo vai ver você.');
  if (email != null && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return falhaCampo('eEmail', email ? 'Esse e-mail parece incompleto.' : 'Escreva seu e-mail.');
  if (senha === '') return falhaCampo('eSenha', modo === 'entrar' ? 'Escreva sua senha.' : 'Escolha uma senha.');
  if (senha != null && modo !== 'entrar' && senha.length < 8) return falhaCampo('eSenha','A senha precisa ter pelo menos 8 caracteres.');
  if (email != null) ent.email = email; if (nome) ent.nome = nome;
  let entrou = false;
  await faz(async () => {
    try{
      if (modo === 'criar'){ entrou = await Dados.criaConta(nome, email, senha); if (!entrou) modoEntrada('confira'); }
      else if (modo === 'entrar'){ await Dados.entraEmail(email, senha); entrou = true; }
      else if (modo === 'esqueci'){ await Dados.pedeSenha(email); modoEntrada('linkSenha'); }
      else if (modo === 'nova'){ await Dados.trocaSenha(senha); entrou = true; }
    }catch(e){
      if (e.codigo === 'email_not_confirmed') return modoEntrada('confira');
      if (e.codigo === 'invalid_credentials') $('#eSenha').setAttribute('aria-invalid','true');
      throw e;
    }
  });
  if (entrou) return abreApp(); // fora do faz: o convite guardado faz o próprio pedido
}

/* ---------- telas ---------- */
const entrada = () => `<div class="entrada"><div class="miolo"><div class="lombadas" aria-hidden="true">${[62,100,78,46,88,70,55].map((h,i) => `<div class="lombada" style="height:${h}%;background:${PANOS[i]}"><i></i></div>`).join('')}</div><p class="pe">${Guarda.le('convite') ? 'Você recebeu um convite. Crie sua conta ou entre para ver o grupo.' : 'Desafio de leitura entre amigos.'}</p><h1>Lectio</h1>
  ${estado === 'abrindo' ? '<p>Abrindo…</p>' : estado === 'parado' ? `<p role="alert">${esc(erroEntrada)}</p>${bt('tentar','Tentar de novo','cheio largo')}` : `${entradas[modoAtual()]()}${botaoInstalar('fino largo')}`}</div></div>`;

const telas = {
  hoje(){
    const d = S.desafio, f = fase(), n = pagsDia(EU,S.hoje), eu = lugar(EU); let titulo, sub;
    if (f === 'valendo'){
      const resta = d.meta - n, feitas = metasSemana(EU, segunda(S.hoje));
      titulo = resta > 0 ? (n ? `${falta(resta,'página','páginas')} hoje` : `Hoje são ${pgs(d.meta)}`) : 'Meta de hoje cumprida';
      sub = feitas >= d.freq ? `Semana completa: ${d.freq} de ${d.freq} metas. O resto da semana é folga.` : `${feitas} de ${d.freq} metas nesta semana, que vai até domingo.`;
    } else {
      titulo = f === 'encerrado' ? 'Desafio encerrado' : f === 'marcado' ? `Começa ${dia(d.inicio)}` : n ? `${pgs(n)} hoje` : 'O que você vai ler hoje?';
      sub = f === 'encerrado' ? 'Os pontos fecharam. Você pode seguir lendo.' : f === 'marcado' ? `${esc(d.nome)}: ${pgs(d.meta)} por dia. O que você ler antes não pontua.` : S.grupo ? 'O grupo ainda não tem desafio. Suas leituras ficam registradas.' : 'Suas leituras ficam registradas, com ou sem grupo.';
    }
    const atos = S.leituras.filter(l => l.conta || !S.grupo).slice(0,5), r = S.grupo ? ranking() : [], lendo = S.estante.lendo;
    const topoPts = r[0]?.pts, junto = r.filter(x => x.pos === eu.pos && x.p.id !== EU).map(x => x.p.nome);
    const frase = !topoPts ? 'Ninguém pontuou ainda' : eu.pos === 1 ? (junto.length ? `Você está em 1º, com ${esc(lista(junto))}` : 'Você está em 1º') : eu.pos ? `Você está em ${eu.pos}º, a ${plural(topoPts-eu.pts,'ponto','pontos')} do 1º` : 'Você entrou depois deste desafio';
    return `<header class="campo"><div class="dentro">${topo()}<div class="heroi dois"><div class="txt pilha"><h1>${titulo}</h1><p>${sub}</p>${streakVisual()}<div>${f === 'encerrado' ? bt('resultado','Ver resultado','cheio') : bt('ler',`${ic('mais')}Registrar leitura`,'cheio')}</div></div><div class="pilha">${semanaVisual(EU)}</div></div></div></header>${faixa()}
    <div class="corpo dois">
      ${S.grupo ? '' : `<section class="sec">${semGrupo()}</section>`}
      <section class="sec"><header><h2>Lendo agora</h2>${bt('ir','Ver estante','texto','estante')}</header>${lendo.length ? lendo.slice(-3).reverse().map(id => livroLinha(id)).join('') : `<div class="bloco"><p>Nenhum livro aberto. Busque um título e comece.</p>${bt('buscar','Buscar livro','fino')}</div>`}</section>
      ${f === 'valendo' || f === 'encerrado' ? `<section class="sec"><header><h2>Colocação</h2>${bt('ir','Ver todos','texto','grupo')}</header><p>${frase}.</p><ol>${r.slice(0, Math.max(3, r.findIndex(x => x.p.id === EU)+1)).map(linhaRanking).join('')}</ol></section>` : ''}
      ${cartaoInstalar()}
      ${atos.length ? `<section class="sec"><h2>${S.grupo ? 'Últimas leituras do grupo' : 'Suas últimas leituras'}</h2><ul class="atos">${atos.map(l => ato(l)).join('')}</ul></section>` : ''}
    </div>`;
  },
  grupo(){
    if (!S.grupo) return `<header class="campo"><div class="dentro" style="padding-bottom:22px">${topo()}<h1>Grupo</h1></div></header>${faixa()}<div class="corpo" style="max-width:720px">${semGrupo()}</div>`;
    const d = S.desafio, f = fase(), gente = ativos(), adm = euAdmin(), admins = gente.filter(ehAdmin).map(p => p.nome);
    const sem = d ? Math.min(d.semanas, Math.floor(entre(d.inicio,S.hoje)/7)+1) : 0, resta = d ? entre(S.hoje, fimDe(d)) : 0;
    const quando = f === 'encerrado' ? `Encerrado em ${diaCurto(fimDe(d))}` : f === 'marcado' ? `Começa ${dia(d.inicio)}` : f === 'valendo' ? `Semana ${sem} de ${d.semanas}. ${resta ? falta(resta,'dia','dias') : 'Último dia'}.` : adm ? 'Escolha a meta e o troféu para começar.' : 'Um admin ainda vai preparar o desafio.';
    const px = S.proximo, livre = f === 'encerrado' || f === 'nenhum';
    const outros = S.grupos.length > 1 ? `<div class="abas" role="group" aria-label="Seus grupos">${S.grupos.map(g => `<button class="chip" style="border-color:#ffffff80" data-a="trocaGrupo" data-v="${g.id}" aria-pressed="${g.id===S.grupo.id}">${esc(g.nome)}</button>`).join('')}</div>` : '';
    return `<header class="campo"><div class="dentro">${topo()}${outros}<div class="heroi dois"><div class="txt pilha"><small>${esc(S.grupo.nome)}, ${plural(gente.length,'leitor','leitores')}</small><h1>${d ? esc(d.nome) : 'Sem desafio ainda'}</h1><p>${quando}</p>${adm && gente.length === 1 ? `<div>${bt('convidar',`${ic('convite')}Convidar amigos`,'cheio')}</div>` : ''}</div>
      ${d ? `<div class="trofeu">${medalha(d.trofeu,150)}${d.trofeu.frase ? `<q>${esc(d.trofeu.frase)}</q>` : ''}<small>${f === 'encerrado'?'Troféu entregue':'O troféu de quem terminar em 1º. No empate, todos ganham.'}</small>${adm && f !== 'encerrado' ? bt('trofeu','Editar troféu','fino','atual') : ''}${f === 'encerrado' ? bt('resultado','Ver resultado','cheio') : ''}</div>` : '<div style="height:10px"></div>'}</div></div></header>${faixa()}
    <div class="corpo lar">
      <section class="sec"><header><h2>${f === 'valendo' || f === 'encerrado' ? 'Colocação' : 'Quem está no grupo'}</h2>${adm && gente.length > 1 ? bt('convidar','Convidar','texto') : ''}</header><ol>${ranking().map(linhaRanking).join('')}</ol><small>${f === 'valendo' || f === 'encerrado' ? 'Cada traço é um ponto possível. ' : ''}Toque em alguém para ver o livro e as leituras.</small></section>
      <div class="pilha" style="gap:34px">
      ${d ? `<section class="sec"><h2>Regras</h2><ul class="regras bloco" style="gap:0"><li><b>${d.meta}</b><span>${d.meta === 1 ? 'página por dia cumpre' : 'páginas por dia cumprem'} a meta</span></li><li><b>${d.freq}×</b><span>por semana, no máximo ${plural(d.freq,'ponto','pontos')}</span></li><li><b>1</b><span>ponto por meta cumprida; ler mais não rende pontos extras</span></li><li><span style="width:38px">${ic('cadeado')}</span><small>${f === 'marcado' ? `Meta e pontuação travam em ${diaCurto(d.inicio)}.` : `Meta e pontuação travaram quando o desafio começou, em ${diaCurto(d.inicio)}.`}</small></li></ul>${adm && f === 'marcado' ? bt('editarMarcado','Editar desafio','fino') : ''}</section>` : ''}
      <section class="sec"><h2>${d ? 'Próximo desafio' : 'Desafio'}</h2>${px ? `<div class="bloco"><div class="linhaflex">${medalha(px.trofeu,64)}<div><h3>${esc(px.nome)}</h3><small>${pgs(px.meta)} por dia, ${px.freq}× por semana, ${plural(px.semanas,'semana','semanas')}</small></div></div>${adm ? `<div class="linhaflex" style="flex-wrap:wrap">${livre ? bt('comecar','Escolher início','vinho') : ''}${bt('novoDesafio','Editar','fino')}</div>` : ''}${livre?'':'<small>Um admin dá o início quando o atual terminar.</small>'}</div>` : `<div class="bloco"><p>${adm ? 'Escolha a meta, a duração e o troféu.' : 'Um admin ainda vai preparar.'}</p>${adm ? bt('novoDesafio','Preparar desafio',d ? 'fino' : 'vinho') : ''}</div>`}</section>
      <section class="sec"><h2>Admins</h2><p>${admins.length === gente.length && gente.length > 1 ? 'Todos no grupo são admins.' : `${esc(lista(admins))} ${admins.length>1?'cuidam':'cuida'} do desafio, das pessoas e da mediação.`}</p><div>${bt('admin',`${ic('engrenagem')}${adm?'Administrar grupo':'Ver quem é admin'}`,'fino')}</div></section></div>
    </div>`;
  },
  mural(){
    return `<header class="campo"><div class="dentro" style="padding-bottom:22px">${topo()}<div class="pilha"><h1>Mural de trechos</h1><p>O que o grupo marcou nos livros.</p>${S.grupo ? `<div>${bt('trecho',`${ic('marca')}Compartilhar trecho`,'cheio')}</div>` : ''}</div></div></header>${faixa()}
    <div class="corpo" style="max-width:720px"><section>${!S.grupo ? semGrupo() : S.trechos.map(postHtml).join('') || '<p>Ninguém compartilhou nada ainda.</p>'}</section></div>`;
  },
  estante(){
    return `<header class="campo"><div class="dentro" style="padding-bottom:22px">${topo()}<h1>Sua estante</h1></div></header>${faixa()}
    <div class="corpo" style="max-width:820px"><section class="sec"><div class="busca">${ic('busca')}<input type="search" id="busca" data-i="busca" value="${esc(ui.busca)}" placeholder="Buscar por título ou autor" aria-label="Buscar livro por título ou autor" autocomplete="off" enterkeyhint="search"></div><div id="resultados" class="pilha" style="gap:20px">${estanteMiolo()}</div></section></div>`;
  },
  perfil(){
    const p = pessoa(EU), eu = S.grupo ? lugar(EU) : null, ts = trofeusDe(EU);
    return `<header class="campo"><div class="dentro" style="padding-bottom:26px">${topo()}<div class="pilha">${S.avatares ? `<h1><button class="meunome" data-a="avatar">${avatar(EU,'g')}<span>${esc(p.nome)}<small>${bichoDe(EU) ? 'Trocar avatar' : 'Escolher avatar'}</small></span></button></h1>` : `<h1>${esc(p.nome)}</h1>`}<p>${eu && S.desafio ? `${eu.pts?`${eu.pos}º lugar com `:''}${plural(eu.pts,'ponto','pontos')}. ` : ''}${pgs(S.minhasPaginas)} registradas. ${streakTexto(EU)}${p.seq ? `, ${semanasTexto(p.seq)}` : ''}.</p></div></div></header>${faixa()}
    <div class="corpo dois">
      <section class="sec"><h2>Aparência</h2><div class="seg" role="group" aria-label="Claro ou escuro">${[['auto','Aparelho'],['claro','Claro'],['escuro','Escuro']].map(([v,t]) => `<button data-a="modo" data-v="${v}" aria-pressed="${modo===v}">${t}</button>`).join('')}</div><div class="opcoes quatro cores" role="group" aria-label="Cor do app">${Aparencia.CORES.map(([v,t,topo]) => `<button data-a="corApp" data-v="${v}" aria-pressed="${corApp===v}"><i class="cor" style="background:${topo}"></i>${t}</button>`).join('')}</div><small>Só muda neste aparelho.</small></section>
      <section class="sec"><h2>Troféus</h2>${ts.length ? `<div class="opcoes" style="grid-template-columns:repeat(2,minmax(0,1fr))">${ts.map(trofeuGanho).join('')}</div>` : '<div class="bloco"><p>Seu primeiro troféu aparece aqui quando você terminar um desafio em 1º.</p></div>'}</section>
      <section class="sec"><h2>Suas leituras</h2><ul class="atos">${historico(EU,10)}</ul></section>
      <section class="sec"><h2>Grupos</h2>${S.grupos.length ? `<ul class="atos">${S.grupos.map(g => `<li><span class="cresce">${esc(g.nome)}</span>${g.id === S.grupo.id ? '<small>aberto agora</small>' : bt('trocaGrupo','Abrir','texto',g.id)}</li>`).join('')}</ul>` : ''}<div class="linhaflex" style="flex-wrap:wrap">${bt('novoGrupo','Criar grupo','fino')}${bt('tenhoConvite','Tenho um convite','fino')}</div></section>
      ${secaoAparelho()}
      <section class="sec"><h2>Conta</h2><p class="fraco">${esc(Dados.email || '')}</p><div class="linhaflex" style="flex-wrap:wrap">${bt('meuNome','Mudar nome','fino')}${bt('sair','Sair da conta','texto')}</div></section>
    </div>`;
  },
};
const historico = (q,n) => S.leituras.filter(l => l.quem === q).slice(0,n).map(l => ato(l,true)).join('') || '<li>Nenhuma leitura ainda.</li>';
const trofeuGanho = t => `<div class="bloco trofeu">${medalha(t.trofeu,104)}<b>${esc(t.desafio)}</b><small>${esc(t.trofeu.frase)}</small><small>${diaCurto(t.dia)} de ${t.dia.slice(0,4)}</small></div>`;

function postHtml(p){
  const b = livro(p.livro), meu = p.gostei.includes(EU), pode = p.quem === EU || euAdmin();
  return `<article class="post"><div class="linhaflex">${avatar(p.quem)}<div class="cresce"><b>${esc(pessoa(p.quem).nome)}</b><br><small>${dia(p.dia)}, ${esc(b.titulo)}${p.pag?`, p. ${p.pag}`:''}</small></div>${capa(b,34)}</div>
  <blockquote class="trecho"><mark>${esc(p.trecho)}</mark></blockquote>${p.texto?`<p>${esc(p.texto)}</p>`:''}
  <div class="acoes"><button class="bt" data-a="gostar" data-v="${p.id}" aria-pressed="${meu}" aria-label="Marcar trecho, ${p.gostei.length} marcaram">${ic('marca')}${p.gostei.length||'Marcar'}</button>${bt('comentar',`${ic('mural')}${p.com.length ? plural(p.com.length,'comentário','comentários') : 'Comentar'}`,'',p.id)}${p.quem === EU ? bt('postDoMural','Criar post','',p.id) : ''}${pode ? bt('apagarPost','Apagar','',p.id) : ''}</div>
  ${p.com.slice(-2).map(c => `<div class="fala"><b>${esc(pessoa(c.quem).nome)}</b><p>${esc(c.texto)}</p></div>`).join('')}</article>`;
}

/* ---------- busca de livros ---------- */
let catalogo = {q:'', livros:[], falta:null, indo:false}, esperaBusca = 0, vezBusca = 0;
function naEstante(q){
  const ps = limpa(q).split(/\s+/).filter(Boolean); if (!ps.length) return [];
  return Object.keys(S.meu).filter(id => { const t = limpa(livro(id).titulo+' '+livro(id).autor); return ps.every(x => t.includes(x)); }).slice(0,6);
}
function procura(q, mostra){ // espera a pessoa parar de digitar
  clearTimeout(esperaBusca); q = q.trim(); const vez = ++vezBusca;
  if (q.length < 3 || q === catalogo.q){ catalogo.indo = false; return; }
  catalogo = {q:'', livros:[], falta:null, indo:true};
  esperaBusca = setTimeout(async () => { const r = await Dados.busca(q); if (vez !== vezBusca) return; /* já digitou outra coisa */ catalogo = {q, livros:r.livros || [], falta:r.falta, fonte:r.fonte, indo:false}; mostra(); }, 600);
}
const AVISOS = {rede:'Sem internet, a busca no catálogo não funciona.', chave:'A busca no catálogo ainda não foi ligada.', cota:'O catálogo está com buscas demais agora. Tente de novo daqui a pouco.', catalogo:'O catálogo não respondeu agora.'};
function resultados(q, a){
  const meus = naEstante(q), tem = new Set(meus.map(id => chaveLivro(livro(id)))), fora = catalogo.q === q.trim() ? catalogo.livros.filter(b => !tem.has(chaveLivro(b))) : [];
  return `${meus.map(id => livroLinha(id, `<br><small>${pgs(paginasDe(id))}, em “${nomeLista(listaDe(id))}”</small>`, a)).join('')}
  ${fora.map(b => `<button class="livro" data-a="doCatalogo" data-v="${catalogo.livros.indexOf(b)}">${capa(b,72)}<span><h3>${esc(b.titulo)}</h3><small>${esc(b.autor || 'Autor não informado')}<br>${[b.paginas && pgs(b.paginas), b.editora, b.ano].filter(Boolean).map(esc).join(', ')}</small></span></button>`).join('')}
  ${catalogo.indo ? '<p class="fraco" role="status">Buscando no catálogo…</p>' : q.trim().length < 3 ? '<p class="fraco">Digite pelo menos 3 letras.</p>' : `<div class="bloco"><p>${catalogo.falta ? AVISOS[catalogo.falta] || AVISOS.catalogo : fora.length || meus.length ? 'Não é nenhum destes?' : `Não achei “${esc(q)}”. Confira se as palavras estão inteiras, ou cadastre à mão: bastam o título e as páginas.`}</p><div>${bt('manual','Cadastrar à mão','fino')}</div></div>${fora.length && catalogo.fonte === 'openlibrary' ? '<p class="fraco">Catálogo: <a href="https://openlibrary.org" target="_blank" rel="noopener" style="color:inherit">Open Library</a></p>' : ''}`}`;
}
function estanteMiolo(){
  if (ui.busca.trim()) return resultados(ui.busca,'livro');
  const ids = S.estante[ui.lista], fila = ui.lista === 'fila';
  return `<div class="abas" role="group" aria-label="Listas">${LISTAS.map(([k,t]) => `<button class="chip" data-a="lista" data-v="${k}" aria-pressed="${ui.lista===k}">${t} <span>${S.estante[k].length}</span></button>`).join('')}</div>
  ${ids.length ? ids.map((id,i) => fila ? `<div class="linhaflex"><div class="cresce">${livroLinha(id, `<br><small>${i ? `${i+1}º da fila` : 'O próximo a abrir'}</small>`)}</div><div>${icone('sobe','cima',`Subir ${livro(id).titulo}`,id,i?'':'disabled')}<br>${icone('desce','baixo',`Descer ${livro(id).titulo}`,id,i<ids.length-1?'':'disabled')}</div></div>` : livroLinha(id)).join('') : '<div class="bloco"><p>Lista vazia. Busque um título acima e escolha onde guardar.</p></div>'}`;
}

/* ---------- folhas (painéis que sobem) ---------- */
const passo = (campo,val,rot,sub) => `<div class="passo">${icone('menos','menos',`Menos: ${rot}`,campo)}<output>${val}<small>${sub}</small></output>${icone('mais','mais',`Mais: ${rot}`,campo)}</div>`;
const campo = (id,rot,c,v,extra='') => `<div class="pilha"><label for="${id}">${rot}</label><input id="${id}" data-i="campo" data-c="${c}" value="${esc(v ?? '')}" autocomplete="off" ${extra.includes('type=') ? '' : 'type="text"'} ${extra}></div>`;
const folhas = {
  ler(f){
    if (!f.livro) return {t:'Que livro você leu?', c:`<div class="busca">${ic('busca')}<input type="search" id="buscaLer" data-i="buscaLer" value="${esc(f.q||'')}" placeholder="Buscar por título ou autor" aria-label="Buscar livro" autocomplete="off"></div><div id="resLer" class="pilha" style="gap:18px">${lerLista(f)}</div>`};
    const c = contaLer(f), {b,ini,total} = c;
    return {t:'Registrar leitura', c:`<div class="linhaflex">${capa(b,72)}<div class="cresce"><h3>${esc(b.titulo)}</h3><small>Você estava na página ${ini} de ${total}</small></div>${bt('trocar','Trocar','texto')}</div>
      <div class="seg" role="group" aria-label="Como informar"><button data-a="modoLer" data-v="pagina" aria-pressed="${f.modo!=='qtd'}">Página em que parei</button><button data-a="modoLer" data-v="qtd" aria-pressed="${f.modo==='qtd'}">Páginas que li</button></div>
      <div class="pilha"><div class="passo">${icone('lerMenos','menos','Uma página a menos')}<input type="number" id="valorLer" data-i="valorLer" inputmode="numeric" min="0" max="${total}" value="${f.modo==='qtd'?c.lidas:c.ate}" aria-label="${f.modo==='qtd'?'Páginas que li':'Página em que parei'}">${icone('lerMais','mais','Uma página a mais')}</div>
      <div class="chips" style="justify-content:center">${[5,10,20].map(n => `<button class="chip" data-a="lerSoma" data-v="${n}">+${n}</button>`).join('')}<button class="chip" data-a="lerFim">Terminei o livro</button></div></div>
      <div id="contaLer" class="bloco" aria-live="polite">${contaHtml(f)}</div>
      <div class="pilha">${f.foto ? `<div class="linhaflex"><img src="${f.foto}" alt="Foto escolhida" style="width:72px;border-radius:8px">${bt('tirarFoto','Remover foto','texto')}</div>` : `<label class="bt fino largo" for="foto" style="display:flex">${ic('foto')}Adicionar uma foto (opcional)</label><input type="file" id="foto" accept="image/*" style="position:absolute;opacity:0;width:1px;height:1px">`}</div>
      ${S.grupo ? `<div class="pilha"><label for="trechoLer">Um trecho para o mural (opcional)</label><textarea id="trechoLer" data-i="campo" data-c="trecho" maxlength="600">${esc(f.trecho||'')}</textarea></div>` : ''}
      ${bt('postDaLeitura',`${ic('envia')}Criar post com uma frase`,'fino largo')}`,
      p: bt('salvarLer','Salvar leitura','vinho largo','',c.lidas>0?'':'disabled')};
  },
  pronto(f){
    const d = S.desafio;
    return {t:f.titulo, c:`${f.valendo ? `<div class="vitrine"><div class="linhaflex" style="gap:18px;align-items:end"><p style="font:72px/.9 var(--t)">${f.pts}</p><p>${f.pts===1?'ponto':'pontos'} no desafio<br><small>${f.ganho ? '+1 com a leitura de agora' : f.porque}</small></p></div></div><p>${f.lugar}</p>` : `<p>${f.porque}</p>`}
      ${f.fim?`<div class="linhaflex">${capa(livro(f.fim),56)}<p>Você terminou <b>${esc(livro(f.fim).titulo)}</b>, que foi para a lista “Terminei”.</p></div>`:''}
      ${f.valendo && f.falta>0?`<p class="fraco">${falta(f.falta,'página','páginas')} para a meta de ${d.meta}. Outra sessão hoje soma com esta.</p>`:''}
      ${f.livro ? bt('postPronto',`${ic('envia')}Criar post com uma frase`,'fino largo') : ''}`, p:f.valendo ? `${bt('irFechar','Ver colocação','vinho largo','grupo')}${bt('fechar','Fechar','texto largo')}` : bt('fechar','Fechar','vinho largo')};
  },
  livro(f){
    const b = f.novo || livro(f.id), n = f.novo ? 0 : progresso(b.id), total = f.novo ? b.paginas : paginasDe(b.id), k = f.novo ? null : listaDe(b.id);
    return {t:'Livro', c:`<div class="livro">${capa(b,112)}<div><h2>${esc(b.titulo)}</h2><p class="fraco">${esc(b.autor)}${total ? `<br>${pgs(total)}` : ''}${b.editora || b.ano ? `<br>${esc([b.editora,b.ano].filter(Boolean).join(', '))}` : ''}</p>${n?`${barra(n,total)}<small>página ${n}, ${Math.round(n/total*100)}%</small>`:''}</div></div>
      <div class="pilha"><p class="rot">${k?'Está na lista':'Guardar em'}</p><div class="chips">${LISTAS.map(([v,t]) => `<button class="chip" data-a="guardar" data-v="${v}" aria-pressed="${k===v}">${t}</button>`).join('')}</div>${k?`<div class="linhaflex" style="flex-wrap:wrap">${bt('acertar','Acertar páginas','texto',b.id)}${bt('tirar','Tirar da estante','texto',b.id)}</div>`:''}</div>
      ${lendoComigo(b)}`, p:k ? `${n<total ? bt('lerEste','Registrar leitura','vinho largo',b.id) : ''}${S.grupo ? bt('trechoDe','Compartilhar trecho','fino largo',b.id) : ''}` : ''};
  },
  edicao(f){ // páginas da edição da pessoa e, se ela já começou, onde está
    const b = f.novo || livro(f.id);
    return {t:f.acerta ? 'Acertar páginas' : 'Sua edição', c:`<div class="linhaflex">${capa(b,56)}<div><h3>${esc(b.titulo)}</h3><small>${esc(b.autor)}</small></div></div>
      ${campo('ePag','Quantas páginas tem a sua edição?','paginas',f.paginas,'type="number" inputmode="numeric" min="1" max="20000"')}
      ${f.para === 'lendo' || f.acerta ? campo('eAtual','Em que página você está?','atual',f.atual,'type="number" inputmode="numeric" min="0"') + '<small>O que você leu antes de usar o Lectio não vira ponto.</small>' : ''}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarEdicao','Guardar','vinho largo')};
  },
  manual(f){
    return {t:'Cadastrar livro', c:`${campo('mTitulo','Título','titulo',f.titulo,'maxlength="200"')}${campo('mAutor','Autor','autor',f.autor,'maxlength="200"')}${campo('mPag','Número de páginas','paginas',f.paginas,'type="number" inputmode="numeric" min="1" max="20000"')}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarManual','Continuar','vinho largo')};
  },
  pessoa(f){
    const p = pessoa(f.id), x = lugar(p.id), b = p.livro && livro(p.livro), ts = trofeusDe(p.id);
    return {t:esc(p.nome), c:`<div class="linhaflex">${avatar(p.id,'g')}<p class="cresce">${S.desafio ? `${x.pts?`${x.pos}º lugar com `:''}${plural(x.pts,'ponto','pontos')}. ` : ''}${streakTexto(p.id)}${p.seq ? `, ${semanasTexto(p.seq)}` : ''}.</p></div>${p.id === EU && S.avatares ? bt('avatar', bichoDe(EU) ? 'Trocar avatar' : 'Escolher avatar','fino largo') : ''}
      <div class="vitrine" style="margin-top:0;padding-bottom:0"><div class="pilha">${semanaVisual(p.id)}</div></div>
      ${b ? `<div class="pilha"><p class="rot">Lendo agora</p><div class="livro">${capa(b,72)}<div><h3>${esc(b.titulo)}</h3><small>${esc(b.autor)}</small>${barra(p.pag,p.total)}<small>página ${p.pag} de ${p.total}</small></div></div></div>` : ''}
      ${ts.length?`<div class="pilha"><p class="rot">Troféus</p><div class="opcoes" style="grid-template-columns:repeat(2,minmax(0,1fr))">${ts.map(trofeuGanho).join('')}</div></div>`:''}
      <div class="pilha"><p class="rot">Leituras</p><ul class="atos">${historico(p.id,12)}</ul></div>`};
  },
  criarPost(f){
    const b = livro(f.livro), {dias,hoje} = numerosPost(f);
    return {t:'Criar post', c:`<div class="vitrine previa"><canvas id="postTela" class="${f.tamanho}" role="img"></canvas></div>
      <div class="pilha"><p class="rot">Modelo: <span class="leve">${Post.MODELOS[f.modelo][0]}</span></p><div class="abas fundos" style="margin-inline:-18px;padding-inline:18px" role="group" aria-label="Modelo">${Object.entries(Post.MODELOS).map(([k,o]) => `<button data-a="postModelo" data-v="${k}" aria-pressed="${f.modelo===k}" aria-label="${o[0]}"><img src="${Post.miniPronta(k,f.cor) || minisAntes[k] || VAZIA}" data-mini="${k}" alt="" width="72" height="72"></button>`).join('')}</div></div>
      <div class="pilha"><p class="rot">Cor: <span class="leve">${f.cor ? Post.CORES[f.cor].nome : 'a do modelo'}</span></p><div class="abas tintas" style="margin-inline:-18px;padding-inline:18px" role="group" aria-label="Cor">${[['',null],...Object.entries(Post.CORES)].map(([k,c]) => { const P = c || Post.CORES[Post.MODELOS[f.modelo][1]]; return `<button data-a="postCor" data-v="${k}" aria-pressed="${(f.cor||'')===k}" aria-label="${c ? c.nome : 'A cor do modelo'}"><i style="background:linear-gradient(135deg,${P.fundo[0]} 50%,${P.detalhe} 50%)">${c ? '' : ic('desfaz')}</i></button>`; }).join('')}</div></div>
      <div class="seg" role="group" aria-label="Tamanho">${Object.entries(Post.TAMANHOS).map(([k,o]) => `<button data-a="postTamanho" data-v="${k}" aria-pressed="${f.tamanho===k}">${o[0]}<br><small>${o[1]}</small></button>`).join('')}</div>
      <div class="pilha"><label for="postFrase">Frase do livro</label><textarea id="postFrase" data-i="postFrase" maxlength="${Math.max(Post.LIMITE, f.frase.length)}" placeholder="Escreva ou cole uma frase. Sem ela, o post mostra só o livro.">${esc(f.frase)}</textarea><small id="postConta" aria-live="polite">${contaPost(f)}</small></div>
      <div>${hoje ? `<button class="chave" role="switch" aria-checked="${f.verPaginas}" data-a="postVer" data-v="verPaginas"><span>Mostrar ${plural(hoje,'página','páginas')} de hoje</span></button>` : ''}${dias ? `<button class="chave" role="switch" aria-checked="${f.verStreak}" data-a="postVer" data-v="verStreak"><span>Mostrar Day streak ${dias}</span></button>` : ''}</div>
      <p class="fraco">${esc(b.titulo)}${b.autor ? `, ${esc(b.autor)}` : ''}. O post não vai para o mural, e a imagem é feita no seu aparelho.</p>`,
      p:podeEnviarImagem() ? `${bt('postEnviar',`${ic('envia')}Compartilhar`,'vinho largo','',postPronto?'':'disabled')}${bt('postBaixar','Baixar imagem','texto largo','',postPronto?'':'disabled')}` : bt('postBaixar','Baixar imagem','vinho largo','',postPronto?'':'disabled')};
  },
  avatar(f){
    const p = pessoa(EU);
    return {t:'Seu avatar', c:`<div class="vitrine"><div class="trofeu">${bolinha(p,f.bicho,'gg')}</div></div>
      <div class="seg" role="group" aria-label="Tipo de avatar">${GRUPOS_AVATAR.map(([t],i) => `<button data-a="grupoAvatar" data-v="${i}" aria-pressed="${f.grupo===i}">${t}</button>`).join('')}</div>
      <div class="opcoes quatro bichos" role="group" aria-label="${GRUPOS_AVATAR[f.grupo][0]}">${Object.entries(AVATARES).filter(([k]) => GRUPOS_AVATAR[f.grupo][1](k)).map(([k,o]) => `<button data-a="bicho" data-v="${k}" aria-pressed="${f.bicho===k}">${bolinha(p,k)}${o[0]}</button>`).join('')}</div>${bt('bicho','Usar só a inicial','texto largo','',`aria-pressed="${!f.bicho}"`)}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarAvatar','Salvar avatar','vinho largo')};
  },
  foto(f){ const l = S.leituras.find(x => x.id === f.id); return {t:`${esc(pessoa(l.quem).nome)}, ${dia(l.dia)}`, c:`<img src="${esc(l.fotoLocal || Dados.foto(l.foto) || '')}" alt="Foto da leitura" style="width:100%;border-radius:10px">`}; },
  anular(f){
    const l = S.leituras.find(x => x.id === f.id), p = pessoa(l.quem);
    return {t:'Anular leitura', c:`<p>${pgs(l.paginas)} de <b>${esc(p.nome)}</b>, ${dia(l.dia)}. Os pontos são refeitos, e a leitura continua visível para o grupo, riscada e com o motivo.</p><div class="pilha"><label for="motivo">Motivo</label><textarea id="motivo" data-i="campo" data-c="motivo" maxlength="140" placeholder="Ex.: página repetida">${esc(f.motivo||'')}</textarea></div>`, p:`${bt('confirmaAnular','Anular leitura','vinho largo')}${bt('voltar','Cancelar','texto largo')}`};
  },
  trecho(f){
    return {t:'Compartilhar trecho', c:`<div class="pilha"><p class="rot">Livro</p><div class="abas" style="margin-inline:-18px;padding-inline:18px">${[...new Set([f.livro,...S.estante.lendo,...S.estante.terminei].filter(Boolean))].map(id => `<button class="chip" data-a="trechoLivro" data-v="${esc(id)}" aria-pressed="${f.livro===id}">${esc(livro(id).titulo)}</button>`).join('')}</div></div>
      <div class="pilha"><label for="tTrecho">Trecho</label><textarea id="tTrecho" data-i="campo" data-c="trecho" maxlength="600" style="min-height:130px;font-family:var(--l);font-size:18px">${esc(f.trecho||'')}</textarea></div>
      ${campo('tPag','Página','pag',f.pag,'type="number" inputmode="numeric" min="1"')}
      <div class="pilha"><label for="tTexto">Seu comentário (opcional)</label><textarea id="tTexto" data-i="campo" data-c="texto" maxlength="300">${esc(f.texto||'')}</textarea></div><p class="erro" id="erroF" role="alert"></p>`, p:bt('publicar','Publicar no mural','vinho largo')};
  },
  post(f){
    const p = S.trechos.find(x => x.id === f.id); if (!p) return {t:'Comentários', c:'<p>Este trecho foi apagado.</p>'};
    return {t:'Comentários', c:`<blockquote class="trecho"><mark>${esc(p.trecho)}</mark></blockquote><div class="pilha">${p.com.map(c => `<div class="fala linhaflex"><div class="cresce"><b>${esc(pessoa(c.quem).nome)}</b><p>${esc(c.texto)}</p></div>${c.quem===EU||euAdmin()?icone('apagarCom','fechar',`Apagar comentário de ${pessoa(c.quem).nome}`,c.id):''}</div>`).join('') || '<p class="fraco">Ninguém comentou ainda.</p>'}</div>`,
      p:`<div class="linhaflex"><input type="text" id="com" data-i="campo" data-c="com" value="${esc(f.com||'')}" placeholder="Escreva um comentário" aria-label="Comentário" maxlength="300" autocomplete="off">${bt('enviarCom','Enviar','vinho')}</div>`};
  },
  trofeu(f){
    const t = f.t, g = (campo,ops,cls,des) => `<div class="opcoes ${cls}">${Object.entries(ops).map(([k,o]) => `<button data-a="tset" data-v="${campo}:${k}" aria-pressed="${t[campo]===k}">${des(k,o)}${o[0]}</button>`).join('')}</div>`;
    return {t:'Troféu', c:`<div class="vitrine"><div class="trofeu" id="previa">${previa(t)}</div></div>
      <div class="pilha"><p class="rot">Medalha</p>${g('medalha',EMBLEMAS,'',(k,o) => `<svg viewBox="-46 -46 92 92" width="52" aria-hidden="true"><g>${o[1]('var(--vinho)','var(--folha)')}</g></svg>`)}</div>
      <div class="pilha"><p class="rot">Metal</p>${g('metal',METAIS,'quatro',(k,o) => `<span class="cor" style="background:linear-gradient(135deg,${o[1]},${o[2]} 55%,${o[3]})"></span>`)}</div>
      <div class="pilha"><p class="rot">Fita</p>${g('fita',FITAS,'cinco',(k,o) => `<span class="cor" style="background:${o[1]}"></span>`)}</div>
      <div class="pilha"><label for="frase">Frase</label><textarea id="frase" data-i="frase" maxlength="90">${esc(t.frase)}</textarea><small>Até 90 letras. Se quiser uma pronta, em latim:</small><div class="pilha" style="gap:6px">${FRASES.map(([l,p]) => `<button class="chip" data-a="fraseUsa" data-v="${l}" aria-pressed="${t.frase===l}"><span>${l} <span style="opacity:.8">(${p})</span></span></button>`).join('')}</div></div>`, p:bt('salvarTrofeu','Salvar troféu','vinho largo')};
  },
  desafio(f){
    const d = f.d;
    return {t:f.id ? 'Editar desafio' : 'Preparar desafio', c:`<div class="pilha"><label for="dNome">Nome</label><input type="text" id="dNome" data-i="dNome" maxlength="40" value="${esc(d.nome)}" autocomplete="off"></div>
      <div class="pilha"><p class="rot">Meta do dia</p>${passo('meta',d.meta,'páginas por dia',d.meta===1?'página':'páginas')}</div><div class="pilha"><p class="rot">Vezes por semana</p>${passo('freq',d.freq,'dias por semana',d.freq===1?'dia':'dias')}</div><div class="pilha"><p class="rot">Duração</p>${passo('semanas',d.semanas,'semanas',d.semanas===1?'semana':'semanas')}</div>
      <div class="bloco"><p>Quem cumprir tudo faz ${plural(d.freq*d.semanas,'ponto','pontos')}. Depois que o desafio começa, meta e pontuação não mudam mais.</p></div>
      <div class="linhaflex">${medalha(d.trofeu,76)}<div class="cresce"><p class="rot">Troféu</p><small>${esc(d.trofeu.frase)}</small></div>${bt('trofeu','Montar','fino','novo')}</div>`, p:bt('salvarDesafio','Guardar desafio','vinho largo')};
  },
  comecar(){
    const p = S.proximo, seg = segunda(S.hoje), restam = 7 - entre(seg,S.hoje), prox = somaDias(seg,7);
    return {t:'Quando começa?', c:`<p><b>${esc(p.nome)}</b>: ${pgs(p.meta)} por dia, ${p.freq}× por semana, ${plural(p.semanas,'semana','semanas')}.</p>
      <button class="bloco" data-a="iniciar" data-v="nesta"><span><b>Nesta semana</b><br><small>${restam === 7 ? 'Começa hoje.' : `Conta desde segunda, ${diaCurto(seg)}. ${restam === 1 ? 'Resta só hoje' : `Restam ${restam} dias`}, então quem ainda não leu nada faz no máximo ${plural(Math.min(restam,p.freq),'ponto','pontos')} nesta semana.`}</small></span></button>
      <button class="bloco" data-a="iniciar" data-v="proxima"><span><b>Na próxima segunda, ${diaCurto(prox)}</b><br><small>Todos largam juntos, e até lá dá para ajustar.</small></span></button>`};
  },
  admin(){
    const c = euCriador(), adm = euAdmin(), g = S.grupo;
    return {t:adm?'Administrar grupo':'Admins', c:`<p class="fraco">${c?'Você criou o grupo, então é você quem escolhe os admins.':'Só quem criou o grupo escolhe os admins.'}</p>
      <button class="chave bloco" style="display:flex;padding-block:8px" role="switch" aria-checked="${g.todosAdmin}" data-a="todos" ${c?'':'disabled'}><span><b>Todos são admins</b><br><small>Vale para o grupo inteiro, também para quem entrar depois</small></span></button>
      <ul class="atos">${ativos().map(p => `<li>${avatar(p.id)}${p.id===g.criador ? `<span class="cresce"><b>${esc(p.nome)}</b><br><small>Criou o grupo, sempre admin</small></span>` : `<button class="chave" role="switch" aria-checked="${ehAdmin(p)}" data-a="admTroca" data-v="${p.id}" ${c && !g.todosAdmin?'':'disabled'}><span><b>${esc(p.nome)}</b><br><small>${ehAdmin(p)?'Admin':'Membro'}</small></span></button>${adm && p.id !== EU?icone('remover','fechar',`Remover ${p.nome} do grupo`,p.id):''}`}</li>`).join('')}</ul>
      ${adm ? `<div class="linhaflex" style="flex-wrap:wrap">${bt('convidar',`${ic('convite')}Convidar`,'fino')}${bt('nomeGrupo','Mudar nome','fino')}</div>` : ''}
      <div class="bloco"><p class="rot">O que um admin faz</p><p>Convida e remove pessoas, prepara o desafio e o troféu, anula uma leitura duvidosa e apaga posts do mural.</p></div>
      ${adm && ['valendo','marcado'].includes(fase()) ? `<div>${bt('cancelar','Cancelar o desafio atual','texto')}</div>` : ''}<div>${bt('sairGrupo','Sair do grupo','texto')}</div>`};
  },
  convidar(){
    return {t:'Convidar amigos', c:`<p>Quem abrir este link e entrar na própria conta passa a fazer parte de <b>${esc(S.grupo.nome)}</b>.</p><p class="bloco link">${esc(linkConvite())}</p>
      <p class="fraco">Mande só para quem você quer no grupo. Se o link cair em outras mãos, troque: o antigo para de funcionar.</p>`, p:`${bt('mandarConvite',navigator.share ? 'Mandar link' : 'Copiar link','vinho largo')}${bt('trocarConvite','Trocar o link','texto largo')}`};
  },
  novoGrupo(f){ return {t:'Criar grupo', c:`${campo('gNome','Nome do grupo','nome',f.nome,'maxlength="40" placeholder="Ex.: Amici Librorum"')}<p class="fraco">Você vira admin e pode convidar quem quiser. Os dias do grupo viram à meia-noite deste aparelho (${esc(fuso().split('/').pop().replace(/_/g,' '))}).</p><p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarGrupo','Criar grupo','vinho largo')}; },
  instalar(){ return {t:'Pôr na tela do celular', c:`${passosInstalar()}${dentroDeApp || !/Android|iPhone|iPad|iPod/.test(navigator.userAgent) && !iphone ? `<p class="bloco link">${esc(enderecoApp())}</p>` : ''}`, p:dentroDeApp || !iphone && !/Android/.test(navigator.userAgent) ? bt('copiarEndereco','Copiar endereço','vinho largo') : bt('fechar','Entendi','vinho largo')}; },
  tenhoConvite(f){ return {t:'Tenho um convite', c:`${campo('cCod','Cole aqui o link ou o código','codigo',f.codigo,'autocapitalize="none" spellcheck="false"')}<p class="erro" id="erroF" role="alert"></p>`, p:bt('abrirConvite','Continuar','vinho largo')}; },
  convite(f){ const v = f.v; return {t:'Convite', c:`<h1>${esc(v.nome)}</h1><p>${esc(v.criador)} criou este grupo, que tem ${plural(v.pessoas,'pessoa','pessoas')}.</p><p class="fraco">Ao entrar, o grupo passa a ver seu nome, o livro que você está lendo e as leituras feitas a partir de hoje.</p>`, p:`${bt('aceitar','Entrar no grupo','vinho largo')}${bt('recusar','Agora não','texto largo')}`}; },
  nome(f){ return {t:f.grupo ? 'Nome do grupo' : 'Seu nome', c:`${campo('nNome',f.grupo ? 'Como o grupo se chama?' : 'Como o grupo vê você?','nome',f.nome,'maxlength="40"')}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarNome','Salvar','vinho largo')}; },
  confirma(f){ return {t:f.t, c:`<p>${f.texto}</p>`, p:`${bt('confirmado',f.botao,'vinho largo')}${bt('voltar','Cancelar','texto largo')}`}; },
  resultado(){
    const v = S.trofeus.filter(t => t.desafioId === S.desafio.id), nomes = v.map(t => pessoa(t.quem).nome).sort((a,b) => a.localeCompare(b,'pt-BR')), eu = v.some(t => t.quem === EU), t = S.desafio.trofeu;
    return {t:'Resultado', c:`<div class="vitrine"><div class="trofeu">${medalha(t,190)}${t.frase ? `<q>${esc(t.frase)}</q>` : ''}<h2>${v.length ? `${esc(lista(nomes))} ${v.length>1?'venceram':'venceu'}` : 'Ninguém pontuou'}</h2><small>${esc(S.desafio.nome)}${v.length>1?', empate em 1º: cada um leva o troféu':''}</small></div></div>
      <ol>${ranking().map(linhaRanking).join('')}</ol>`, p:`${eu?bt('irFechar','Ver meus troféus','vinho largo','perfil'):''}${euAdmin()?(S.proximo?bt('comecar',`Começar ${esc(S.proximo.nome)}`,eu?'fino largo':'vinho largo'):bt('novoDesafio','Preparar próximo desafio',eu?'fino largo':'vinho largo')):''}`};
  },
};
const fuso = () => { try{ return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo'; }catch{ return 'America/Sao_Paulo'; } };
const previa = t => `${medalha(t,168)}<q>${esc(t.frase||'Sua frase aqui')}</q>`;
function lendoComigo(b){ const k = chaveLivro(b), n = ativos().filter(p => p.id !== EU && p.livro && (chaveLivro(livro(p.livro)) === k || (b.google || b.google_id) && livro(p.livro).google === (b.google || b.google_id))).map(p => p.nome); return n.length ? `<p class="fraco">${esc(lista(n))} ${n.length>1?'estão lendo':'está lendo'} este agora.</p>` : ''; }
const lerLista = f => (f.q||'').trim() ? resultados(f.q,'lerEscolhe') : `${S.estante.lendo.slice().reverse().map(id => livroLinha(id,undefined,'lerEscolhe')).join('')}${S.estante.fila.length?`<p class="rot">Próximos na fila</p>${S.estante.fila.map(id => livroLinha(id,undefined,'lerEscolhe')).join('')}`:''}${S.estante.lendo.length + S.estante.fila.length ? '' : '<p class="fraco">Busque o livro que você está lendo.</p>'}`;
function contaLer(f){
  const b = livro(f.livro), total = paginasDe(b.id), ini = progresso(b.id), ate = Math.min(total, Math.max(0, f.ate ?? ini));
  return {b, ini, ate, total, lidas:ate-ini};
}
function contaHtml(f){
  const {ini,ate,lidas,total} = contaLer(f);
  if (lidas < 0) return `<p class="erro">Você já estava na página ${ini}. Informe uma página depois dela.</p>`;
  let frase = 'Fica registrada no livro.';
  if (fase() === 'valendo'){
    const meta = S.desafio.meta, antes = pagsDia(EU,S.hoje), soma = antes+lidas;
    frase = antes >= meta ? 'A meta de hoje já estava cumprida: conta no livro, sem ponto extra.' : soma >= meta ? 'Com isso você cumpre a meta de hoje.' : `Hoje: ${soma} de ${pgs(meta)}.`;
  } else if (fase() === 'marcado') frase = 'O desafio ainda não começou: conta no livro, sem pontos.';
  else if (fase() === 'encerrado') frase = 'O desafio acabou: conta no livro, sem pontos.';
  return `<div class="linhaflex"><b>${lidas ? `${pgs(lidas)}, da ${ini} à ${ate}` : 'Nenhuma página ainda'}</b><small class="fim">${Math.round(ate/total*100)}% do livro</small></div><div class="barra" style="margin:0"><i style="width:${ate/total*100}%"></i></div><p>${ate === total ? 'Última página: o livro vai para “Terminei”. ' : ''}${frase}</p>`;
}

/* ---------- desenhar ---------- */
function pinta(){
  const tela = $('#tela'), dentro = estado === 'dentro' && S;
  document.body.classList.toggle('fora', !dentro);
  if (!dentro){ $('#nav').innerHTML = ''; tela.innerHTML = entrada(); return; }
  const g = document.activeElement?.closest?.('#tela') ? marcaFoco() : null;
  tela.innerHTML = telas[ui.aba]();
  $('#nav').innerHTML = `<span class="logo" aria-hidden="true">Lectio</span>` + [['hoje','Hoje'],['grupo','Grupo'],['ler'],['mural','Mural'],['estante','Estante']].map(([k,t]) => k === 'ler' ? `<button class="ler" data-a="ler" aria-label="Registrar leitura"><span>${ic('mais')}</span><em>Registrar leitura</em></button>` : `<button data-a="ir" data-v="${k}" ${ui.aba===k?'aria-current="page"':''}>${ic(k)}${t}</button>`).join('');
  volta(g); novo = false;
}
function marcaFoco(){ const e = document.activeElement; return {id:e.id, a:e.dataset?.a, v:e.dataset?.v, s:e.type==='text'||e.type==='search'||e.tagName==='TEXTAREA'?[e.selectionStart,e.selectionEnd]:null}; }
function volta(g){
  if (!g) return;
  const e = g.id ? document.getElementById(g.id) : [...document.querySelectorAll('[data-a]')].find(x => x.dataset.a === g.a && x.dataset.v === g.v);
  e?.focus({preventScroll:true}); if (e && g.s) try{ e.setSelectionRange(...g.s); }catch{}
}
const folhaAtual = () => ui.pilha.at(-1);
/* ---------- post para as redes ---------- */
// A imagem fica pronta antes do toque em "Compartilhar": os navegadores só abrem o envio no instante do toque.
let postPronto = null, vezPost = 0;
const minisAntes = {}, VAZIA = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const podeEnviarImagem = () => { try{ return !!navigator.canShare?.({files:[new File([new Uint8Array(1)], 'lectio.png', {type:'image/png'})]}); }catch{ return false; } };
// Páginas de hoje e Day streak, contando também a leitura que ainda está sendo preenchida.
function numerosPost(f){ const d = diasDe(EU), hoje = S.leituras.reduce((n,l) => n + (l.quem === EU && l.dia === S.hoje && !l.anulada ? l.paginas : 0), 0) + (f.lidas||0); return {hoje, dias:d.n + (!d.hoje && f.lidas > 0 ? 1 : 0)}; }
const contaPost = f => { const n = [...Post.limpa(f.frase)].length; return n > Post.LIMITE ? `A frase tem ${n} letras. No post entram as primeiras ${Post.LIMITE}.` : `${n} de ${Post.LIMITE} letras`; };
async function montaPost(f){
  const vez = ++vezPost, botoes = v => { for (const b of document.querySelectorAll('#folha .fpe button')) b.disabled = v; }; postPronto = null; botoes(true);
  await Post.fontes(); const tela = $('#postTela'); if (vez !== vezPost || folhaAtual() !== f || !tela) return;
  const b = livro(f.livro), {hoje,dias} = numerosPost(f), extra = [f.verPaginas && hoje ? `${pgs(hoje)} hoje` : '', f.verStreak && dias ? `Day streak ${dias}` : ''].filter(Boolean).join(' · ');
  tela.setAttribute('aria-label', `Prévia do post: ${Post.corta(Post.limpa(f.frase)) || 'Estou lendo'}. ${b.titulo}${b.autor ? `, ${b.autor}` : ''}.${extra ? ` ${extra}.` : ''}`);
  const desenho = {frase:f.frase, titulo:b.titulo, autor:b.autor, extra, modelo:f.modelo, cor:f.cor, tamanho:f.tamanho, data:diaCurto(S.hoje).toUpperCase() + ' ' + S.hoje.slice(0,4)};
  if (!Post.desenha(tela, desenho)) return avisa('Este navegador não consegue montar a imagem');
  const faz = () => new Promise(ok => tela.toBlob(ok, 'image/png')); // navegador que não deixa exportar o bicho fica com a inicial
  let png; try{ png = await faz(); }catch{ Post.semBicho(); Post.desenha(tela, desenho); png = await faz(); } if (vez !== vezPost || !png) return;
  postPronto = new File([png], `lectio-${limpa(b.titulo).replace(/[^a-z0-9]+/g,'-').slice(0,40).replace(/^-|-$/g,'') || 'post'}.png`, {type:'image/png'}); botoes(false);
  for (const i of document.querySelectorAll('#folha [data-mini]')){ // as amostras na cor nova, uma por vez, sem travar a tela
    const k = i.dataset.mini; if (!Post.miniPronta(k, f.cor)) await new Promise(ok => setTimeout(ok)); if (vez !== vezPost) return; i.src = minisAntes[k] = Post.miniatura(k, f.cor);
  }
}
async function abrePost(d){
  const g = Guarda.le('post') || {}, em = folhaAtual(), eu = pessoa(EU), bicho = temAvatar(bichoDe(EU)) ? bichoDe(EU) : null;
  await Post.prepara({id:bicho && bicho + eu.cor, svg:bicho && desenhoAvatar(bicho), cor:eu.cor, letra:[...eu.nome][0].toUpperCase()}); if (folhaAtual() !== em || !S) return; // fechou enquanto carregava
  abre('criarPost', {modelo:Object.hasOwn(Post.MODELOS, g.modelo ?? '') ? g.modelo : 'estante', cor:Object.hasOwn(Post.CORES, g.cor ?? '') ? g.cor : null, tamanho:Post.TAMANHOS[g.tamanho] ? g.tamanho : 'story', verPaginas:false, verStreak:false, ...d, frase:d.frase || ''}); }
let esperaPost = 0;

let tipoAntes = null;
function pintaFolha(){
  const dlg = $('#folha'), f = folhaAtual();
  if (!f){ document.body.append($('#aviso')); if (dlg.open) dlg.close(); tipoAntes = null; return; }
  const rolagem = tipoAntes === f ? dlg.querySelector('.fcorpo')?.scrollTop || 0 : 0, g = tipoAntes === f && dlg.contains(document.activeElement) ? marcaFoco() : null;
  const {t,c,p} = folhas[f.tipo](f), nota = $('#aviso');
  document.body.append(nota); // fora do painel enquanto ele é redesenhado
  const filas = tipoAntes === f ? [...dlg.querySelectorAll('.fcorpo .abas')].map(e => e.scrollLeft) : []; // quem rolou uma fila de escolhas continua onde estava
  dlg.innerHTML = `<div class="fcab">${ui.pilha.length>1?icone('voltar','volta','Voltar'):''}<h2 id="fTitulo" tabindex="-1">${t}</h2>${icone('fechar','fechar','Fechar')}</div><div class="fcorpo">${c}</div>${p?`<div class="fpe">${p}</div>`:''}`;
  dlg.removeAttribute('aria-label'); dlg.setAttribute('aria-labelledby','fTitulo');
  if (!dlg.open) dlg.showModal();
  if (nota.classList.contains('on')) dlg.append(nota);
  dlg.querySelector('.fcorpo').scrollTop = rolagem; dlg.querySelectorAll('.fcorpo .abas').forEach((e,i) => { e.scrollLeft = filas[i] || 0; });
  if (g) volta(g); else $('#fTitulo').focus({preventScroll:true});
  tipoAntes = f; if (f.tipo === 'criarPost') montaPost(f);
}
function tudo(){ aplicaModo(); pinta(); pintaFolha(); }
function aplicaModo(){ Aparencia.aplica(modo, corApp); }
function abre(tipo, dados={}){ ui.pilha.push({tipo,...dados}); pintaFolha(); }
function troca(tipo, dados={}){ ui.pilha = []; tipoAntes = null; abre(tipo,dados); }
function fecha(){ ui.pilha = []; pintaFolha(); }
function ir(aba){ ui.aba = telas[aba] ? aba : 'hoje'; pinta(); scrollTo(0,0); if (location.hash.slice(1) !== ui.aba) history.replaceState(null,'','#'+ui.aba); }
function avisa(txt, volta){
  desfaz = volta || null; const a = $('#aviso');
  a.innerHTML = `<span>${esc(txt)}</span>${volta?'<button data-a="desfazer">Desfazer</button>':''}`;
  ($('#folha').open ? $('#folha') : document.body).append(a); // por cima do painel aberto
  a.classList.add('on'); clearTimeout(relogio); relogio = setTimeout(() => a.classList.remove('on'), 7000);
}
const erroNaFolha = m => { const e = $('#erroF') || $('#erroE'); if (e) e.textContent = m; else avisa(m); };

/* ---------- ir ao servidor ---------- */
async function recarrega(grupo){
  const j = await Dados.rpc('carregar', {p_grupo:grupo || Guarda.le('grupo')});
  semRede = false; usa(j); Guarda.poe('painel', j); Guarda.poe('grupo', j.grupo?.id || null); return j;
}
function usa(j){ EU = j.eu; S = monta(structuredClone(j)); ui.pilha = ui.pilha.filter(f => (f.tipo !== 'pessoa' || S.pessoas.some(p => p.id === f.id)) && (!['anular','foto'].includes(f.tipo) || S.leituras.some(l => l.id === f.id))); }
async function fotos(){ if (await Dados.abreFotos(S.leituras.slice(0,60).map(l => l.foto)).catch(() => false)) pinta(); }
// Um pedido por vez; se falhar, a pessoa vê por quê e nada do que ela digitou some.
async function faz(fn){
  if (ocupado) return; ocupado = true; document.body.classList.add('ocupado');
  try{ return await fn(); }
  catch(e){ if (e.tipo === 'sessao') return foraDaConta(e.message); if (!e.tipo) console.error(e); erroNaFolha(e.tipo ? e.message : 'Algo deu errado. Tente de novo.'); }
  finally{ ocupado = false; document.body.classList.remove('ocupado'); }
}
const pede = (fn, args, depois) => faz(async () => { const v = await Dados.rpc(fn,args); await recarrega(); await depois?.(v); tudo(); return v; });
async function sincroniza(calado = true){ // manda o que ficou no aparelho e atualiza a tela
  if (ocupado || estado !== 'dentro') return;
  try{ const r = await Dados.enviaFila(); await recarrega(); tudo(); fotos(); if (r.length) avisa(r[0]); mostraFim(); }
  catch(e){ if (e.tipo === 'sessao') return foraDaConta(e.message); if (!e.tipo) console.error(e); semRede = e.tipo === 'rede'; if (S) pinta(); if (!calado) avisa(e.message); }
}
function mostraFim(){ if (fase() === 'encerrado' && Guarda.le('visto') !== S.desafio.id && !ui.pilha.length && S.desafio.encerrado && pessoa(EU).pontos.length){ Guarda.poe('visto', S.desafio.id); abre('resultado'); } }
function foraDaConta(m){ estado = 'entrar'; erroEntrada = m || ''; ui.pilha = []; tudo(); }
async function olhaConvite(codigo){
  const v = await Dados.rpc('ver_convite', {p_codigo:codigo}); Guarda.poe('convite', null);
  if (v.ja_estou){ await recarrega(v.grupo); fecha(); tudo(); ir('grupo'); avisa(`Você já está em ${v.nome}`); } else troca('convite', {codigo, v});
}
// Garante que o livro existe para esta pessoa e devolve o id dele.
async function meuLivro(b){ return b.id && b.meu ? b.id : Dados.rpc('salvar_livro', {p_titulo:b.titulo, p_autor:b.autor || '', p_google_id:b.google_id || b.google || null, p_capa_url:b.capa || null}); }
const inteiro = v => /^\s*\d+\s*$/.test(String(v ?? '')) ? Number(v) : NaN;

const guardaPost = () => { const f = folhaAtual(); Guarda.poe('post', {modelo:f.modelo, cor:f.cor, tamanho:f.tamanho}); pintaFolha(); };

/* ---------- ações ---------- */
const acoes = {
  google(){ const e = $('#erroE'); if (e) e.textContent = ''; return faz(() => Dados.entraGoogle()); },
  modoE: v => modoEntrada(v),
  verSenha(_, b){ const i = $('#eSenha'), ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; b.setAttribute('aria-pressed', ver); b.textContent = ver ? 'Ocultar' : 'Mostrar'; i.focus(); },
  reenviar: () => faz(async () => { $('#erroE').textContent = ''; await Dados.reenviaLink(ent.email); avisa('Link enviado de novo'); }),
  tentar: () => comeca(),
  ir: v => ir(v), irFechar: v => { fecha(); ir(v); }, fechar: fecha, buscar(){ ir('estante'); $('#busca').focus(); },
  voltar(){ ui.pilha.pop(); pintaFolha(); },
  desfazer(){ const d = desfaz; desfaz = null; $('#aviso').classList.remove('on'); if (d) d(); },
  confirmado(){ const f = folhaAtual(); f.faz(); },
  modoRapido(){ acoes.modo(escuro() ? 'claro' : 'escuro'); },
  modo(v){ modo = v; Guarda.poe('modo', v); tudo(); },
  corApp(v){ corApp = Aparencia.valida(v); Guarda.poe('cor', corApp); tudo(); },
  lista(v){ ui.lista = v; pinta(); document.querySelector('.chip[aria-pressed=true]')?.scrollIntoView?.({block:'nearest',inline:'center'}); },
  async instalar(){
    const p = pedeInstalar; if (!p) return abre('instalar');
    pedeInstalar = null; p.prompt(); const {outcome} = await p.userChoice; // o pedido só vale uma vez; o navegador manda outro depois
    if (outcome === 'accepted'){ Guarda.poe('instalado', true); avisa('Instalando. O ícone aparece na tela do celular.'); }
    pinta();
  },
  async copiarEndereco(){ try{ await navigator.clipboard.writeText(enderecoApp()); avisa('Endereço copiado'); }catch{ avisa('Não consegui copiar. Toque no endereço e segure.'); } },
  avisos(){
    if (Avisos.ligados) return faz(async () => { await Avisos.desliga(); pinta(); avisa('Notificações desligadas neste aparelho'); });
    return faz(async () => { const ok = await Avisos.liga(); pinta(); avisa(ok ? 'Notificações ligadas neste aparelho' : Notification.permission === 'denied' ? 'As notificações ficaram bloqueadas. Dá para liberar no seu perfil.' : 'Sem permissão, as notificações continuam desligadas'); });
  },
  avisosNao(){ Guarda.poe('avisosNao', true); pinta(); },
  instalarNao(){ Guarda.poe('instalarNao', true); pinta(); },
  // leitura
  ler(){ abre('ler', {livro:S.estante.lendo.slice().sort((a,b) => S.meu[a].quando < S.meu[b].quando ? 1 : -1)[0]}); },
  lerEste(v){ troca('ler',{livro:v}); },
  lerEscolhe(v){ const f = folhaAtual(); Object.assign(f, {livro:v, ate:null, q:''}); tipoAntes = null; pintaFolha(); },
  trocar(){ const f = folhaAtual(); f.livro = null; f.ate = null; tipoAntes = null; pintaFolha(); },
  modoLer(v){ folhaAtual().modo = v; pintaFolha(); },
  lerSoma(v){ const f = folhaAtual(), c = contaLer(f); f.ate = Math.min(c.total, Math.max(c.ini,c.ate) + Number(v)); pintaFolha(); },
  lerMais(){ acoes.lerSoma(1); },
  lerMenos(){ const f = folhaAtual(), c = contaLer(f); f.ate = Math.max(c.ini, c.ate-1); pintaFolha(); },
  lerFim(){ const f = folhaAtual(); f.ate = paginasDe(f.livro); pintaFolha(); },
  tirarFoto(){ folhaAtual().foto = null; pintaFolha(); },
  verFoto: v => abre('foto',{id:v}),
  salvarLer: () => faz(async () => {
    const f = folhaAtual(), {b,ate,lidas,total} = contaLer(f); if (lidas <= 0) return;
    const pts0 = pontos(pessoa(EU)), pos0 = S.grupo ? lugar(EU).pos : 0, jaTinha = fase() === 'valendo' && pagsDia(EU,S.hoje) >= S.desafio.meta, id = uuid();
    const x = {id, livro:b.id, ate, quando:new Date().toISOString(), foto:f.foto || null, trecho:(f.trecho||'').trim() && S.grupo ? {id:uuid(), grupo:S.grupo.id, trecho:f.trecho.trim()} : null};
    if (!Dados.poeNaFila(x)){ x.foto = null; if (!Dados.poeNaFila(x)) throw Object.assign(new Error('Este aparelho está sem espaço para guardar a leitura.'), {tipo:'regra'}); }
    const frase = f.frase ?? f.trecho ?? '', fim = ate === total ? b.id : null, antes = Guarda.le('painel');
    try{
      const recusas = await Dados.enviaFila(); await recarrega();
      if (!S.leituras.some(l => l.id === id)){ tudo(); return erroNaFolha(recusas.at(-1) || 'A leitura não foi aceita.'); }
      if (recusas.length) avisa(recusas.at(-1));
    }catch(e){
      if (e.tipo === 'sessao') throw e;
      if (e.tipo !== 'rede') console.error(e);
      semRede = true; if (antes) usa(antes); novo = true;
      ui.pilha = [{tipo:'pronto', titulo:'Guardada no aparelho', porque:'Sem internet agora. A leitura vale como feita neste momento e vai sozinha quando a conexão voltar, em até dois dias.', fim, livro:b.id, frase}]; tudo(); return;
    }
    const valendo = fase() === 'valendo', eu = S.grupo ? lugar(EU) : {}, pts = pontos(pessoa(EU)), ganho = pts > pts0, resta = valendo ? S.desafio.meta - pagsDia(EU,S.hoje) : 0;
    const junto = valendo ? ranking().filter(r => r.pos === eu.pos && r.p.id !== EU && r.pts).map(r => r.p.nome) : [], com = junto.length ? `, com ${esc(lista(junto))}` : '';
    novo = true; ui.pilha = [{tipo:'pronto', livro:b.id, frase, valendo, pts, ganho, falta:resta, fim, titulo:ganho ? 'Meta cumprida' : `${pgs(lidas)} ${lidas===1?'registrada':'registradas'}`,
      porque: !valendo ? contaPorque() : jaTinha ? 'A meta de hoje já valia ponto' : resta > 0 ? 'A meta de hoje ainda está aberta' : `Você já fez os ${S.desafio.freq} pontos da semana`,
      lugar: !eu.pts ? 'O primeiro ponto vem com a meta do dia.' : pos0 && eu.pos < pos0 ? `Você subiu do ${pos0}º para o ${eu.pos}º lugar${com}.` : `Você está em ${eu.pos}º lugar${com}.`}];
    tudo(); fotos(); avisa('Leitura salva', () => acoes.apagarJa(id));
  }),
  apagar(v){ const l = S.leituras.find(x => x.id === v); abre('confirma',{t:'Apagar leitura', texto:`${pgs(l.paginas)} de ${esc(livro(l.livro).titulo)}, ${dia(l.dia)}. Os pontos são refeitos${progresso(l.livro) === l.ate ? ` e o livro volta à página ${l.de}` : ''}.`, botao:'Apagar', faz:() => { ui.pilha.pop(); acoes.apagarJa(v); }}); },
  apagarJa(v){
    const l = S.leituras.find(x => x.id === v); if (!l) return;
    if (l.pendente){ Dados.sb && Guarda.poe('fila', (Guarda.le('fila')||[]).filter(x => x.id !== v)); usa(Guarda.le('painel')); ui.pilha = ui.pilha.filter(f => f.tipo !== 'pronto'); tudo(); return avisa('Leitura apagada'); }
    return pede('apagar_leitura',{p_id:v},() => { if (l.foto) Dados.apagaFoto(l.foto); ui.pilha = ui.pilha.filter(f => f.tipo !== 'pronto'); avisa('Leitura apagada'); });
  },
  // livros
  livro: v => abre('livro',{id:v}),
  doCatalogo(v){ const b = catalogo.livros[Number(v)], ler = folhaAtual()?.tipo === 'ler'; ler ? abre('edicao',{novo:b, para:'lendo', paginas:b.paginas, atual:0, ler}) : abre('livro',{novo:b}); },
  guardar(v){
    const f = folhaAtual(), b = f.novo || livro(f.id), ant = !f.novo && S.meu[b.id];
    if (!ant && (v === 'lendo' || !b.paginas)) return abre('edicao',{novo:f.novo, id:f.id, para:v, paginas:b.paginas, atual:0});
    if (ant?.lista === v) return;
    return faz(async () => {
      const id = await meuLivro(b); await Dados.rpc('guardar_livro',{p_livro:id, p_lista:v, p_paginas:ant ? null : b.paginas}); await recarrega();
      ui.lista = v; ui.busca = ''; if (f.novo){ fecha(); ir('estante'); } tudo();
      avisa(`Guardado em “${nomeLista(v)}”`, () => ant ? pede('guardar_livro',{p_livro:id, p_lista:ant.lista, p_pagina:ant.pag}) : pede('tirar_livro',{p_livro:id}));
    });
  },
  acertar(v){ abre('edicao',{id:v, acerta:true, para:listaDe(v), paginas:paginasDe(v), atual:progresso(v)}); },
  salvarEdicao(){
    const f = folhaAtual(), n = inteiro(f.paginas), at = f.para === 'lendo' || f.acerta ? inteiro(f.atual || 0) : null;
    if (!(n > 0 && n <= 20000)) return erroNaFolha('Informe o número de páginas.');
    if (at !== null && !(at >= 0 && at <= n)) return erroNaFolha('A página atual passa do fim do livro.');
    if (at === n && f.para !== 'terminei') return erroNaFolha('Se já terminou, guarde em “Terminei”.');
    return faz(async () => {
      const id = await meuLivro(f.novo || livro(f.id)); await Dados.rpc('guardar_livro',{p_livro:id, p_lista:f.para, p_paginas:n, p_pagina:at}); await recarrega();
      ui.pilha.pop(); ui.busca = ''; ui.lista = f.para;
      if (f.ler){ Object.assign(folhaAtual(), {livro:id, ate:null, q:''}); tipoAntes = null; tudo(); }
      else { if (!f.acerta) troca('livro',{id}); tudo(); avisa(f.acerta ? 'Páginas acertadas' : `Guardado em “${nomeLista(f.para)}”`); }
    });
  },
  tirar(v){ const a = S.meu[v]; return pede('tirar_livro',{p_livro:v},() => { fecha(); avisa('Livro fora da estante', () => pede('guardar_livro',{p_livro:v, p_lista:a.lista, p_paginas:a.total, p_pagina:a.pag})); }); },
  sobe: v => moveFila(v,-1), desce: v => moveFila(v,1),
  manual(){ const f = folhaAtual(); abre('manual',{titulo:(f?.q || ui.busca).trim(), ler:f?.tipo === 'ler'}); },
  salvarManual(){
    const f = folhaAtual(), n = inteiro(f.paginas), titulo = (f.titulo||'').trim();
    if (!titulo) return erroNaFolha('Falta o título.'); if (!(n > 0 && n <= 20000)) return erroNaFolha('Informe o número de páginas.');
    const b = {titulo, autor:(f.autor||'').trim(), paginas:n}; ui.pilha.pop();
    f.ler ? abre('edicao',{novo:b, para:'lendo', paginas:n, atual:0, ler:true}) : abre('livro',{novo:b});
  },
  // grupo
  novoGrupo: () => abre('novoGrupo'), tenhoConvite: () => abre('tenhoConvite'),
  salvarGrupo(){ const n = (folhaAtual().nome||'').trim(); if (!n) return erroNaFolha('Dê um nome ao grupo.'); return faz(async () => { const g = await Dados.rpc('criar_grupo',{p_nome:n, p_fuso:fuso()}); await recarrega(g); fecha(); tudo(); ir('grupo'); abre('convidar'); }); },
  abrirConvite(){ const c = leCodigo(folhaAtual().codigo || ''); if (!c) return erroNaFolha('Cole o link ou o código.'); return faz(() => olhaConvite(c)); },
  aceitar: () => faz(async () => { const f = folhaAtual(), g = await Dados.rpc('entrar_no_grupo',{p_codigo:f.codigo}); await recarrega(g); fecha(); tudo(); ir('grupo'); fotos(); avisa(`Você entrou em ${f.v.nome}`); }),
  recusar: fecha,
  trocaGrupo: v => faz(async () => { await recarrega(v); fecha(); tudo(); ir('grupo'); fotos(); mostraFim(); }),
  convidar: () => abre('convidar'),
  async mandarConvite(){
    const url = linkConvite(), text = `Entre no meu grupo de leitura no Lectio: ${S.grupo.nome}`;
    try{ if (navigator.share) return await navigator.share({title:'Lectio', text, url}); await navigator.clipboard.writeText(url); avisa('Link copiado'); }
    catch(e){ if (e.name !== 'AbortError') avisa('Segure o link para copiar'); }
  },
  trocarConvite(){ abre('confirma',{t:'Trocar o link', texto:'O link antigo para de funcionar na hora. Quem já está no grupo continua nele.', botao:'Trocar', faz:() => pede('trocar_convite',{p_grupo:S.grupo.id},() => { ui.pilha.pop(); avisa('Link trocado'); })}); },
  pessoa(v){ ui.pilha = ui.pilha.filter(f => f.tipo === 'resultado'); abre('pessoa',{id:v}); },
  anular: v => abre('anular',{id:v}),
  confirmaAnular(){ const f = folhaAtual(); return pede('anular_leitura',{p_leitura:f.id, p_grupo:S.grupo.id, p_motivo:f.motivo||''},() => { ui.pilha = ui.pilha.filter(x => x !== f); avisa('Leitura anulada', () => acoes.restaurar(f.id)); }); },
  restaurar: v => pede('restaurar_leitura',{p_leitura:v, p_grupo:S.grupo.id},() => avisa('Leitura restaurada')),
  admin: () => abre('admin'),
  todos: () => pede('definir_todos_admins',{p_grupo:S.grupo.id, p_todos:!S.grupo.todosAdmin}),
  admTroca: v => pede('definir_admin',{p_grupo:S.grupo.id, p_pessoa:v, p_admin:!pessoa(v).admin}),
  remover(v){ const n = esc(pessoa(v).nome); abre('confirma',{t:`Remover ${n}`, texto:`${n} deixa de ver o grupo e sai da colocação. O link de convite também muda, para o antigo não servir de volta.`, botao:'Remover', faz:() => pede('remover_pessoa',{p_grupo:S.grupo.id, p_pessoa:v},() => { ui.pilha.pop(); avisa(`${pessoa(v).nome} saiu do grupo`); })}); },
  sairGrupo(){ const so = ativos().length === 1; abre('confirma',{t:'Sair do grupo', texto:so ? 'Você é a última pessoa aqui. Ao sair, ninguém mais abre este grupo.' : `Você deixa de ver ${esc(S.grupo.nome)}. ${euCriador() ? 'Outra pessoa passa a escolher os admins. ' : ''}Se voltar com um convite, seus pontos continuam lá.`, botao:'Sair do grupo', faz:() => pede('sair_do_grupo',{p_grupo:S.grupo.id},() => { fecha(); ir('grupo'); })}); },
  postDaLeitura(){ const f = folhaAtual(); abrePost({livro:f.livro, frase:f.frase ?? f.trecho, lidas:contaLer(f).lidas, origem:f}); },
  postPronto(){ const f = folhaAtual(); abrePost({livro:f.livro, frase:f.frase, origem:f}); },
  postDoMural(v){ const t = S.trechos.find(x => x.id === v); if (t?.quem === EU) abrePost({livro:t.livro, frase:t.trecho}); },
  postModelo(v){ folhaAtual().modelo = v; guardaPost(); }, postCor(v){ folhaAtual().cor = v || null; guardaPost(); }, postTamanho(v){ folhaAtual().tamanho = v; guardaPost(); }, postVer(v){ const f = folhaAtual(); f[v] = !f[v]; pintaFolha(); },
  postEnviar(){ // sem esperar nada antes do "share"
    if (!postPronto) return; const arquivo = postPronto;
    navigator.share({files:[arquivo]}).catch(e => { if (e.name === 'AbortError') return; console.error(e); avisa('Não deu para abrir o compartilhamento. Baixe a imagem e poste por lá.'); });
  },
  postBaixar(){ if (!postPronto) return; const a = document.createElement('a'), u = URL.createObjectURL(postPronto); a.href = u; a.download = postPronto.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); avisa('Imagem baixada'); },
  avatar(){ const b = bichoDe(EU); abre('avatar',{bicho:b, grupo:temAvatar(b) && !FANTASIA.has(b) ? 1 : 0}); }, grupoAvatar(v){ folhaAtual().grupo = Number(v); pintaFolha(); }, bicho(v){ folhaAtual().bicho = v || null; pintaFolha(); },
  salvarAvatar(){ const v = folhaAtual().bicho; return pede('salvar_avatar',{p_avatar:v},() => { ui.pilha.pop(); avisa(v ? `Avatar salvo: ${AVATARES[v][0].toLowerCase()}` : 'Voltou para a inicial'); }); },
  nomeGrupo: () => abre('nome',{grupo:true, nome:S.grupo.nome}), meuNome: () => abre('nome',{nome:S.grupo ? pessoa(EU).nome : ''}),
  salvarNome(){ const f = folhaAtual(), n = (f.nome||'').trim(); if (!n) return erroNaFolha('Escreva um nome.'); return pede(f.grupo ? 'renomear_grupo' : 'salvar_perfil', f.grupo ? {p_grupo:S.grupo.id, p_nome:n} : {p_nome:n}, () => { ui.pilha.pop(); avisa('Nome salvo'); }); },
  resultado: () => abre('resultado'),
  sair(){ const n = Dados.minhaFila().length; abre('confirma',{t:'Sair da conta', texto:n ? `Há ${plural(n,'leitura','leituras')} neste aparelho que ainda não foram enviadas. Se você sair agora, elas se perdem.` : 'Para voltar, é só entrar de novo com a mesma conta.', botao:'Sair', faz:() => faz(async () => { await Dados.sai(); S = null; ui = {aba:'hoje', lista:'lendo', busca:'', pilha:[]}; foraDaConta(); })}); },
  // troféu e desafio
  trofeu(v){ abre('trofeu',{alvo:v, t:{...(v === 'novo' ? folhaAtual().d.trofeu : S.desafio.trofeu)}}); },
  tset(v){ const [c,k] = v.split(':'); folhaAtual().t[c] = k; pintaFolha(); },
  fraseUsa(v){ folhaAtual().t.frase = v; pintaFolha(); },
  salvarTrofeu(){
    const f = folhaAtual(); f.t.frase = f.t.frase.trim();
    if (f.alvo === 'novo'){ ui.pilha.pop(); folhaAtual().d.trofeu = f.t; pintaFolha(); return; }
    const a = S.desafio.trofeu, manda = t => ({p_desafio:S.desafio.id, p_medalha:t.medalha, p_metal:t.metal, p_fita:t.fita, p_frase:t.frase});
    return pede('salvar_trofeu',manda(f.t),() => { ui.pilha.pop(); scrollTo(0,0); avisa('Troféu atualizado', () => pede('salvar_trofeu',manda(a))); });
  },
  novoDesafio(){ abre('desafio',{d:structuredClone(S.proximo || {...PADRAO, nome:S.desafio ? 'Novo desafio' : PADRAO.nome})}); },
  editarMarcado(){ abre('desafio',{id:S.desafio.id, d:structuredClone(S.desafio)}); },
  menos(v){ ajusta(v,-1); }, mais(v){ ajusta(v,1); },
  salvarDesafio(){
    const f = folhaAtual(), d = f.d, t = d.trofeu;
    return pede('salvar_desafio',{p_grupo:S.grupo.id, p_nome:d.nome.trim() || 'Desafio', p_meta:d.meta, p_freq:d.freq, p_semanas:d.semanas, p_medalha:t.medalha, p_metal:t.metal, p_fita:t.fita, p_frase:t.frase, p_desafio:f.id || null},
      () => { ui.pilha.pop(); if (!f.id && ['nenhum','encerrado'].includes(fase())) troca('comecar'); else avisa('Desafio guardado'); });
  },
  comecar: () => abre('comecar'),
  iniciar: v => pede('comecar_desafio',{p_desafio:S.proximo.id, p_nesta_semana:v === 'nesta'},() => { fecha(); ir('grupo'); avisa(fase() === 'valendo' ? `${S.desafio.nome} começou` : `${S.desafio.nome} começa ${dia(S.desafio.inicio)}`); }),
  cancelar(){ abre('confirma',{t:'Cancelar desafio', texto:`${esc(S.desafio.nome)} termina agora, sem troféu, e os pontos dele somem da colocação. As leituras continuam nos livros. Não dá para desfazer.`, botao:'Cancelar desafio', faz:() => pede('cancelar_desafio',{p_desafio:S.desafio.id},() => { fecha(); avisa('Desafio cancelado'); })}); },
  // mural
  trecho(){ const id = S.estante.lendo.at(-1) || S.estante.terminei[0]; if (!id) return avisa('Guarde um livro na estante primeiro'); abre('trecho',{livro:id}); },
  trechoDe(v){ troca('trecho',{livro:v, pag:progresso(v)||''}); },
  trechoLivro(v){ folhaAtual().livro = v; pintaFolha(); },
  publicar(){ const f = folhaAtual(); f.id ??= uuid(); if (!(f.trecho||'').trim()) return erroNaFolha('Escreva ou cole o trecho.'); return pede('publicar_trecho',{p_id:f.id, p_grupo:S.grupo.id, p_livro:f.livro, p_trecho:f.trecho, p_pagina:inteiro(f.pag) || null, p_texto:f.texto||''},() => { fecha(); ir('mural'); avisa('Trecho publicado', () => pede('apagar_trecho',{p_id:f.id})); }); },
  gostar: v => pede('marcar_trecho',{p_trecho:v}),
  comentar: v => abre('post',{id:v}),
  enviarCom(){ const f = folhaAtual(), t = (f.com||'').trim(); if (!t) return; return pede('comentar',{p_trecho:f.id, p_texto:t},() => { f.com = ''; }).then(() => { const c = $('.fcorpo'); if (c) c.scrollTop = 1e6; $('#com')?.focus(); }); },
  apagarCom(v){ abre('confirma',{t:'Apagar comentário', texto:'Ele some do mural para todos.', botao:'Apagar', faz:() => pede('apagar_comentario',{p_id:v},() => { ui.pilha.pop(); avisa('Comentário apagado'); })}); },
  apagarPost(v){ abre('confirma',{t:'Apagar trecho', texto:'O trecho e os comentários dele somem do mural para todos.', botao:'Apagar', faz:() => pede('apagar_trecho',{p_id:v},() => { fecha(); avisa('Trecho apagado'); })}); },
};
const contaPorque = () => fase() === 'marcado' ? `Ficou registrada no livro. Os pontos começam ${dia(S.desafio.inicio)}.` : fase() === 'encerrado' ? 'Ficou registrada no livro. O desafio já acabou.' : 'Ficou registrada no livro.';
function moveFila(id,d){ const l = S.estante.fila.slice(), i = l.indexOf(id), j = i+d; if (j < 0 || j >= l.length) return; [l[i],l[j]] = [l[j],l[i]]; return pede('ordenar_fila',{p_livros:l}); }
function ajusta(c,d){ const x = folhaAtual().d, lim = {meta:[1,500],freq:[1,7],semanas:[1,12]}[c], p = c === 'meta' && (x.meta + d >= 10 && x.meta >= 10) ? 5*d : d; x[c] = Math.min(lim[1], Math.max(lim[0], x[c] + p)); pintaFolha(); }

const digita = {
  busca(v){ ui.busca = v; const m = () => { if (ui.aba === 'estante' && $('#resultados')) $('#resultados').innerHTML = estanteMiolo(); }; procura(v, m); m(); },
  buscaLer(v){ const f = folhaAtual(); f.q = v; const m = () => { if (folhaAtual() === f && $('#resLer')) $('#resLer').innerHTML = lerLista(f); }; procura(v, m); m(); },
  valorLer(v){ const f = folhaAtual(), n = Math.round(Number(v)) || 0; f.ate = f.modo === 'qtd' ? progresso(f.livro) + Math.max(0,n) : n; $('#contaLer').innerHTML = contaHtml(f); $('[data-a=salvarLer]').disabled = contaLer(f).lidas <= 0; },
  campo(v,e){ folhaAtual()[e.dataset.c] = v; },
  ent(v,e){ ent[e.dataset.c] = v; },
  frase(v){ folhaAtual().t.frase = v; $('#previa').innerHTML = previa(folhaAtual().t); },
  dNome(v){ folhaAtual().d.nome = v; },
  // A frase do post fica com a leitura em andamento, mas nunca vira trecho do mural sozinha.
  postFrase(v){ const f = folhaAtual(); f.frase = v; if (f.origem) f.origem.frase = v; $('#postConta').textContent = contaPost(f); postPronto = null; for (const b of document.querySelectorAll('#folha .fpe button')) b.disabled = true; clearTimeout(esperaPost); esperaPost = setTimeout(() => folhaAtual() === f && montaPost(f), 250); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) acoes[b.dataset.a]?.(b.dataset.v, b); else if (e.target.id === 'folha') fecha(); });
document.addEventListener('input', e => digita[e.target.dataset?.i]?.(e.target.value, e.target));
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.form) return; e.preventDefault(); if (e.target.id === 'com') acoes.enviarCom(); else if (e.target.closest('#folha') && e.target.type !== 'search') $('#folha .fpe .vinho:not([disabled])')?.click(); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'formE') enviaEntrada(); });
document.addEventListener('change', async e => {
  if (e.target.id !== 'foto' || !e.target.files[0]) return;
  const f = folhaAtual();
  try{ // reduz antes de enviar; redesenhar a foto também descarta o local em que ela foi tirada
    const img = await createImageBitmap(e.target.files[0]), k = Math.min(1, 1000/Math.max(img.width,img.height)), c = document.createElement('canvas');
    c.width = img.width*k; c.height = img.height*k; c.getContext('2d').drawImage(img,0,0,c.width,c.height); f.foto = c.toDataURL('image/jpeg',.7); pintaFolha();
  }catch{ avisa('Não consegui abrir essa foto'); }
});
$('#folha').addEventListener('cancel', e => { if (e.target !== e.currentTarget) return; /* desistir de escolher a foto também dispara “cancel” */ e.preventDefault(); ui.pilha.length > 1 ? acoes.voltar() : fecha(); });
$('#folha').addEventListener('close', () => { document.body.append($('#aviso')); if (ui.pilha.length) ui.pilha = []; });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (pegaConvite()) return comeca(); if (S && telas[h] && h !== ui.aba) ir(h); });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { if (estado === 'dentro') pinta(); }); // na entrada, redesenhar apagaria a senha digitada
// O navegador só manda este aviso quando o app não está instalado: serve também para saber que alguém desinstalou.
addEventListener('beforeinstallprompt', e => { e.preventDefault(); const novoEstado = Guarda.le('instalado'); pedeInstalar = e; Guarda.poe('instalado', null); if (novoEstado && estado === 'dentro' && !ui.pilha.length) pinta(); });
addEventListener('appinstalled', () => { pedeInstalar = null; Guarda.poe('instalado', true); if (estado === 'dentro') pinta(); });
navigator.serviceWorker?.addEventListener('message', e => { if (S && estado === 'dentro' && telas[e.data?.abre]){ fecha(); ir(e.data.abre); sincroniza(); } });
addEventListener('online', () => sincroniza());
let visto = 0;
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - visto > 20000 && !ui.pilha.length){ visto = Date.now(); sincroniza(); } });
setInterval(() => { if (!document.hidden && estado === 'dentro' && !ui.pilha.length && !document.activeElement?.matches('input,textarea')) sincroniza(); }, 120000);

/* ---------- abrir ---------- */
function pegaConvite(){ const m = /convite=([0-9a-z]+)/i.exec(location.hash); if (!m) return false; Guarda.poe('convite', m[1].toLowerCase()); history.replaceState(null,'',location.pathname + location.search); return true; }
async function comeca(){
  aplicaModo(); pegaConvite();
  const h = location.hash.slice(1), q = new URLSearchParams(location.search), voltou = q.has('code'), erro = q.has('error');
  if (telas[h]) ui.aba = h;
  const link = await Dados.abreLink(), s = await Dados.inicia();
  if (voltou || erro) history.replaceState(null,'',location.pathname);
  if (link?.tipo === 'recovery'){ estado = 'entrar'; return modoEntrada('nova'); }
  if (link?.erro && !erro && !s){
    ent.modo = 'entrar'; return foraDaConta(link.erro === 'rede' ? 'Sem internet para abrir o link. Tente de novo quando a conexão voltar.' : 'Esse link já foi usado ou venceu. Se você já confirmou o e-mail, é só entrar.');
  }
  if (!s) return foraDaConta(erro ? 'O Google não concluiu a entrada. Tente de novo.' : voltou ? 'A entrada terminou em outra janela. Toque de novo para entrar por aqui.' : '');
  return abreApp();
}
async function abreApp(){ // já com a sessão aberta
  const guardado = Guarda.le('painel'); Guarda.poe('conta', true); ent.modo = null; ent.nome = ent.email = ''; erroEntrada = '';
  if (guardado?.eu === Dados.eu){ estado = 'dentro'; usa(guardado); tudo(); } // a última cópia aparece na hora
  else { S = null; estado = 'abrindo'; pinta(); }
  let recusas = [];
  try{ recusas = await Dados.enviaFila(); await recarrega(); estado = 'dentro'; tudo(); fotos(); }
  catch(e){
    if (e.tipo === 'sessao') return foraDaConta(e.message); if (!e.tipo) console.error(e);
    if (!S){ estado = 'parado'; erroEntrada = e.tipo === 'rede' ? 'Sem internet. O Lectio precisa dela na primeira vez.' : e.message; return pinta(); }
    semRede = true; return pinta();
  }
  if (window.LECTIO.notificacoes) Avisos.acerta().then(() => { if (estado === 'dentro' && !ui.pilha.length) pinta(); if (Avisos.situacao() === 'desligados') Avisos.chave().catch(() => {}); }).catch(() => {}); // a chave já fica à mão para o toque
  if (recusas.length) avisa(recusas[0]);
  const c = Guarda.le('convite'); if (c) return faz(() => olhaConvite(c).catch(e => { if (e.tipo === 'regra') Guarda.poe('convite', null); throw e; }));
  mostraFim();
}
comeca();
if ('serviceWorker' in navigator && !window.LECTIO.semCopia) navigator.serviceWorker.register('sw.js').catch(() => {});
}
