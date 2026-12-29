// O post da leitura: uma frase do livro numa imagem do tamanho das redes, montada no próprio aparelho. Nada daqui vai para o servidor.
// O modelo (desenho e disposição) e a cor são escolhas separadas: todo modelo usa só as cores que a paleta dá a ele.
const Post = (() => {
  // nome, medida mostrada, largura, altura, faixa livre em cima e embaixo (no Story, os aplicativos cobrem uns 250 px de cada lado)
  const TAMANHOS = {story:[diz`Story`,'1080 × 1920',1080,1920,260,270], vertical:[diz`Vertical`,'1080 × 1350',1080,1350,100,90], quadrado:[diz`Quadrado`,'1080 × 1080',1080,1080,84,74]};
  const LIMITE = 320, tau = Math.PI * 2;

  /* ---------- cores ---------- */
  // fundo: de cima para baixo; tinta e detalhe: escrita e enfeite sobre o fundo; tons: formas perto do texto; vivas: enfeites; papel e escuro: folha clara e a escrita nela;
  // forte: enfeite sobre o papel; realce: o marca-texto (a escrita sobre ele é "escuro")
  const cor = (nome, fundo, tinta, detalhe, tons, vivas, papel, escuro, forte, realce) => ({nome, fundo, tinta, detalhe, tons, vivas, papel, escuro, forte, realce});
  const CORES = {
    purpura:   cor(diz`Púrpura`, ['#7d1845','#5c0f31','#3b0920'], '#fff6fa', '#f4b9cb', ['#a3325f','#6d1440','#4e0c2a'], ['#f3a38c','#ffd93b','#e88fa8','#8fd0d2'], '#fff6f0', '#3a0a20', '#a3264f', '#ffc2d4'),
    magenta:   cor(diz`Magenta`, ['#a62453','#98215a','#871d5a'], '#fff9f2', '#ffd93b', ['#93215a','#831b52','#6b1648'], ['#ffd93b','#8fd0d2','#f3a38c','#f4b9cb'], '#fff8ee', '#4a0c2f', '#b32a5b', '#ffe04d'),
    noite:     cor(diz`Noite`, ['#101a3d','#2a1f55','#5b2a63'], '#fff8e8', '#ffd93b', ['#3a2a63','#23133f','#170b2c'], ['#ffe9a8','#e88fa8','#8fa8e8','#f3a38c'], '#fdf6ea', '#1a1440', '#6a3a86', '#ffe27a'),
    mar:       cor(diz`Mar`, ['#0b3a44','#0f5560','#146a70'], '#f7fffd', '#ffd9a8', ['#1b7a7c','#11555d','#08313b'], ['#f0b7a4','#ffd9a8','#8fd0d2','#ee7f5f'], '#f6fbf6', '#0a333c', '#0f6b70', '#ffcf9a'),
    jardim:    cor(diz`Jardim`, ['#143f35','#11382f','#0f3029'], '#fffaf0', '#f4b9cb', ['#2b6b54','#1f5444','#0a241e'], ['#e88fa8','#5f9e6e','#f2c14e','#c9e0b4'], '#fbf8ec', '#123328', '#2b7a5c', '#f8c6d2'),
    grafite:   cor(diz`Grafite`, ['#2a282e','#1e1c21','#131215'], '#f8f4ee', '#f2b441', ['#3d3a43','#2f2c34','#0b0a0c'], ['#f2b441','#e2603f','#cfc8bd','#7fa8a4'], '#f6f1e8', '#1e1c21', '#9c4716', '#f2c14e'),
    sol:       cor(diz`Sol`, ['#ffd95a','#ffb866','#f7937a'], '#2a0716', '#7a1540', ['#f7a06a','#f5a55e','#ffd95a'], ['#e2603f','#a3264f','#fff3cf','#12545a'], '#fffaf0', '#2a0716', '#a3264f', '#fff6d6'),
    papel:     cor(diz`Papel`, ['#fffaf1','#fffaf1','#fbf1e3'], '#2a0716', '#8a1a4b', ['#ecdcd2','#f3e6dc','#e4d0c4'], ['#e2603f','#12545a','#f2b441','#a3264f'], '#ffffff', '#2a0716', '#8a1a4b', '#ffe04d'),
    porcelana: cor(diz`Porcelana`, ['#fdf7ea','#fbf4e4','#f5ecd8'], '#16325f', '#a3264f', ['#d9e2ee','#e6ebf0','#c3d2e6'], ['#26508f','#f2b441','#a3264f','#7fa3cf'], '#ffffff', '#16325f', '#26508f', '#bcd6f5'),
    rosa:      cor(diz`Rosa`, ['#ffe6ee','#fbd3df','#f4b9cb'], '#4a0c2f', '#a3264f', ['#f7c6d4','#f2b2c5','#eda4ba'], ['#a3264f','#ee7352','#2b8f8a','#ffd93b'], '#fffafb', '#4a0c2f', '#a3264f', '#ffd3a8'),
  };
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const mist = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const luz = c => { const [r, g, b] = rgb(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contraste = (a, b) => { const p = luz(a), q = luz(b); return (Math.max(p, q) + .05) / (Math.min(p, q) + .05); };
  // Uma cor de enfeite que pode ficar atrás da escrita: aproxima do fundo até a escrita se ler bem.
  const segura = (c, P, min = 5) => { for (let t = 0; t < 1; t += .08){ const m = mist(c, P.fundo[2], t); if (contraste(m, P.tinta) >= min) return m; } return P.fundo[2]; };
  const claraP = P => luz(P.fundo[1]) > .4;

  /* ---------- pincéis ---------- */
  const sorte = n => () => (n = (n * 16807) % 2147483647) / 2147483647; // sempre o mesmo desenho
  const desce = (x, h, cores) => { const g = x.createLinearGradient(0, 0, 0, h); cores.forEach((c, i) => g.addColorStop(i / (cores.length - 1), c)); return g; };
  const cheio = (x, w, h, c) => { x.fillStyle = c; x.fillRect(0, 0, w, h); };
  const bola = (x, a, b, r, c) => { x.fillStyle = c; x.beginPath(); x.arc(a, b, r, 0, tau); x.fill(); };
  const lua = (x, a, b, r, da, db, r2, c) => { x.save(); x.beginPath(); x.rect(a - 2 * r, b - 2 * r, 4 * r, 4 * r); x.moveTo(a - da + r2, b - db); x.arc(a - da, b - db, r2, 0, tau); x.clip('evenodd'); bola(x, a, b, r, c); x.restore(); };
  const caixa = (x, a, b, l, h, r) => x.roundRect ? x.roundRect(a, b, l, h, r) : x.rect(a, b, l, h); // navegadores antigos ficam com cantos retos
  const forma = (x, c, f) => { x.fillStyle = c; x.beginPath(); f(); x.fill(); };
  let esc = 1; // a sombra não acompanha a escala da tela sozinha
  const sombra = (x, f) => { x.save(); x.shadowColor = '#00000038'; x.shadowBlur = 36 * esc; x.shadowOffsetY = 14 * esc; f(); x.restore(); };
  const onda = (x, w, h, y, alt, larg, desvio, c) => forma(x, c, () => { x.moveTo(-larg + desvio, h); x.lineTo(-larg + desvio, y); for (let a = -larg + desvio; a < w + larg; a += larg) x.quadraticCurveTo(a + larg / 4, y - alt, a + larg / 2, y), x.quadraticCurveTo(a + larg * .75, y + alt, a + larg, y); x.lineTo(w + larg, h); });
  const folha = (x, a, b, t, giro, c, veio) => { x.save(); x.translate(a, b); x.rotate(giro); forma(x, c, () => { x.moveTo(0, 0); x.bezierCurveTo(t * .42, -t * .25, t * .36, -t * .8, 0, -t); x.bezierCurveTo(-t * .36, -t * .8, -t * .42, -t * .25, 0, 0); }); x.strokeStyle = veio; x.lineWidth = t * .022; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -t * .86); for (const k of [.28, .46, .64]) for (const l of [-1, 1]) x.moveTo(0, -t * k), x.lineTo(l * t * .19 * (1.3 - k * .8), -t * (k + .13)); x.stroke(); x.restore(); };
  const ramo = (x, a, b, giro, n, t, cores, veio) => { x.save(); x.translate(a, b); x.rotate(giro); x.strokeStyle = veio; x.lineWidth = 6; x.beginPath(); x.moveTo(0, 40); x.lineTo(0, -n * t * .46); x.stroke(); for (let i = 0; i < n; i++) for (const l of [-1, 1]) folha(x, 0, -i * t * .46, t * (1 - i * .07), l * (.95 - i * .05), cores[(i + (l > 0)) % cores.length], veio); folha(x, 0, -n * t * .44, t * .8, 0, cores[0], veio); x.restore(); };

  /* ---------- texto ---------- */
  const letras = s => [...String(s || '')];
  // Tira as aspas de fora (o post põe as dele), junta espaços e respeita as quebras de linha da pessoa.
  function limpa(s){
    s = String(s || '').replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
    const m = /^(?:"([^"“”]+)"|“([^“”]+)”|«([^«»]+)»|‘([^‘’]+)’)$/s.exec(s); return m ? (m[1] || m[2] || m[3] || m[4]).trim() : s;
  }
  function corta(s, n = LIMITE){ const l = letras(s); if (l.length <= n) return s; const c = l.slice(0, n - 1).join(''), i = c.search(/\s\S*$/); return (i > n * .7 ? c.slice(0, i) : c).replace(/[\s,;:.]+$/, '') + '…'; }
  function quebra(x, texto, larg){
    const linhas = [];
    for (const par of texto.split('\n')){
      let l = '';
      for (let p of par.split(' ')){
        while (x.measureText(p).width > larg){ // palavra que não cabe numa linha inteira
          if (l){ linhas.push(l); l = ''; }
          const c = letras(p); let n = c.length - 1; while (n > 1 && x.measureText(c.slice(0, n).join('')).width > larg) n--;
          linhas.push(c.slice(0, n).join('')); p = c.slice(n).join('');
        }
        const j = l ? l + ' ' + p : p; if (x.measureText(j).width <= larg) l = j; else { linhas.push(l); l = p; }
      }
      linhas.push(l);
    }
    return linhas;
  }
  // Linhas de comprimento parecido: a menor largura que não cria linha nova.
  function equilibra(x, texto, larg){ const n = quebra(x, texto, larg).length; let a = larg * .5, b = larg; if (n > 1) for (let i = 0; i < 8; i++){ const m = (a + b) / 2; if (quebra(x, texto, m).length > n) a = m; else b = m; } return quebra(x, texto, b); }
  // O maior corpo de letra em que o texto cabe na caixa.
  function cabe(x, texto, fonte, larg, alt, max, min, entre, meio = true){
    for (let t = max; ; t -= 2){ x.font = fonte(t); const l = quebra(x, texto, larg); if (l.length * t * entre <= alt || t <= min) return {t, linhas:meio ? equilibra(x, texto, larg) : l}; }
  }
  const umaLinha = (x, s, larg) => { if (x.measureText(s).width <= larg) return s; const c = letras(s); while (c.length > 1 && x.measureText(c.join('') + '…').width > larg) c.pop(); return c.join('').trimEnd() + '…'; };

  const LIT = t => `500 ${t}px Literata, Georgia, serif`, ITA = t => `italic 500 ${t}px Literata, Georgia, serif`, FIG = (p, t) => `${p} ${t}px Figtree, system-ui, sans-serif`, GRO = t => FIG(800, t), MAR = t => `400 ${t}px Marcellus, Georgia, serif`;

  // A marca d'água: as três lombadas do ícone e o nome. "a" é o meio ou, com lado -1 e 1, a ponta esquerda ou direita.
  function marca(x, a, base, c, lado = 0){
    x.font = MAR(46); x.textAlign = 'left'; x.fillStyle = c; const n = x.measureText(NOME).width + 62; a = lado < 0 ? a + 4 : lado > 0 ? a - n : a - n / 2;
    [[0, 27], [16, 39], [32, 22]].forEach(([d, t]) => { x.beginPath(); caixa(x, a + d, base - 3 - t, 12, t, [4, 4, 0, 0]); x.fill(); }); x.fillRect(a - 4, base - 1, 52, 4); x.fillText(NOME, a + 62, base);
  }

  // Título, autor e os números do dia. Devolve a altura e como pintar.
  function creditos(x, d, {x0, larg, meio, tinta, detalhe, traco = true, titulo = true}){
    x.font = FIG(700, 36); let tit = titulo && d.titulo ? (meio ? equilibra : quebra)(x, d.titulo, larg) : []; if (tit.length > 2) tit = [tit[0], umaLinha(x, tit.slice(1).join(' '), larg)];
    const ini = traco ? 58 : 0, alto = ini + tit.length * 46 + (d.autor ? 44 : 0) + (d.extra ? 74 : 0);
    return {alto, pinta(y){
      const a = meio ? x0 + larg / 2 : x0; x.textAlign = meio ? 'center' : 'left';
      if (traco){ x.fillStyle = detalhe; x.fillRect(meio ? a - 34 : a, y + 22, 68, 5); } y += ini;
      x.fillStyle = tinta; x.font = FIG(700, 36); tit.forEach((l, i) => x.fillText(l, a, y + 38 + i * 46)); y += tit.length * 46;
      if (d.autor){ x.font = FIG(500, 32); x.fillText(umaLinha(x, d.autor, larg), a, y + 38); y += 44; }
      if (d.extra){ x.font = FIG(600, 30); const n = x.measureText(d.extra).width + 48, e = meio ? a - n / 2 : a; x.strokeStyle = detalhe; x.lineWidth = 3; x.beginPath(); caixa(x, e, y + 20, n, 52, 26); x.stroke(); x.textAlign = 'left'; x.fillText(d.extra, e + 24, y + 56); }
    }};
  }
  // A frase, no maior corpo que cabe em "alt". Sem frase, o livro toma o lugar dela.
  function citacao(x, d, {x0, larg, alt, meio, fonte = LIT, max = 88, min = 28, entre = 1.36, aspas = true, tinta, detalhe, grifo}){
    const so = !d.frase, F = so ? MAR : fonte, E = so ? 1.14 : entre, topo = so ? 60 : 0, c = cabe(x, so ? d.titulo || NOME : aspas ? `“${d.frase}”` : d.frase, F, larg, alt - topo, so ? 112 : max, min, E, meio), passo = c.t * E;
    return {t:c.t, alto:topo + c.linhas.length * passo, pinta(y){
      const a = meio ? x0 + larg / 2 : x0; x.textAlign = meio ? 'center' : 'left';
      if (so){ x.font = FIG(600, 34); x.fillStyle = detalhe; x.fillText(diz`Estou lendo`, a, y + 32); y += topo; }
      x.font = F(c.t);
      if (grifo && !so) c.linhas.forEach((l, i) => { if (!l) return; const n = x.measureText(l).width, e = (meio ? a - n / 2 : a) - 14, b = y + i * passo + passo * .16; forma(x, grifo, () => { x.moveTo(e, b + 5); x.lineTo(e + n + 26, b - 2); x.lineTo(e + n + 30, b + passo * .8); x.lineTo(e - 3, b + passo * .8 + 4); }); });
      x.fillStyle = grifo && so ? detalhe : tinta; c.linhas.forEach((l, i) => x.fillText(l, a, y + i * passo + passo * .74));
    }};
  }

  /* ---------- modelos ---------- */
  // Frase e créditos no meio, um embaixo do outro; o desenho recebe onde está o texto (de, ate) e sai da frente dele.
  const central = (desenho, op = {}) => (x, w, h, P, d, cima, baixo) => {
    const story = h > 1500, m = op.margem || 115, base = h - baixo - (op.sobe?.(story) || 0), topo = cima + (op.desce?.(story) || 0), q = {x0:m, larg:w - 2 * m, meio:true, tinta:P.tinta, detalhe:P.detalhe};
    const cr = creditos(x, d.frase ? d : {...d, titulo:''}, {...q, traco:!!d.frase}), sobra = base - 102 - topo, c = citacao(x, d, {...q, alt:sobra - cr.alto, ...op.texto, ...(op.grifa ? {grifo:P.realce, tinta:P.escuro} : {})}), alto = c.alto + cr.alto, y = topo + (sobra - alto) / 2;
    x.save(); desenho(x, w, h, P, y, y + alto); x.restore(); c.pinta(y); cr.pinta(y + c.alto); marca(x, w / 2, base, P.tinta);
  };

  const MODELOS = {
    estante: [diz`Estante`, 'purpura', central((x, w, h, P) => {
      const k = h > 1500 ? 1 : .42; cheio(x, w, h, desce(x, h, P.fundo)); const r = sorte(41); let a = -20;
      for (let i = 0; a < w; i++){ const l = 58 + r() * 62, t = (120 + r() * 150) * k, c = P.tons[Math.floor(r() * 3)]; forma(x, c, () => caixa(x, a, h - t, l - 5, t + 20, [12, 12, 0, 0])); x.fillStyle = mist(c, P.detalhe, .3); x.fillRect(a + 10, h - t + 34 * k, l - 25, 5); x.fillRect(a + 10, h - t + 34 * k + 13, l - 25, 5); a += l; }
    }, {sobe:s => s ? 0 : 62})],
    grifo: [diz`Marca-texto`, 'papel', central((x, w, h, P) => {
      cheio(x, w, h, P.fundo[0]); x.strokeStyle = mist(P.fundo[0], P.tinta, .13); x.lineWidth = 2; x.beginPath(); for (let y = 64; y < h; y += 64) x.moveTo(0, y), x.lineTo(w, y); x.stroke();
      x.strokeStyle = mist(P.fundo[0], P.vivas[0], .55); x.lineWidth = 3; x.beginPath(); x.moveTo(66, 0); x.lineTo(66, h); x.stroke();
    }, {grifa:true})],
    pagina: [diz`Página`, 'noite', (x, w, h, P, d, cima, baixo) => {
      const s = h > 1500, base = h - baixo, y0 = s ? cima - 10 : cima - 24, y1 = base - 92, a = 100, l = w - 200; cheio(x, w, h, desce(x, h, P.fundo));
      x.save(); x.translate(w / 2, (y0 + y1) / 2); x.rotate(.022); sombra(x, () => forma(x, mist(P.papel, P.escuro, .16), () => x.rect(-l / 2, (y0 - y1) / 2, l, y1 - y0))); x.restore();
      sombra(x, () => forma(x, P.papel, () => { x.moveTo(a, y0); x.lineTo(a + l, y0); x.lineTo(a + l, y1 - 84); x.lineTo(a + l - 84, y1); x.lineTo(a, y1); })); forma(x, mist(P.papel, P.escuro, .2), () => { x.moveTo(a + l, y1 - 84); x.lineTo(a + l - 84, y1 - 84); x.lineTo(a + l - 84, y1); });
      forma(x, P.forte, () => { x.moveTo(a + l - 130, y0 - 22); x.lineTo(a + l - 76, y0 - 22); x.lineTo(a + l - 76, y0 + 96); x.lineTo(a + l - 103, y0 + 74); x.lineTo(a + l - 130, y0 + 96); });
      const q = {x0:a + 76, larg:l - 152, tinta:P.escuro, detalhe:P.forte}, cr = creditos(x, d.frase ? d : {...d, titulo:''}, {...q, larg:q.larg - 20, traco:!!d.frase}), topo = y0 + 112, sobra = y1 - 58 - topo, c = citacao(x, d, {...q, alt:sobra - cr.alto, max:78, entre:1.42}), y = topo + (sobra - c.alto - cr.alto) * .45;
      c.pinta(y); cr.pinta(y + c.alto); marca(x, w / 2, base, P.tinta);
    }],
    cartaz: [diz`Cartaz`, 'sol', (x, w, h, P, d, cima, baixo) => {
      const base = h - baixo, m = 90, topo = cima + (h > 1500 ? 170 : 128), q = {x0:m, larg:w - 2 * m, tinta:P.tinta, detalhe:P.detalhe}; cheio(x, w, h, P.fundo[0]);
      const cr = creditos(x, d.frase ? d : {...d, titulo:''}, {...q, traco:false}), faixa = base - 100 - cr.alto, c = citacao(x, d, {...q, alt:faixa - 50 - topo, fonte:GRO, max:116, entre:1.14, aspas:false});
      x.fillStyle = P.detalhe; for (const a of [m, m + 104]){ forma(x, P.detalhe, () => { x.arc(a + 40, topo - 74, 40, 0, tau); }); forma(x, P.detalhe, () => { x.moveTo(a, topo - 74); x.quadraticCurveTo(a, topo - 146, a + 66, topo - 160); x.lineTo(a + 72, topo - 138); x.quadraticCurveTo(a + 36, topo - 122, a + 38, topo - 84); }); }
      c.pinta(topo); x.fillStyle = P.tinta; x.fillRect(m, faixa - 22, w - 2 * m, 8); cr.pinta(faixa); marca(x, m, base, P.tinta, -1);
    }],
    geometrico: [diz`Formas`, 'papel', (x, w, h, P, d, cima, baixo) => {
      const s = h > 1500, base = h - baixo, m = 90, t = w / 6, q = {x0:m, larg:w - 2 * m, tinta:P.tinta, detalhe:P.detalhe}, fim = base - 96, cr = creditos(x, d.frase ? d : {...d, titulo:''}, {...q, traco:!!d.frase}), menor = s ? cima : t;
      const c = citacao(x, d, {...q, alt:fim - menor - 50 - cr.alto, max:92, entre:1.3}), livre = fim - 50 - c.alto - cr.alto, n = Math.max(1, Math.min(s ? 5 : 3, Math.floor(livre / t))), r = sorte(12); cheio(x, w, h, P.fundo[0]);
      const pal = [...P.vivas, P.tinta, P.tons[0]];
      for (let j = 0; j < n; j++) for (let i = 0; i < 6; i++){ const k = Math.floor(r() * 6), f = pal[k], g = pal[(k + 1 + Math.floor(r() * 4)) % 6], v = Math.floor(r() * 5), g4 = Math.floor(r() * 4); x.save(); x.translate(i * t + t / 2, j * t + t / 2); x.rotate(g4 * Math.PI / 2); x.fillStyle = f; x.fillRect(-t / 2 - .5, -t / 2 - .5, t + 1, t + 1);
        if (v === 0) bola(x, 0, 0, t * .32, g); else if (v === 1) forma(x, g, () => { x.moveTo(-t / 2, -t / 2); x.arc(-t / 2, -t / 2, t, 0, Math.PI / 2); }); else if (v === 2) forma(x, g, () => { x.moveTo(-t / 2, -t / 2); x.lineTo(t / 2, t / 2); x.lineTo(-t / 2, t / 2); }); else if (v === 3) forma(x, g, () => x.arc(0, t / 2, t / 2, Math.PI, tau)); else for (const p of [-.375, -.125, .125, .375]){ x.fillStyle = g; x.fillRect(-t / 2, t * p - t * .06, t, t * .12); } x.restore(); }
      const y = n * t + 50 + Math.max(0, (fim - n * t - 50 - c.alto - cr.alto) / 2); c.pinta(y); cr.pinta(y + c.alto); marca(x, m, base, P.tinta, -1);
    }],
    ficha: [diz`Ficha da biblioteca`, 'jardim', (x, w, h, P, d, cima, baixo) => {
      const base = h - baixo, a = 84, l = w - 168, y0 = cima - (h > 1500 ? 10 : 26), y1 = base - 92, m = 62; cheio(x, w, h, desce(x, h, P.fundo)); x.strokeStyle = mist(P.fundo[1], P.tinta, .1); x.lineWidth = 3; x.beginPath(); for (let i = -h; i < w; i += 54) x.moveTo(i, 0), x.lineTo(i + h, h); x.stroke();
      sombra(x, () => forma(x, P.papel, () => caixa(x, a, y0, l, y1 - y0, 22))); bola(x, w / 2, y0 + 40, 13, mist(P.fundo[0], P.papel, .15));
      const x0 = a + m, larg = l - 2 * m; let y = y0 + 84; x.textAlign = 'left';
      for (const [r, v] of [d.frase ? [diz`TÍTULO`, d.titulo] : 0, [diz`AUTOR`, d.autor]].filter(z => z && z[1])){ x.font = FIG(700, 22); x.fillStyle = P.forte; x.fillText(r, x0, y + 36); x.font = FIG(600, 34); x.fillStyle = P.escuro; x.fillText(umaLinha(x, v, larg - 130), x0 + 130, y + 36); x.fillStyle = mist(P.papel, P.escuro, .22); x.fillRect(x0, y + 54, larg, 2); y += 66; }
      x.fillStyle = P.forte; x.fillRect(x0, y + 10, larg, 5); x.fillRect(x0, y + 20, larg, 2); y += 48;
      const pe = 118, sobra = y1 - pe - y, c = citacao(x, d, {x0, larg, alt:sobra, fonte:ITA, max:76, entre:1.4, tinta:P.escuro, detalhe:P.forte}), yc = y + (sobra - c.alto) * .42; c.pinta(yc);
      if (d.extra){ x.font = FIG(600, 28); x.textAlign = 'left'; x.fillStyle = P.escuro; x.fillText(d.extra, x0, y1 - 48); }
      if (d.data){ x.save(); x.translate(a + l - m - 122, y1 - 62); x.rotate(-.07); x.strokeStyle = x.fillStyle = P.forte; x.lineWidth = 4; x.beginPath(); caixa(x, -118, -36, 236, 70, 10); x.stroke(); x.textAlign = 'center'; x.font = FIG(800, 30); x.fillText(d.data, 0, 11); x.restore(); }
      marca(x, w / 2, base, P.tinta);
    }],
    moldura: [diz`Moldura`, 'grafite', central((x, w, h, P, de) => {
      cheio(x, w, h, desce(x, h, P.fundo)); const c = P.detalhe, e = 44; x.strokeStyle = c; x.lineWidth = 3; x.strokeRect(e, e, w - 2 * e, h - 2 * e); x.lineWidth = 1.5; x.strokeRect(e + 14, e + 14, w - 2 * e - 28, h - 2 * e - 28);
      const los = (a, b, t) => forma(x, c, () => { x.moveTo(a, b - t); x.lineTo(a + t, b); x.lineTo(a, b + t); x.lineTo(a - t, b); });
      for (const a of [e + 7, w - e - 7]) for (const b of [e + 7, h - e - 7]){ bola(x, a, b, 24, P.fundo[b < 200 ? 0 : 2]); los(a, b, 17); }
      los(w / 2, de - 34, 11); los(w / 2 - 34, de - 34, 6); los(w / 2 + 34, de - 34, 6);
    }, {margem:140, desce:s => s ? 40 : 66, sobe:s => s ? 0 : 34, texto:{fonte:ITA, max:84, entre:1.42}})],
    avatar: [diz`Avatar`, 'rosa', (x, w, h, P, d, cima, baixo) => {
      const s = h > 1500, base = h - baixo, t = s ? 270 : h > 1200 ? 236 : 196, a = 80, l = w - 160, ya = base - 92 - t, y0 = s ? cima : cima - 16, lim = ya - 62; cheio(x, w, h, desce(x, h, P.fundo)); const r = sorte(5); for (let i = 0; i < 26; i++) bola(x, r() * w, r() * h, 8 + r() * 34, mist(P.fundo[1], P.tons[0], .55));
      const c = citacao(x, d, {x0:a + 62, larg:l - 124, alt:lim - y0 - 112, meio:true, max:84, entre:1.34, tinta:P.escuro, detalhe:P.forte}), alto = c.alto + 112, y = Math.max(y0, lim - alto - (lim - y0 - alto) * .3), fim = y + alto;
      sombra(x, () => forma(x, P.papel, () => { caixa(x, a, y, l, alto, 54); })); forma(x, P.papel, () => { x.moveTo(a + 120, fim - 4); x.lineTo(a + 220, fim - 4); x.quadraticCurveTo(a + 170, fim + 22, a + 134, fim + 54); x.quadraticCurveTo(a + 142, fim + 20, a + 120, fim - 4); }); c.pinta(y + 56);
      const yb = Math.min(ya, fim + 62); bola(x, a + t / 2, yb + t / 2, t / 2 + 8, P.papel); x.save(); x.beginPath(); x.arc(a + t / 2, yb + t / 2, t / 2, 0, tau); x.clip(); x.fillStyle = bicho.cor; x.fillRect(a, yb, t, t); if (bicho.img) x.drawImage(bicho.img, a, yb, t, t); else { x.fillStyle = '#2a0716'; x.font = FIG(700, t * .46); x.textAlign = 'center'; x.fillText(bicho.letra, a + t / 2, yb + t * .66); } x.restore();
      const cr = creditos(x, d.frase ? d : {...d, titulo:''}, {x0:a + t + 44, larg:l - t - 44, tinta:P.tinta, detalhe:P.detalhe, traco:false}); cr.pinta(yb + (t - cr.alto) / 2); marca(x, w / 2, base, P.tinta);
    }],
    noite: [diz`Lua`, 'noite', central((x, w, h, P, de, ate) => {
      cheio(x, w, h, desce(x, h, P.fundo)); const r = sorte(7), tx = claraP(P) ? P.detalhe : P.tinta;
      for (let i = 0; i < 110; i++){ const a = r() * w, b = r() * h * .78, t = .8 + r() * 2.6, f = .25 + r() * .6; if (a > w - 260 && b < 250) continue; if (Math.abs(a - w / 2) > 445 || b < de - 20 || b > ate + 20){ x.globalAlpha = f; bola(x, a, b, t, tx); x.globalAlpha = 1; } }
      if (de < 250) lua(x, w - 58, 58, 34, 14, 8, 29, P.vivas[0]); else lua(x, w - 150, 150, 74, 30, 18, 64, P.vivas[0]);
      onda(x, w, h, h - 150, 70, 900, 120, segura(P.tons[1], P)); onda(x, w, h, h - 82, 46, 620, -80, segura(P.tons[2], P));
    })],
    mar: [diz`Ondas`, 'mar', central((x, w, h, P, de) => {
      cheio(x, w, h, desce(x, h, P.fundo)); if (de < 230) bola(x, 58, 58, 32, P.vivas[0]); else bola(x, 160, 140, 62, P.vivas[0]);
      [270, 210, 150, 92, 40].forEach((y, i) => onda(x, w, h, h - y, 30, 300 + i * 30, i * 74, segura(i < 2 ? mist(P.tons[0], P.tons[1], i / 2) : mist(P.tons[1], P.tons[2], (i - 2) / 2), P)));
    })],
    jardim: [diz`Folhas`, 'jardim', central((x, w, h, P, de, ate) => {
      const k = h > 1500 ? 1 : de < 230 ? .4 : .66, q = h > 1500 ? 1 : ate > h - 330 ? .45 : .66, v = mist(P.fundo[2], P.escuro, .5), A = [P.vivas[1], mist(P.vivas[1], P.fundo[1], .45), mist(P.vivas[1], P.fundo[1], .25)], B = [P.vivas[0], mist(P.vivas[0], P.fundo[1], .4), mist(P.vivas[0], P.papel, .25)]; cheio(x, w, h, desce(x, h, P.fundo));
      ramo(x, -20, -30, 2.4, 4, 150 * k, A, v); ramo(x, w + 20, -30, -2.35, 4, 140 * k, B, v); ramo(x, -14, h + 14, .78, 4, 150 * q, B, v); ramo(x, w + 14, h + 14, -.78, 4, 158 * q, A, v);
    })],
    sol: [diz`Pôr do sol`, 'sol', central((x, w, h, P, de) => {
      cheio(x, w, h, desce(x, h, P.fundo)); [430, 340, 250, 160].forEach((r, i) => bola(x, w / 2, h + 30, r, segura(claraP(P) ? [P.tons[0], mist(P.tons[0], P.vivas[0], .35), P.tons[1], P.tons[2]][i] : mist(P.fundo[2], P.vivas[0], .16 + i * .16), P)));
      if (de < 230) return; x.globalAlpha = .4; x.strokeStyle = P.detalhe; x.lineWidth = 6; x.lineCap = 'round'; for (const [a, b, t] of [[150, 130, 30], [225, 95, 22], [w - 190, 150, 28]]){ x.beginPath(); x.moveTo(a - t, b - t * .45); x.quadraticCurveTo(a - t * .4, b - t * .6, a, b); x.quadraticCurveTo(a + t * .4, b - t * .6, a + t, b - t * .45); x.stroke(); }
    })],
    azulejo: [diz`Azulejo`, 'porcelana', central((x, w, h, P) => {
      cheio(x, w, h, P.fundo[0]); const t = w / 8, s = h > 1500, A = P.vivas[0], C = mist(P.papel, P.vivas[1], .08);
      const pedra = (a, b, i) => { x.save(); x.translate(a, b); x.beginPath(); x.rect(0, 0, t + .5, t + .5); x.clip(); cheio(x, t + 1, t + 1, i % 2 ? A : C); for (const [p, q] of [[0, 0], [t, 0], [0, t], [t, t]]) bola(x, p, q, t * .42, i % 2 ? C : A); x.save(); x.translate(t / 2, t / 2); x.rotate(Math.PI / 4); x.fillStyle = P.vivas[1]; x.fillRect(-t * .15, -t * .15, t * .3, t * .3); x.restore(); bola(x, t / 2, t / 2, t * .07, P.vivas[2]); x.restore(); };
      for (let i = 0; i < 8; i++){ pedra(i * t, s ? 0 : -t * .5, i); pedra(i * t, h - (s ? t : t * .5), i + 1); if (s){ pedra(i * t, t, i + 1); pedra(i * t, h - 2 * t, i); } }
    }, {sobe:s => s ? 44 : 40, desce:s => s ? 50 : 34})],
    festa: [diz`Festa`, 'magenta', central((x, w, h, P) => {
      const borda = h > 1500 ? 200 : 74, beira = 62; cheio(x, w, h, desce(x, h, P.fundo)); const r = sorte(23), c = [...P.vivas, P.papel];
      for (let i = 0; i < 74; i++){ const lado = i % 4, f = r() ** 1.7, a = lado < 2 ? r() * w : lado === 2 ? f * beira : w - f * beira, b = lado === 0 ? f * borda : lado === 1 ? h - f * borda : r() * h, t = 11 + r() * 16; if (Math.abs(a - w / 2) < 170 && b > h - (h > 1500 ? 330 : 190)) continue; x.save(); x.translate(a, b); x.rotate(r() * tau); x.fillStyle = x.strokeStyle = c[i % 5]; x.lineWidth = 7; x.lineCap = 'round';
        if (i % 3 === 0) x.fillRect(-t, -t * .4, t * 2, t * .8); else if (i % 3 === 1) bola(x, 0, 0, t * .7, c[i % 5]); else { x.beginPath(); x.moveTo(-t * 1.3, 0); x.quadraticCurveTo(-t * .6, -t, 0, 0); x.quadraticCurveTo(t * .6, t, t * 1.3, 0); x.stroke(); } x.restore(); }
    }, {sobe:s => s ? 0 : 22})],
  };

  /* ---------- modelos do troféu ---------- */
  // A medalha é a da pessoa, com a sombra e um brilho atrás para aparecer em qualquer cor. "alt" é a altura dela; a largura vem do desenho (200 × 240).
  let premio = null;
  const brilho = (x, a, b, r, c) => { const g = x.createRadialGradient(a, b, r * .2, a, b, r); g.addColorStop(0, c + '66'); g.addColorStop(1, c + '00'); bola(x, a, b, r, g); };
  function poeMedalha(x, a, y, alt, lugar = 1){
    const l = alt * 200 / 240; if (premio) return sombra(x, () => x.drawImage(premio, a - l / 2, y, l, alt));
    sombra(x, () => bola(x, a, y + alt * .63, alt * .33, '#e0a526')); bola(x, a, y + alt * .63, alt * .28, '#f6cf5e'); x.fillStyle = '#6d4508'; x.font = GRO(alt * .3); x.textAlign = 'center'; x.fillText(Idioma.ordinal(lugar), a, y + alt * .74); // navegador que não abriu o desenho
  }
  // "lugar" é 1, 2 ou 3. Chamada, frase do troféu, desafio, grupo e pontos, um embaixo do outro.
  function conquista(x, d, q, {alt, chamada = diz`${Idioma.ordinal(d.lugar || 1)} lugar`, fonte = MAR, max = 118, frase = 58, traco = true}){
    const cr = creditos(x, {titulo:d.desafio, autor:d.grupo, extra:d.extra}, {...q, traco}), a = q.meio ? q.x0 + q.larg / 2 : q.x0;
    let t = max; x.font = fonte(t); while (x.measureText(chamada).width > q.larg) x.font = fonte(t -= 4);
    const topo = t * 1.12, c = d.frase ? cabe(x, `“${d.frase}”`, ITA, q.larg, Math.max(90, alt - topo - cr.alto - 14), frase, 30, 1.32, q.meio) : null, meio = c ? c.linhas.length * c.t * 1.32 + 14 : 0;
    return {alto:topo + meio + cr.alto, pinta(y){
      x.textAlign = q.meio ? 'center' : 'left'; x.font = fonte(t); x.fillStyle = q.detalhe; x.fillText(chamada, a, y + t * .84);
      if (c){ x.font = ITA(c.t); x.fillStyle = q.tinta; c.linhas.forEach((l, i) => x.fillText(l, a, y + topo + i * c.t * 1.32 + c.t)); }
      cr.pinta(y + topo + meio);
    }};
  }
  // Medalha em cima e texto embaixo, no meio. O desenho recebe o centro e o raio da medalha.
  const centralT = (desenho, op = {}) => (x, w, h, P, d, cima, baixo) => {
    const s = h > 1500, m = op.margem || 110, base = h - baixo - (op.sobe?.(s) || 0), topo = cima + (op.desce?.(s) || 0), sobra = base - 88 - topo, K = op.papel ? {tinta:P.escuro, detalhe:P.forte} : {tinta:P.tinta, detalhe:P.detalhe};
    const c = conquista(x, d, {x0:m, larg:w - 2 * m, meio:true, ...K}, {alt:sobra * (s ? .5 : .56), max:s ? 118 : 92, frase:s ? 58 : 46, ...op.texto}), ar = s ? 34 : 14, med = Math.min(op.medalha || 760, sobra - c.alto - ar), y = topo + (sobra - med - ar - c.alto) / 2;
    x.save(); desenho(x, w, h, P, w / 2, y + med * .63, med * .333, base); x.restore(); poeMedalha(x, w / 2, y, med, d.lugar); c.pinta(y + med + ar); marca(x, w / 2, base, op.papel ? P.escuro : P.tinta);
  };
  const confete = (x, w, h, P, livre) => { const r = sorte(31), c = [...P.vivas, P.papel]; for (let i = 0; i < 190; i++){ const a = r() * w, b = r() * h, t = 9 + r() * 15, g = r() * tau; if (!livre(a, b)) continue; x.save(); x.translate(a, b); x.rotate(g); x.fillStyle = x.strokeStyle = c[i % 5]; x.lineWidth = 7; x.lineCap = 'round'; if (i % 3 === 0) x.fillRect(-t, -t * .4, t * 2, t * .8); else if (i % 3 === 1) bola(x, 0, 0, t * .7, c[i % 5]); else { x.beginPath(); x.moveTo(-t * 1.3, 0); x.quadraticCurveTo(-t * .6, -t, 0, 0); x.quadraticCurveTo(t * .6, t, t * 1.3, 0); x.stroke(); } x.restore(); } };

  const TROFEUS = {
    raios: [diz`Raios`, 'magenta', centralT((x, w, h, P, a, b, r) => {
      cheio(x, w, h, desce(x, h, P.fundo)); const g = x.createRadialGradient(a, b, r, a, b, h * .62), c = segura(P.tons[0], P, 6); g.addColorStop(0, claraP(P) ? P.tons[0] : mist(P.fundo[0], P.vivas[0], .3)); g.addColorStop(.42, c); g.addColorStop(1, P.fundo[2]);
      x.fillStyle = g; for (let i = 0; i < 18; i++){ const t = i * tau / 18; x.beginPath(); x.moveTo(a, b); x.arc(a, b, h, t, t + tau / 36); x.fill(); } brilho(x, a, b, r * 1.75, P.vivas[1]);
    })],
    podio: [diz`Pódio`, 'purpura', (x, w, h, P, d, cima, baixo) => {
      const s = h > 1500, n1 = d.lugar || 1, base = h - baixo, m = 110, chao = base - (s ? 210 : 168), q = {x0:m, larg:w - 2 * m, meio:true, tinta:P.tinta, detalhe:P.detalhe}; cheio(x, w, h, desce(x, h, P.fundo));
      const c = conquista(x, d, q, {alt:(chao - cima) * .52, chamada:[diz`Venci o desafio`, diz`Prata no desafio`, diz`Bronze no desafio`][n1 - 1], max:s ? 104 : 80, frase:s ? 56 : 42}), livre = chao - cima - c.alto, med = Math.min(s ? 700 : 460, livre - 26), y = cima + (livre - med) * (s ? .35 : .2), cor = segura(P.tons[0], P, 5.4), lado = segura(P.tons[1], P, 5.4), l = 330;
      brilho(x, w / 2, chao - med * .37, med * .62, P.vivas[1]);
      for (const [a, dy, n] of n1 === 1 ? [[w / 2 - l, 78, '2'], [w / 2 + l, 112, '3']] : []){ forma(x, lado, () => caixa(x, a - l / 2 - 1, chao + dy, l + 2, h, [18, 18, 0, 0])); x.fillStyle = mist(lado, P.tinta, .55); x.font = GRO(76); x.textAlign = 'center'; if (s) x.fillText(n, a, chao + dy + 96); }
      forma(x, cor, () => caixa(x, w / 2 - l / 2, chao, l, h, [18, 18, 0, 0])); x.fillStyle = P.detalhe; x.fillRect(w / 2 - l / 2 + 18, chao + 14, l - 36, 6);
      x.fillStyle = P.tinta; x.font = GRO(s ? 104 : 84); x.textAlign = 'center'; x.fillText(n1, w / 2, chao + (s ? 124 : 102));
      c.pinta(y); poeMedalha(x, w / 2, chao - med * .965, med, n1); marca(x, w / 2, base, P.tinta);
    }],
    confete: [diz`Confete`, 'noite', centralT((x, w, h, P, a, b, r, base) => {
      cheio(x, w, h, desce(x, h, P.fundo)); brilho(x, a, b, r * 1.9, P.vivas[0]); const y1 = b + r + 6; confete(x, w, h, P, (p, q) => q < y1 ? Math.hypot(p - a, q - b) > r * 1.12 && !(Math.abs(p - a) < r * .8 && q < b) : (p < 76 || p > w - 76) || q > base + 44);
    })],
    diploma: [diz`Diploma`, 'porcelana', (x, w, h, P, d, cima, baixo) => {
      const s = h > 1500, base = h - baixo, a = s ? 84 : 72, y0 = cima - (s ? 40 : 34), y1 = base - 84, l = w - 2 * a, cc = P.forte; cheio(x, w, h, desce(x, h, P.fundo)); x.strokeStyle = mist(P.fundo[1], P.tinta, .1); x.lineWidth = 3; x.beginPath(); for (let i = -h; i < w; i += 54) x.moveTo(i, 0), x.lineTo(i + h, h); x.stroke();
      sombra(x, () => forma(x, P.papel, () => caixa(x, a, y0, l, y1 - y0, 14))); x.strokeStyle = cc; x.lineWidth = 6; x.strokeRect(a + 26, y0 + 26, l - 52, y1 - y0 - 52); x.lineWidth = 2; x.strokeRect(a + 40, y0 + 40, l - 80, y1 - y0 - 80);
      for (const p of [a + 33, a + l - 33]) for (const q of [y0 + 33, y1 - 33]){ bola(x, p, q, 24, P.papel); forma(x, cc, () => { x.moveTo(p, q - 17); x.lineTo(p + 17, q); x.lineTo(p, q + 17); x.lineTo(p - 17, q); }); }
      const topo = y0 + (s ? 96 : 66), sobra = y1 - (s ? 90 : 64) - topo, c = conquista(x, d, {x0:a + 86, larg:l - 172, meio:true, tinta:P.escuro, detalhe:cc}, {alt:sobra * .56, max:s ? 110 : 80, frase:s ? 54 : 40}), ar = s ? 40 : 14, med = Math.min(640, sobra - c.alto - ar), y = topo + (sobra - med - ar - c.alto) / 2;
      c.pinta(y); poeMedalha(x, w / 2, y + c.alto + ar, med, d.lugar); marca(x, w / 2, base, P.tinta);
    }],
    manchete: [diz`Manchete`, 'sol', (x, w, h, P, d, cima, baixo) => {
      const s = h > 1500, base = h - baixo, m = 88, fim = base - 84, q = {x0:m, larg:w - 2 * m, tinta:P.tinta, detalhe:P.detalhe}; cheio(x, w, h, P.fundo[0]);
      const c = conquista(x, d, q, {alt:(fim - cima) * (s ? .56 : .6), chamada:[diz`Venci!`, diz`Prata!`, diz`Bronze!`][(d.lugar || 1) - 1], fonte:GRO, max:s ? 300 : 210, frase:s ? 62 : 46, traco:false}), med = Math.min(s ? 700 : 560, fim - cima - c.alto - (s ? 40 : 4)), y = fim - c.alto, a = w - m - med * .42;
      const cy = y - (s ? 40 : 4) - med + med * .63; bola(x, a, cy, med * .47, segura(P.vivas[0], P, 3.2)); x.fillStyle = P.detalhe; for (let i = 0; i < 5; i++) x.fillRect(0, cy - med * .1 + i * med * .055, a - med * .55, med * .02);
      poeMedalha(x, a, cy - med * .63, med, d.lugar); c.pinta(y); marca(x, m, base, P.tinta, -1);
    }],
    louros: [diz`Folhas`, 'jardim', centralT((x, w, h, P, a, b, r) => {
      cheio(x, w, h, desce(x, h, P.fundo)); brilho(x, a, b, r * 1.8, P.vivas[2]); const v = mist(P.fundo[2], P.escuro, .5), A = [P.vivas[1], mist(P.vivas[1], P.fundo[1], .45), mist(P.vivas[1], P.fundo[1], .25)], k = r * 1.38;
      for (const l of [-1, 1]) for (let i = 0; i < 8; i++){ const t = (42 + i * 16) * Math.PI / 180, p = a + l * k * Math.sin(t), q = b + k * Math.cos(t), g = l > 0 ? -t + Math.PI / 2 : t - Math.PI / 2; for (const e of [-.55, .55]) folha(x, p, q, r * (.62 - i * .022), g + e, A[(i + (e > 0)) % 3], v); }
    }, {medalha:640})],
  };

  /* ---------- montagem ---------- */
  let bicho = {cor:'#ffd93b', letra:'L', img:null};
  // d: {frase, titulo, autor, extra, data, modelo, cor, tamanho}; sem cor, vale a do modelo. Com "desafio", é o post do troféu: {frase, desafio, grupo, extra, …}
  function desenha(tela, d, escala = 1){
    const [, , w, h, cima, baixo] = TAMANHOS[d.tamanho], M = (d.desafio ? TROFEUS : MODELOS)[d.modelo], P = CORES[d.cor] || CORES[M[1]]; tela.width = w * escala; tela.height = h * escala;
    const x = tela.getContext('2d'); if (!x) return false;
    esc = escala; x.scale(escala, escala); x.textBaseline = 'alphabetic'; M[2](x, w, h, P, {...d, frase:corta(limpa(d.frase))}, cima, baixo); return true;
  }
  const minis = {};
  // Amostra pequena do modelo já na cor escolhida, para a fila de escolha.
  const chaveMini = (modelo, c, t) => [modelo, c || (t ? TROFEUS : MODELOS)[modelo][1], t?.id || (modelo === 'avatar' ? bicho.id : '')].join(), miniPronta = (modelo, c, t) => minis[chaveMini(modelo, c, t)] || '';
  function miniatura(modelo, c, t0){ const k = chaveMini(modelo, c, t0); if (minis[k]) return minis[k]; const t = document.createElement('canvas'); return desenha(t, {...(t0 ? {frase:'', desafio:' ', lugar:t0.lugar} : {frase:diz`Uma frase do livro`}), titulo:'', autor:'', tamanho:'quadrado', modelo, cor:c}, 144 / 1080) ? minis[k] = t.toDataURL('image/png') : ''; }
  const fontes = () => Promise.all([LIT(40), ITA(40), FIG(500, 32), FIG(600, 32), FIG(700, 36), GRO(60), MAR(46)].map(f => document.fonts?.load(f, 'Aã“”'))).catch(() => {});
  // Letras e avatar carregados antes de desenhar. "svg" é o bicho da pessoa; sem ele, vai a inicial dela.
  const imagem = (svg, medida) => new Promise(ok => { const i = new Image(), f = () => ok(null); i.onload = () => ok(i); i.onerror = f; setTimeout(f, 2000); i.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" ${medida} `)); });
  async function prepara({svg, cor, letra, id, medalha}){
    if (medalha) premio = await imagem(medalha.replace(/ width="\d+"/, ''), 'width="1000" height="1200"');
    else { bicho = {cor, letra, id:id || letra + cor, img:null}; const b = bicho; if (svg) b.img = await imagem(svg, 'width="540" height="540"'); }
    await Promise.race([fontes(), new Promise(ok => setTimeout(ok, 2500))]);
  }
  return {TAMANHOS, MODELOS, TROFEUS, CORES, LIMITE, desenha, miniatura, miniPronta, semBicho(){ bicho.img = null; premio = null; }, fontes, prepara, limpa, corta, contraste, usaBicho: b => bicho = b, usaPremio: p => premio = p};
})();
