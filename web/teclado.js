// O teclado do celular nunca fica por cima do que a pessoa usa. No Android a página encolhe sozinha (interactive-widget, no index.html); no iPhone
// ela continua do mesmo tamanho por trás do teclado, então aqui se mede quanto ele cobre e o estilo.css sobe painéis, botões e avisos.
// --alto: altura que se vê. --teclado: quanto está coberto embaixo. body.digitando: teclado aberto. body.apertado: sobrou muito pouco (celular deitado).
const Teclado = (() => {
  const v = window.visualViewport, raiz = document.documentElement, CAMPO = 'input:not([type=file],[type=checkbox],[type=radio],[type=button],[type=submit]),textarea';
  let largura = 0, cheio = 0, aberto = false, espera = 0;
  const campo = () => { const e = document.activeElement; return e?.matches?.(CAMPO) ? e : null; };
  function mede(){
    if (!v) return false;
    if (v.scale > 1.05){ raiz.style.removeProperty('--alto'); raiz.style.removeProperty('--teclado'); return false; } // com a tela ampliada pelos dedos, nada de mexer no tamanho
    if (Math.abs(v.width - largura) > 1){ largura = v.width; cheio = 0; } // virou o celular
    cheio = Math.max(cheio, v.height, window.innerHeight);
    const coberto = Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop));
    // Só o tamanho diz que o teclado fechou: quem toca em "Registrar" tira o foco do campo antes de o toque terminar, e nada pode sair do lugar ali.
    const agora = cheio - v.height > 120 && (aberto || !!campo()), mudou = agora !== aberto;
    aberto = agora; document.body.classList.toggle('digitando', aberto); document.body.classList.toggle('apertado', aberto && v.height < 250);
    if (aberto){ raiz.style.setProperty('--alto', Math.round(v.height) + 'px'); raiz.style.setProperty('--teclado', coberto + 'px'); } else { raiz.style.removeProperty('--alto'); raiz.style.removeProperty('--teclado'); }
    return mudou || aberto;
  }
  // Rola o mínimo para o campo aparecer e, quando cabe, também o botão que vem depois dele.
  function mostra(){
    const e = campo(); if (!aberto || !e) return;
    const folha = e.closest('dialog'), r = x => x.getBoundingClientRect(), eu = r(e);
    const rola = folha ? (document.body.classList.contains('apertado') ? folha : e.closest('.fcorpo')) : null, area = rola ? r(rola) : null;
    const cima = Math.max(v.offsetTop, area ? area.top : 0) + 12, baixo = Math.min(v.offsetTop + v.height, area ? area.bottom : Infinity) - 12;
    const botao = folha ? null : ['regAte','regOnde'].includes(e.id) ? document.querySelector('#regBotoes .bt,#ondeBotoes .bt') : e.form?.querySelector('.bt.cheio');
    let topo = eu.top, fim = eu.bottom; const rotulo = e.labels?.[0]; if (rotulo) topo = Math.min(topo, r(rotulo).top);
    if (botao && r(botao).bottom - topo <= baixo - cima) fim = Math.max(fim, r(botao).bottom);
    // A busca vai para o alto: o que importa são os resultados, logo abaixo. Um campo maior que o espaço começa pelo começo.
    const d = e.type === 'search' && !folha || fim - topo > baixo - cima || topo < cima ? topo - cima : fim > baixo ? fim - baixo : 0;
    if (Math.abs(d) > 1) rola ? rola.scrollTop += d : window.scrollBy(0, d);
  }
  const depois = ms => { clearTimeout(espera); espera = setTimeout(mostra, ms); };
  if (v){
    mede();
    v.addEventListener('resize', () => { if (mede()) depois(60); });
    v.addEventListener('scroll', mede); // o iPhone desliza a página para achar o campo
    document.addEventListener('focusin', () => { if (campo()){ mede(); depois(120); } }); // de um campo para outro, com o teclado já aberto
    // Tela dividida ou janela menor não é teclado: se o foco saiu e nada cresceu de volta, este é o tamanho de agora.
    document.addEventListener('focusout', () => setTimeout(() => { if (aberto && !campo()){ cheio = Math.max(v.height, window.innerHeight); aberto = false; mede(); } }, 700));
  }
  return {mede, mostra};
})();
