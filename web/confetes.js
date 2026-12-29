// Confetes ao bater a meta do dia. Uma tela transparente por cima de tudo, que não recebe toques, dura uns 2 segundos e some sozinha.
// Quem pediu menos movimento no aparelho não vê. "cores" são as do app.
const Confetes = (() => {
  const DURA = 2200, QUANTOS = 110;
  function solta(cores){
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) return;
    const c = document.createElement('canvas'), t = c.getContext('2d'); if (!t) return;
    const L = innerWidth, A = innerHeight, e = Math.min(devicePixelRatio || 1, 2), sorte = (a, b) => a + Math.random() * (b - a);
    Object.assign(c, {width: L * e, height: A * e}); c.setAttribute('aria-hidden', 'true'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:15;pointer-events:none'; t.scale(e, e);
    // Dois punhados, um de cada lado, para cima e para o meio; depois o papel cai girando.
    const p = Array.from({length: QUANTOS}, (_, i) => { const lado = i % 2 ? 1 : -1; return {x: L / 2 + lado * L * .42, y: A * .5, vx: -lado * sorte(.05, .75) * L, vy: -sorte(.55, 1.25) * A, g: sorte(0, 6.3), vg: sorte(-9, 9), l: sorte(6, 11), a: sorte(4, 8), cor: cores[i % cores.length], b: sorte(0, 6.3)}; });
    let antes = null, passou = 0;
    function quadro(agora){
      const d = antes === null ? 0 : Math.min(.05, (agora - antes) / 1000); passou += antes === null ? 0 : agora - antes; antes = agora;
      if (passou > DURA) return c.remove();
      t.clearRect(0, 0, L, A); t.globalAlpha = Math.min(1, (DURA - passou) / 500);
      for (const x of p){
        x.vy += 1.9 * A * d; x.vx *= 1 - 1.6 * d; x.vy *= 1 - 1.1 * d; x.x += x.vx * d; x.y += x.vy * d; x.g += x.vg * d;
        t.save(); t.translate(x.x, x.y); t.rotate(x.g); t.scale(1, Math.cos(x.b + passou / 130)); t.fillStyle = x.cor; t.fillRect(-x.l / 2, -x.a / 2, x.l, x.a); t.restore();
      }
      requestAnimationFrame(quadro);
    }
    document.body.append(c); requestAnimationFrame(quadro);
  }
  return {solta};
})();
