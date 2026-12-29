// Telas do app. As regras e os pontos vêm prontos do banco; aqui só se mostra e se pede.
{
const $ = s => document.querySelector(s);
const plural = (n,um,varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const pgs = n => plural(n,'página','páginas');
const lista = nomes => nomes.length < 2 ? nomes.join('') : nomes.slice(0,-1).join(', ') + ' e ' + nomes.at(-1);
const SEMANA = ['seg','ter','qua','qui','sex','sáb','dom'];
const PANOS = ['#f4b9cb','#ee7f5f','#8fd0d2','#f5ead5','#c9b8ee','#f2a93b','#9fc3e8'];
const LISTAS = [['lendo','Lendo'],['fila','Próximos na fila'],['quero','Quero ler'],['terminei','Terminei'],['nao','Não terminei']];
const nomeLista = k => LISTAS.find(l => l[0] === k)[1];
const FRASES = [['Qui legit, vincit','Quem lê, vence'],['Festina lente','Apressa-te devagar'],['Ad astra per paginas','Às estrelas, pelas páginas'],['Paginatim legimus','Lemos página por página']];
const PADRAO = {nome:'Primeiro desafio', meta:10, freq:5, semanas:4, trofeu:{medalha:'coruja', metal:'ouro', fita:'creme', frase:'Qui legit, vincit'}};
const uuid = () => crypto.randomUUID();
const instalado = () => matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
const {Avisos} = Dados;
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let S = null, EU = null, estado = 'abrindo', erroEntrada = '', semRede = false, ocupado = false, pedeInstalar = null;
let ui = {aba:'hoje', lista:'lendo', busca:'', pilha:[]}, modo = Guarda.le('modo') || 'auto', corApp = Aparencia.valida(Guarda.le('cor'));
const ent = {modo:null, nome:'', email:''}; // tela de entrada: o que já foi digitado (a senha nunca fica guardada)
let desfaz = null, relogio = 0, novo = false;
let chamado = null; // o convite, visto antes de haver conta: {cod, v}
const reg = {dia:null, livro:null, ate:null, feito:null, aberto:false, frase:null, desde:null}; // o registro, que mora na tela Hoje

/* ---------- o que veio do servidor, arrumado para as telas ---------- */
function monta(j){
  const s = {...j, livros:Object.fromEntries(j.livros.map(b => [b.id,b])), meu:{}, estante:Object.fromEntries(LISTAS.map(([k]) => [k,[]]))};
  for (const e of j.estante){ s.meu[e.livro] = e; s.estante[e.lista].push(e.livro); }
  s.estante.terminei.reverse(); s.dias ??= {}; s.valem ??= []; s.protecao ??= {bloqueei:[], esconder:[], denunciei:[], denuncias:[]}; // uma cópia guardada por uma versão antiga não tem o campo
  // Leituras ainda no aparelho aparecem na hora, mas sem ponto: ponto só depois que o servidor confere.
  for (const x of Dados.minhaFila()){
    const e = s.meu[x.livro]; if (!e || x.ate <= e.pag || s.leituras.some(l => l.id === x.id)) continue;
    s.leituras.unshift({id:x.id, quem:j.eu, livro:x.livro, dia:diaNoFuso(x.quando, j.grupo?.fuso || 'America/Sao_Paulo'), de:e.pag, ate:x.ate, paginas:x.ate-e.pag, quando:x.quando, conta:valeNo(s, x.livro, j.grupo), fora:!valeNo(s, x.livro, j.grupo), pendente:true, fotoLocal:x.foto});
    if (diaNoFuso(x.quando, j.grupo?.fuso || 'America/Sao_Paulo') === j.hoje && !s.dias[j.eu]?.hoje) s.dias[j.eu] = {n:(s.dias[j.eu]?.n || 0) + 1, hoje:true};
    e.pag = x.ate; const para = x.ate === e.total ? 'terminei' : 'lendo';
    if (e.lista !== para){ s.estante[e.lista] = s.estante[e.lista].filter(id => id !== x.livro); s.estante[para].push(x.livro); e.lista = para; }
    e.quando = x.quando;
  }
  s.estante.lendo.sort((a,b) => new Date(s.meu[b].quando) - new Date(s.meu[a].quando)); // o último mexido vem primeiro, aqui, no registro e na colocação
  return s;
}
// Grupo com tema: cada um marca, uma vez por livro, se ele vale ali. Sem resposta, vale. Grupo sem tema aceita todo livro.
const TEMAS = ['Romance','História','Terror','Ficção científica','Fantasia','Suspense','Policial','Clássicos','Poesia','Biografia'];
const marcaDe = (s, id, g) => s.valem.find(v => v.livro === id && v.grupo === g.id);
const valeNo = (s, id, g) => !g?.tema || marcaDe(s, id, g)?.vale !== false;
const comTema = () => S.grupos.filter(g => g.tema);
const semMarca = id => comTema().filter(g => marcaDe(S, id, g)?.tema !== g.tema); // nunca respondeu, ou o tema mudou depois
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
const esconde = q => S.protecao.esconder.includes(q); // bloqueio, nos dois sentidos: somem frases, comentários e fotos; os pontos ficam
const denunciasEm = g => S.protecao.denuncias.filter(x => !g || x === g).length; // só as que eu posso decidir
// Prévia do Premium: os cadeados só existem para quem cuida do app, e só enquanto a chave do perfil está em "Grátis". O que a pessoa já usa nunca se fecha.
const gratis = () => !!S?.protecao.cuido && Guarda.le('acesso') === 'gratis';
const preso = (tipo, v, atual) => gratis() && !Premium.livre(tipo, v) && (v ?? '') !== (atual ?? '');
const livresAntes = (tipo, l) => gratis() ? [...l.filter(x => Premium.livre(tipo, x[0])), ...l.filter(x => !Premium.livre(tipo, x[0]))] : l;
const pagsDia = (q,dia) => S.leituras.reduce((n,l) => n + (l.quem === q && l.dia === dia && !l.anulada && (l.conta || !S.grupo) ? l.paginas : 0), 0);
// O admin pode mudar a meta com o desafio valendo: cada dia conta pela que valia nele. S.desafio.metas (só as mudanças) existe depois da migração lectio_meta_e_inicio.
const metaDe = dia => (S.desafio.metas || []).findLast(m => m.desde <= dia)?.meta ?? S.desafio.metaInicial ?? S.desafio.meta;
const metaNova = () => S.desafio?.metas?.find(m => m.desde > S.hoje); // já escolhida, ainda não valendo
const metasSemana = (q,seg) => [0,1,2,3,4,5,6].filter(i => { const d = somaDias(seg,i); return pagsDia(q,d) >= metaDe(d); }).length;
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
const cadeado = () => `<span class="cadeado">${ic('cadeado')}</span>`;
// Uma opção de escolha: aberta, faz o que faz; presa, fica em cinza, com cadeado, e o toque explica.
const opcao = (tipo, a, v, atual, rot, marcada, dentro) => preso(tipo, v, atual) ? `<button class="preso" data-a="premium" data-v="${tipo}" aria-label="${rot}, do Premium">${dentro}${cadeado()}</button>` : `<button data-a="${a}" data-v="${v}" aria-pressed="${marcada}" aria-label="${rot}">${dentro}</button>`;
const icone = (a,n,rot,v='',extra='') => `<button class="redondo" data-a="${a}" data-v="${esc(v)}" aria-label="${esc(rot)}" ${extra}>${ic(n)}</button>`;
// Duas contas diferentes: o Day streak são dias seguidos com alguma leitura; a outra, semanas seguidas com a meta do grupo completa.
const diasDe = id => S.dias[id] || {n:0, hoje:false};
const streakTexto = id => `Day streak ${diasDe(id).n}`;
const semanasTexto = n => n ? `meta completa há ${plural(n,'semana','semanas')}` : '';
const falta = (n,um,varios) => `${n === 1 ? 'Falta' : 'Faltam'} ${plural(n,um,varios)}`;
const barra = (n,total) => `<span class="barra" style="display:block"><i style="width:${Math.min(100, n/total*100)}%"></i></span>`;

/* ---------- peças ---------- */
const escuro = () => modo === 'auto' ? matchMedia('(prefers-color-scheme:dark)').matches : modo === 'escuro';
const topo = (extra = '') => { const {n,hoje} = diasDe(EU); return `<div class="topo"><span class="marca">${NOME}</span>${extra}<span class="chama ${hoje ? 'on' : ''}" role="img" aria-label="Day streak: ${plural(n,'dia seguido','dias seguidos')} lendo${hoje || !n ? '' : '. Leia hoje para continuar'}">${ic('fogo')}<b>${n}</b>${n === 1 ? 'dia' : 'dias'}</span><button class="redondo" data-a="ir" data-v="perfil" aria-label="Seu perfil e ajustes">${avatar(EU)}</button></div>`; };
const faixa = () => { const n = S.leituras.filter(l => l.pendente).length; return n ? `<p class="faixa">${n === 1 ? '1 leitura guardada aqui' : `${n} leituras guardadas aqui`}, esperando a internet</p>` : semRede ? `<p class="faixa">${semRede === 'servidor' ? `O ${NOME} não respondeu` : 'Sem internet'}: você vê a última cópia</p>` : ''; };

function semanaVisual(q){
  const seg = segunda(S.hoje), max = 2.3, alvo = 100/max, vale = ['valendo','encerrado'].includes(fase()), muda = vale && (S.desafio.metas || []).findLast(m => m.desde > seg && m.desde <= somaDias(seg,6));
  const cols = SEMANA.map((_,i) => {
    const d = somaDias(seg,i), n = pagsDia(q,d), meta = vale ? metaDe(d) : 10, ok = !vale || n >= meta, ehHoje = d === S.hoje; // a linha é a meta de cada dia
    const h = n ? Math.min(100, n/(meta*max)*100) : alvo;
    const rot = `${SEMANA[i]}: ${d > S.hoje ? 'ainda não chegou' : n ? pgs(n) + (!vale ? '' : ok ? ', meta cumprida' : ', abaixo da meta') : 'sem leitura'}`;
    return `<div class="lombada ${n ? ok ? '' : 'falta' : 'vazia'} ${ehHoje?'hoje':''} ${ehHoje && novo && n?'cresceu':''}" style="height:${h}%;min-height:34px;background:${PANOS[i]}" role="img" aria-label="${rot}">${n?`<b>${n}</b><i></i>`:''}</div>`;
  }).join('');
  return `${vale ? `<p class="legenda">meta: ${pgs(metaDe(S.hoje))} por dia${!muda ? '' : muda.desde > S.hoje ? `, ${muda.meta} a partir de amanhã` : `, antes ${metaDe(somaDias(muda.desde,-1))}`}</p>` : ''}<div class="semana">${vale ? `<div class="regua" style="bottom:${alvo}%"></div>` : ''}${cols}</div>
  <div class="tabua"><div class="dias">${SEMANA.map((s,i) => somaDias(seg,i) === S.hoje ? '<b>hoje</b>' : `<span>${s}</span>`).join('')}</div></div>`;
}
function linhaRanking(x){
  const {p,pts,pos} = x, b = p.livro && livro(p.livro), n = pagsDia(p.id,S.hoje), dias = diasDe(p.id).n;
  return `<li><button class="lugar ${p.id === EU ? 'eu' : ''}" data-a="pessoa" data-v="${p.id}"><span class="pos" aria-label="${pts ? `${pos}º lugar` : 'sem pontos ainda'}">${pts ? pos + 'º' : '·'}</span>${avatar(p.id)}<span><strong>${esc(p.nome)}${dias ? `<small class="fg" aria-label="Day streak ${dias}">${ic('fogo')}${dias}</small>` : ''}</strong><small class="uma">${n ? `<b class="leu">leu ${n} hoje</b> · ` : ''}${b ? esc(b.titulo) : 'sem livro aberto'}</small></span><span class="pts">${pts}<small>${pts === 1 ? 'ponto' : 'pontos'}</small></span></button></li>`;
}
const itemPreso = (tipo,n,t,sub) => `<button class="item preso" data-a="premium" data-v="${tipo}" aria-label="${t}, do Premium">${ic(n)}<span class="cresce"><b>${t}</b><small>${sub}</small></span>${cadeado()}</button>`;
const item = (a,n,t,sub = '',v = '') => `<button class="item" data-a="${a}" data-v="${esc(v)}">${ic(n)}<span class="cresce"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>${ic('vai')}</button>`;
function livroLinha(id, sub, a='livro'){
  const b = livro(id), n = progresso(id), t = paginasDe(id);
  return `<button class="livro" data-a="${a}" data-v="${esc(id)}">${capa(b,72)}<span><h3>${esc(b.titulo)}</h3><small>${esc(b.autor)}</small>${sub ?? (n ? `${barra(n,t)}<small>página ${n} de ${t}</small>` : `<br><small>${t ? pgs(t) : 'Páginas a informar'}</small>`)}</span></button>`;
}
function ato(l, comAcoes){
  const p = pessoa(l.quem), b = livro(l.livro), url = l.fotoLocal || (l.foto && !esconde(l.quem) && !S.protecao.denunciei.includes(l.id) && Dados.foto(l.foto));
  let acao = '';
  if (comAcoes && !l.pendente && l.conta && euAdmin() && l.anulada) acao = bt('restaurar','Restaurar','texto',l.id);
  else if (comAcoes && !l.anulada && l.quem === EU) acao = bt('apagar','Apagar','texto',l.id);
  else if (comAcoes && !l.anulada && euAdmin() && l.conta) acao = bt('anular','Anular','texto',l.id);
  return `<li>${comAcoes ? '' : avatar(l.quem)}<span class="cresce"><span class="${l.anulada?'anulada':''}">${comAcoes ? `<b>${pgs(l.paginas)}</b>` : `<b>${esc(p.nome)}</b> leu ${pgs(l.paginas)}`}</span><br><small>${dia(l.dia)}, da ${l.de} à ${l.ate}, ${esc(b.titulo)}</small>${l.pendente ? '<br><span class="pendente">esperando a internet</span>' : l.depois ? '<br><small>feita sem internet, enviada depois</small>' : ''}${l.fora ? `<br><small>não vale em ${esc(S.grupo.nome)}</small>` : ''}${l.anulada?`<br><small>Anulada por ${l.anulada.por ? esc(pessoa(l.anulada.por).nome) : 'um admin que saiu'}${l.anulada.motivo?`: ${esc(l.anulada.motivo)}`:''}</small>`:''}${url?`<br><button data-a="verFoto" data-v="${l.id}" aria-label="Abrir foto da leitura"><img src="${esc(url)}" alt="Foto da leitura" style="max-width:96px;border-radius:8px;margin-top:6px;display:block"></button>`:''}</span>${acao}</li>`;
}
const semGrupo = () => `<div class="bloco"><h2>Leia com seus amigos</h2><p>Crie um grupo e mande o link, ou entre com o convite que você recebeu.</p>${bt('novoGrupo','Criar grupo','vinho largo')}${bt('tenhoConvite','Tenho um convite','fino largo')}</div>`;
// Onde a pessoa está decide como se instala. Dentro do Instagram, do WhatsApp e afins não dá: antes é preciso abrir no navegador.
const dentroDeApp = /Instagram|FBAN|FBAV|FB_IAB|Line\/|WhatsApp|; wv\)/.test(navigator.userAgent) || (iphone && !instalado() && !/Safari\//.test(navigator.userAgent));
const podeInstalar = () => !instalado() && !Guarda.le('instalado');
const botaoInstalar = cls => podeInstalar() ? bt('instalar',`${ic('celular')}Pôr na tela do celular`,cls) : '';
const enderecoApp = () => { const c = Guarda.le('convite'); return RAIZ + (c ? '#convite=' + c : ''); };
function passosInstalar(){
  const so = l => `<ol class="passos">${l.map(x => `<li><span>${x}</span></li>`).join('')}</ol>`;
  if (dentroDeApp) return `<p>Você abriu o ${NOME} dentro de outro app, e daqui não dá para instalar.</p>${so(['Copie o endereço no botão abaixo.', `Abra o ${iphone ? 'Safari' : 'Chrome'} e cole o endereço.`, 'Lá, toque de novo em “Pôr na tela do celular”.'])}`;
  if (iphone) return `${so(['Toque em <b>Compartilhar</b>, o quadrado com a seta para cima. Se não aparecer, procure no menu dos três pontinhos.', 'Escolha <b>Adicionar à Tela de Início</b> e confirme.', `Abra o ${NOME} pelo ícone novo e entre com a mesma conta.`])}${window.LECTIO.notificacoes ? `<p class="fraco">No iPhone, as notificações só chegam no ${NOME} aberto por esse ícone.</p>` : ''}`;
  if (/Android/.test(navigator.userAgent)) return `${so(['Abra o menu do navegador, os três pontinhos.', 'Escolha <b>Adicionar à tela inicial</b> ou <b>Instalar app</b>.', `Confirme e abra o ${NOME} pelo ícone novo.`])}<p class="fraco">Se já instalou, é só abrir pelo ícone.</p>`;
  return `<p>Abra este endereço no celular e toque em “Pôr na tela do celular”. No computador, o Chrome e o Edge mostram o botão de instalar na barra de endereço.</p>`;
}
function cartaoAvisos(){
  if (!S.grupo || Guarda.le('avisosNao') || Avisos.situacao(iphone, instalado()) !== 'desligados') return '';
  return `<section class="bloco"><h2>Um lembrete às 20h</h2><p>Uma notificação por dia, só se você ainda não leu.</p>${bt('avisos','Ligar lembrete','vinho largo')}${bt('avisosNao','Agora não','texto largo')}</section>`;
}
function aparelho(){
  const s = Avisos.situacao(iphone, instalado()), liga = ['ligados','desligados'].includes(s);
  const nota = {ligados:'Um lembrete às 20h, só se você ainda não leu no dia.', desligados:'Um lembrete às 20h, só se você ainda não leu no dia.', bloqueados:`Estão bloqueadas para o ${NOME} neste aparelho. Para receber, libere nas ${iphone ? 'Notificações dos Ajustes do iPhone' : 'configurações do site, no navegador, ou nas notificações do app, nos ajustes do celular'}.`, instalar:`No iPhone, elas só chegam com o ${NOME} na tela do celular.`, nao:'Este navegador não recebe notificações.'}[s];
  if (s === 'embreve') return botaoInstalar('fino largo');
  return `<button class="chave" role="switch" aria-checked="${s === 'ligados'}" data-a="avisos" ${liga ? '' : 'disabled'}><span><b>Notificações</b><br><small>${nota}</small></span></button>${botaoInstalar('fino largo')}`;
}
function cartaoInstalar(){
  if (!podeInstalar() || Guarda.le('instalarNao')) return cartaoAvisos();
  return `<section class="bloco"><h2>${NOME} na tela do celular</h2><p>Fica com ícone próprio e abre como um app, sem a barra do navegador.</p>${botaoInstalar('vinho largo')}${bt('instalarNao','Agora não','texto largo')}</section>`;
}

/* ---------- entrada ---------- */
const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const erroE = () => `<p class="erro" id="erroE" role="alert">${esc(erroEntrada)}</p>`;
const cEmail = () => `<div class="pilha"><label for="eEmail">E-mail</label><input id="eEmail" name="email" type="email" value="${esc(ent.email)}" data-i="ent" data-c="email" autocomplete="username" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="254" required aria-describedby="erroE"></div>`;
const cSenha = (rot, nova) => `<div class="pilha"><label for="eSenha">${rot}</label><div class="senha"><input id="eSenha" name="password" type="password" autocomplete="${nova ? 'new' : 'current'}-password" autocapitalize="none" spellcheck="false" maxlength="72" ${nova ? 'minlength="8"' : ''} required aria-describedby="erroE${nova ? ' dSenha' : ''}"><button type="button" data-a="verSenha" aria-pressed="false" aria-label="Mostrar a senha">Mostrar</button></div>${nova ? `<small id="dSenha">Pelo menos 8 caracteres.${window.LECTIO.enviaEmail ? '' : ' Guarde bem: por enquanto não dá para recuperar a senha.'}</small>` : ''}</div>`;
const formE = (dentro, botao) => `<form id="formE" class="pilha" novalidate>${dentro}${erroE()}<button class="bt cheio largo">${botao}</button></form>`;
// O botão do Google só aparece quando a entrada por ele estiver ligada (config.js), e aí vem primeiro.
const comGoogle = form => { if (!window.LECTIO.google) return form; const g = `<button class="google" data-a="google">${G}<span>Continuar com o Google</span></button>`; return `${g}<p class="ou"><span>ou com e-mail</span></p>${form}`; };
const titulo = t => `<h2 id="tituloE" tabindex="-1">${t}</h2>`;
const modoAtual = () => ent.modo || (Guarda.le('conta') ? 'entrar' : 'criar'); // quem já entrou neste aparelho vê “Entrar” primeiro
const entradas = {
  criar: () => `${comGoogle(formE(`<div class="pilha"><label for="eNome">Seu nome</label><input id="eNome" name="name" type="text" value="${esc(ent.nome)}" data-i="ent" data-c="nome" autocomplete="name" maxlength="40" required aria-describedby="erroE"></div>${cEmail()}${cSenha('Crie uma senha', true)}`, chamado?.v ? 'Criar conta e entrar no grupo' : 'Criar conta'))}<div>${bt('modoE','Já tenho conta','texto','entrar')}</div><small>O grupo vê seu nome, o livro que você está lendo e as leituras a partir de hoje. Seu e-mail e as outras listas ficam só com você.</small>`,
  entrar: () => `${comGoogle(formE(`${cEmail()}${cSenha('Senha')}`, chamado?.v ? 'Entrar no grupo' : 'Entrar'))}<div>${bt('modoE','Criar conta','texto','criar')}${bt('modoE','Esqueci minha senha','texto','esqueci')}</div>`,
  esqueci: () => window.LECTIO.enviaEmail
    ? `${titulo('Trocar a senha')}<p>Digite o e-mail da sua conta. Vamos mandar um link para você escolher outra senha.</p>${formE(cEmail(), 'Mandar o link')}<div>${bt('modoE','Voltar','texto','entrar')}</div>`
    : `${titulo('Ainda não dá para trocar a senha')}<p>O ${NOME} ainda não envia e-mails, então não consegue mandar o link para uma senha nova. Fale com quem te convidou.</p>${bt('modoE','Voltar','cheio largo','entrar')}`,
  linkSenha: () => `${titulo('Veja seu e-mail')}<p>Se existe uma conta com <b class="link">${esc(ent.email)}</b>, o link chega em alguns minutos. Ele abre o ${NOME} para você escolher a senha nova.</p>${erroE()}${bt('modoE','Voltar','cheio largo','entrar')}<div>${bt('modoE','Mandar de novo','texto','esqueci')}</div>`,
  confira: () => `${titulo('Confirme seu e-mail')}<p>Abra o link que mandamos para <b class="link">${esc(ent.email)}</b>. Depois é só entrar aqui.</p><p>Não chegou? Veja também o spam. Se você já tinha uma conta com esse e-mail, entre com ela: nesse caso não mandamos nada.</p>${erroE()}${bt('modoE','Já confirmei, entrar','cheio largo','entrar')}<div class="linhaflex" style="flex-wrap:wrap">${bt('reenviar','Mandar de novo','texto')}${bt('modoE','Usar outro e-mail','texto','criar')}</div>`,
  nova: () => `${titulo('Escolha uma senha nova')}${formE(`<input name="email" type="email" value="${esc(Dados.email || '')}" autocomplete="username" readonly hidden>${cSenha('Senha nova', true)}`, 'Salvar e entrar')}`,
};
// Quem viu o convite e seguiu para entrar já disse que sim: não perguntamos de novo depois.
const aceitouConvite = () => { if (chamado?.v && chamado.cod === Guarda.le('convite')) Guarda.poe('conviteOk', chamado.cod); };
function modoEntrada(m, erro = ''){ ent.modo = m; erroEntrada = erro; pinta(); scrollTo(0,0); ($('#tituloE') || $('#formE input:not([hidden])'))?.focus({preventScroll:true}); }
function falhaCampo(id, m){ $('#erroE').textContent = m; const e = $('#' + id); e.setAttribute('aria-invalid','true'); e.focus(); }
async function enviaEntrada(){
  const modo = modoAtual(), v = id => $('#' + id)?.value ?? null, nome = v('eNome')?.trim(), email = v('eEmail')?.trim(), senha = v('eSenha');
  erroEntrada = ''; $('#erroE').textContent = ''; document.querySelectorAll('#formE [aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  if (nome === '') return falhaCampo('eNome','Escreva seu nome. É assim que o grupo vai ver você.');
  if (email != null && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return falhaCampo('eEmail', email ? 'Esse e-mail parece incompleto.' : 'Escreva seu e-mail.');
  if (senha === '') return falhaCampo('eSenha', modo === 'entrar' ? 'Escreva sua senha.' : 'Escolha uma senha.');
  if (senha != null && modo !== 'entrar' && senha.length < 8) return falhaCampo('eSenha','A senha precisa ter pelo menos 8 caracteres.');
  if (email != null) ent.email = email; if (nome) ent.nome = nome;
  if (['criar','entrar'].includes(modo)) aceitouConvite();
  let entrou = false;
  await faz(async () => {
    try{
      if (modo === 'criar'){ const cod = Guarda.le('convite'); entrou = await Dados.criaConta(nome, email, senha, cod && {cod, sim:Guarda.le('conviteOk') === cod}); if (!entrou) modoEntrada('confira'); }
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
const entrada = () => {
  const v = estado === 'entrar' && chamado?.v, comeco = ['criar','entrar'].includes(modoAtual());
  const chama = !v ? '' : `<div>${bolinha({nome:v.criador, cor:v.cor}, v.avatar, 'g')}</div><h1 class="menor">${v.so_quem_criou ? `${esc(v.criador)} chamou você para ler junto` : 'Um convite para ler junto'}</h1><p>${esc(v.nome)}${v.so_quem_criou ? '' : `, grupo de ${esc(v.criador)}`}, com ${plural(v.pessoas,'leitor','leitores')}.${v.tema ? ` Tema: ${esc(v.tema)}.` : ''}${v.meta ? ` Meta: ${pgs(v.meta)} por dia${v.meta_nova ? `, ${v.meta_nova} a partir de amanhã` : ''}.` : ''}${v.comeca ? ` Começa segunda, ${diaCurto(v.comeca)}.` : ''}</p>`;
  return `<div class="entrada"><div class="miolo">${v && comeco ? chama : `<h1>${NOME}</h1>${comeco ? '<p>Desafio de leitura entre amigos, página por página.</p>' : ''}`}${estado === 'entrar' && chamado?.invalido && comeco ? '<p role="status">Esse convite não vale mais. Peça um novo a quem chamou você.</p>' : ''}
  ${estado === 'abrindo' ? '<p>Abrindo…</p>' : estado === 'parado' ? `<p role="alert">${esc(erroEntrada)}</p>${bt('tentar','Tentar de novo','cheio largo')}` : entradas[modoAtual()]()}${estado === 'entrar' && comeco ? botaoInstalar('texto') : ''}</div></div>`;
};

/* ---------- Hoje: o registro já está aberto ---------- */
const inacabado = id => S.meu[id] && S.meu[id].pag < S.meu[id].total;
const livroDaVez = () => inacabado(reg.livro) && listaDe(reg.livro) === 'lendo' ? reg.livro : S.estante.lendo.find(inacabado) || null;
const metaHoje = () => fase() === 'valendo' ? metaDe(S.hoje) : 10;
// Já vem na página que cumpre a meta de hoje; com ela cumprida, sugere mais uma vez o tanto da meta.
const sugerida = id => { const m = metaHoje(), li = pagsDia(EU,S.hoje); return Math.min(paginasDe(id), progresso(id) + (li < m ? m - li : m)); };
const contaReg = () => { const id = livroDaVez(), ini = progresso(id), total = paginasDe(id), ate = reg.ate ?? sugerida(id); return {id, ini, total, ate, lidas:ate - ini, vale:ate > ini && ate <= total}; };
const bateu = () => fase() === 'valendo' && pagsDia(EU,S.hoje) >= metaHoje();
function frasePagina(c){
  if (c.ate > c.total) return `Este livro tem ${pgs(c.total)}.`;
  if (c.lidas <= 0) return `Você parou na ${c.ini}. Até onde foi hoje?`;
  const de = desdeOnde(c); if (de !== null) return `Da ${de} à ${c.ate}: ${pgs(c.ate - de)} hoje.`;
  if (estranha(c)) return `Você leu ${pgs(c.lidas)} hoje?`;
  const fim = c.ate === c.total ? 'Você termina o livro. ' : '';
  if (!valeNo(S, c.id, S.grupo)) return `${fim}Não vale em ${esc(S.grupo.nome)}: conta no livro e no Day streak.`;
  if (fase() !== 'valendo') return `${fim}Fica registrada no livro.`;
  const antes = pagsDia(EU,S.hoje), soma = antes + c.lidas, m = metaHoje();
  return fim + (antes >= m ? 'A meta de hoje já valeu ponto.' : soma >= m ? 'Cumpre a meta de hoje.' : `Hoje: ${soma} de ${pgs(m)}.`);
}
// Livro ainda na primeira página e um número grande: quase sempre é um livro que a pessoa já vinha lendo. Antes de contar tudo como de hoje, perguntamos.
const estranha = c => c.vale && !c.ini && c.lidas > Math.max(50, 3 * metaHoje());
const desdeOnde = c => reg.ate !== null && reg.desde !== null && c.vale && !c.ini ? Math.min(reg.desde, c.ate - 1) : null; // a página em que começou hoje, quando a pessoa disse que já estava lendo
const rotuloReg = c => c.vale ? `Registrar ${pgs(c.lidas)}` : 'Registrar';
function cartaoRegistro(){
  const id = livroDaVez();
  if (!id) return `<section class="cartao"><h2>Que livro você está lendo?</h2><p class="fraco">Escolha uma vez. Depois é só dizer até que página foi.</p>${bt('escolher',`${ic('busca')}Buscar livro`,'cheio largo')}</section>`;
  const c = contaReg(), b = livro(id);
  return `<section class="cartao" aria-label="Registrar leitura"><button class="qual" data-a="escolher" aria-label="${esc(b.titulo)}. Trocar de livro">${capa(b,46)}<span class="cresce"><b>${esc(b.titulo)}</b><small>${c.ini ? `Parou na ${c.ini} de ${c.total}` : `${pgs(c.total)}, do início`}</small></span><span class="trocar">Trocar</span></button>
    <div><label for="regAte">${desdeOnde(c) === null ? 'Li até a página' : 'Hoje comecei na página'}</label><div class="passo">${icone('regMenos','menos','Uma página a menos')}<input type="text" id="regAte" data-i="regAte" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="off" enterkeyhint="done" value="${desdeOnde(c) ?? c.ate}">${icone('regMais','mais','Uma página a mais')}</div><p class="conta" id="regConta" aria-live="polite">${frasePagina(c)}</p></div>
    <div id="regBotoes" style="display:grid;gap:inherit">${botoesReg(c)}</div></section>`;
}
function botoesReg(c){
  const de = desdeOnde(c);
  if (de !== null) return `${bt('registrarDe',`Registrar ${pgs(c.ate - de)}`,'cheio largo')}<div class="miudos"><button data-a="soPagina">Ainda não li hoje</button><button data-a="desdeNao">Voltar</button></div>`;
  if (estranha(c)) return `${bt('jaLia','Não, já estava lendo','cheio largo')}${bt('registrar',`Sim, li ${c.lidas} hoje`,'fino largo')}`;
  return `${bt('registrar',rotuloReg(c),'cheio largo','',c.vale ? '' : 'disabled')}<div class="miudos">${c.ini ? '' : `<button data-a="acertar" data-v="${esc(c.id)}">Já tinha começado</button>`}<button data-a="regFim">Terminei o livro</button></div>`;
}
function cartaoFeito(){
  const l = S.leituras.find(x => x.id === reg.feito), b = livro(l.livro), n = l.fora ? l.paginas : pagsDia(EU,S.hoje), eu = S.grupo ? lugar(EU) : {}, vale = fase() === 'valendo' && !l.fora, ok = !vale || bateu(), url = l.fotoLocal || l.foto;
  const junto = vale ? ranking().filter(r => r.pos === eu.pos && r.p.id !== EU && r.pts).map(r => r.p.nome) : [];
  const primeira = eu.pts === 1 && S.leituras.filter(x => x.quem === EU && !x.anulada).length === 1;
  const linha = l.pendente ? 'Guardada no aparelho, sem internet. Vai sozinha quando a conexão voltar, em até dois dias.' : l.fora ? `Ficou no livro e no Day streak. Este livro não vale em ${esc(S.grupo.nome)}.` : !vale ? contaPorque() : !eu.pts ? 'O primeiro ponto vem com a meta do dia.' : `${primeira ? 'Sua primeira leitura aqui já valeu 1 ponto.' : `${plural(eu.pts,'ponto','pontos')}, ${eu.pos}º lugar${junto.length ? ` com ${esc(lista(junto))}` : ''}.`}`;
  return `<section class="cartao feito" aria-label="Leitura registrada"><div class="linhaflex" role="status"><span class="selo ${novo ? 'pula' : ''}">${ic(ok ? 'certo' : 'hoje')}</span><div class="cresce"><h2>${l.fora ? `${pgs(n)} registrada${n === 1 ? '' : 's'}` : !vale ? `${pgs(n)} hoje` : ok ? 'Meta de hoje cumprida' : `${falta(metaHoje() - n,'página','páginas')} hoje`}</h2><p>${linha}</p></div></div>
    <div class="linhaflex qual">${capa(b,46)}<span class="cresce"><b>${esc(b.titulo)}</b><small>${pgs(l.paginas)}, ${l.ate === paginasDe(l.livro) ? 'até o fim do livro' : `até a ${l.ate}`}</small></span>${bt('corrigir',`${ic('desfaz')}Corrigir`,'fino corrige')}</div>
    <div class="tripla">${url ? `<button class="bt fino" data-a="verFoto" data-v="${l.id}">${ic('certo')}Ver foto</button>` : `<label class="bt fino" for="foto">${ic('foto')}Foto</label><input type="file" id="foto" accept="image/*" class="some">`}${bt('frase',`${ic('marca')}Frase`,'fino',l.livro)}${bt('compartilhar',`${ic('envia')}Compartilhar`,'fino',l.livro)}</div>
    <div class="miudos"><button data-a="lerMaisUm">Li mais um pouco</button></div></section>`;
}
// Só para quem está em grupo com tema, e só enquanto o livro aberto não tem resposta.
function perguntaVale(){
  const id = livroDaVez(), gs = id ? semMarca(id) : []; if (!gs.length) return '';
  return `<section class="bloco"><p><b>${esc(livro(id).titulo)}</b> vale em ${esc(lista(gs.map(g => `${g.nome} (${g.tema})`)))}?</p><small>Enquanto você não responde, ele vale.</small>${bt('vale','Responder','fino largo',id)}</section>`;
}
function ondeVale(id){
  const gs = comTema(); if (!gs.length) return '';
  const sim = gs.filter(g => valeNo(S, id, g)).map(g => g.nome);
  return `<div class="linhaflex"><p class="cresce"><span class="rot">Nos grupos com tema</span><br>${sim.length ? `Vale em ${esc(lista(sim))}` : 'Não vale em nenhum'}</p>${bt('vale','Mudar','texto',id)}</div>`;
}
// Quem do grupo já leu hoje, a própria pessoa primeiro. Cada um é um botão que abre o que leu e o que está lendo. Sem número nem lugar: a colocação mora na aba Grupo.
function quemLeu(){
  const ids = ativos().map(p => p.id).filter(id => diasDe(id).hoje), v = [...ids.filter(id => id === EU), ...ids.filter(id => id !== EU)], MAX = v.length > 8 ? 7 : 8;
  const frase = !v.length ? 'Ninguém leu ainda hoje. Quem começa?' : v.length === ativos().length ? 'Todo o grupo já leu hoje.' : v.length > MAX ? `E mais ${v.length - MAX}.` : '';
  return `<section class="sec"><header><h2>Quem já leu hoje</h2>${bt('ir','Ver grupo','texto','grupo')}</header>${v.length ? `<ul class="quemleu">${v.slice(0, MAX).map(id => { const nome = id === EU ? 'Você' : esc(pessoa(id).nome); return `<li><button data-a="pessoa" data-v="${id}" aria-label="${nome}: ver o que leu hoje e o que está lendo">${avatar(id)}<span>${nome}</span></button></li>`; }).join('')}</ul>` : ''}${frase ? `<p>${frase}</p>` : ''}</section>`;
}
// A mudança de meta, para o grupo inteiro: um dia antes e na primeira semana dela.
function mudancaMeta(dias){
  const m = fase() === 'valendo' ? S.desafio.metas?.at(-1) : null; if (!m || m.desde <= somaDias(S.hoje,-dias)) return '';
  return `${m.desde > S.hoje ? 'Amanhã a meta muda' : m.desde === S.hoje ? 'Hoje a meta mudou' : `A meta mudou ${dia(m.desde)}`}: de ${metaDe(somaDias(m.desde,-1))} para ${pgs(m.meta)} por dia.`;
}
function semanaMini(){
  if (fase() !== 'valendo') return '';
  const seg = segunda(S.hoje), d = S.desafio, feitas = metasSemana(EU,seg), frase = feitas >= d.freq ? `Semana completa: ${feitas} de ${d.freq} metas` : `${feitas} de ${d.freq} metas na semana`;
  return `<div class="mini" aria-hidden="true">${SEMANA.map((s,i) => { const x = somaDias(seg,i), n = pagsDia(EU,x), ok = n >= metaDe(x), hoje = x === S.hoje; return `<span class="${hoje ? 'hoje' : ''}"><i class="${ok ? 'ok' : n ? 'meio' : ''} ${ok && hoje && novo ? 'cresceu' : ''}" style="${ok ? `background:${PANOS[i]}` : ''}">${n || ''}</i>${hoje ? 'hoje' : s}</span>`; }).join('')}</div><p class="metas">${frase}</p>`;
}
const quandoDesafio = () => { const d = S.desafio, f = fase(), resta = entre(S.hoje, fimDe(d)); return f === 'encerrado' ? `Encerrado em ${diaCurto(fimDe(d))}` : f === 'marcado' ? `Começa ${dia(d.inicio)}` : `Semana ${Math.min(d.semanas, Math.floor(entre(d.inicio,S.hoje)/7)+1)} de ${d.semanas}, ${resta ? falta(resta,'dia','dias').toLowerCase() : 'último dia'}`; };

const telas = {
  hoje(){
    if (reg.dia !== S.hoje) Object.assign(reg, {dia:S.hoje, ate:null, feito:null, aberto:false}); // virou o dia com o app aberto
    if (reg.feito && !S.leituras.some(l => l.id === reg.feito && !l.anulada)) reg.feito = null;
    if (!reg.feito && !reg.aberto && bateu()) reg.feito = S.leituras.find(l => l.quem === EU && l.dia === S.hoje && !l.anulada)?.id || null;
    const f = fase();
    const aviso = f === 'marcado' ? S.desafio.adiado ? `O começo de ${esc(S.desafio.nome)} mudou para ${dia(S.desafio.inicio)}. A colocação começa do zero nesse dia.` : `${esc(S.desafio.nome)} começa ${dia(S.desafio.inicio)}. O que você ler antes não pontua.` : f === 'encerrado' ? 'O desafio acabou. Você pode seguir lendo.' : mudancaMeta(1);
    return `<header class="campo"><div class="dentro estreito">${topo()}${reg.feito ? cartaoFeito() : cartaoRegistro()}${semanaMini()}${aviso ? `<p class="metas">${aviso}</p>` : ''}${f === 'encerrado' ? bt('resultado','Ver resultado','fino largo') : ''}${f === 'valendo' || aviso ? '' : '<div class="respiro"></div>'}</div></header>${faixa()}
    <div class="corpo estreito">${perguntaVale()}${!S.grupo ? semGrupo() : ativos().length > 1 ? quemLeu() : ''}${reg.feito ? cartaoInstalar() : ''}</div>`;
  },
  // Colocação e mural numa tela só; o que é de cuidar fica atrás da medalha e do botão de ajustes.
  grupo(){
    if (!S.grupo) return `<header class="campo"><div class="dentro estreito" style="padding-bottom:20px">${topo()}<h1>Grupo</h1></div></header>${faixa()}<div class="corpo estreito">${semGrupo()}</div>`;
    const d = S.desafio, f = fase(), adm = euAdmin(), so = ativos().length === 1, r = ranking(), eu = r.findIndex(x => x.p.id === EU), curto = r.length <= 6 || ui.ranking === S.grupo.id ? r : eu < 5 ? r.slice(0,5) : [...r.slice(0,5), r[eu]];
    const outros = S.grupos.length > 1 ? `<div class="abas" role="group" aria-label="Seus grupos">${S.grupos.map(g => `<button class="chip" style="border-color:#ffffff80" data-a="trocaGrupo" data-v="${g.id}" aria-pressed="${g.id===S.grupo.id}">${esc(g.nome)}</button>`).join('')}</div>` : '';
    return `<header class="campo"><div class="dentro estreito">${topo(denunciasEm(S.grupo.id) ? `<button class="redondo" data-a="cuidar" aria-label="Cuidar do grupo, ${plural(denunciasEm(S.grupo.id),'denúncia','denúncias')} para ver">${ic('engrenagem')}<i class="ponto"></i></button>` : icone('cuidar','engrenagem','Cuidar do grupo'))}${outros}<div class="linhaflex cabeca"><div class="cresce"><small>${esc(S.grupo.nome)}${S.grupo.tema ? `, tema: ${esc(S.grupo.tema)}` : ''}</small><h1>${d ? esc(d.nome) : 'Sem desafio ainda'}</h1><p>${d ? `${quandoDesafio()}. ${pgs(metaDe(S.hoje))} por dia, ${d.freq}× por semana.` : adm ? 'Escolha a meta e comece.' : 'Um admin ainda vai preparar o desafio.'}</p></div>${d ? `<button data-a="trofeuVer" aria-label="Ver o troféu e as regras">${medalha(d.trofeu,84)}</button>` : ''}</div>
      ${!d && adm ? bt('novoDesafio','Preparar desafio','cheio largo') : f === 'encerrado' ? bt('resultado','Ver resultado','cheio largo') : ''}${so && adm ? bt('convidar',`${ic('convite')}Convidar amigos`,`${!d || f === 'encerrado' ? 'fino' : 'cheio'} largo`) : ''}</div></header>${faixa()}
    <div class="corpo estreito">${mudancaMeta(7) ? `<div class="bloco"><p>${mudancaMeta(7)} Os pontos já ganhos ficam.</p></div>` : ''}<section class="sec" aria-label="Colocação"><ol class="solto">${curto.map(linhaRanking).join('')}</ol>${curto.length < r.length ? bt('verRanking',`Ver os ${r.length}`,'fino largo') : ''}</section>
    <section class="sec"><header><h2>Mural</h2>${bt('frase',`${ic('marca')}Compartilhar frase`,'texto')}</header><div>${S.trechos.map(postHtml).join('') || '<p class="fraco">As frases que o grupo marcar aparecem aqui.</p>'}</div></section></div>`;
  },
  estante(){
    return `<header class="campo"><div class="dentro estreito" style="padding-bottom:18px">${topo()}<h1 class="some">Livros</h1><div class="busca clara">${ic('busca')}<input type="search" id="busca" data-i="busca" value="${esc(ui.busca)}" placeholder="Buscar por título ou autor" aria-label="Buscar livro por título ou autor" autocomplete="off" enterkeyhint="search"></div></div></header>${faixa()}
    <div class="corpo estreito"><div id="resultados" class="pilha" style="gap:18px">${estanteMiolo()}</div></div>`;
  },
  perfil(){
    const p = pessoa(EU), ts = trofeusDe(EU);
    return `<header class="campo"><div class="dentro estreito" style="padding-bottom:22px">${topo()}<h1><button class="meunome" data-a="avatar">${avatar(EU,'g')}<span>${esc(p.nome)}<small>${bichoDe(EU) ? 'Trocar avatar' : 'Escolher avatar'}</small></span></button></h1></div></header>${faixa()}
    <div class="corpo estreito">
      ${ts.length ? `<section class="sec"><h2>Troféus</h2><div class="opcoes" style="grid-template-columns:repeat(2,minmax(0,1fr))">${ts.map(t => trofeuGanho(t, true)).join('')}</div></section>` : ''}
      <section class="sec"><h2>Suas leituras</h2><ul class="atos">${historico(EU,5)}</ul></section>
      <div>${denunciasEm() ? item('denuncias','bandeira',`${plural(denunciasEm(),'denúncia','denúncias')} para ver`) : ''}${!S.protecao.cuido ? '' : gratis() ? itemPreso('numeros','hoje','Estatísticas','Seu ritmo e a previsão dos livros') : item('numeros','hoje','Estatísticas','Seu ritmo e a previsão dos livros')}${item('ajustes','engrenagem','Ajustes','Cor, notificações, grupos e conta')}</div>
    </div>`;
  },
};
const historico = (q,n) => S.leituras.filter(l => l.quem === q).slice(0,n).map(l => ato(l,true)).join('') || '<li>Nenhuma leitura ainda.</li>';
const lugarDe = t => t.lugar || 1;
const trofeuGanho = (t, meu) => `<div class="bloco trofeu">${medalha(t.trofeu,104)}<b>${esc(t.desafio)}</b><small>${lugarDe(t)}º lugar</small><small>${esc(t.trofeu.frase)}</small><small>${diaCurto(t.dia)} de ${t.dia.slice(0,4)}</small>${meu ? `<button class="chip" data-a="postTrofeu" data-v="${t.desafioId}" aria-label="Compartilhar o troféu ${esc(t.desafio)}">${ic('envia')}Compartilhar</button>` : ''}</div>`;

function postHtml(p){
  const b = livro(p.livro), meu = p.gostei.includes(EU), n = p.com.length;
  return `<article class="post"><div class="linhaflex">${avatar(p.quem)}<div class="cresce"><b>${esc(pessoa(p.quem).nome)}</b><br><small>${esc(b.titulo)}${p.pag ? `, p. ${p.pag}` : ''}</small></div>${p.quem === EU ? '' : icone('opcoes','pontos',`Opções da frase de ${pessoa(p.quem).nome}`,'trecho:'+p.id)}</div>
  <blockquote class="trecho"><mark>${esc(p.trecho)}</mark></blockquote>${p.texto ? `<p>${esc(p.texto)}</p>` : ''}
  <div class="acoes"><button class="bt" data-a="gostar" data-v="${p.id}" aria-pressed="${meu}" aria-label="Marcar frase, ${p.gostei.length} marcaram">${ic('marca')}${p.gostei.length || 'Marcar'}</button>${bt('comentar',`${ic('mural')}${n || 'Comentar'}`,'',p.id,`aria-label="${n ? plural(n,'comentário','comentários') : 'Comentar'}"`)}</div></article>`;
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
  return `${meus.map(id => livroLinha(id, `<br><small>${paginasDe(id) ? `${pgs(paginasDe(id))}, em` : 'Em'} “${nomeLista(listaDe(id))}”</small>`, a)).join('')}
  ${fora.map(b => `<button class="livro" data-a="doCatalogo" data-v="${catalogo.livros.indexOf(b)}">${capa(b,72)}<span><h3>${esc(b.titulo)}</h3><small>${esc(b.autor || 'Autor não informado')}<br>${[b.paginas && pgs(b.paginas), b.editora, b.ano].filter(Boolean).map(esc).join(', ')}</small></span></button>`).join('')}
  ${catalogo.indo ? '<p class="fraco" role="status">Buscando no catálogo…</p>' : q.trim().length < 3 ? '<p class="fraco">Digite pelo menos 3 letras.</p>' : `<div class="bloco"><p>${catalogo.falta ? AVISOS[catalogo.falta] || AVISOS.catalogo : fora.length || meus.length ? 'Não é nenhum destes?' : `Não achei “${esc(q)}”. Confira se as palavras estão inteiras, ou cadastre à mão: bastam o título e as páginas.`}</p><div>${bt('manual','Cadastrar à mão','fino')}</div></div>${fora.length && catalogo.fonte === 'openlibrary' ? '<p class="fraco">Catálogo: <a href="https://openlibrary.org" target="_blank" rel="noopener" style="color:inherit">Open Library</a></p>' : ''}`}`;
}
function estanteMiolo(){
  if (ui.busca.trim()) return resultados(ui.busca,'livro');
  const tudoDela = S.estante[ui.lista], fila = ui.lista === 'fila', ids = ui.todos === ui.lista || fila ? tudoDela : tudoDela.slice(0,60);
  return `<div class="abas" role="group" aria-label="Listas">${LISTAS.map(([k,t]) => `<button class="chip" data-a="lista" data-v="${k}" aria-pressed="${ui.lista===k}">${t} <span>${S.estante[k].length}</span></button>`).join('')}</div>
  ${ids.length ? ids.map((id,i) => fila ? `<div class="linhaflex"><div class="cresce">${livroLinha(id, `<br><small>${i ? `${i+1}º da fila` : 'O próximo a abrir'}</small>`)}</div><div>${icone('sobe','cima',`Subir ${livro(id).titulo}`,id,i?'':'disabled')}<br>${icone('desce','baixo',`Descer ${livro(id).titulo}`,id,i<ids.length-1?'':'disabled')}</div></div>` : livroLinha(id)).join('') : '<div class="bloco"><p>Lista vazia. Busque um título acima e escolha onde guardar.</p></div>'}
  ${ids.length < tudoDela.length ? bt('verTodos',`Mostrar os ${tudoDela.length}`,'fino largo') : ''}<div>${item('goodreads','convite','Trazer do Goodreads','Seus livros e listas de lá')}</div>`;
}

/* ---------- folhas (painéis que sobem) ---------- */
const passo = (campo,val,rot,sub) => `<div class="passo">${icone('menos','menos',`Menos: ${rot}`,campo)}<output>${val}<small>${sub}</small></output>${icone('mais','mais',`Mais: ${rot}`,campo)}</div>`;
const campo = (id,rot,c,v,extra='') => `<div class="pilha"><label for="${id}">${rot}</label><input id="${id}" data-i="campo" data-c="${c}" value="${esc(v ?? '')}" autocomplete="off" ${extra.includes('type=') ? '' : 'type="text"'} ${extra}></div>`;
const MOTIVOS = [['ofensa','Ofensa ou assédio'],['sexual','Conteúdo sexual'],['violencia','Violência ou ameaça'],['golpe','Golpe ou propaganda'],['privacidade','Expõe alguém'],['direitos','Copia obra sem poder'],['menor','Põe criança ou adolescente em risco'],['outro','Outro motivo']];
const confere = v => (v || '').trim().toUpperCase() === 'EXCLUIR';
const quandoAcaba = b => b.longe ? 'Daqui a mais de 2 anos' : `Por volta de ${diaCurto(b.dia)}${b.dia.slice(0,4) === S.hoje.slice(0,4) ? '' : ` de ${b.dia.slice(0,4)}`}`;
const POUCAS = 4; // previsões à vista antes de “Mostrar”
function previsoesDe(f){
  const v = f.e.previsoes, nota = b => b.falta ? {leitura:'Sem data: ainda não tem leitura aqui', parado:'Sem data: parado há mais de duas semanas'}[b.falta] : `${falta(b.resta,'página','páginas')}${b.dias < 7 ? '. Pode mudar bastante' : ''}`;
  return `<ul class="atos">${(f.todas ? v : v.slice(0, POUCAS)).map(b => `<li><span class="cresce">${esc(livro(b.id).titulo)}<br><small>${nota(b)}</small></span>${b.falta ? '' : `<b style="white-space:nowrap">${b.longe ? 'mais de 2 anos' : diaCurto(b.dia) + (entre(S.hoje, b.dia) < 300 ? '' : ` ${b.dia.slice(0,4)}`)}</b>`}</li>`).join('')}</ul>${f.todas || v.length <= POUCAS ? '' : bt('verPrevisoes',`Mostrar os ${v.length}`,'fino largo')}<small>Datas aproximadas, pelo seu ritmo em cada livro nas últimas duas semanas.</small>`;
}
const folhas = {
  escolher(f){
    return {t:'Que livro?', c:`<div class="busca">${ic('busca')}<input type="search" id="buscaLer" data-i="buscaLer" value="${esc(f.q||'')}" placeholder="Buscar por título ou autor" aria-label="Buscar livro" autocomplete="off"></div><div id="resLer" class="pilha" style="gap:16px">${lerLista(f)}</div>`};
  },
  livro(f){
    const b = f.novo || livro(f.id), n = f.novo ? 0 : progresso(b.id), total = f.novo ? b.paginas : paginasDe(b.id), k = f.novo ? null : listaDe(b.id);
    return {t:'Livro', c:`<div class="livro">${capa(b,96)}<div><h2>${esc(b.titulo)}</h2><p class="fraco">${esc(b.autor)}${total ? `<br>${n && n < total ? `página ${n} de ${total}` : pgs(total)}` : ''}${b.editora || b.ano ? `<br>${esc([b.editora,b.ano].filter(Boolean).join(', '))}` : ''}</p></div></div>
      <div class="pilha"><p class="rot">${k ? 'Está em' : 'Guardar para depois'}</p><div class="chips">${LISTAS.filter(([v]) => k || v !== 'lendo').map(([v,t]) => `<button class="chip" data-a="guardar" data-v="${v}" aria-pressed="${k===v}">${t}</button>`).join('')}</div>
      ${k ? `<div class="miudos inicio"><button data-a="acertar" data-v="${esc(b.id)}">Acertar páginas</button><button data-a="frase" data-v="${esc(b.id)}">Frase do livro</button><button data-a="tirar" data-v="${esc(b.id)}">Tirar da estante</button></div>` : ''}</div>${k ? ondeVale(b.id) : ''}
      ${lendoComigo(b)}`, p:k === 'terminei' ? '' : bt('lerAgora',k === 'lendo' ? 'Registrar leitura' : 'Ler este agora','vinho largo')};
  },
  vale(f){
    const b = livro(f.id);
    return {t:'Onde este livro vale?', c:`<div class="linhaflex">${capa(b,56)}<div><h3>${esc(b.titulo)}</h3><small>${esc(b.autor)}</small></div></div>
      <ul class="atos">${comTema().map(g => `<li><button class="chave" role="switch" aria-checked="${f.sim.includes(g.id)}" data-a="valeTroca" data-v="${g.id}"><span><b>${esc(g.nome)}</b><br><small>Tema: ${esc(g.tema)}</small></span></button></li>`).join('')}</ul>
      <p class="fraco">Você responde uma vez por livro. Grupos sem tema aceitam qualquer livro. Se mudar depois, os pontos que você já ganhou ficam.</p><p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarVale','Salvar','vinho largo')};
  },
  tema(f){ return {t:'Tema do grupo', c:`<div class="chips" role="group" aria-label="Tema do grupo">${['',...TEMAS].map(t => `<button class="chip" data-a="temaSet" data-v="${esc(t)}" aria-pressed="${!f.outro && f.tema === t}">${t || 'Sem tema'}</button>`).join('')}<button class="chip" data-a="temaOutro" aria-pressed="${!!f.outro}">Outro</button></div>${f.outro ? campo('tOutro','Qual?','tema',f.tema,'maxlength="30"') : ''}
      <p class="fraco">Com um tema, cada pessoa marca se o livro dela vale neste grupo. ${f.novo ? '' : 'Muda só as próximas leituras: os pontos já ganhos ficam.'}</p><p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarTema','Salvar','vinho largo')}; },
  goodreads(f){
    const r = f.r, escolhe = rot => `<label class="bt ${r ? 'texto' : 'vinho'} largo" for="arquivoG">${rot}</label><input type="file" id="arquivoG" accept=".csv,.txt,text/csv,text/plain,text/comma-separated-values,application/csv,application/vnd.ms-excel" class="some">`;
    if (!r) return {t:'Trazer do Goodreads', c:`<p>O aplicativo do Goodreads não exporta. O site, sim:</p><ol class="passos"><li><span>No navegador, abra a <a href="https://www.goodreads.com/review/import" target="_blank" rel="noopener">página de exportar do Goodreads</a>. No celular, peça a <b>versão para computador</b> no menu do navegador.</span></li><li><span>Toque em <b>Export Library</b> e espere aparecer o link <b>Your export from…</b> Pode levar alguns minutos.</span></li><li><span>Toque nesse link para baixar o arquivo, volte aqui e escolha o arquivo.</span></li></ol><p class="fraco">Usamos só título, autor, páginas, lista e data. Suas notas e resenhas não saem deste aparelho. Os livros trazidos não valem pontos nem Day streak.</p><p class="erro" id="erroF" role="alert"></p>`, p:escolhe('Escolher o arquivo')};
    const conta = LISTAS.map(([k,t]) => [t, r.novos.filter(b => b.lista === k).length]).filter(x => x[1]), lendo = r.novos.filter(b => b.lista === 'lendo'), semPag = r.novos.filter(b => !b.paginas && b.lista !== 'lendo').length, outras = Object.entries(r.outras);
    return {t:'Trazer do Goodreads', c:`<div class="pilha"><p class="rot">${r.novos.length ? `${plural(r.novos.length,'livro','livros')} para trazer` : 'Nada novo para trazer'}</p><ul class="atos">${conta.map(([t,n]) => `<li><span class="cresce">${t}</span><b>${n}</b></li>`).join('')}</ul>${r.ja ? `<p class="fraco">${r.ja === 1 ? '1 já está na sua estante e fica como está.' : `${r.ja} já estão na sua estante e ficam como estão.`}</p>` : ''}${r.novos.length && outras.length ? `<p class="fraco">De listas que você criou lá: ${esc(lista(outras.slice(0,4).map(([n,q]) => `${n} (${q})`).concat(outras.length > 4 ? ['outras'] : [])))}. Os que você leu vão para “Terminei”, e o resto para “Quero ler”.</p>` : ''}${semPag ? `<p class="fraco">${semPag === 1 ? '1 veio' : `${semPag} vieram`} sem o número de páginas. Você informa quando for ler.</p>` : ''}</div>
      ${lendo.length ? `<div class="pilha"><p class="rot">Onde você parou?</p>${lendo.map(b => `<div class="bloco pilha"><p><b>${esc(b.titulo)}</b><br><small>${esc(b.autor)}${b.paginas ? `${b.autor ? ', ' : ''}${pgs(b.paginas)}` : ''}</small></p>${b.paginas ? '' : campo('gt'+b.id,'Quantas páginas tem?','t'+b.id,f['t'+b.id],'type="number" inputmode="numeric" min="1" max="20000"')}${campo('gp'+b.id,'Página em que você está','p'+b.id,f['p'+b.id],'type="number" inputmode="numeric" min="0" placeholder="0"')}</div>`).join('')}${lendo.some(b => !b.paginas) ? '<small>Sem o número de páginas, o livro vai para “Quero ler”.</small>' : ''}</div>` : ''}<p class="erro" id="erroF" role="alert"></p>`,
      p:`${r.novos.length ? bt('trazer',`Trazer ${plural(r.novos.length,'livro','livros')}`,'vinho largo') : ''}${escolhe('Escolher outro arquivo')}`};
  },
  edicao(f){ // páginas da edição da pessoa e, se ela já começou, onde está
    const b = f.novo || livro(f.id);
    return {t:f.acerta ? 'Acertar páginas' : 'Sua edição', c:`<div class="linhaflex">${capa(b,56)}<div><h3>${esc(b.titulo)}</h3><small>${esc(b.autor)}</small></div></div>
      ${campo('ePag','Quantas páginas tem a sua edição?','paginas',f.paginas,'type="number" inputmode="numeric" min="1" max="20000"')}
      ${f.para === 'lendo' || f.acerta ? campo('eAtual','Em que página você está?','atual',f.atual,'type="number" inputmode="numeric" min="0"') + `<small>O que você leu antes de usar o ${NOME} não vira ponto.</small>` : ''}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarEdicao','Guardar','vinho largo')};
  },
  manual(f){
    return {t:'Cadastrar livro', c:`${campo('mTitulo','Título','titulo',f.titulo,'maxlength="200"')}${campo('mAutor','Autor','autor',f.autor,'maxlength="200"')}${campo('mPag','Número de páginas','paginas',f.paginas,'type="number" inputmode="numeric" min="1" max="20000"')}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarManual','Continuar','vinho largo')};
  },
  pessoa(f){
    const p = pessoa(f.id), x = lugar(p.id), ts = trofeusDe(p.id), MAX = 4;
    // Dos colegas, o aparelho já tem o livro da vez; os outros de "Lendo" chegam logo depois de abrir (acoes.pessoa).
    const lendo = p.id === EU ? S.estante.lendo.map(id => ({livro:id, pag:S.meu[id].pag, total:S.meu[id].total})) : f.lendo || (p.livro ? [p] : []), leuHoje = S.leituras.filter(l => l.quem === p.id && l.dia === S.hoje && !l.anulada);
    return {t:esc(p.nome), c:`<div class="linhaflex">${avatar(p.id,'g')}<p class="cresce">${S.desafio ? `${x.pts?`${x.pos}º lugar com `:''}${plural(x.pts,'ponto','pontos')}. ` : ''}${streakTexto(p.id)}${p.seq ? `, ${semanasTexto(p.seq)}` : ''}.</p></div>${p.id === EU && S.avatares ? bt('avatar', bichoDe(EU) ? 'Trocar avatar' : 'Escolher avatar','fino largo') : ''}
      ${leuHoje.length ? `<div class="pilha"><p class="rot">Leu hoje</p>${leuHoje.map(l => `<p><b>${pgs(l.paginas)}</b> de ${esc(livro(l.livro).titulo)}, até a ${l.ate}</p>`).join('')}</div>` : ''}
      ${lendo.length ? `<div class="pilha"><p class="rot">Lendo agora</p>${lendo.slice(0,MAX).map(x => { const b = livro(x.livro); return `<div class="livro">${capa(b,72)}<div><h3>${esc(b.titulo)}</h3><small>${esc(b.autor)}</small>${barra(x.pag,x.total)}<small>página ${x.pag} de ${x.total}</small></div></div>`; }).join('')}${lendo.length > MAX ? `<p class="fraco">E mais ${plural(lendo.length - MAX,'livro','livros')}.</p>` : ''}</div>` : ''}
      <div class="vitrine" style="margin-top:0;padding-bottom:0"><div class="pilha">${semanaVisual(p.id)}</div></div>
      ${ts.length?`<div class="pilha"><p class="rot">Troféus</p><div class="opcoes" style="grid-template-columns:repeat(2,minmax(0,1fr))">${ts.map(t => trofeuGanho(t)).join('')}</div></div>`:''}
      <div class="pilha"><p class="rot">Leituras</p><ul class="atos">${historico(p.id,12)}</ul></div>${p.id === EU ? '' : `<div class="miudos inicio"><button data-a="denunciar" data-v="pessoa:${p.id}">Denunciar</button>${S.protecao.bloqueei.some(b => b.id === p.id) ? `<button data-a="desbloquear" data-v="${p.id}">Desbloquear</button>` : `<button data-a="bloquear" data-v="${p.id}">Bloquear</button>`}</div>`}`};
  },
  criarPost(f){
    const T = f.trofeu, b = !T && livro(f.livro), {dias,hoje} = numerosPost(), M = T ? Post.TROFEUS : Post.MODELOS;
    const previa = `<div class="vitrine previa"><canvas id="postTela" class="${f.tamanho}" role="img"></canvas></div>`;
    // A imagem já vem pronta; modelo, cor e tamanho ficam numa segunda vista, com a mesma prévia em cima.
    if (f.visual) return {t:'Visual do post', c:`${previa}
      <div class="pilha"><p class="rot">Modelo: <span class="leve">${M[f.modelo][0]}</span></p><div class="abas fundos" style="margin-inline:-18px;padding-inline:18px" role="group" aria-label="Modelo">${livresAntes(T ? 'trofeu' : 'modelo', Object.entries(M)).map(([k,o]) => opcao(T ? 'trofeu' : 'modelo','postModelo',k,f.modelo,o[0],f.modelo===k,`<img src="${Post.miniPronta(k,f.cor,T) || minisAntes[(T?.id || '') + k] || VAZIA}" data-mini="${k}" alt="" width="72" height="72">`)).join('')}</div></div>
      <div class="pilha"><p class="rot">Cor: <span class="leve">${f.cor ? Post.CORES[f.cor].nome : 'a do modelo'}</span></p><div class="abas tintas" style="margin-inline:-18px;padding-inline:18px" role="group" aria-label="Cor">${[['',null],...Object.entries(Post.CORES)].map(([k,c]) => { const P = c || Post.CORES[M[f.modelo][1]]; return opcao(T ? 'trofeu' : 'corPost','postCor',k,f.cor,c ? c.nome : 'A cor do modelo',(f.cor||'')===k,`<i style="background:linear-gradient(135deg,${P.fundo[0]} 50%,${P.detalhe} 50%)">${c ? '' : ic('desfaz')}</i>`); }).join('')}</div></div>
      <div class="seg" role="group" aria-label="Tamanho">${Object.entries(Post.TAMANHOS).map(([k,o]) => `<button data-a="postTamanho" data-v="${k}" aria-pressed="${f.tamanho===k}">${o[0]}<br><small>${o[1]}</small></button>`).join('')}</div>
      ${T ? `<div>${T.grupo ? chavePost(f,'verGrupo',`Mostrar o nome do grupo`) : ''}${T.pontos ? chavePost(f,'verPontos',`Mostrar ${contaTrofeu(T)}`) : ''}</div>` : `<div>${hoje ? chavePost(f,'verPaginas',`Mostrar ${plural(hoje,'página','páginas')} de hoje`) : ''}${dias ? chavePost(f,'verStreak',`Mostrar Day streak ${dias}`) : ''}</div>`}`, p:bt('voltar','Pronto','vinho largo')};
    return {t:T ? 'Post do troféu' : 'Criar post', c:`${previa}
      ${T ? '' : `<div class="pilha"><label for="postFrase">Frase do livro</label><textarea id="postFrase" data-i="postFrase" maxlength="${Math.max(Post.LIMITE, f.frase.length)}" placeholder="Escreva ou cole uma frase. Sem ela, o post mostra só o livro.">${esc(f.frase)}</textarea><small id="postConta" aria-live="polite">${contaPost(f)}</small></div>`}
      <div>${item('postVisual','caneta','Mudar visual',`${M[f.modelo][0]}, ${f.cor ? Post.CORES[f.cor].nome.toLowerCase() : 'cor do modelo'}, ${Post.TAMANHOS[f.tamanho][0].toLowerCase()}`)}</div>
      ${T ? `<p class="fraco">Só aparece o que é seu: nenhum nome ou foto de outra pessoa. A imagem é feita no seu aparelho.</p>` : `<p class="fraco">${esc(b.titulo)}${b.autor ? `, ${esc(b.autor)}` : ''}. O post não vai para o mural, e a imagem é feita no seu aparelho.</p>`}`,
      p:podeEnviarImagem() ? `${bt('postEnviar',`${ic('envia')}Compartilhar`,'vinho largo','',postPronto?'':'disabled')}${bt('postBaixar','Baixar imagem','texto largo','',postPronto?'':'disabled')}` : bt('postBaixar','Baixar imagem','vinho largo','',postPronto?'':'disabled')};
  },

  avatar(f){
    const eu = pessoa(EU), p = {...eu, cor:f.cor}; // a cor escolhida já aparece em todos
    return {t:'Seu avatar', c:`<div class="vitrine"><div class="trofeu">${bolinha(p,f.bicho,'gg')}</div></div>
      ${S.protecao.cuido ? `<div class="pilha"><p class="rot">Cor de fundo</p><div class="abas tintas" style="margin-inline:-18px;padding-inline:18px" role="group" aria-label="Cor de fundo">${FUNDOS_AVATAR.map(([c,n]) => opcao('fundo','fundo',c,eu.cor,n,f.cor===c,`<i style="background:${c}"></i>`)).join('')}</div></div>` : ''}
      <div class="seg" role="group" aria-label="Tipo de avatar">${GRUPOS_AVATAR.map(([t],i) => `<button data-a="grupoAvatar" data-v="${i}" aria-pressed="${f.grupo===i}">${t}</button>`).join('')}</div>
      <div class="opcoes quatro bichos" role="group" aria-label="${GRUPOS_AVATAR[f.grupo][0]}">${livresAntes('avatar', Object.entries(AVATARES).filter(([k]) => GRUPOS_AVATAR[f.grupo][1](k))).map(([k,o]) => opcao('avatar','bicho',k,bichoDe(EU),o[0],f.bicho===k,bolinha(p,k)+o[0])).join('')}</div>${bt('bicho','Usar só a inicial','texto largo','',`aria-pressed="${!f.bicho}"`)}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarAvatar','Salvar avatar','vinho largo')};
  },
  foto(f){ const l = S.leituras.find(x => x.id === f.id), url = l.fotoLocal || Dados.foto(l.foto); return {t:`${esc(pessoa(l.quem).nome)}, ${dia(l.dia)}`, c:url ? `<img src="${esc(url)}" alt="Foto da leitura" style="width:100%;border-radius:10px">` : '<p class="fraco">A foto ainda está abrindo.</p>', p:l.quem !== EU ? bt('denunciar','Denunciar foto','texto largo','foto:'+l.id) : !l.anulada ? bt('tirarFoto','Tirar esta foto da leitura','texto largo',l.id) : ''}; },
  opcoes(f){
    const p = pessoa(f.quem), adm = euAdmin(), v = `${f.alvoTipo}:${f.alvo}`;
    return {t:f.alvoTipo === 'trecho' ? `Frase de ${esc(p.nome)}` : `Comentário de ${esc(p.nome)}`, c:`<div>${item('denunciar','bandeira','Denunciar','Some para você, e alguém decide',v)}${item('bloquear','proibido',`Bloquear ${esc(p.nome)}`,'',f.quem)}${adm ? item(f.alvoTipo === 'trecho' ? 'apagarPost' : 'apagarCom','fechar','Apagar para todos','Você pode, porque é admin',f.alvo) : ''}</div>`};
  },
  denunciar(f){
    return {t:`Denunciar ${{trecho:'frase', comentario:'comentário', foto:'foto', pessoa:esc(pessoa(f.alvo).nome), grupo:'este grupo'}[f.alvoTipo]}`, c:`<div class="pilha"><p class="rot">O que há de errado?</p><div class="chips" role="group" aria-label="Motivo">${MOTIVOS.map(([k,t]) => `<button class="chip" data-a="motivo" data-v="${k}" aria-pressed="${f.motivo === k}">${t}</button>`).join('')}</div></div>
      <div class="pilha"><label for="dDet">Quer contar mais? <span class="leve">(opcional)</span></label><textarea id="dDet" data-i="campo" data-c="detalhe" maxlength="300">${esc(f.detalhe||'')}</textarea></div>
      <p class="fraco">${f.alvoTipo === 'grupo' ? 'Quem cuida do app decide.' : 'Um admin do grupo ou quem cuida do app decide.'} Seu nome não aparece para eles.</p><p class="erro" id="erroF" role="alert"></p>`, p:bt('mandaDenuncia','Enviar denúncia','vinho largo','',f.motivo ? '' : 'disabled')};
  },
  denunciado(f){
    const b = f.quem && !S.protecao.bloqueei.some(x => x.id === f.quem);
    return {t:'Recebemos sua denúncia', c:`<p role="status">${['pessoa','grupo'].includes(f.alvoTipo) ? 'Alguém vai olhar e decidir.' : 'Isso não aparece mais para você, e alguém vai decidir se fica para o grupo.'}</p>`, p:`${bt('fechar','Pronto','vinho largo')}${b ? bt('bloquear',`Bloquear ${esc(pessoa(f.quem).nome)} também`,'texto largo',f.quem) : ''}`};
  },
  denuncias(f){
    const NOMES = {trecho:'Frase', comentario:'Comentário', foto:'Foto', pessoa:'Pessoa', grupo:'Grupo'};
    return {t:'Denúncias', c:f.lista.map(d => { const url = d.tipo === 'foto' && Dados.foto(d.copia); return `<section class="bloco denuncia"><div><b>${NOMES[d.tipo]}${d.tipo === 'grupo' ? '' : ` de ${esc(d.nome || 'alguém')}`}</b><br><small>${esc(d.nomeGrupo)}. ${MOTIVOS.find(m => m[0] === d.motivo)?.[1] || ''}</small></div>
      ${d.tipo === 'foto' ? url ? `<img src="${esc(url)}" alt="Foto denunciada">` : '<p class="fraco">A foto só abre para quem é do grupo.</p>' : ['trecho','comentario'].includes(d.tipo) ? `<blockquote class="trecho"><mark>${esc(d.copia)}</mark></blockquote>` : ''}${d.detalhe ? `<p>${esc(d.detalhe)}</p>` : ''}
      <div class="chips">${bt('decide','Manter','fino',d.id+':manter')}${['pessoa','grupo'].includes(d.tipo) ? '' : bt('decide','Apagar','fino',d.id+':apagar')}${bt('decide',d.tipo === 'grupo' ? 'Apagar o grupo' : 'Tirar do grupo','fino',d.id+':remover')}</div></section>`; }).join('') || '<p>Nenhuma denúncia esperando.</p>'};
  },
  bloqueados(){ return {t:'Pessoas bloqueadas', c:S.protecao.bloqueei.length ? `<ul class="atos">${S.protecao.bloqueei.map(p => `<li><span class="cresce">${esc(p.nome)}</span>${bt('desbloquear','Desbloquear','texto',p.id)}</li>`).join('')}</ul>` : '<p>Você não bloqueou ninguém.</p>'}; },
  excluir(f){
    const d = f.d, fila = Dados.minhaFila().length, vai = [[d.leituras,'leitura','leituras'],[d.fotos,'foto','fotos'],[d.trechos,'frase no mural','frases no mural'],[d.trofeus,'troféu','troféus']].filter(x => x[0]).map(([n,a,b]) => plural(n,a,b));
    return {t:'Excluir conta', c:`<p>Seu perfil, seu e-mail, seus livros e suas listas são apagados na hora${vai.length ? `, junto com ${lista(vai)}` : ''}. <b>Não dá para desfazer.</b></p>
      ${d.grupos.map(g => `<p>${g.passa ? `O grupo <b>${esc(g.nome)}</b> continua e passa para ${esc(g.passa)}.` : `O grupo <b>${esc(g.nome)}</b> também é apagado, porque só tem você.`}</p>`).join('')}<p>Os pontos e troféus dos outros não mudam.</p>${fila ? `<p>${fila === 1 ? 'A leitura guardada neste aparelho também se perde.' : `As ${fila} leituras guardadas neste aparelho também se perdem.`}</p>` : ''}
      <div class="pilha"><label for="xConf">Para confirmar, escreva EXCLUIR</label><input type="text" id="xConf" data-i="excluir" value="${esc(f.conf||'')}" autocomplete="off" autocapitalize="characters" spellcheck="false"></div><p class="erro" id="erroF" role="alert"></p>`, p:`${bt('excluirConta','Excluir minha conta para sempre','vinho largo','',confere(f.conf) ? '' : 'disabled')}${bt('fechar','Cancelar','texto largo')}`};
  },
  anular(f){
    const l = S.leituras.find(x => x.id === f.id), p = pessoa(l.quem);
    return {t:'Anular leitura', c:`<p>${pgs(l.paginas)} de <b>${esc(p.nome)}</b>, ${dia(l.dia)}. Os pontos são refeitos, e a leitura continua visível para o grupo, riscada e com o motivo.</p><div class="pilha"><label for="motivo">Motivo</label><textarea id="motivo" data-i="campo" data-c="motivo" maxlength="140" placeholder="Ex.: página repetida">${esc(f.motivo||'')}</textarea></div>`, p:`${bt('confirmaAnular','Anular leitura','vinho largo')}${bt('voltar','Cancelar','texto largo')}`};
  },
  frase(f){
    const ops = [...new Set([f.livro, ...S.estante.lendo])];
    return {t:'Frase do livro', c:`${ops.length > 1 ? `<div class="abas" style="margin-inline:-18px;padding-inline:18px" role="group" aria-label="Livro">${ops.map(id => `<button class="chip" data-a="fraseLivro" data-v="${esc(id)}" aria-pressed="${f.livro===id}">${esc(livro(id).titulo)}</button>`).join('')}</div>` : `<p class="fraco">${esc(livro(f.livro).titulo)}</p>`}
      <div class="pilha"><label for="aFrase">Escreva ou cole a frase</label><textarea id="aFrase" data-i="campo" data-c="frase" maxlength="600" style="min-height:120px;font-family:var(--l);font-size:18px">${esc(f.frase||'')}</textarea></div><p class="erro" id="erroF" role="alert"></p>`,
      p:`${S.grupo ? bt('frasePublica','Publicar no mural','vinho largo') : ''}${bt('frasePost',`${ic('envia')}Criar post`,`${S.grupo ? 'fino' : 'vinho'} largo`)}`};
  },
  trofeuVer(){
    const d = S.desafio, f = fase(), m = metaDe(S.hoje), n = ativos().length, premios = () => n < 3 ? 'Para quem terminar em 1º.' : `Ouro para o 1º lugar${n < 4 ? ' e prata para o 2º.' : ', prata para o 2º e bronze para o 3º.'}`;
    return {t:'Troféu e regras', c:`<div class="vitrine"><div class="trofeu">${medalha(d.trofeu,170)}${d.trofeu.frase ? `<q>${esc(d.trofeu.frase)}</q>` : ''}<small>${premios()} No empate, dividem o lugar.</small></div></div>
      <ul class="regras"><li><b>${m}</b><span>${m === 1 ? 'página' : 'páginas'} no dia ${m === 1 ? 'vale' : 'valem'} 1 ponto. Ler mais não rende extra.</span></li><li><b>${d.freq}×</b><span>por semana, no máximo</span></li><li><b>${d.semanas}</b><span>${d.semanas === 1 ? 'semana' : 'semanas'}, até ${diaCurto(fimDe(d))}</span></li></ul>${d.metas?.length ? `<p class="fraco">${d.metas.map(x => `${x.desde > S.hoje ? 'Amanhã a meta passa' : `Em ${diaCurto(x.desde)} a meta passou`} de ${metaDe(somaDias(x.desde,-1))} para ${pgs(x.meta)}.`).join(' ')} Cada dia conta pela meta que valia nele.</p>` : ''}`, p:euAdmin() && f !== 'encerrado' ? `${podeMeta() ? bt('mudaMeta','Mudar meta','fino largo') : ''}${bt('trofeu','Mudar troféu','fino largo','atual')}` : ''};
  },
  cuidar(){
    const adm = euAdmin(), px = S.proximo, f = fase(), livre = f === 'encerrado' || f === 'nenhum';
    return {t:esc(S.grupo.nome), c:`<div>${denunciasEm(S.grupo.id) ? item('denuncias','bandeira',`${plural(denunciasEm(S.grupo.id),'denúncia','denúncias')} para ver`,'Decida o que fica e o que sai') : ''}${adm ? `${item('convidar','convite','Convidar amigos')}${f === 'marcado' ? item('editarMarcado','caneta','Editar desafio',`${pgs(S.desafio.meta)} por dia, ${S.desafio.freq}× por semana`) : podeMeta() ? item('mudaMeta','caneta','Mudar a meta',`${pgs(metaDe(S.hoje))} por dia${metaNova() ? `, ${metaNova().meta} a partir de amanhã` : ''}`) : ''}${podeAdiar() ? item('adiar','hoje',f === 'marcado' ? 'Mudar o começo' : 'Adiar o começo',`${f === 'marcado' ? 'Começa' : 'Começou'} ${dia(S.desafio.inicio)}`) : ''}${item('novoDesafio','grupo',livre ? 'Desafio' : 'Próximo desafio',px ? `${esc(px.nome)}, ${livre ? 'pronto para começar' : 'guardado para depois'}` : livre ? 'Meta, duração, troféu e início' : 'Deixe pronto para quando este acabar')}` : ''}${item('admin','engrenagem',adm ? 'Pessoas e admins' : 'Quem é admin',plural(ativos().length,'leitor','leitores'))}${adm ? item('temaGrupo','estante','Tema do grupo',S.grupo.tema ? esc(S.grupo.tema) : 'Opcional') + item('nomeGrupo','mural','Mudar nome do grupo') : ''}${euCriador() ? '' : item('denunciar','bandeira','Denunciar este grupo','','grupo:'+S.grupo.id)}</div>`};
  },
  post(f){
    const p = S.trechos.find(x => x.id === f.id); if (!p) return {t:'Comentários', c:'<p>Esta frase foi apagada.</p>'};
    return {t:'Comentários', c:`<blockquote class="trecho"><mark>${esc(p.trecho)}</mark></blockquote><div class="pilha">${p.com.map(c => `<div class="fala linhaflex"><div class="cresce"><b>${esc(pessoa(c.quem).nome)}</b><p>${esc(c.texto)}</p></div>${c.quem === EU ? icone('apagarCom','fechar','Apagar seu comentário',c.id) : icone('opcoes','pontos',`Opções do comentário de ${pessoa(c.quem).nome}`,'comentario:'+c.id)}</div>`).join('') || '<p class="fraco">Ninguém comentou ainda.</p>'}</div>${p.quem === EU ? `<div class="miudos inicio"><button data-a="postDoMural" data-v="${p.id}">Criar post</button><button data-a="apagarPost" data-v="${p.id}">Apagar frase</button></div>` : ''}`,
      p:`<div class="linhaflex"><input type="text" id="com" data-i="campo" data-c="com" value="${esc(f.com||'')}" placeholder="Escreva um comentário" aria-label="Comentário" maxlength="300" autocomplete="off">${bt('enviarCom','Enviar','vinho')}</div>`};
  },
  trofeu(f){
    const t = f.t, g = (campo,ops,cls,des) => `<div class="opcoes ${cls}">${Object.entries(ops).map(([k,o]) => `<button data-a="tset" data-v="${campo}:${k}" aria-pressed="${t[campo]===k}">${des(k,o)}${o[0]}</button>`).join('')}</div>`;
    return {t:'Troféu', c:`<div class="vitrine"><div class="trofeu" id="previa">${previa(t)}</div></div>
      <div class="pilha"><p class="rot">Medalha</p>${g('medalha',EMBLEMAS,'',(k,o) => `<svg viewBox="-46 -46 92 92" width="52" aria-hidden="true"><g>${o[1]('var(--vinho)','var(--folha)')}</g></svg>`)}</div>
      <div class="pilha"><p class="rot">Fita</p>${g('fita',FITAS,'cinco',(k,o) => `<span class="cor" style="background:${o[1]}"></span>`)}</div>
      <div class="pilha"><label for="frase">Frase</label><textarea id="frase" data-i="frase" maxlength="90">${esc(t.frase)}</textarea><small>Até 90 letras. Se quiser uma pronta, em latim:</small><div class="pilha" style="gap:6px">${FRASES.map(([l,p]) => `<button class="chip" data-a="fraseUsa" data-v="${l}" aria-pressed="${t.frase===l}"><span>${l} <span style="opacity:.8">(${p})</span></span></button>`).join('')}</div></div>`, p:bt('salvarTrofeu','Salvar troféu','vinho largo')};
  },
  adiar(f){
    const d = S.desafio, ja = fase() === 'valendo', n = ranking().reduce((s,x) => s + x.pts, 0), seg = [1,2,3,4].map(i => somaDias(segunda(S.hoje), 7*i));
    return {t:ja ? 'Adiar o começo' : 'Mudar o começo', c:`<div class="pilha"><p class="rot">Começar na segunda-feira</p><div class="seg" role="group" aria-label="Começar na segunda-feira">${seg.map(x => `<button data-a="adiarSet" data-v="${x}" aria-pressed="${f.dia === x}">${diaCurto(x)}</button>`).join('')}</div></div>
      ${ja ? `<div class="bloco"><p><b>${n ? `${n === 1 ? 'O ponto de agora sai' : `Os ${n} pontos de agora saem`} da colocação.` : 'A colocação recomeça.'}</b> Todos começam do zero em ${diaCurto(f.dia)}, e isso não dá para desfazer.</p></div>` : ''}
      <p>Leituras, livros e Day streak ficam. O desafio segue com ${plural(d.semanas,'semana','semanas')}, até ${diaCurto(somaDias(f.dia, d.semanas*7 - 1))}.</p>${ja ? '<p class="fraco">Até lá, dá para mudar também a meta em “Editar desafio”.</p>' : ''}<p class="erro" id="erroF" role="alert"></p>`,
      p:bt('salvarAdiar',`${ja ? 'Adiar' : 'Mudar'} para ${diaCurto(f.dia)}`,'vinho largo','',f.dia === d.inicio ? 'disabled' : '')};
  },
  mudaMeta(f){
    const hoje = metaDe(S.hoje), n = f.d.meta, volta = n === hoje, igual = n === (metaNova()?.meta ?? hoje);
    return {t:'Mudar a meta', c:`${passo('meta',n,'páginas por dia',n === 1 ? 'página por dia' : 'páginas por dia')}<p>${volta ? `É a meta de hoje.${metaNova() ? ' A mudança de amanhã deixa de valer.' : ''}` : `Vale a partir de amanhã, ${dia(somaDias(S.hoje,1))}. Hoje ainda conta com ${pgs(hoje)}, e os pontos já ganhos ficam.`}</p><p class="fraco">O grupo inteiro vê a mudança. Dias por semana e duração seguem iguais.</p><p class="erro" id="erroF" role="alert"></p>`,
      p:bt('salvarMeta',igual ? `Mudar para ${pgs(n)}` : volta ? `Ficar com ${pgs(n)}` : `Mudar para ${pgs(n)}`,'vinho largo','',igual ? 'disabled' : '')};
  },
  desafio(f){
    const d = f.d;
    return {t:f.id ? 'Editar desafio' : 'Desafio', c:`<div class="pilha"><label for="dNome">Nome</label><input type="text" id="dNome" data-i="dNome" maxlength="40" value="${esc(d.nome)}" autocomplete="off"></div>${ajustesDesafio(d,f)}
      <button class="item" data-a="trofeu" data-v="novo">${medalha(d.trofeu,52)}<span class="cresce"><b>Troféu</b><small>${esc(d.trofeu.frase)}</small></span>${ic('vai')}</button><p class="fraco">Depois que começa, só a meta por dia pode mudar.</p><p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarDesafio',f.quando ? 'Começar desafio' : 'Guardar','vinho largo')};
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
  ajustes(){ return {t:'Ajustes', c:`<section class="sec">${aparelho()}</section>
      <section class="sec"><h2>Aparência</h2><div class="seg" role="group" aria-label="Claro ou escuro">${[['auto','Aparelho'],['claro','Claro'],['escuro','Escuro']].map(([v,t]) => `<button data-a="modo" data-v="${v}" aria-pressed="${modo===v}">${t}</button>`).join('')}</div><div class="opcoes quatro cores" role="group" aria-label="Cor do app">${Aparencia.CORES.map(([v,t,topo]) => opcao('cor','corApp',v,corApp,t,corApp===v,`<i class="cor" style="background:${topo}"></i>${t}`)).join('')}</div><small>Só muda neste aparelho.</small></section>
      ${S.protecao.cuido ? `<section class="sec"><h2>Ver o app como</h2><div class="seg" role="group" aria-label="Tipo de acesso">${[['gratis','Grátis'],['premium','Premium']].map(([v,t]) => `<button data-a="acesso" data-v="${v}" aria-pressed="${gratis() === (v === 'gratis')}">${t}</button>`).join('')}</div><small>Só você vê esta chave. Para os outros, tudo continua aberto.</small></section>` : ''}
      <section class="sec"><h2>Conta e grupos</h2><div>${item('meuNome','estante','Mudar nome')}${item('novoGrupo','grupo',S.grupo ? 'Criar outro grupo' : 'Criar grupo')}${item('tenhoConvite','convite','Tenho um convite')}${S.protecao.bloqueei.length ? item('bloqueados','proibido','Pessoas bloqueadas',String(S.protecao.bloqueei.length)) : ''}${item('sair','fechar','Sair da conta',esc(Dados.email || ''))}${item('excluir','proibido','Excluir conta','Apaga tudo o que é seu, sem volta')}</div></section>`}; },
  premium(f){ return {t:'Premium', c:`<div class="vitrine"><div class="trofeu">${ic('cadeado')}</div></div><p>${Premium.FRASES[f.que]}</p>`, p:bt('voltar','Entendi','vinho largo')}; },
  numeros(f){
    const e = f.e, varios = e.previsoes.length > 1, b = e.previsoes[0], l = b.id && livro(b.id), linha = (nome, valor, nota) => `<li><span class="cresce">${nome}<br><small>${nota}</small></span>${valor ? `<b>${valor}</b>` : ''}</li>`;
    const faltaDias = n => `${falta(n,'dia','dias')} para aparecer`, topo = Math.max(...e.meses.map(m => m.n), 1), nomeMes = k => data(k + '-01').toLocaleDateString('pt-BR',{month:'short'}).replace('.','');
    const DIAS = ['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'], n1 = n => n.toLocaleString('pt-BR',{maximumFractionDigits:n < 10 ? 1 : 0});
    return {t:'Suas estatísticas', c:`<div class="numeros">${[[e.paginas, e.paginas === 1 ? 'página lida' : 'páginas lidas'],[e.terminados, e.terminados === 1 ? 'livro terminado' : 'livros terminados'],[e.dias, e.dias === 1 ? 'dia com leitura' : 'dias com leitura']].map(([n,t]) => `<p><b>${n.toLocaleString('pt-BR')}</b>${t}</p>`).join('')}</div>
      <div class="bloco"><p class="rot">${varios ? 'Quando os livros terminam' : 'Quando o livro termina'}</p>${varios ? previsoesDe(f) : `${b.falta ? `<p class="fraco">${{livro:'Comece um livro para ver a previsão.', leitura:`Registre uma leitura de ${esc(l?.titulo || '')} para ver a previsão.`, parado:`Faz mais de duas semanas que você não lê ${esc(l?.titulo || '')}. A previsão volta com a próxima leitura.`}[b.falta]}</p>` : `<p class="grande">${quandoAcaba(b)}</p><small>${esc(l.titulo)}: ${falta(b.resta,'página','páginas').toLowerCase()}. ${b.dias < 7 ? `Conta feita com só ${plural(b.dias,'dia','dias')}, então ainda pode mudar bastante.` : `Conta pelo seu ritmo nos últimos ${b.dias} dias.`}</small>`}`}</div>
      <div class="pilha"><p class="rot">Seu ritmo</p><ul class="atos">${linha('Média por dia', e.media.falta ? '' : `${n1(e.media.n)} ${e.media.n === 1 ? 'página' : 'páginas'}`, !e.paginas ? 'Aparece depois de duas semanas de uso.' : e.media.falta ? faltaDias(e.media.falta) : `Últimos ${e.media.janela} dias, contando os dias sem leitura`)}${linha('Dia em que você mais lê', e.melhor.falta || !e.paginas ? '' : esc(lista(e.melhor.quais.map((i,k) => k ? DIAS[i].toLowerCase() : DIAS[i]))), !e.paginas ? 'Aparece depois de duas semanas de uso.' : !e.melhor.falta ? `Em média, ${n1(e.melhor.n)} páginas` : e.melhor.de === 'dias' ? faltaDias(e.melhor.falta) : `${falta(e.melhor.falta,'dia','dias')} com leitura para aparecer`)}</ul></div>
      <div class="pilha"><p class="rot">Páginas por mês</p>${e.meses.length < 2 ? '<p class="fraco">Aparece quando você tiver leituras em dois meses, para comparar um com o outro.</p>' : `<div class="meses">${e.meses.map((m,i) => `<p><b>${m.n.toLocaleString('pt-BR')}</b><i style="height:${Math.max(3, Math.round(m.n/topo*96))}px"></i>${nomeMes(m.mes)}${i === e.meses.length - 1 ? '<small>até hoje</small>' : ''}</p>`).join('')}</div>`}</div>`};
  },
  convidar(){
    return {t:'Convidar amigos', c:`<p>Quem abrir este link e entrar na própria conta passa a fazer parte de <b>${esc(S.grupo.nome)}</b>.</p><p class="bloco link">${esc(linkConvite())}</p>
      <p class="fraco">Mande só para quem você quer no grupo. Se o link cair em outras mãos, troque: o antigo para de funcionar.</p>`, p:`${bt('mandarConvite',navigator.share ? 'Mandar link' : 'Copiar link','vinho largo')}${bt('trocarConvite','Trocar o link','texto largo')}`};
  },
  novoGrupo(f){
    const d = f.d;
    return {t:'Criar grupo', c:`${campo('gNome','Nome do grupo','nome',f.nome,'maxlength="40" placeholder="Ex.: Amici Librorum"')}
      <div class="bloco"><div class="linhaflex"><p class="cresce"><b>${pgs(d.meta)} por dia, ${d.freq}× por semana</b><br><small>${plural(d.semanas,'semana','semanas')}, começando ${f.quando === 'nesta' ? 'nesta semana' : `segunda, ${diaCurto(somaDias(segunda(S.hoje),7))}`}. O troféu dá para montar depois.</small></p>${f.abre ? '' : bt('gAbre','Mudar','texto')}</div>${f.abre ? ajustesDesafio(d,f) : ''}</div>
      ${item('temaGrupo','estante','Tema',f.tema ? esc(f.tema) : 'Opcional: romance, terror, história…','novo')}
      <p class="fraco">Os dias do grupo viram à meia-noite deste aparelho (${esc(fuso().split('/').pop().replace(/_/g,' '))}).</p><p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarGrupo','Criar e convidar','vinho largo')};
  },
  instalar(){ return {t:'Pôr na tela do celular', c:`${passosInstalar()}${dentroDeApp || !/Android|iPhone|iPad|iPod/.test(navigator.userAgent) && !iphone ? `<p class="bloco link">${esc(enderecoApp())}</p>` : ''}`, p:dentroDeApp || !iphone && !/Android/.test(navigator.userAgent) ? bt('copiarEndereco','Copiar endereço','vinho largo') : bt('fechar','Entendi','vinho largo')}; },
  tenhoConvite(f){ return {t:'Tenho um convite', c:`${campo('cCod','Cole aqui o link ou o código','codigo',f.codigo,'autocapitalize="none" spellcheck="false"')}<p class="erro" id="erroF" role="alert"></p>`, p:bt('abrirConvite','Continuar','vinho largo')}; },
  convite(f){ const v = f.v; return {t:'Convite', c:`<h1>${esc(v.nome)}</h1><p>${esc(v.criador)} criou este grupo, que tem ${plural(v.pessoas,'pessoa','pessoas')}.${v.tema ? ` O tema é ${esc(v.tema)}.` : ''}</p><p class="fraco">Ao entrar, o grupo passa a ver seu nome, o livro que você está lendo e as leituras feitas a partir de hoje.</p>`, p:`${bt('aceitar','Entrar no grupo','vinho largo')}${bt('recusar','Agora não','texto largo')}`}; },
  nome(f){ return {t:f.grupo ? 'Nome do grupo' : 'Seu nome', c:`${campo('nNome',f.grupo ? 'Como o grupo se chama?' : 'Como o grupo vê você?','nome',f.nome,'maxlength="40"')}<p class="erro" id="erroF" role="alert"></p>`, p:bt('salvarNome','Salvar','vinho largo')}; },
  confirma(f){ return {t:f.t, c:`<p>${f.texto}</p>`, p:`${bt('confirmado',f.botao,'vinho largo')}${bt('voltar','Cancelar','texto largo')}`}; },
  resultado(){
    const todos = S.trofeus.filter(t => t.desafioId === S.desafio.id), v = todos.filter(t => lugarDe(t) === 1), quem = l => l.map(t => pessoa(t.quem).nome).sort((a,b) => a.localeCompare(b,'pt-BR')), nomes = quem(v), eu = todos.some(t => t.quem === EU), t = S.desafio.trofeu;
    const abaixo = [2,3].map(n => todos.filter(t => lugarDe(t) === n)).filter(l => l.length);
    return {t:'Resultado', c:`<div class="vitrine"><div class="trofeu">${medalha(t,190)}${t.frase ? `<q>${esc(t.frase)}</q>` : ''}<h2>${v.length ? `${esc(lista(nomes))} ${v.length>1?'venceram':'venceu'}` : 'Ninguém pontuou'}</h2><small>${esc(S.desafio.nome)}${v.length>1?', empate em 1º: cada um leva o troféu':''}</small>${abaixo.length ? `<div class="podio">${abaixo.map(l => `<div>${medalha(l[0].trofeu,72)}<b>${esc(lista(quem(l)))}</b><small>${lugarDe(l[0])}º lugar</small></div>`).join('')}</div>` : ''}</div></div>
      <ol>${ranking().map(linhaRanking).join('')}</ol>`, p:`${eu?bt('postTrofeu',`${ic('envia')}Compartilhar troféu`,'vinho largo',S.desafio.id)+bt('irFechar','Ver meus troféus','fino largo','perfil'):''}${euAdmin()?bt('novoDesafio',S.proximo?`Começar ${esc(S.proximo.nome)}`:'Preparar próximo desafio',eu?'fino largo':'vinho largo'):''}`};
  },
};
const fuso = () => { try{ return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo'; }catch{ return 'America/Sao_Paulo'; } };
const ajustesDesafio = (d,f) => `${passo('meta',d.meta,'páginas por dia',d.meta === 1 ? 'página por dia' : 'páginas por dia')}${passo('freq',d.freq,'dias por semana',d.freq === 1 ? 'vez por semana' : 'vezes por semana')}${passo('semanas',d.semanas,'semanas',d.semanas === 1 ? 'semana' : 'semanas')}${f.quando ? `<div class="seg" role="group" aria-label="Quando começa">${[['nesta','Nesta semana',(n => n ? `restam ${plural(n + 1,'dia','dias')}` : 'só hoje')(entre(S.hoje, somaDias(segunda(S.hoje),6)))],['proxima','Na segunda',diaCurto(somaDias(segunda(S.hoje),7))]].map(([v,t,q]) => `<button data-a="gQuando" data-v="${v}" aria-pressed="${f.quando===v}">${t}<br><small>${q}</small></button>`).join('')}</div>` : ''}`;
const podeMeta = () => euAdmin() && fase() === 'valendo' && !!S.desafio.metas && S.hoje < fimDe(S.desafio); // no último dia já não há amanhã
const podeAdiar = () => euAdmin() && ['valendo','marcado'].includes(fase()) && S.desafio.adiado !== undefined; // o campo chega com a migração lectio_meta_e_inicio
const mandaDesafio = (g,d,id = null) => ({p_grupo:g, p_nome:d.nome.trim() || 'Desafio', p_meta:d.meta, p_freq:d.freq, p_semanas:d.semanas, p_medalha:d.trofeu.medalha, p_metal:'ouro', p_fita:d.trofeu.fita, p_frase:d.trofeu.frase, p_desafio:id});
const previa = t => `${medalha(t,168)}<q>${esc(t.frase||'Sua frase aqui')}</q>`;
function lendoComigo(b){ const k = chaveLivro(b), n = ativos().filter(p => p.id !== EU && p.livro && (chaveLivro(livro(p.livro)) === k || (b.google || b.google_id) && livro(p.livro).google === (b.google || b.google_id))).map(p => p.nome); return n.length ? `<p class="fraco">${esc(lista(n))} ${n.length>1?'estão lendo':'está lendo'} este agora.</p>` : ''; }
const lerLista = f => (f.q||'').trim() ? resultados(f.q,'lerEscolhe') : `${S.estante.lendo.map(id => livroLinha(id,undefined,'lerEscolhe')).join('')}${S.estante.fila.length?`<p class="rot">Próximos na fila</p>${S.estante.fila.map(id => livroLinha(id,undefined,'lerEscolhe')).join('')}`:''}${S.estante.lendo.length + S.estante.fila.length ? '' : '<p class="fraco">Digite o nome do livro que você está lendo.</p>'}`;

/* ---------- desenhar ---------- */
function pinta(){
  const tela = $('#tela'), dentro = estado === 'dentro' && S;
  document.body.classList.toggle('fora', !dentro);
  if (!dentro){ $('#nav').innerHTML = ''; tela.innerHTML = entrada(); return; }
  const g = document.activeElement?.closest?.('#tela') ? marcaFoco() : null;
  tela.innerHTML = telas[ui.aba]();
  $('#nav').innerHTML = `<span class="logo" aria-hidden="true">${NOME}</span>` + [['hoje','Hoje'],['grupo','Grupo'],['estante','Livros']].map(([k,t]) => `<button data-a="ir" data-v="${k}" ${ui.aba===k?'aria-current="page"':''}>${ic(k)}${t}</button>`).join('');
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
function numerosPost(){ const d = diasDe(EU), hoje = S.leituras.reduce((n,l) => n + (l.quem === EU && l.dia === S.hoje && !l.anulada ? l.paginas : 0), 0); return {hoje, dias:d.n}; }
const contaPost = f => { const n = [...Post.limpa(f.frase)].length; return n > Post.LIMITE ? `A frase tem ${n} letras. No post entram as primeiras ${Post.LIMITE}.` : `${n} de ${Post.LIMITE} letras`; };
const chavePost = (f,k,t) => `<button class="chave" role="switch" aria-checked="${f[k]}" data-a="postVer" data-v="${k}"><span>${t}</span></button>`;
const contaTrofeu = T => `${plural(T.pontos,'ponto','pontos')} em ${plural(T.semanas,'semana','semanas')}`;
async function montaPost(f){
  const vez = ++vezPost, botoes = v => { for (const b of document.querySelectorAll('#folha .fpe [data-a^=post]')) b.disabled = v; }; postPronto = null; botoes(true);
  await Post.fontes(); const tela = $('#postTela'); if (vez !== vezPost || folhaAtual() !== f || !tela) return;
  const T = f.trofeu, b = T ? {titulo:T.nome} : livro(f.livro), {hoje,dias} = numerosPost(), extra = T ? (f.verPontos && T.pontos ? contaTrofeu(T) : '') : [f.verPaginas && hoje ? `${pgs(hoje)} hoje` : '', f.verStreak && dias ? `Day streak ${dias}` : ''].filter(Boolean).join(' · ');
  tela.setAttribute('aria-label', T ? `Prévia do post: ${T.lugar}º lugar em ${T.nome}${f.verGrupo && T.grupo ? `, ${T.grupo}` : ''}. ${T.frase}${extra ? ` ${extra}.` : ''}` : `Prévia do post: ${Post.corta(Post.limpa(f.frase)) || 'Estou lendo'}. ${b.titulo}${b.autor ? `, ${b.autor}` : ''}.${extra ? ` ${extra}.` : ''}`);
  const desenho = {...(T ? {lugar:T.lugar, frase:T.frase, desafio:T.nome, grupo:f.verGrupo ? T.grupo : ''} : {frase:f.frase, titulo:b.titulo, autor:b.autor}), extra, modelo:f.modelo, cor:f.cor, tamanho:f.tamanho, data:diaCurto(S.hoje).toUpperCase() + ' ' + S.hoje.slice(0,4)};
  if (!Post.desenha(tela, desenho)) return avisa('Este navegador não consegue montar a imagem');
  const faz = () => new Promise(ok => tela.toBlob(ok, 'image/png')); // navegador que não deixa exportar o bicho fica com a inicial
  let png; try{ png = await faz(); }catch{ Post.semBicho(); Post.desenha(tela, desenho); png = await faz(); } if (vez !== vezPost || !png) return;
  postPronto = new File([png], `${limpa(NOME)}-${T ? 'trofeu-' : ''}${limpa(b.titulo).replace(/[^a-z0-9]+/g,'-').slice(0,40).replace(/^-|-$/g,'') || 'post'}.png`, {type:'image/png'}); botoes(false);
  for (const i of document.querySelectorAll('#folha [data-mini]')){ // as amostras na cor nova, uma por vez, sem travar a tela
    const k = i.dataset.mini; if (!Post.miniPronta(k, f.cor, T)) await new Promise(ok => setTimeout(ok)); if (vez !== vezPost) return; i.src = minisAntes[(T?.id || '') + k] = Post.miniatura(k, f.cor, T);
  }
}
async function abrePost(d){
  const g = Guarda.le('post') || {}, em = folhaAtual(), eu = pessoa(EU), bicho = temAvatar(bichoDe(EU)) ? bichoDe(EU) : null;
  await Post.prepara({id:bicho && bicho + eu.cor, svg:bicho && desenhoAvatar(bicho), cor:eu.cor, letra:[...eu.nome][0].toUpperCase()}); if (folhaAtual() !== em || !S) return; // fechou enquanto carregava
  abre('criarPost', {modelo:Object.hasOwn(Post.MODELOS, g.modelo ?? '') && !preso('modelo', g.modelo) ? g.modelo : 'estante', cor:Object.hasOwn(Post.CORES, g.cor ?? '') && !preso('corPost', g.cor) ? g.cor : null, tamanho:Post.TAMANHOS[g.tamanho] ? g.tamanho : 'story', verPaginas:false, verStreak:false, ...d, frase:d.frase || ''}); }
// O post de quem venceu: a medalha do desafio, com a frase, o grupo e os pontos da própria pessoa.
async function abreTrofeu(v){
  const t = S.trofeus.find(x => x.quem === EU && x.desafioId === v), g = Guarda.le('postTrofeu') || {}, em = folhaAtual(); if (!t) return;
  const [,x] = await Promise.all([Post.prepara({medalha:medalha(t.trofeu,10)}), Dados.meuTrofeu(v)]); if (folhaAtual() !== em || !S) return;
  const T = {lugar:lugarDe(t), id:[v,t.trofeu.medalha,t.trofeu.metal,t.trofeu.fita].join('-'), nome:t.desafio, frase:t.trofeu.frase, grupo:x?.desafios?.grupos?.nome || (S.desafio?.id === v ? S.grupo.nome : ''), pontos:x?.desafios ? x.pontos : 0, semanas:x?.desafios?.semanas};
  abre('criarPost', {trofeu:T, modelo:Object.hasOwn(Post.TROFEUS, g.modelo ?? '') ? g.modelo : 'raios', cor:Object.hasOwn(Post.CORES, g.cor ?? '') ? g.cor : null, tamanho:Post.TAMANHOS[g.tamanho] ? g.tamanho : 'story', verGrupo:true, verPontos:true});
}
let esperaPost = 0;

let tipoAntes = null;
function pintaFolha(){
  const dlg = $('#folha'), f = folhaAtual();
  if (!f){ document.body.append($('#aviso')); if (dlg.open) dlg.close(); tipoAntes = null; return; }
  const rolagem = tipoAntes === f ? dlg.querySelector('.fcorpo')?.scrollTop || 0 : 0, g = tipoAntes === f && dlg.contains(document.activeElement) ? marcaFoco() : null;
  const {t,c,p} = folhas[f.tipo](f), nota = $('#aviso');
  document.body.append(nota); // fora do painel enquanto ele é redesenhado
  const filas = tipoAntes === f ? [...dlg.querySelectorAll('.fcorpo .abas')].map(e => e.scrollLeft) : []; // quem rolou uma fila de escolhas continua onde estava
  dlg.innerHTML = `<div class="fcab">${ui.pilha.length>1||f.visual?icone('voltar','volta','Voltar'):''}<h2 id="fTitulo" tabindex="-1">${t}</h2>${icone('fechar','fechar','Fechar')}</div><div class="fcorpo">${c}</div>${p?`<div class="fpe">${p}</div>`:''}`;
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
const DIRETOS = {excluir:'perfil', denuncias:'grupo'}; let direto = null; // endereços que abrem uma folha: #excluir vem da página da loja, #denuncias da notificação
const abreDireto = () => { const d = direto; direto = null; if (d){ fecha(); ir(DIRETOS[d]); acoes[d](); } };
const qualAba = a => a === 'mural' ? 'grupo' : Object.hasOwn(telas, a) ? a : null; // o mural já teve aba própria
function ir(aba){ ui.aba = qualAba(aba) || 'hoje'; pinta(); scrollTo(0,0); if (location.hash.slice(1) !== ui.aba) history.replaceState(null,'','#'+ui.aba); }
function avisa(txt, volta){
  desfaz = volta || null; const a = $('#aviso');
  a.innerHTML = `<span>${esc(txt)}</span>${volta?'<button data-a="desfazer">Desfazer</button>':''}`;
  ($('#folha').open ? $('#folha') : document.body).append(a); // por cima do painel aberto
  a.classList.add('on'); clearTimeout(relogio); relogio = setTimeout(() => a.classList.remove('on'), 7000);
}
const erroNaFolha = m => { const e = $('#erroF') || $('#erroE'); if (e) e.textContent = m; else avisa(m); };

/* ---------- ir ao servidor ---------- */
// Capa de verdade para os livros do Goodreads, sem a pessoa pedir nada: quatro por vez, com pausa, e no máximo 60 livros a cada meia hora.
// Só as capas mudam na tela; quem está no meio de uma leitura ou digitando não perde nada.
let vendoCapas = false, capasDepois = 0;
async function buscaCapas(){
  const sem = () => S?.livros ? Object.values(S.livros).filter(b => b.meu && !b.capa && b.google?.startsWith('goodreads:')).length : 0;
  if (vendoCapas || Date.now() < capasDepois || !sem() || Guarda.le('semCapa') === sem()) return; vendoCapas = true;
  try{
    for (let vez = 0; vez < 15 && estado === 'dentro'; vez++){
      const eu = EU, r = await Dados.capas(); if (!r || eu !== EU || !S) return;
      const p = Guarda.le('painel'); let mudou = false;
      for (const [id, url] of Object.entries(r.capas)){ if (S.livros[id]) S.livros[id].capa = url; const b = p?.livros?.find(b => b.id === id); if (b) b.capa = url, mudou = true; }
      if (mudou){ Guarda.poe('painel', p); if (estado === 'dentro' && !ui.pilha.length && !document.activeElement?.matches('input,textarea') && !ocupado) pinta(); }
      if (!r.faltam) return void Guarda.poe('semCapa', sem()); // os que sobraram já foram procurados
      if (r.falta) return; await new Promise(ok => setTimeout(ok, window.LECTIO.pausaCapas ?? 4000));
    }
  } finally { vendoCapas = false; capasDepois = Date.now() + 18e5; }
}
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
  try{ const r = await Dados.enviaFila(); await recarrega(); tudo(); fotos(); if (r.length) avisa(r[0]); mostraFim(); buscaCapas(); }
  catch(e){ if (e.tipo === 'sessao') return foraDaConta(e.message); if (!e.tipo) console.error(e); semRede = e.tipo === 'rede' && (e.servidor ? 'servidor' : true); if (S) pinta(); if (!calado) avisa(e.message); }
}
function mostraFim(){ if (fase() === 'encerrado' && Guarda.le('visto') !== S.desafio.id && !ui.pilha.length && S.desafio.encerrado && pessoa(EU).pontos.length){ Guarda.poe('visto', S.desafio.id); abre('resultado'); } }
function foraDaConta(m){ estado = 'entrar'; erroEntrada = m || ''; ui.pilha = []; tudo(); }
async function olhaConvite(codigo){
  const v = await Dados.rpc('ver_convite', {p_codigo:codigo}); Guarda.poe('convite', null);
  const sim = Guarda.le('conviteOk') === codigo; Guarda.poe('conviteOk', null);
  if (v.ja_estou){ await recarrega(v.grupo); fecha(); tudo(); ir('grupo'); avisa(`Você já está em ${v.nome}`); }
  else if (sim){ await recarrega(await Dados.rpc('entrar_no_grupo', {p_codigo:codigo})); fecha(); tudo(); ir('hoje'); avisa(`Você entrou em ${v.nome}`); }
  else troca('convite', {codigo, v});
}
// Garante que o livro existe para esta pessoa e devolve o id dele.
async function meuLivro(b){ return b.id && b.meu ? b.id : Dados.rpc('salvar_livro', {p_titulo:b.titulo, p_autor:b.autor || '', p_google_id:b.google_id || b.google || null, p_capa_url:b.capa || null}); }
const inteiro = v => /^\s*\d+\s*$/.test(String(v ?? '')) ? Number(v) : NaN;

const guardaPost = () => { const f = folhaAtual(); Guarda.poe(f.trofeu ? 'postTrofeu' : 'post', {modelo:f.modelo, cor:f.cor, tamanho:f.tamanho}); pintaFolha(); };

async function registra(){
  const c = contaReg(), jaTinha = bateu(); if (!c.vale) return;
  const id = uuid(), antes = Guarda.le('painel'); let recusas = [], falhou = false;
  if (!Dados.poeNaFila({id, livro:c.id, ate:c.ate, quando:new Date().toISOString(), foto:null, trecho:null})) throw Object.assign(new Error('Este aparelho está sem espaço para guardar a leitura.'), {tipo:'regra'});
  try{ recusas = await Dados.enviaFila(); await recarrega(); }
  catch(e){
    if (e.tipo === 'sessao') throw e; if (e.tipo !== 'rede') console.error(e);
    falhou = semRede = true; if (antes) usa(antes); // com a que acabou de entrar na fila
  }
  ui.aba = 'hoje';
  if (!S.leituras.some(l => l.id === id)){ // recusada, ou enviada sem dar tempo de reler
    if (falhou) reg.ate = null; tudo(); return avisa(recusas.at(-1) || (falhou ? 'Leitura salva. A tela se atualiza quando a internet voltar.' : 'A leitura não foi aceita.'));
  }
  Object.assign(reg, {feito:id, ate:null, livro:c.id, aberto:false}); novo = true; tudo(); scrollTo(0,0); if (recusas.length) avisa(recusas.at(-1));
  if (!jaTinha && bateu() && Guarda.le('confetes') !== S.hoje){ Guarda.poe('confetes', S.hoje); try{ Confetes.solta(['#ffd93b', '#f4b9cb', '#8fd0d2', '#ee7f5f', '#fff', Aparencia.CORES.find(x => x[0] === corApp)?.[2] || '#6b1238']); }catch(e){ console.warn(e); } } // só na hora em que a meta é cumprida, uma vez por dia
}

/* ---------- ações ---------- */
const acoes = {
  ajustes: () => abre('ajustes'),
  google(){ aceitouConvite(); const e = $('#erroE'); if (e) e.textContent = ''; return faz(() => Dados.entraGoogle()); },
  modoE: v => modoEntrada(v),
  verSenha(_, b){ const i = $('#eSenha'), ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; b.setAttribute('aria-pressed', ver); b.textContent = ver ? 'Ocultar' : 'Mostrar'; i.focus(); },
  reenviar: () => faz(async () => { $('#erroE').textContent = ''; await Dados.reenviaLink(ent.email); avisa('Link enviado de novo'); }),
  tentar: () => comeca(),
  ir: v => ir(v), irFechar: v => { fecha(); ir(v); }, fechar: fecha, 
  voltar(){ const f = folhaAtual(); if (f?.visual) f.visual = false; else ui.pilha.pop(); pintaFolha(); },
  desfazer(){ const d = desfaz; desfaz = null; $('#aviso').classList.remove('on'); if (d) d(); },
  confirmado(){ const f = folhaAtual(); f.faz(); },
  modo(v){ modo = v; Guarda.poe('modo', v); tudo(); },
  acesso(v){ Guarda.poe('acesso', v); tudo(); avisa(v === 'gratis' ? 'Agora você vê o app como no grátis' : 'Tudo aberto, como no Premium'); }, premium: v => abre('premium',{que:v}),
  numeros: () => faz(async () => {
    const fusoS = S.grupo?.fuso || 'America/Sao_Paulo', salvas = (await Dados.minhasLeituras()).map(x => ({...x, dia:diaNoFuso(x.lida_em, fusoS)})), vistas = new Set(salvas.map(x => x.id));
    const livros = S.estante.lendo.map(id => ({id, total:paginasDe(id), pag:progresso(id)})), todas = [...salvas, ...S.leituras.filter(l => l.pendente && !vistas.has(l.id))]; // as que ainda esperam a internet também contam
    abre('numeros',{e:Estatisticas.conta(todas, {hoje:S.hoje, terminados:S.estante.terminei.length, livros})});
  }),
  corApp(v){ corApp = Aparencia.valida(v); Guarda.poe('cor', corApp); tudo(); },
  verRanking(){ ui.ranking = S.grupo.id; pinta(); },
  verPrevisoes(){ folhaAtual().todas = true; pintaFolha(); },
  verTodos(){ ui.todos = ui.lista; pinta(); }, lista(v){ ui.todos = null; ui.lista = v; pinta(); document.querySelector('.chip[aria-pressed=true]')?.scrollIntoView?.({block:'nearest',inline:'center'}); },
  async instalar(){
    const p = pedeInstalar; if (!p) return abre('instalar');
    pedeInstalar = null; p.prompt(); const {outcome} = await p.userChoice; // o pedido só vale uma vez; o navegador manda outro depois
    if (outcome === 'accepted'){ Guarda.poe('instalado', true); avisa('Instalando. O ícone aparece na tela do celular.'); }
    tudo();
  },
  async copiarEndereco(){ try{ await navigator.clipboard.writeText(enderecoApp()); avisa('Endereço copiado'); }catch{ avisa('Não consegui copiar. Toque no endereço e segure.'); } },
  avisos(){
    if (Avisos.ligados) return faz(async () => { await Avisos.desliga(); tudo(); avisa('Notificações desligadas neste aparelho'); });
    return faz(async () => { const ok = await Avisos.liga(); tudo(); avisa(ok ? 'Notificações ligadas neste aparelho' : Notification.permission === 'denied' ? 'As notificações ficaram bloqueadas. Os Ajustes dizem como liberar.' : 'Sem permissão, as notificações continuam desligadas'); });
  },
  avisosNao(){ Guarda.poe('avisosNao', true); pinta(); },
  instalarNao(){ Guarda.poe('instalarNao', true); pinta(); },
  // leitura
  escolher(){ abre('escolher'); $('#buscaLer').focus({preventScroll:true}); },
  lerEscolhe: v => usaLivro(v), lerAgora(){ const f = folhaAtual(); return usaLivro(f.id, f.novo); },
  regMais: () => regAnda(1), regMenos: () => regAnda(-1), regFim(){ reg.ate = contaReg().total; mostraReg(); },
  registrar: () => faz(registra),
  // “Não, já estava lendo”: falta só saber onde começou hoje. O palpite é a meta do dia.
  jaLia(){ const c = contaReg(); reg.desde = Math.max(1, c.ate - metaHoje()); pinta(); }, desdeNao(){ reg.desde = null; pinta(); },
  registrarDe: () => faz(async () => { const c = contaReg(), de = desdeOnde(c); await Dados.rpc('guardar_livro',{p_livro:c.id, p_lista:'lendo', p_pagina:de}); await recarrega(); Object.assign(reg, {livro:c.id, ate:c.ate, desde:null}); await registra(); }),
  soPagina: () => faz(async () => { const c = contaReg(), fim = c.ate === c.total; await Dados.rpc('guardar_livro',{p_livro:c.id, p_lista:fim ? 'terminei' : 'lendo', p_pagina:c.ate}); await recarrega(); Object.assign(reg, {ate:null, desde:null}); tudo(); avisa(fim ? 'Guardado em “Terminei”' : `Livro na página ${c.ate}. Registre quando ler.`); }),
  corrigir(){ reg.desde = null; const l = S.leituras.find(x => x.id === reg.feito); if (l) return tiraLeitura(l, () => { Object.assign(reg, {feito:null, livro:l.livro, ate:l.ate, aberto:true}); avisa('Leitura desfeita. Ajuste e registre de novo.'); }); },
  lerMaisUm(){ Object.assign(reg, {feito:null, ate:null, aberto:true}); pinta(); },
  verFoto: v => abre('foto',{id:v}),
  tirarFoto: v => poeFoto(v, null),
  apagar(v){ const l = S.leituras.find(x => x.id === v); abre('confirma',{t:'Apagar leitura', texto:`${pgs(l.paginas)} de ${esc(livro(l.livro).titulo)}, ${dia(l.dia)}. Os pontos são refeitos${progresso(l.livro) === l.ate ? ` e o livro volta à página ${l.de}` : ''}.`, botao:'Apagar', faz:() => { ui.pilha.pop(); return tiraLeitura(l, () => { reg.ate = null; avisa('Leitura apagada'); }); }}); },
  // livros
  livro: v => abre('livro',{id:v}),
  doCatalogo(v){ const b = catalogo.livros[Number(v)]; return folhaAtual()?.tipo === 'escolher' ? usaLivro(null, b) : abre('livro',{novo:b}); },
  guardar(v){
    const f = folhaAtual(), b = f.novo || livro(f.id), ant = !f.novo && S.meu[b.id];
    if (ant ? v === 'lendo' && !ant.total : v === 'lendo' || !b.paginas) return abre('edicao',{novo:f.novo, id:f.id, para:v, paginas:b.paginas || ant?.total, atual:0});
    if (ant?.lista === v) return;
    return faz(async () => {
      const id = await meuLivro(b); await Dados.rpc('guardar_livro',{p_livro:id, p_lista:v, p_paginas:ant ? null : b.paginas}); await recarrega();
      ui.lista = v; ui.busca = ''; if (f.novo){ fecha(); ir('estante'); } tudo();
      avisa(`Guardado em “${nomeLista(v)}”`, () => ant ? pede('guardar_livro',{p_livro:id, p_lista:ant.lista, p_pagina:ant.pag}) : pede('tirar_livro',{p_livro:id}));
    });
  },
  acertar(v){ abre('edicao',{id:v, acerta:true, para:listaDe(v), paginas:paginasDe(v) || '', atual:progresso(v)}); },
  salvarEdicao(){
    const f = folhaAtual(), n = inteiro(f.paginas), at = f.para === 'lendo' || f.acerta ? inteiro(f.atual || 0) : null;
    if (!(n > 0 && n <= 20000)) return erroNaFolha('Informe o número de páginas.');
    if (at !== null && !(at >= 0 && at <= n)) return erroNaFolha('A página atual passa do fim do livro.');
    if (at === n && f.para !== 'terminei') return erroNaFolha('Se já terminou, guarde em “Terminei”.');
    return faz(async () => {
      const id = await meuLivro(f.novo || livro(f.id)); await Dados.rpc('guardar_livro',{p_livro:id, p_lista:f.para, p_paginas:n, p_pagina:at}); await recarrega();
      ui.pilha.pop(); ui.busca = ''; ui.lista = f.para; if (reg.livro === id || livroDaVez() === id) reg.ate = null;
      if (f.para === 'lendo' && !f.acerta) return abreRegistro(id);
      if (!f.acerta) troca('livro',{id}); tudo(); avisa(f.acerta ? 'Páginas acertadas' : `Guardado em “${nomeLista(f.para)}”`);
    });
  },
  tirar(v){ const a = S.meu[v]; return pede('tirar_livro',{p_livro:v},() => { fecha(); avisa('Livro fora da estante', () => pede('guardar_livro',{p_livro:v, p_lista:a.lista, p_paginas:a.total, p_pagina:a.pag})); }); },
  sobe: v => moveFila(v,-1), desce: v => moveFila(v,1),
  manual(){ const f = folhaAtual(); abre('manual',{titulo:(f?.q || ui.busca).trim(), ler:f?.tipo === 'escolher'}); },
  salvarManual(){
    const f = folhaAtual(), n = inteiro(f.paginas), titulo = (f.titulo||'').trim();
    if (!titulo) return erroNaFolha('Falta o título.'); if (!(n > 0 && n <= 20000)) return erroNaFolha('Informe o número de páginas.');
    const b = {titulo, autor:(f.autor||'').trim(), paginas:n}; ui.pilha.pop();
    return f.ler ? usaLivro(null, b) : abre('livro',{novo:b});
  },
  goodreads: () => abre('goodreads'),
  trazer(){
    const f = folhaAtual(), livros = [];
    for (const b of f.r.novos){
      const x = {id:b.id, titulo:b.titulo, autor:b.autor, lista:b.lista, paginas:b.paginas, pagina:0, quando:b.quando, ...(b.isbn && {isbn:b.isbn})};
      if (b.lista === 'lendo'){
        const tot = String(f['t'+b.id] ?? '').trim(), pag = String(f['p'+b.id] ?? '').trim(); if (!b.paginas && tot) x.paginas = inteiro(tot); if (pag) x.pagina = inteiro(pag);
        if (x.paginas === null) Object.assign(x, {lista:'quero', pagina:0});
        else if (!(x.paginas > 0 && x.paginas <= 20000)) return erroNaFolha(`Confira quantas páginas tem “${b.titulo}”.`);
        else if (!(x.pagina >= 0 && x.pagina < x.paginas)) return erroNaFolha(`Confira a página de “${b.titulo}”: ele tem ${pgs(x.paginas)}.`);
      }
      livros.push(x);
    }
    return faz(async () => {
      let n = 0; for (let i = 0; i < livros.length; i += Goodreads.LOTE) n += await Dados.rpc('importar_livros',{p_livros:livros.slice(i, i + Goodreads.LOTE)}); // repetir depois de uma falha não duplica
      await recarrega(); ui.busca = ''; ui.lista = livros.some(b => b.lista === 'lendo') ? 'lendo' : livros.some(b => b.lista === 'terminei') ? 'terminei' : 'quero'; fecha(); tudo(); ir('estante'); Guarda.poe('semCapa', null); capasDepois = 0; buscaCapas(); avisa(n === 1 ? '1 livro entrou na sua estante' : `${n.toLocaleString('pt-BR')} livros entraram na sua estante`);
    });
  },
  // grupo
  novoGrupo: () => abre('novoGrupo',{d:structuredClone(PADRAO), quando:'nesta'}), tenhoConvite: () => abre('tenhoConvite'),
  gAbre(){ folhaAtual().abre = true; pintaFolha(); }, gQuando(v){ folhaAtual().quando = v; pintaFolha(); },
  salvarGrupo(){
    const f = folhaAtual(), n = (f.nome||'').trim(); if (!n) return erroNaFolha('Dê um nome ao grupo.');
    return faz(async () => {
      const g = await Dados.rpc('criar_grupo',{p_nome:n, p_fuso:fuso()}); let m = '';
      if (f.tema) try{ await Dados.rpc('salvar_tema',{p_grupo:g, p_tema:f.tema}); }catch(e){ if (e.tipo === 'sessao') throw e; console.error(e); m = 'O grupo foi criado, mas o tema não foi salvo. Escolha de novo nos ajustes do grupo.'; }
      try{ await Dados.rpc('comecar_desafio',{p_desafio:await Dados.rpc('salvar_desafio',mandaDesafio(g,f.d)), p_nesta_semana:f.quando === 'nesta'}); }
      catch(e){ if (e.tipo === 'sessao') throw e; console.error(e); m = 'O grupo foi criado, mas o desafio não começou. Toque em Preparar desafio.'; }
      await recarrega(g); fecha(); tudo(); ir('grupo'); abre('convidar'); if (m) avisa(m);
    });
  },
  abrirConvite(){ const c = leCodigo(folhaAtual().codigo || ''); if (!c) return erroNaFolha('Cole o link ou o código.'); return faz(() => olhaConvite(c)); },
  aceitar: () => faz(async () => { const f = folhaAtual(), g = await Dados.rpc('entrar_no_grupo',{p_codigo:f.codigo}); await recarrega(g); fecha(); tudo(); ir('hoje'); fotos(); avisa(`Você entrou em ${f.v.nome}`); }),
  recusar: fecha,
  trocaGrupo: v => faz(async () => { await recarrega(v); fecha(); tudo(); ir('grupo'); fotos(); mostraFim(); }),
  convidar: () => abre('convidar'),
  async mandarConvite(){
    const url = linkConvite(), text = `Entre no meu grupo de leitura no ${NOME}: ${S.grupo.nome}`;
    try{ if (navigator.share) return await navigator.share({title:NOME, text, url}); await navigator.clipboard.writeText(url); avisa('Link copiado'); }
    catch(e){ if (e.name !== 'AbortError') avisa('Segure o link para copiar'); }
  },
  trocarConvite(){ abre('confirma',{t:'Trocar o link', texto:'O link antigo para de funcionar na hora. Quem já está no grupo continua nele.', botao:'Trocar', faz:() => pede('trocar_convite',{p_grupo:S.grupo.id},() => { ui.pilha.pop(); avisa('Link trocado'); })}); },
  pessoa(v){
    ui.pilha = ui.pilha.filter(f => f.tipo === 'resultado'); abre('pessoa',{id:v}); if (v === EU || !pessoa(v).livro || esconde(v)) return;
    const f = folhaAtual(); Dados.lendoDe(v).then(l => { l = l?.filter(x => S?.livros[x.livro]); if (l?.length > 1 && ui.pilha.includes(f)){ f.lendo = l; if (folhaAtual() === f) pintaFolha(); } });
  },
  anular: v => abre('anular',{id:v}),
  confirmaAnular(){ const f = folhaAtual(); return pede('anular_leitura',{p_leitura:f.id, p_grupo:S.grupo.id, p_motivo:f.motivo||''},() => { ui.pilha = ui.pilha.filter(x => x !== f); avisa('Leitura anulada', () => acoes.restaurar(f.id)); }); },
  restaurar: v => pede('restaurar_leitura',{p_leitura:v, p_grupo:S.grupo.id},() => avisa('Leitura restaurada')),
  admin: () => abre('admin'),
  todos: () => pede('definir_todos_admins',{p_grupo:S.grupo.id, p_todos:!S.grupo.todosAdmin}),
  admTroca: v => pede('definir_admin',{p_grupo:S.grupo.id, p_pessoa:v, p_admin:!pessoa(v).admin}),
  remover(v){ const n = esc(pessoa(v).nome); abre('confirma',{t:`Remover ${n}`, texto:`${n} deixa de ver o grupo e sai da colocação. O link de convite também muda, para o antigo não servir de volta.`, botao:'Remover', faz:() => pede('remover_pessoa',{p_grupo:S.grupo.id, p_pessoa:v},() => { ui.pilha.pop(); avisa(`${pessoa(v).nome} saiu do grupo`); })}); },
  sairGrupo(){ const so = ativos().length === 1; abre('confirma',{t:'Sair do grupo', texto:so ? 'Você é a última pessoa aqui. Ao sair, ninguém mais abre este grupo.' : `Você deixa de ver ${esc(S.grupo.nome)}. ${euCriador() ? 'Outra pessoa passa a escolher os admins. ' : ''}Se voltar com um convite, seus pontos continuam lá.`, botao:'Sair do grupo', faz:() => pede('sair_do_grupo',{p_grupo:S.grupo.id},() => { fecha(); ir('grupo'); })}); },
  postDoMural(v){ const t = S.trechos.find(x => x.id === v); if (t?.quem === EU) abrePost({livro:t.livro, frase:t.trecho}); },
  postTrofeu: v => faz(() => abreTrofeu(v)),
  compartilhar: v => abrePost({livro:v, frase:reg.frase?.livro === v ? reg.frase.frase : ''}), postVisual(){ folhaAtual().visual = true; pintaFolha(); $('.fcorpo').scrollTop = 0; },
  postModelo(v){ folhaAtual().modelo = v; guardaPost(); }, postCor(v){ folhaAtual().cor = v || null; guardaPost(); }, postTamanho(v){ folhaAtual().tamanho = v; guardaPost(); }, postVer(v){ const f = folhaAtual(); f[v] = !f[v]; pintaFolha(); },
  postEnviar(){ // sem esperar nada antes do "share"
    if (!postPronto) return; const arquivo = postPronto;
    navigator.share({files:[arquivo]}).catch(e => { if (e.name === 'AbortError') return; console.error(e); avisa('Não deu para abrir o compartilhamento. Baixe a imagem e poste por lá.'); });
  },
  postBaixar(){ if (!postPronto) return; const a = document.createElement('a'), u = URL.createObjectURL(postPronto); a.href = u; a.download = postPronto.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); avisa('Imagem baixada'); },
  avatar(){ const b = bichoDe(EU); abre('avatar',{bicho:b, cor:pessoa(EU).cor, grupo:temAvatar(b) && !FANTASIA.has(b) ? 1 : 0}); }, grupoAvatar(v){ folhaAtual().grupo = Number(v); pintaFolha(); }, bicho(v){ folhaAtual().bicho = v || null; pintaFolha(); }, fundo(v){ folhaAtual().cor = v; pintaFolha(); },
  salvarAvatar(){
    const {bicho:v, cor} = folhaAtual(), eu = pessoa(EU), pronto = () => { ui.pilha.pop(); avisa(v === bichoAntes && cor !== eu.cor ? 'Cor de fundo salva' : v ? `Avatar salvo: ${AVATARES[v][0].toLowerCase()}` : 'Voltou para a inicial'); }, bichoAntes = bichoDe(EU);
    return faz(async () => { if (cor !== eu.cor) await Dados.rpc('salvar_cor',{p_cor:cor}); if (v !== bichoAntes || cor === eu.cor) await Dados.rpc('salvar_avatar',{p_avatar:v}); await recarrega(); pronto(); tudo(); });
  },
  temaGrupo(v){ const novo = v === 'novo', t = (novo ? folhaAtual().tema : S.grupo.tema) || ''; abre('tema',{novo, tema:t, outro:!!t && !TEMAS.includes(t)}); },
  temaSet(v){ Object.assign(folhaAtual(), {tema:v, outro:false}); pintaFolha(); }, temaOutro(){ const f = folhaAtual(); if (!f.outro) Object.assign(f, {tema:'', outro:true}); pintaFolha(); $('#tOutro').focus({preventScroll:true}); },
  salvarTema(){
    const f = folhaAtual(), t = f.tema.trim().replace(/\s+/g,' '); if (f.outro && !t) return erroNaFolha('Escreva o tema ou escolha “Sem tema”.');
    if (f.novo){ ui.pilha.pop(); folhaAtual().tema = t; return pintaFolha(); }
    return pede('salvar_tema',{p_grupo:S.grupo.id, p_tema:t},() => { ui.pilha.pop(); avisa(t ? `Tema do grupo: ${t}` : 'Grupo sem tema'); });
  },
  vale(v){ abre('vale',{id:v, sim:comTema().filter(g => valeNo(S, v, g)).map(g => g.id)}); },
  valeTroca(v){ const f = folhaAtual(); f.sim = f.sim.includes(v) ? f.sim.filter(x => x !== v) : [...f.sim, v]; pintaFolha(); },
  salvarVale(){ const f = folhaAtual(); return pede('marcar_livro',{p_livro:f.id, p_grupos:f.sim},() => { ui.pilha.pop(); reg.ate = null; avisa('Resposta salva'); }); },
  nomeGrupo: () => abre('nome',{grupo:true, nome:S.grupo.nome}), meuNome: () => abre('nome',{nome:S.grupo ? pessoa(EU).nome : ''}),
  salvarNome(){ const f = folhaAtual(), n = (f.nome||'').trim(); if (!n) return erroNaFolha('Escreva um nome.'); return pede(f.grupo ? 'renomear_grupo' : 'salvar_perfil', f.grupo ? {p_grupo:S.grupo.id, p_nome:n} : {p_nome:n}, () => { ui.pilha.pop(); avisa('Nome salvo'); }); },
  resultado: () => abre('resultado'),
  sair(){ const n = Dados.minhaFila().length; abre('confirma',{t:'Sair da conta', texto:n ? `Há ${plural(n,'leitura','leituras')} neste aparelho que ainda não foram enviadas. Se você sair agora, elas se perdem.` : 'Para voltar, é só entrar de novo com a mesma conta.', botao:'Sair', faz:() => faz(async () => { await Dados.sai(); S = null; ui = {aba:'hoje', lista:'lendo', busca:'', pilha:[]}; foraDaConta(); })}); },
  // denunciar, bloquear e excluir a conta
  opcoes(v){ const [alvoTipo,alvo] = v.split(':'), x = alvoTipo === 'trecho' ? S.trechos.find(p => p.id === alvo) : S.trechos.flatMap(p => p.com).find(c => c.id === alvo); if (x) abre('opcoes',{alvoTipo, alvo, quem:x.quem}); },
  denunciar(v){ const [alvoTipo,alvo] = v.split(':'), de = folhaAtual(); abre('denunciar',{alvoTipo, alvo, quem:alvoTipo === 'pessoa' ? alvo : alvoTipo === 'foto' ? S.leituras.find(l => l.id === alvo)?.quem : de?.quem}); },
  motivo(v){ folhaAtual().motivo = v; pintaFolha(); },
  mandaDenuncia(){
    const f = folhaAtual(); if (!f.motivo) return;
    return pede('denunciar',{p_grupo:S.grupo.id, p_tipo:f.alvoTipo, p_alvo:f.alvo, p_motivo:f.motivo, p_detalhe:f.detalhe || ''},() => { Dados.avisaDenuncia(); troca('denunciado',{alvoTipo:f.alvoTipo, quem:f.alvoTipo === 'grupo' ? null : f.quem}); });
  },
  bloquear(v){
    const n = pessoa(v).nome; abre('confirma',{t:`Bloquear ${esc(n)}`, texto:`Vocês dois deixam de ver as frases, os comentários e as fotos um do outro. Nome, pontos e livro atual continuam na colocação, porque o desafio é do grupo. ${esc(n)} não recebe aviso.`, botao:'Bloquear',
      faz:() => pede('bloquear',{p_pessoa:v},() => { fecha(); avisa(`${n}: bloqueio feito`, () => acoes.desbloquear(v)); })});
  },
  desbloquear(v){ const n = pessoa(v).nome; return pede('desbloquear',{p_pessoa:v},() => { avisa(`${S.protecao.bloqueei.find(b => b.id === v)?.nome || n}: bloqueio desfeito`); fotos(); }); },
  bloqueados: () => abre('bloqueados'),
  denuncias: () => faz(async () => { const l = await Dados.rpc('denuncias_abertas'); await Dados.abreFotos(l.filter(d => d.tipo === 'foto').map(d => d.copia)).catch(() => {}); const f = folhaAtual(); if (f?.tipo === 'denuncias'){ f.lista = l; pintaFolha(); } else abre('denuncias',{lista:l}); }),
  decide(v){
    const [id,que] = v.split(':'), d = folhaAtual().lista.find(x => x.id === id), n = esc(d.nome || 'a pessoa');
    const vai = () => faz(async () => {
      await Dados.rpc('decidir_denuncia',{p_id:id, p_decisao:que}); if (d.tipo === 'foto' && que !== 'manter') await Dados.apagaFoto(d.copia);
      await recarrega(); const f = ui.pilha.find(x => x.tipo === 'denuncias'); if (f) f.lista = f.lista.filter(x => x.id !== id && !(x.tipo === d.tipo && x.alvo === d.alvo));
      while (ui.pilha.length && folhaAtual().tipo !== 'denuncias') ui.pilha.pop(); if (!f?.lista.length) ui.pilha = []; tudo(); avisa({manter:'Fica como está', apagar:'Apagado para todos', remover:d.tipo === 'grupo' ? 'Grupo apagado' : 'Fora do grupo'}[que]);
    });
    if (que !== 'remover') return vai();
    abre('confirma', d.tipo === 'grupo' ? {t:'Apagar o grupo', texto:`${esc(d.nomeGrupo)} some para todo mundo, com desafios, pontos e mural. Não dá para desfazer.`, botao:'Apagar o grupo', faz:vai} : {t:`Tirar ${n} do grupo`, texto:`${n} sai de ${esc(d.nomeGrupo)}${d.tipo === 'pessoa' ? '' : ', e o que foi denunciado é apagado'}. O link de convite muda.`, botao:'Tirar do grupo', faz:vai});
  },
  excluir: () => faz(async () => abre('excluir',{d:await Dados.rpc('antes_de_excluir')})),
  excluirConta(){ if (!confere(folhaAtual().conf)) return; return faz(async () => { await Dados.excluiConta(); S = null; ui = {aba:'hoje', lista:'lendo', busca:'', pilha:[]}; foraDaConta('Sua conta foi excluída.'); }); },
  // troféu e desafio
  trofeu(v){ abre('trofeu',{alvo:v, t:{...(v === 'novo' ? folhaAtual().d.trofeu : S.desafio.trofeu)}}); },
  tset(v){ const [c,k] = v.split(':'); folhaAtual().t[c] = k; pintaFolha(); },
  fraseUsa(v){ folhaAtual().t.frase = v; pintaFolha(); },
  salvarTrofeu(){
    const f = folhaAtual(); f.t.frase = f.t.frase.trim();
    if (f.alvo === 'novo'){ ui.pilha.pop(); folhaAtual().d.trofeu = f.t; pintaFolha(); return; }
    const a = S.desafio.trofeu, manda = t => ({p_desafio:S.desafio.id, p_medalha:t.medalha, p_metal:'ouro', p_fita:t.fita, p_frase:t.frase});
    return pede('salvar_trofeu',manda(f.t),() => { ui.pilha.pop(); scrollTo(0,0); avisa('Troféu atualizado', () => pede('salvar_trofeu',manda(a))); });
  },
  trofeuVer: () => abre('trofeuVer'), cuidar: () => abre('cuidar'),
  mudaMeta(){ abre('mudaMeta',{d:{meta:metaNova()?.meta ?? metaDe(S.hoje)}}); },
  salvarMeta(){ const n = folhaAtual().d.meta, volta = n === metaDe(S.hoje); return pede('mudar_meta',{p_desafio:S.desafio.id, p_meta:n},() => { fecha(); avisa(volta ? `A meta continua em ${pgs(n)}` : `A partir de amanhã, ${pgs(n)} por dia`); }); },
  adiar(){ const prox = somaDias(segunda(S.hoje),7); abre('adiar',{dia:S.desafio.inicio > S.hoje ? S.desafio.inicio : prox}); }, adiarSet(v){ folhaAtual().dia = v; pintaFolha(); },
  salvarAdiar(){ const v = folhaAtual().dia; return pede('adiar_desafio',{p_desafio:S.desafio.id, p_inicio:v},() => { fecha(); avisa(`O desafio começa ${dia(v)}`); }); },
  novoDesafio(){ const livre = ['nenhum','encerrado'].includes(fase()); abre('desafio',{quando:livre ? 'nesta' : null, d:structuredClone(S.proximo || {...PADRAO, nome:S.desafio ? 'Novo desafio' : PADRAO.nome})}); },
  editarMarcado(){ abre('desafio',{id:S.desafio.id, d:structuredClone(S.desafio)}); },
  menos(v){ ajusta(v,-1); }, mais(v){ ajusta(v,1); },
  salvarDesafio(){
    const f = folhaAtual();
    return faz(async () => {
      const id = await Dados.rpc('salvar_desafio',mandaDesafio(S.grupo.id,f.d,f.id)); if (f.quando) await Dados.rpc('comecar_desafio',{p_desafio:id, p_nesta_semana:f.quando === 'nesta'});
      await recarrega(); if (f.quando){ fecha(); ir('grupo'); } else ui.pilha.pop(); tudo();
      avisa(!f.quando ? 'Desafio guardado' : fase() === 'valendo' ? `${S.desafio.nome} começou` : `${S.desafio.nome} começa ${dia(S.desafio.inicio)}`);
    });
  },
  cancelar(){ abre('confirma',{t:'Cancelar desafio', texto:`${esc(S.desafio.nome)} termina agora, sem troféu, e os pontos dele somem da colocação. As leituras continuam nos livros. Não dá para desfazer.`, botao:'Cancelar desafio', faz:() => pede('cancelar_desafio',{p_desafio:S.desafio.id},() => { fecha(); avisa('Desafio cancelado'); })}); },
  // mural
  // Uma frase, dois destinos. Ela só vai para o mural se a pessoa publicar.
  frase(v){ const id = v || livroDaVez() || S.estante.lendo[0] || S.estante.terminei[0]; if (!id) return acoes.escolher(); abre('frase',{livro:id, frase:reg.frase?.livro === id ? reg.frase.frase : ''}); $('#aFrase').focus({preventScroll:true}); },
  fraseLivro(v){ folhaAtual().livro = v; pintaFolha(); },
  frasePublica(){
    const f = folhaAtual(), frase = (f.frase||'').trim(); f.id ??= uuid(); if (!frase) return erroNaFolha('Escreva a frase primeiro.');
    return pede('publicar_trecho',{p_id:f.id, p_grupo:S.grupo.id, p_livro:f.livro, p_trecho:frase, p_pagina:progresso(f.livro) || null, p_texto:''},() => { reg.frase = {livro:f.livro, frase}; fecha(); avisa('A frase está no mural', () => pede('apagar_trecho',{p_id:f.id})); });
  },
  frasePost(){ const f = folhaAtual(); return abrePost({livro:f.livro, frase:f.frase, origem:f}); },
  gostar: v => pede('marcar_trecho',{p_trecho:v}),
  comentar: v => abre('post',{id:v}),
  enviarCom(){ const f = folhaAtual(), t = (f.com||'').trim(); if (!t) return; return pede('comentar',{p_trecho:f.id, p_texto:t},() => { f.com = ''; }).then(() => { const c = $('.fcorpo'); if (c) c.scrollTop = 1e6; $('#com')?.focus(); }); },
  apagarCom(v){ abre('confirma',{t:'Apagar comentário', texto:'Ele some do mural para todos.', botao:'Apagar', faz:() => pede('apagar_comentario',{p_id:v},() => { ui.pilha.pop(); avisa('Comentário apagado'); })}); },
  apagarPost(v){ abre('confirma',{t:'Apagar frase', texto:'A frase e os comentários dela somem do mural para todos.', botao:'Apagar', faz:() => pede('apagar_trecho',{p_id:v},() => { fecha(); avisa('Frase apagada'); })}); },
};
// Livro da vez: escolher já deixa pronto para registrar. Livro novo entra do início, com as páginas do catálogo.
function abreRegistro(id){ Object.assign(reg, {livro:id, ate:null, desde:null, feito:null, aberto:true}); ui.busca = ''; fecha(); tudo(); ir('hoje'); if (semMarca(id).length) acoes.vale(id); }
function usaLivro(id, novoLivro){
  if (novoLivro ? !novoLivro.paginas : !paginasDe(id)) return abre('edicao',{novo:novoLivro, id, para:'lendo', atual:0}); // sem o total não dá para registrar
  return faz(async () => {
    if (novoLivro){ id = await meuLivro(novoLivro); if (!S.meu[id]) await Dados.rpc('guardar_livro',{p_livro:id, p_lista:'lendo', p_paginas:novoLivro.paginas, p_pagina:0}); await recarrega(); }
    if (listaDe(id) !== 'lendo'){ await Dados.rpc('guardar_livro',{p_livro:id, p_lista:'lendo'}); await recarrega(); }
    abreRegistro(id);
  });
}
// Mexe no número sem redesenhar a tela, para o teclado e o dedo no botão ficarem onde estão.
function mostraReg(){ const c = contaReg(), b = $('#regBotoes'); if (!b) return; if (document.activeElement?.id !== 'regAte') $('#regAte').value = desdeOnde(c) ?? c.ate; $('#regConta').innerHTML = frasePagina(c); const h = botoesReg(c), foco = b.contains(document.activeElement); if (b.innerHTML !== h) b.innerHTML = h; if (foco) $('#regBotoes button:not([disabled])')?.focus({preventScroll:true}); }
let segurou = false, segura = 0; // segurar o + ou o − anda rápido
function passoReg(n){ const c = contaReg(), de = desdeOnde(c); if (de !== null) reg.desde = Math.min(c.ate - 1, Math.max(0, de + n)); else reg.ate = Math.min(c.total, Math.max(c.ini, c.ate + n)); mostraReg(); }
function regAnda(n){ if (segurou) segurou = false; else passoReg(n); }
// Desfaz a leitura por inteiro: no aparelho, se ainda não foi; no servidor, com a página, os pontos e a foto.
function tiraLeitura(l, depois){
  if (l.pendente){ Dados.mudaNaFila(l.id, null); usa(Guarda.le('painel')); depois(); return tudo(); }
  return pede('apagar_leitura',{p_id:l.id},() => { if (l.foto) Dados.apagaFoto(l.foto); depois(); });
}
function poeFoto(id, foto){
  const l = S.leituras.find(x => x.id === id), acaba = m => { ui.pilha = ui.pilha.filter(f => f.tipo !== 'foto'); tudo(); fotos(); avisa(m); };
  if (!l) return;
  if (l.pendente){ if (!Dados.mudaNaFila(id, {foto})) return avisa('Este aparelho está sem espaço para guardar a foto.'); usa(Guarda.le('painel')); return acaba(foto ? 'Foto guardada com a leitura' : 'Foto retirada'); }
  return faz(async () => { await Dados.poeFoto(id, foto); if (l.foto) Dados.apagaFoto(l.foto); await recarrega(); acaba(foto ? 'Foto junto da leitura' : 'Foto retirada'); });
}
const contaPorque = () => fase() === 'marcado' ? `Ficou registrada no livro. Os pontos começam ${dia(S.desafio.inicio)}.` : fase() === 'encerrado' ? 'Ficou registrada no livro. O desafio já acabou.' : 'Ficou registrada no livro.';
function moveFila(id,d){ const l = S.estante.fila.slice(), i = l.indexOf(id), j = i+d; if (j < 0 || j >= l.length) return; [l[i],l[j]] = [l[j],l[i]]; return pede('ordenar_fila',{p_livros:l}); }
function ajusta(c,d){ const x = folhaAtual().d, lim = {meta:[1,500],freq:[1,7],semanas:[1,12]}[c], p = c === 'meta' && (x.meta + d >= 10 && x.meta >= 10) ? 5*d : d; x[c] = Math.min(lim[1], Math.max(lim[0], x[c] + p)); pintaFolha(); }

const digita = {
  busca(v){ ui.busca = v; const m = () => { if (ui.aba === 'estante' && $('#resultados')) $('#resultados').innerHTML = estanteMiolo(); }; procura(v, m); m(); },
  buscaLer(v){ const f = folhaAtual(); f.q = v; const m = () => { if (folhaAtual() === f && $('#resLer')) $('#resLer').innerHTML = lerLista(f); }; procura(v, m); m(); },
  regAte(v){ v = Number(v.replace(/\D/g,'')) || 0; if (desdeOnde(contaReg()) !== null) reg.desde = v; else reg.ate = v; mostraReg(); },
  campo(v,e){ folhaAtual()[e.dataset.c] = v; },
  ent(v,e){ ent[e.dataset.c] = v; },
  frase(v){ folhaAtual().t.frase = v; $('#previa').innerHTML = previa(folhaAtual().t); },
  excluir(v){ const f = folhaAtual(); f.conf = v; $('[data-a=excluirConta]').disabled = !confere(v); },
  dNome(v){ folhaAtual().d.nome = v; },
  postFrase(v){ const f = folhaAtual(); f.frase = v; if (f.origem) f.origem.frase = v; $('#postConta').textContent = contaPost(f); postPronto = null; for (const b of document.querySelectorAll('#folha .fpe [data-a^=post]')) b.disabled = true; clearTimeout(esperaPost); esperaPost = setTimeout(() => folhaAtual() === f && montaPost(f), 250); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) acoes[b.dataset.a]?.(b.dataset.v, b); else if (e.target.id === 'folha') fecha(); });
document.addEventListener('input', e => digita[e.target.dataset?.i]?.(e.target.value, e.target));
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.form) return; e.preventDefault(); if (e.target.id === 'regAte') e.target.blur(); else if (e.target.id === 'com') acoes.enviarCom(); else if (e.target.closest('#folha') && e.target.type !== 'search') $('#folha .fpe .vinho:not([disabled])')?.click(); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'formE') enviaEntrada(); });
async function leGoodreads(campoG){
  const f = folhaAtual(), arq = campoG.files[0]; campoG.value = ''; erroNaFolha('');
  if (arq.size > Goodreads.MAXIMO) return erroNaFolha('Esse arquivo é grande demais para ser o do Goodreads.');
  let r; try{ r = Goodreads.le(await Goodreads.abre(arq), chaveLivro); }catch(x){ console.error(x); r = {erro:'outro'}; }
  if (folhaAtual() !== f || !S) return; // fechou enquanto lia
  if (r.erro || !r.livros.length) return erroNaFolha(r.erro === 'outro' ? 'Esse não parece o arquivo do Goodreads. O certo costuma se chamar goodreads_library_export.csv.' : 'Esse arquivo está sem nenhum livro.');
  const tem = new Set(Object.keys(S.meu).flatMap(id => [chaveLivro(livro(id)), livro(id).google])), novos = r.livros.filter(b => !tem.has(chaveLivro(b)) && !tem.has('goodreads:' + b.id)), outras = {};
  for (const b of novos) if (b.de) outras[b.de] = (outras[b.de] || 0) + 1;
  for (const k of Object.keys(f)) if (/^[tp]\d+$/.test(k)) delete f[k];
  f.r = {novos, ja:r.livros.length - novos.length, outras}; pintaFolha();
}
document.addEventListener('change', async e => {
  if (e.target.id === 'arquivoG' && e.target.files[0]) return leGoodreads(e.target);
  if (e.target.id !== 'foto' || !e.target.files[0]) return;
  const id = reg.feito; fotoIndo = true;
  try{ // reduz antes de enviar; redesenhar a foto também descarta o local em que ela foi tirada
    const img = await createImageBitmap(e.target.files[0]), k = Math.min(1, 1000/Math.max(img.width,img.height)), c = document.createElement('canvas');
    c.width = img.width*k; c.height = img.height*k; c.getContext('2d').drawImage(img,0,0,c.width,c.height); await poeFoto(id, c.toDataURL('image/jpeg',.7));
  }catch(x){ console.error(x); avisa('Não consegui abrir essa foto'); }
  finally{ fotoIndo = false; }
});
document.addEventListener('focusin', e => { if (e.target.id === 'regAte') setTimeout(() => e.target.select(), 0); }); // digitar já troca o número
document.addEventListener('focusout', e => { if (e.target.id === 'regAte') setTimeout(mostraReg, 0); });
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-a=regMais],[data-a=regMenos]'); clearTimeout(segura); clearInterval(segura); segurou = false; if (!b) return;
  const n = b.dataset.a === 'regMais' ? 1 : -1; segura = setTimeout(() => { segura = setInterval(() => { segurou = true; passoReg(n); }, 70); }, 380);
});
for (const t of ['pointerup','pointercancel']) document.addEventListener(t, () => { clearTimeout(segura); clearInterval(segura); });
document.addEventListener('contextmenu', e => { if (e.target.closest('.cartao .passo')) e.preventDefault(); });
$('#folha').addEventListener('cancel', e => { if (e.target !== e.currentTarget) return; /* desistir de escolher a foto também dispara “cancel” */ e.preventDefault(); ui.pilha.length > 1 || folhaAtual()?.visual ? acoes.voltar() : fecha(); });
$('#folha').addEventListener('close', () => { document.body.append($('#aviso')); if (ui.pilha.length) ui.pilha = []; });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (pegaConvite()) return comeca(); if (Object.hasOwn(DIRETOS, h)){ direto = h; if (S && estado === 'dentro') abreDireto(); return; } if (S && qualAba(h) && h !== ui.aba) ir(h); });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { if (estado === 'dentro') pinta(); }); // na entrada, redesenhar apagaria a senha digitada
// O navegador só manda este aviso quando o app não está instalado: serve também para saber que alguém desinstalou.
addEventListener('beforeinstallprompt', e => { e.preventDefault(); const novoEstado = Guarda.le('instalado'); pedeInstalar = e; Guarda.poe('instalado', null); if (novoEstado && estado === 'dentro' && !ui.pilha.length) pinta(); });
addEventListener('appinstalled', () => { pedeInstalar = null; Guarda.poe('instalado', true); if (estado === 'dentro') pinta(); });
navigator.serviceWorker?.addEventListener('message', e => { if (!S || estado !== 'dentro') return; if (Object.hasOwn(DIRETOS, e.data?.abre)){ direto = e.data.abre; abreDireto(); } else if (qualAba(e.data?.abre)){ fecha(); ir(e.data.abre); sincroniza(); } });
addEventListener('online', () => sincroniza());
let visto = 0;
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - visto > 20000 && !ui.pilha.length){ visto = Date.now(); sincroniza(); } });
setInterval(() => { if (!document.hidden && estado === 'dentro' && !ui.pilha.length && !document.activeElement?.matches('input,textarea')) sincroniza(); }, 120000);

/* ---------- versão nova ---------- */
let fotoIndo = false;
// Trocar de versão recarrega a página: só quando nada do que a pessoa fez ou escolheu se perde. Senão, espera; no pior caso, entra na próxima abertura.
function daParaTrocar(){
  if (ocupado || fotoIndo || !Dados.parado || ui.pilha.length || $('#folha').open || $('#aviso').classList.contains('on') || document.activeElement?.matches('input,textarea')) return false;
  if (estado === 'entrar') return !erroEntrada && ['criar','entrar'].includes(modoAtual()) && ![...document.querySelectorAll('#formE input')].some(i => i.value);
  if (estado !== 'dentro') return estado === 'parado';
  return !ui.busca && reg.ate === null && !reg.aberto && (!reg.feito || bateu()) && (!reg.livro || livroDaVez() === (S.estante.lendo.find(inacabado) || null));
}
Versao.quando(daParaTrocar);

/* ---------- abrir ---------- */
function pegaConvite(){ const m = /convite=([0-9a-z]+)/i.exec(location.hash); if (!m) return false; Guarda.poe('convite', m[1].toLowerCase()); history.replaceState(null,'',location.pathname + location.search); return true; }
// Quem recebeu o link vê quem chamou antes de criar a conta. Se demorar ou falhar, a entrada abre do mesmo jeito.
async function espiaConvite(){
  const cod = Guarda.le('convite'); if (!cod) return void (chamado = null);
  const v = await Promise.race([Dados.espia(cod), new Promise(ok => setTimeout(ok, 3000))]);
  chamado = {cod, v:v || null, invalido:v === null}; if (v === null) Guarda.poe('convite', null);
}
async function comeca(){
  aplicaModo(); pegaConvite();
  const h = location.hash.slice(1), q = new URLSearchParams(location.search), voltou = q.has('code'), erro = q.has('error');
  if (qualAba(h)) ui.aba = qualAba(h); if (Object.hasOwn(DIRETOS, h)) direto = h;
  const link = await Dados.abreLink(), s = await Dados.inicia();
  if (voltou || erro) history.replaceState(null,'',location.pathname);
  if (link?.tipo === 'recovery'){ estado = 'entrar'; return modoEntrada('nova'); }
  if (link?.erro && !erro && !s){
    await espiaConvite(); ent.modo = 'entrar'; return foraDaConta(link.erro === 'servidor' ? `O ${NOME} não respondeu agora. Abra o link do e-mail de novo daqui a pouco.` : link.erro === 'rede' ? 'Sem internet para abrir o link. Tente de novo quando a conexão voltar.' : 'Esse link já foi usado ou venceu. Se você já confirmou o e-mail, é só entrar.');
  }
  if (!s) await espiaConvite();
  if (!s && direto === 'excluir') ent.modo = 'entrar';
  if (!s) return foraDaConta(direto === 'excluir' ? 'Entre na conta que você quer excluir.' : erro ? 'O Google não concluiu a entrada. Tente de novo.' : voltou ? 'A entrada terminou em outra janela. Toque de novo para entrar por aqui.' : '');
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
    if (!S){ estado = 'parado'; erroEntrada = e.tipo === 'rede' && !e.servidor ? `Sem internet. O ${NOME} precisa dela na primeira vez.` : e.message; return pinta(); }
    semRede = e.servidor ? 'servidor' : true; return pinta();
  }
  buscaCapas();
  if (window.LECTIO.notificacoes) Avisos.acerta().then(() => { if (estado === 'dentro' && !ui.pilha.length) pinta(); else if (folhaAtual()?.tipo === 'ajustes') pintaFolha(); if (Avisos.situacao() === 'desligados') Avisos.chave().catch(() => {}); }).catch(() => {}); // a chave já fica à mão para o toque
  if (recusas.length) avisa(recusas[0]);
  if (direto) return abreDireto();
  // O convite que veio com a conta vale uma vez, e só para quem ainda está sem grupo.
  const daConta = Dados.convite; if (daConta && !S.grupo && !Guarda.le('convite')){ Guarda.poe('convite', daConta.cod); if (daConta.sim) Guarda.poe('conviteOk', daConta.cod); }
  const c = Guarda.le('convite'); if (c) return faz(() => olhaConvite(c).catch(e => { if (e.tipo === 'regra') Guarda.poe('convite', null); throw e; })).finally(() => { if (!Guarda.le('convite')) Dados.largaConvite(); });
  if (daConta) Dados.largaConvite();
  mostraFim();
}
comeca();
if ('serviceWorker' in navigator && !window.LECTIO.semCopia) navigator.serviceWorker.register('sw.js').catch(() => {});
}
