// Versão nova que chega com o app aberto: entra sozinha, num momento em que não atrapalha. Carrega no começo da página para não perder o sinal.
const Versao = (() => {
  const sw = navigator.serviceWorker; let tinha = !!sw?.controller, nova = false, toque = 0, relogio = 0, quieto = () => false;
  function tenta(){
    if (!nova || document.hidden || Date.now() - toque < 3000 || !quieto()) return;
    try{ // no máximo uma troca por minuto: aconteça o que acontecer, a página não fica recarregando
      if (Math.abs(Date.now() - (Number(localStorage.getItem('lectio:trocou')) || 0)) < 60000) return; localStorage.setItem('lectio:trocou', String(Date.now()));
    }catch{ return; }
    nova = false; clearInterval(relogio); location.reload();
  }
  // Na primeira visita o app só passa a ter uma cópia no aparelho: não é versão nova.
  sw?.addEventListener('controllerchange', () => { if (!tinha) return void (tinha = true); if (nova) return; nova = true; relogio = setInterval(tenta, 1000); tenta(); });
  for (const t of ['pointerdown', 'pointerup', 'keydown', 'input', 'change', 'wheel', 'touchmove']) addEventListener(t, () => { toque = Date.now(); }, {capture: true, passive: true});
  document.addEventListener('visibilitychange', () => { toque = Date.now(); }); // quem volta da câmera ainda vai receber a foto
  return {quando(f){ quieto = f; tenta(); }};
})();
