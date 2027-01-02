// Conversa com o servidor, cópia local da última tela e fila de leituras feitas sem internet.
// Endereço da pasta do app, com barra no fim. É o que o Supabase aceita como volta do Google, mesmo se abrirem .../index.html.
const RAIZ = new URL('./', location.href).href;
// Link de e-mail (confirmar conta, trocar senha) volta com a sessão ou o erro depois do #. Sai do endereço antes de qualquer outra coisa.
let VOLTA = (() => {
  const h = new URLSearchParams(location.hash.slice(1)); if (!h.has('access_token') && !h.has('error')) return null;
  history.replaceState(null, '', location.pathname + location.search); return Object.fromEntries(h);
})();
const Guarda = {
  le(k){ try{ return JSON.parse(localStorage.getItem('lectio:' + k)); }catch{ return null; } },
  poe(k, v){ try{ v == null ? localStorage.removeItem('lectio:' + k) : localStorage.setItem('lectio:' + k, JSON.stringify(v)); return true; }catch{ return false; } },
};

const Dados = (() => {
  const sb = supabase.createClient(window.LECTIO.url, window.LECTIO.chave, {auth: {flowType: 'pkce', storageKey: 'lectio:sessao', detectSessionInUrl: true}});
  // Só para pedir e-mails. O link precisa funcionar em qualquer navegador: no iPhone ele abre no Safari, não no app instalado, e o PKCE
  // só conclui no mesmo lugar onde começou.
  const porLink = supabase.createClient(window.LECTIO.url, window.LECTIO.chave, {auth: {flowType: 'implicit', storageKey: 'lectio:link', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}});
  let sessao = null, ajustes = null;

  // Três tipos de erro: regra (o banco recusou e diz por quê), sessão (precisa entrar de novo) e rede (tentar depois). Em "rede", "servidor" diz que a
  // internet está boa e foi o servidor que falhou: a leitura fica guardada do mesmo jeito, mas a tela não manda a pessoa conferir a internet.
  const FORA = diz`O ${NOME} não respondeu agora. Não é a sua internet. Tente de novo daqui a pouco.`;
  function traduz(e){
    const x = new Error(e.message || diz`Algo deu errado.`);
    if (e.code === 'P0001') x.tipo = 'regra', x.message = Idioma.doBanco(x.message);
    else if (/^(PGRST30\d|42501)$/.test(e.code) || e.status === 401 || e.name === 'AuthSessionMissingError') x.tipo = 'sessao', x.message = diz`Sua sessão terminou. Entre de novo.`;
    else if (e.status > 500 || e.status === 500 && !e.code) x.tipo = 'rede', x.servidor = true, x.message = FORA, console.error(e);
    else if (e.code) x.tipo = 'regra', x.message = diz`Não deu para salvar. Confira os dados e tente de novo.`, console.error(e);
    else x.tipo = 'rede', x.message = diz`Sem internet agora. Tente de novo quando a conexão voltar.`;
    return x;
  }
  const CONTA = {
    invalid_credentials: diz`E-mail ou senha não conferem.` + (window.LECTIO.google ? diz` Se você criou a conta pelo Google, entre por ele.` : ''),
    user_already_exists: diz`Já existe uma conta com esse e-mail. Use “Entrar”.`, email_exists: diz`Já existe uma conta com esse e-mail. Use “Entrar”.`,
    email_address_not_authorized: diz`O ${NOME} ainda não consegue mandar e-mail para esse endereço. Avise quem te convidou.`,
    email_address_invalid: diz`Esse e-mail não foi aceito. Confira se está escrito certo.`, validation_failed: diz`Confira o e-mail e a senha.`,
    signup_disabled: diz`O ${NOME} não está aceitando contas novas agora.`, email_provider_disabled: diz`A entrada com e-mail está desligada agora.`,
    over_email_send_rate_limit: diz`O ${NOME} mandou e-mails demais há pouco. Tente de novo daqui a uma hora.`, over_request_rate_limit: diz`Muitas tentativas seguidas. Espere alguns minutos e tente de novo.`,
    email_not_confirmed: diz`Confirme seu e-mail antes de entrar.`,
    same_password: diz`Essa já é a sua senha. Escolha outra.`, user_banned: diz`Essa conta está bloqueada.`,
  };
  // Erros de conta têm código próprio; os textos do serviço vêm em inglês e não vão para a tela.
  function traduzConta(e){
    const x = new Error(CONTA[e.code]); x.tipo = 'regra'; x.codigo = e.code;
    if (e.code === 'weak_password') x.message = e.reasons?.includes('pwned') ? diz`Essa senha já apareceu em vazamentos. Escolha outra.` : diz`Senha fraca. Use mais letras, números e símbolos.`;
    else if (x.message) return x;
    else if (/sending .*mail/i.test(e.message)) x.message = diz`O ${NOME} não conseguiu mandar o e-mail agora. Tente de novo mais tarde ou avise quem cuida do seu grupo.`, console.error(e); // recusa do remetente
    else if (e.status >= 500) x.servidor = true, x.message = FORA, console.error(e);
    else if (e.name === 'AuthRetryableFetchError' || !e.status) x.tipo = 'rede', x.message = diz`Não deu para falar com o ${NOME}. Confira a internet e tente de novo.`;
    else if (e.name === 'AuthSessionMissingError' || e.status === 401 || e.status === 403) x.message = diz`Esse link não vale mais. Peça outro.`;
    else x.message = diz`Não deu certo agora. Tente de novo daqui a pouco.`, console.error(e);
    return x;
  }
  async function conta(pedido){
    let r; try{ r = await pedido; }catch(e){ throw traduzConta({name: e.name}); }
    if (r.error) throw traduzConta(r.error);
    return r.data;
  }
  async function adota(s){ sessao = (await conta(sb.auth.setSession({access_token: s.access_token, refresh_token: s.refresh_token}))).session; }
  // O próprio Supabase diz quais entradas estão ligadas. Se não responder, segue e deixa o erro aparecer no passo seguinte.
  async function ligado(){
    if (ajustes?.external?.google) return ajustes;
    try{ const r = await fetch(window.LECTIO.url + '/auth/v1/settings', {headers: {apikey: window.LECTIO.chave}}); if (r.ok) ajustes = await r.json(); }catch{ throw traduzConta({}); }
    return ajustes || {};
  }
  // A sessão vence de hora em hora, e a biblioteca a renova sozinha. Se a renovação falha por falta de rede, ela segue o pedido sem dono e o banco o
  // recusa, como se a pessoa tivesse saído. Por isso a renovação vem antes: sem rede, é falta de rede, e a sessão continua guardada aqui. Quando é o
  // servidor que recusa, a biblioteca apaga a guardada: só aí a pessoa precisa entrar de novo.
  const vencida = () => { const s = Guarda.le('sessao'); return !!s?.expires_at && s.expires_at * 1000 - Date.now() < 5000; };
  async function comSessao(){
    if (!vencida()) return;
    sb.auth.lastRefreshFailure = null; // depois de uma falha, a biblioteca passaria um minuto sem tentar
    const {data, error} = await Promise.race([sb.auth.getSession(), new Promise(ok => setTimeout(ok, window.LECTIO.esperaSessao ?? 10000, {}))]); // ela insiste por uns 30 segundos; a tela não espera tanto
    if (data?.session) return;
    throw traduz(Guarda.le('sessao') ? {message: '', status: error?.status} : {name: 'AuthSessionMissingError'});
  }
  async function rpc(fn, args = {}){
    await comSessao(); let r; try{ r = await sb.rpc(fn, args); }catch(e){ throw traduz({message: e.message}); }
    if (!r.error) return r.data;
    const e = traduz({...r.error, message: r.error.message, status: r.status}); throw e.tipo === 'sessao' && vencida() ? traduz({message: ''}) : e; // venceu no meio do pedido
  }

  const minhaFila = () => (Guarda.le('fila') || []).filter(x => x.eu === sessao?.user.id);
  const gravaFila = l => Guarda.poe('fila', [...(Guarda.le('fila') || []).filter(x => x.eu !== sessao?.user.id), ...l]);
  let enviando = null;
  // Toda leitura passa pela fila, com ou sem internet: assim nenhuma se perde se a conexão cair no meio.
  function enviaFila(){ return enviando ??= envia().finally(() => { enviando = null; }); }
  async function envia(){
    const recusadas = [];
    for (let x; (x = minhaFila()[0]);){
      const atraso = Math.min(1e6, Math.max(0, Math.round((Date.now() - new Date(x.quando)) / 1000))), caminho = x.foto ? `${x.eu}/${x.id}.jpg` : null;
      try{
        await comSessao(); let foto = caminho;
        if (caminho){
          const {error} = await sb.storage.from('fotos').upload(caminho, await (await fetch(x.foto)).blob(), {contentType: 'image/jpeg'});
          if (error && !/exists|duplicate/i.test(error.message)){ if (!error.status && !error.statusCode) throw traduz({message: error.message}); foto = null; recusadas.push(diz`A leitura foi salva, mas a foto não subiu.`); }
        }
        await rpc('registrar_leitura', {p_id: x.id, p_livro: x.livro, p_ate: x.ate, p_segundos_atras: atraso < 90 ? 0 : atraso, p_foto: foto}); avisaLeitura(x.id);
        if (x.trecho) await rpc('publicar_trecho', {p_id: x.trecho.id, p_grupo: x.trecho.grupo, p_livro: x.livro, p_trecho: x.trecho.trecho, p_pagina: x.ate});
      }catch(e){
        if (e.tipo !== 'regra') throw e; // rede ou sessão: fica na fila
        recusadas.push(e.message); if (caminho) sb.storage.from('fotos').remove([caminho]).catch(() => {});
      }
      gravaFila(minhaFila().filter(y => y.id !== x.id));
    }
    return recusadas;
  }

  // Avisa o grupo, sem esperar nem reclamar: a leitura já está salva. Quem recebe, e se recebe, o banco decide (privado.preparar_aviso).
  function avisaLeitura(id){ if (window.LECTIO.notificacoes) sb.functions.invoke('avisar', {body: {leitura: id}}).catch(() => {}); }

  /* ---------- notificações neste aparelho ---------- */
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const Avisos = {
    ligados: false,
    // 'instalar': no iPhone só o app na Tela de Início recebe; 'nao': o navegador não tem; 'bloqueados': a pessoa negou antes.
    situacao(iphone, instalado){
      if (!window.LECTIO.notificacoes) return 'embreve';
      if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return iphone && !instalado ? 'instalar' : 'nao';
      return Notification.permission === 'denied' ? 'bloqueados' : this.ligados ? 'ligados' : 'desligados';
    },
    async inscricao(){ const r = await navigator.serviceWorker.getRegistration(); return r?.pushManager ? r.pushManager.getSubscription() : null; },
    async chave(){
      const k = Guarda.le('chave'); if (k) return k;
      const {data, error} = await sb.functions.invoke('avisar', {body: {acao: 'chave'}}); if (error || !data?.chave) return null;
      Guarda.poe('chave', data.chave); return data.chave;
    },
    manda(i){ return rpc('ligar_avisos', {p_endereco: i.endpoint, p_chave: b64(i.getKey('p256dh')), p_segredo: b64(i.getKey('auth'))}); },
    // Ligadas por padrão. Quem desliga em Ajustes fica desligado neste aparelho até religar, também depois de sair e entrar.
    desligou(){ return (Guarda.le('avisosDesligou') || []).includes(sessao?.user.id); },
    marca(desligou){ const eu = sessao.user.id, l = (Guarda.le('avisosDesligou') || []).filter(x => x !== eu); Guarda.poe('avisosDesligou', desligou ? [...l, eu] : l); if (desligou) Guarda.poe('avisos', null); },
    // Só depois de um toque: a permissão vem antes de qualquer pedido à rede, senão o iPhone recusa.
    async liga(){
      const p = await Notification.requestPermission(); if (p !== 'granted') return false;
      this.marca(false); await this.inscreve(); return true;
    },
    // No toque de registrar uma leitura, o celular pergunta uma vez se pode. Nada espera a resposta. Se a pessoa não quiser, não se insiste.
    async pede(){
      if (this.situacao() !== 'desligados' || Notification.permission !== 'default' || this.desligou() || Guarda.le('avisosPediu')) return;
      Guarda.poe('avisosPediu', true); if (await Notification.requestPermission() === 'granted' && !this.desligou()) await this.inscreve();
    },
    async inscreve(){
      const k = await this.chave(); if (!k) throw Object.assign(new Error(diz`Não deu para ligar agora. Confira a internet e tente de novo.`), {tipo: 'rede'});
      const r = await navigator.serviceWorker.getRegistration() || await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
      let i = await r.pushManager.getSubscription();
      if (i && (Guarda.le('avisos') !== sessao.user.id || i.options?.applicationServerKey && b64(i.options.applicationServerKey) !== k)){ await i.unsubscribe(); i = null; }
      try{ i ??= await r.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))}); }
      catch(e){ console.error(e); throw Object.assign(new Error(diz`Este navegador não conseguiu ligar as notificações. Tente pelo Chrome ou pelo app instalado.`), {tipo: 'regra'}); }
      try{ await this.manda(i); }catch(e){ await i.unsubscribe().catch(() => {}); throw e; }
      Guarda.poe('avisos', sessao.user.id); this.ligados = true;
    },
    // Em Ajustes, é escolha da pessoa e fica guardada; ao sair da conta, é só este aparelho que deixa de receber.
    async desliga(saindo){
      const i = await this.inscricao().catch(() => null); this.ligados = false; if (!saindo) this.marca(true);
      if (!i) return;
      await i.unsubscribe().catch(() => {}); // daqui em diante nada mais chega, mesmo que o servidor não saiba ainda
      await rpc('desligar_avisos', {p_endereco: i.endpoint}).catch(() => {});
    },
    // Ao abrir: com a permissão já dada, liga sozinho para quem está com a conta aberta, e o celular não pergunta nada. O que era de outra conta se desfaz.
    async acerta(){
      this.ligados = false; let i = await this.inscricao().catch(() => null);
      if (Guarda.le('avisos') !== sessao?.user.id){ Guarda.poe('avisos', null); await i?.unsubscribe().catch(() => {}); i = null; }
      if (window.Notification?.permission !== 'granted' || this.desligou()) return void await i?.unsubscribe().catch(() => {});
      if (!i) return void await this.inscreve().catch(() => {});
      this.ligados = true; await this.manda(i).catch(() => {});
    },
  };

  const fotos = {};
  return {
    Avisos,
    sb, rpc, enviaFila, minhaFila,
    get parado(){ return !enviando; }, // nada a caminho do servidor
    get eu(){ return sessao?.user.id; }, get email(){ return sessao?.user.email; },
    // Devolve de que link a pessoa veio ('signup', 'recovery') ou o erro dele.
    async abreLink(){
      const v = VOLTA; VOLTA = null; if (!v) return null;
      if (!v.access_token) return {erro: v.error_code || v.error};
      try{ await adota(v); return {tipo: v.type}; }catch(e){ return {erro: e.servidor ? 'servidor' : e.tipo === 'rede' ? 'rede' : 'link'}; }
    },
    // Com uma sessão guardada, a tela abre na hora, com a última cópia; renovar, se for preciso, fica para o primeiro pedido.
    async inicia(){ const g = Guarda.le('sessao'); sessao = g?.user && !/[?&]code=/.test(location.search) ? g : (await sb.auth.getSession()).data.session || g; sb.auth.onAuthStateChange((ev, s) => { if (s || ev === 'SIGNED_OUT') sessao = s; if (ev === 'TOKEN_REFRESHED') setTimeout(() => dispatchEvent(new Event('lectio:renovou'))); }); return sessao; },
    // O convite vai junto da conta: o link do e-mail pode abrir em outro navegador, onde ele não está guardado.
    async criaConta(nome, email, password, convite){
      const d = await conta(porLink.auth.signUp({email, password, options: {data: {nome, ...(Idioma.en && {ingles: true}), ...(convite && {convite})}, emailRedirectTo: RAIZ}}));
      if (d.session) await adota(d.session);
      return !!d.session; // sem sessão: falta abrir o link que foi por e-mail
    },
    get convite(){ return sessao?.user.user_metadata?.convite || null; }, // {cod, sim}
    // Os e-mails do Supabase saem em inglês para a conta com esta marca, e em português para as outras.
    async idiomaDaConta(){ if (sessao && !!sessao.user.user_metadata?.ingles !== Idioma.en) await sb.auth.updateUser({data: {ingles: Idioma.en || null}}).catch(() => {}); },
    async largaConvite(){ if (this.convite) await sb.auth.updateUser({data: {convite: null}}).catch(() => {}); },
    async entraEmail(email, password){ sessao = (await conta(sb.auth.signInWithPassword({email, password}))).session; },
    reenviaLink: email => conta(porLink.auth.resend({type: 'signup', email, options: {emailRedirectTo: RAIZ}})),
    pedeSenha: email => conta(porLink.auth.resetPasswordForEmail(email, {redirectTo: RAIZ})),
    trocaSenha: password => conta(sb.auth.updateUser({password})),
    async entraGoogle(){
      if ((await ligado()).external?.google === false) throw Object.assign(new Error(diz`A entrada com o Google ainda não está pronta. Por enquanto, use seu e-mail.`), {tipo: 'regra'});
      const {error} = await sb.auth.signInWithOAuth({provider: 'google', options: {redirectTo: RAIZ, queryParams: {prompt: 'select_account'}}});
      if (error) throw traduzConta(error);
    },
    async sai(){ gravaFila([]); await Avisos.desliga(true).catch(() => {}); await sb.auth.signOut({scope: 'local'}).catch(() => {}); for (const k of ['painel', 'grupo', 'convite', 'conviteOk', 'acesso', 'semCapa', 'partida']) Guarda.poe(k, null); sessao = null; },
    // Sem volta: apaga no servidor e só então limpa o aparelho. As fotos saem primeiro; se algo falhar, a conta continua.
    async excluiConta(){
      const {data, error} = await sb.functions.invoke('excluir-conta', {body: {confirmo: 'EXCLUIR'}}).catch(e => ({error: e}));
      if (error || !data?.ok) throw Object.assign(new Error(diz`Não deu para excluir agora. Sua conta continua aqui. Tente de novo daqui a pouco.`), {tipo: 'regra'});
      gravaFila([]); Avisos.marca(false); await (await Avisos.inscricao().catch(() => null))?.unsubscribe().catch(() => {}); Avisos.ligados = false;
      await sb.auth.signOut({scope: 'local'}).catch(() => {}); for (const k of ['painel', 'grupo', 'convite', 'conviteOk', 'conta', 'avisos', 'visto', 'acesso', 'semCapa', 'partida']) Guarda.poe(k, null); sessao = null;
    },
    avisaDenuncia(){ if (window.LECTIO.notificacoes) sb.functions.invoke('avisar', {body: {denuncia: true}}).catch(() => {}); },
    poeNaFila(x){ return gravaFila([...minhaFila(), {...x, eu: sessao.user.id}]); },
    mudaNaFila(id, m){ return gravaFila(minhaFila().flatMap(x => x.id !== id ? [x] : m ? [{...x, ...m}] : [])); }, // m nulo tira da fila
    // Foto de uma leitura já feita. Nome novo a cada vez, para a antiga não aparecer no lugar.
    async poeFoto(id, foto){
      if (!foto) return rpc('por_foto', {p_id: id, p_foto: null});
      await comSessao(); const c = `${sessao.user.id}/${id}-${crypto.randomUUID().slice(0, 8)}.jpg`, r = await sb.storage.from('fotos').upload(c, await (await fetch(foto)).blob(), {contentType: 'image/jpeg'}).catch(e => ({error: e}));
      if (r.error) throw r.error.status || r.error.statusCode ? Object.assign(new Error(diz`A foto não subiu. Tente de novo.`), {tipo: 'regra'}) : traduz({message: r.error.message});
      try{ await rpc('por_foto', {p_id: id, p_foto: c}); }catch(e){ this.apagaFoto(c); throw e; }
    },
    // O que o convite mostra a quem ainda não entrou: o convite, nulo se não vale mais, ou indefinido se não deu para saber.
    async espia(codigo){ try{ const {data, error} = await sb.rpc('espiar_convite', {p_codigo: codigo}); return error ? undefined : data; }catch{ return undefined; } },
    async busca(q){
      const {data, error} = await sb.functions.invoke('buscar-livros', {body: {q, idioma: Idioma.atual}});
      return error ? {livros: [], falta: navigator.onLine === false ? 'rede' : 'catalogo'} : data;
    },
    // Tudo o que um colega está lendo. O banco só deixa ver a lista "Lendo"; sem resposta, a tela fica com o livro da vez.
    async lendoDe(pessoa){
      const {data} = await sb.from('estante').select('livro,pag:pagina_atual,total:paginas').eq('pessoa', pessoa).eq('lista', 'lendo').order('atualizado_em', {ascending: false}).limit(50).retry(false).then(r => r, () => ({}));
      return data || null;
    },
    async capas(){ const {data, error} = await sb.functions.invoke('buscar-livros', {body: {capas: true}}).catch(e => ({error: e})); return error || !data?.capas ? null : data; },
    async apagaFoto(c){ await sb.storage.from('fotos').remove([c]).catch(() => {}); },
    // Grupo e pontos de um troféu meu, só na hora de criar o post dele. Sem resposta, o post sai sem eles.
    async meuTrofeu(desafio){
      const le = async () => { try{ return (await sb.from('trofeus').select('pontos,desafios(semanas,grupos(nome))').eq('desafio', desafio).eq('pessoa', sessao.user.id).maybeSingle()).data; }catch{ return null; } };
      return Promise.race([le(), new Promise(ok => setTimeout(ok, 4000, null))]);
    },
    // Todas as minhas leituras, só para as estatísticas. Vêm de mil em mil, que é o limite do servidor.
    async minhasLeituras(){
      await comSessao(); const tudo = [];
      for (;;){
        const {data, error, status} = await sb.from('leituras').select('id,livro,paginas,lida_em').eq('pessoa', sessao.user.id).order('lida_em').order('id').range(tudo.length, tudo.length + 999).retry(false).then(r => r, e => ({error: {message: e.message}}));
        if (error) throw traduz({...error, message: error.message, status}); tudo.push(...data); if (data.length < 1000) return tudo;
      }
    },
    foto: c => fotos[c]?.vale > Date.now() ? fotos[c].url : null,
    // Links de foto valem 1 hora e só saem para quem pode ver a leitura.
    async abreFotos(caminhos){
      const faltam = [...new Set(caminhos)].filter(c => c && !this.foto(c)); if (!faltam.length) return false;
      const {data} = await sb.storage.from('fotos').createSignedUrls(faltam, 3600).catch(() => ({}));
      for (const f of data || []) if (f.signedUrl) fotos[f.path] = {url: f.signedUrl, vale: Date.now() + 3e6};
      return !!data?.length;
    },
  };
})();

// Datas em texto (AAAA-MM-DD), sempre no fuso do grupo: quem diz que dia é hoje é o servidor.
function data(s){ const [a,m,d] = s.split('-').map(Number); return new Date(a,m-1,d); }
function texto(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function somaDias(s,n){ const d = data(s); d.setDate(d.getDate()+n); return texto(d); }
function segunda(s){ return somaDias(s, -((data(s).getDay()+6)%7)); }
function entre(a,b){ return Math.round((data(b)-data(a))/864e5); }
function diaNoFuso(quando, fuso){ return new Intl.DateTimeFormat('en-CA', {timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(quando)); }
