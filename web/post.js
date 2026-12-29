// O post da leitura: uma frase do livro numa imagem do tamanho das redes, montada no próprio aparelho. Nada daqui vai para o servidor.
const Post = (() => {
  // nome, medida mostrada, largura, altura, faixa livre em cima e embaixo (no Story, os aplicativos cobrem uns 250 px de cada lado)
  const TAMANHOS = {story:['Story','1080 × 1920',1080,1920,260,270], vertical:['Vertical','1080 × 1350',1080,1350,100,90], quadrado:['Quadrado','1080 × 1080',1080,1080,84,74]};
  const LIMITE = 320, tau = Math.PI * 2;

  /* ---------- fundos ---------- */
  const sorte = n => () => (n = (n * 16807) % 2147483647) / 2147483647; // sempre o mesmo desenho
  const desce = (x, h, ...cores) => { const g = x.createLinearGradient(0, 0, 0, h); cores.forEach((c, i) => g.addColorStop(i / (cores.length - 1), c)); return g; };
  const cheio = (x, w, h, c) => { x.fillStyle = c; x.fillRect(0, 0, w, h); };
  const bola = (x, a, b, r, c) => { x.fillStyle = c; x.beginPath(); x.arc(a, b, r, 0, tau); x.fill(); };
  const lua = (x, a, b, r, da, db, r2, c) => { x.save(); x.beginPath(); x.rect(a - 2 * r, b - 2 * r, 4 * r, 4 * r); x.moveTo(a - da + r2, b - db); x.arc(a - da, b - db, r2, 0, tau); x.clip('evenodd'); bola(x, a, b, r, c); x.restore(); };
  const caixa = (x, a, b, l, h, r) => x.roundRect ? x.roundRect(a, b, l, h, r) : x.rect(a, b, l, h); // navegadores antigos ficam com cantos retos
  const onda = (x, w, h, y, alt, larg, desvio, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(-larg + desvio, h); x.lineTo(-larg + desvio, y); for (let a = -larg + desvio; a < w + larg; a += larg) x.quadraticCurveTo(a + larg / 4, y - alt, a + larg / 2, y), x.quadraticCurveTo(a + larg * .75, y + alt, a + larg, y); x.lineTo(w + larg, h); x.fill(); };
  const folha = (x, a, b, t, giro, c, veio) => { x.save(); x.translate(a, b); x.rotate(giro); x.fillStyle = c; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(t * .42, -t * .25, t * .36, -t * .8, 0, -t); x.bezierCurveTo(-t * .36, -t * .8, -t * .42, -t * .25, 0, 0); x.fill(); x.strokeStyle = veio; x.lineWidth = t * .022; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -t * .86); for (const k of [.28, .46, .64]) for (const l of [-1, 1]) x.moveTo(0, -t * k), x.lineTo(l * t * .19 * (1.3 - k * .8), -t * (k + .13)); x.stroke(); x.restore(); };
  const ramo = (x, a, b, giro, n, t, cores, veio) => { x.save(); x.translate(a, b); x.rotate(giro); x.strokeStyle = veio; x.lineWidth = 6; x.beginPath(); x.moveTo(0, 40); x.lineTo(0, -n * t * .46); x.stroke(); for (let i = 0; i < n; i++) for (const l of [-1, 1]) folha(x, 0, -i * t * .46, t * (1 - i * .07), l * (.95 - i * .05), cores[(i + (l > 0)) % cores.length], veio); folha(x, 0, -n * t * .44, t * .8, 0, cores[0], veio); x.restore(); };

  // nome, cor do texto, cor do detalhe, desenho, grifo atrás das linhas. O desenho recebe onde está o texto (de, ate) e sai da frente dele.
  const FUNDOS = {
    purpura: ['Púrpura', '#fff6fa', '#f4b9cb', (x, w, h) => { const k = h > 1500 ? 1 : .42;
      cheio(x, w, h, desce(x, h, '#7d1845', '#5c0f31', '#3b0920')); const r = sorte(41); let a = -20;
      for (let i = 0; a < w; i++){ const l = 58 + r() * 62, t = (120 + r() * 150) * k; x.fillStyle = ['#8f2354', '#6d1440', '#a3325f', '#4e0c2a'][Math.floor(r() * 4)]; x.beginPath(); caixa(x, a, h - t, l - 5, t + 20, [12, 12, 0, 0]); x.fill(); x.fillStyle = '#f4b9cb40'; x.fillRect(a + 10, h - t + 34 * k, l - 25, 5); x.fillRect(a + 10, h - t + 34 * k + 13, l - 25, 5); a += l; }
    }],
    grifo: ['Marca-texto', '#2a0716', '#8a1a4b', (x, w, h) => {
      cheio(x, w, h, '#fffaf1'); x.strokeStyle = '#ecdcd2'; x.lineWidth = 2; x.beginPath(); for (let y = 64; y < h; y += 64) x.moveTo(0, y), x.lineTo(w, y); x.stroke();
      x.strokeStyle = '#f0a7b5'; x.lineWidth = 3; x.beginPath(); x.moveTo(66, 0); x.lineTo(66, h); x.stroke();
    }, '#ffe04d'],
    noite: ['Noite', '#fff8e8', '#ffd93b', (x, w, h, de, ate) => { const alto = de < 250;
      cheio(x, w, h, desce(x, h, '#101a3d', '#2a1f55', '#5b2a63')); const r = sorte(7);
      for (let i = 0; i < 110; i++){ const a = r() * w, b = r() * h * .78, t = .8 + r() * 2.6, f = .25 + r() * .6; if (a > w - 260 && b < 250) continue; if (Math.abs(a - w / 2) > 445 || b < de - 20 || b > ate + 20) bola(x, a, b, t, `rgba(255,244,214,${f.toFixed(2)})`); }
      if (alto) lua(x, w - 58, 58, 34, 14, 8, 29, '#ffe9a8'); else lua(x, w - 150, 150, 74, 30, 18, 64, '#ffe9a8');
      onda(x, w, h, h - 150, 70, 900, 120, '#23133f'); onda(x, w, h, h - 82, 46, 620, -80, '#170b2c');
    }],
    mar: ['Mar', '#f7fffd', '#ffd9a8', (x, w, h, de) => {
      cheio(x, w, h, desce(x, h, '#0b3a44', '#0f5560', '#146a70')); if (de < 230) bola(x, 58, 58, 32, '#f0b7a4'); else bola(x, 160, 140, 62, '#f0b7a4');
      [['#1b7a7c', 270], ['#16686d', 210], ['#11555d', 150], ['#0c424c', 92], ['#08313b', 40]].forEach(([c, y], i) => onda(x, w, h, h - y, 30, 300 + i * 30, i * 74, c));
    }],
    jardim: ['Jardim', '#fffaf0', '#f4b9cb', (x, w, h, de, ate) => { const k = h > 1500 ? 1 : de < 230 ? .4 : .66, q = h > 1500 ? 1 : ate > h - 330 ? .45 : .66;
      cheio(x, w, h, desce(x, h, '#143f35', '#0f3029')); const c = ['#2b7a5c', '#5f9e6e', '#1f6350'], v = '#0c2a23';
      const f = ['#c65b74', '#e88fa8', '#a84560'];
      ramo(x, -20, -30, 2.4, 4, 150 * k, c, v); ramo(x, w + 20, -30, -2.35, 4, 140 * k, f, v); ramo(x, -14, h + 14, .78, 4, 150 * q, f, v); ramo(x, w + 14, h + 14, -.78, 4, 158 * q, c, v);
    }],
    sol: ['Pôr do sol', '#2a0716', '#7a1540', (x, w, h, de) => {
      cheio(x, w, h, desce(x, h, '#ffd95a', '#ffb866', '#f7937a')); [430, 340, 250, 160].forEach((r, i) => bola(x, w / 2, h + 30, r, ['#f7a06a', '#f58a5e', '#f4b55c', '#ffd95a'][i]));
      if (de < 230) return; x.strokeStyle = '#7a154055'; x.lineWidth = 6; x.lineCap = 'round'; for (const [a, b, t] of [[150, 130, 30], [225, 95, 22], [w - 190, 150, 28]]){ x.beginPath(); x.moveTo(a - t, b - t * .45); x.quadraticCurveTo(a - t * .4, b - t * .6, a, b); x.quadraticCurveTo(a + t * .4, b - t * .6, a + t, b - t * .45); x.stroke(); }
    }],
    azulejo: ['Azulejo', '#16325f', '#a3264f', (x, w, h) => {
      cheio(x, w, h, '#fdf7ea'); const t = w / 8;
      const pedra = (a, b, i) => { x.save(); x.translate(a, b); x.fillStyle = i % 2 ? '#26508f' : '#f7ecd6'; x.fillRect(0, 0, t, t); x.fillStyle = i % 2 ? '#f7ecd6' : '#26508f'; for (const [p, q] of [[0, 0], [t, 0], [0, t], [t, t]]){ x.beginPath(); x.moveTo(p, q); x.arc(p, q, t * .42, 0, tau); } x.save(); x.beginPath(); x.rect(0, 0, t, t); x.clip(); for (const [p, q] of [[0, 0], [t, 0], [0, t], [t, t]]) bola(x, p, q, t * .42, x.fillStyle); x.restore();
        x.save(); x.translate(t / 2, t / 2); x.rotate(Math.PI / 4); x.fillStyle = '#f2b441'; x.fillRect(-t * .15, -t * .15, t * .3, t * .3); x.restore(); bola(x, t / 2, t / 2, t * .07, i % 2 ? '#26508f' : '#a3264f'); x.restore(); };
      for (let i = 0; i < 8; i++){ pedra(i * t, h > 1500 ? 0 : -t * .5, i); pedra(i * t, h - (h > 1500 ? t : t * .5), i + 1); if (h > 1500){ pedra(i * t, t, i + 1); pedra(i * t, h - 2 * t, i); } }
    }],
    festa: ['Festa', '#fff9f2', '#ffd93b', (x, w, h) => { const borda = h > 1500 ? 200 : 74, beira = 62;
      cheio(x, w, h, desce(x, h, '#b32a5b', '#8c1f5e')); const r = sorte(23), c = ['#ffd93b', '#8fd0d2', '#f3a38c', '#f4b9cb', '#ffffff'];
      for (let i = 0; i < 74; i++){ const lado = i % 4, f = r() ** 1.7, a = lado < 2 ? r() * w : lado === 2 ? f * beira : w - f * beira, b = lado === 0 ? f * borda : lado === 1 ? h - f * borda : r() * h, t = 11 + r() * 16; if (Math.abs(a - w / 2) < 170 && b > h - (h > 1500 ? 330 : 190)) continue; x.save(); x.translate(a, b); x.rotate(r() * tau); x.fillStyle = x.strokeStyle = c[i % 5]; x.lineWidth = 7; x.lineCap = 'round';
        if (i % 3 === 0) x.fillRect(-t, -t * .4, t * 2, t * .8); else if (i % 3 === 1) bola(x, 0, 0, t * .7, x.fillStyle); else { x.beginPath(); x.moveTo(-t * 1.3, 0); x.quadraticCurveTo(-t * .6, -t, 0, 0); x.quadraticCurveTo(t * .6, t, t * 1.3, 0); x.stroke(); } x.restore(); }
    }],
  };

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
  function cabe(x, texto, fonte, larg, alt, max, min, entre){
    for (let t = max; ; t -= 2){ x.font = fonte(t); const l = quebra(x, texto, larg); if (l.length * t * entre <= alt || t <= min) return {t, linhas:equilibra(x, texto, larg)}; }
  }
  const umaLinha = (x, s, larg) => { if (x.measureText(s).width <= larg) return s; const c = letras(s); while (c.length > 1 && x.measureText(c.join('') + '…').width > larg) c.pop(); return c.join('').trimEnd() + '…'; };

  const LIT = t => `500 ${t}px Literata, Georgia, serif`, FIG = (p, t) => `${p} ${t}px Figtree, system-ui, sans-serif`, MAR = t => `400 ${t}px Marcellus, Georgia, serif`;

  // A marca d'água: as três lombadas do ícone e o nome.
  function marca(x, cx, base, cor){
    x.font = MAR(46); x.textAlign = 'left'; x.fillStyle = cor; const n = x.measureText('Lectio').width, a = cx - (n + 60) / 2;
    [[0, 27], [16, 39], [32, 22]].forEach(([d, t]) => { x.beginPath(); caixa(x, a + d, base - 3 - t, 12, t, [4, 4, 0, 0]); x.fill(); }); x.fillRect(a - 4, base - 1, 52, 4); x.fillText('Lectio', a + 62, base);
  }

  // d: {frase, titulo, autor, extra, fundo, tamanho}
  function desenha(tela, d){
    const [, , w, h, cima, baixo] = TAMANHOS[d.tamanho], [, tinta, detalhe, fundo, grifo] = FUNDOS[d.fundo]; tela.width = w; tela.height = h;
    const x = tela.getContext('2d'); if (!x) return false;
    x.textBaseline = 'alphabetic';
    const cx = w / 2, larg = 850, story = h > 1500, base = h - baixo - ({azulejo:story ? 44 : 40, purpura:story ? 0 : 62, festa:story ? 0 : 22}[d.fundo] || 0), topo = cima + (d.fundo === 'azulejo' ? (story ? 50 : 34) : 0), frase = corta(limpa(d.frase));
    // embaixo: marca d'água; acima dela, o bloco inteiro no meio do espaço que sobra
    x.font = FIG(700, 36); const tit = d.titulo ? equilibra(x, d.titulo, larg) : []; if (tit.length > 2){ const resto = tit.slice(1).join(' '); tit.length = 2; tit[1] = umaLinha(x, resto, larg); }
    const soTitulo = !frase, extraA = d.extra ? 70 : 0, pe = soTitulo ? (d.autor ? 60 : 0) + extraA : 58 + tit.length * 46 + (d.autor ? 44 : 0) + extraA, sobra = base - 46 - 56 - topo;
    const c = cabe(x, soTitulo ? d.titulo || 'Lectio' : `“${frase}”`, soTitulo ? MAR : LIT, larg, sobra - pe - (soTitulo ? 60 : 0), soTitulo ? 112 : 88, 30, soTitulo ? 1.12 : 1.36), entre = c.t * (soTitulo ? 1.12 : 1.36), alto = c.linhas.length * entre;
    let y = topo + (sobra - (alto + pe + (soTitulo ? 60 : 0))) / 2;
    x.save(); fundo(x, w, h, y, y + alto + pe); x.restore(); x.textBaseline = 'alphabetic';
    x.textAlign = 'center';
    if (soTitulo){ x.font = FIG(600, 34); x.fillStyle = detalhe; x.fillText('Estou lendo', cx, y + 30); y += 60; }
    x.font = soTitulo ? MAR(c.t) : LIT(c.t);
    if (grifo && !soTitulo) c.linhas.forEach((l, i) => { if (!l) return; const n = x.measureText(l).width, a = cx - n / 2 - 14, b = y + i * entre + entre * .16; x.fillStyle = grifo; x.beginPath(); x.moveTo(a, b + 5); x.lineTo(a + n + 26, b - 2); x.lineTo(a + n + 30, b + entre * .8); x.lineTo(a - 3, b + entre * .8 + 4); x.fill(); });
    x.fillStyle = tinta; c.linhas.forEach((l, i) => x.fillText(l, cx, y + i * entre + entre * .74)); y += alto;
    if (!soTitulo){ x.fillStyle = detalhe; x.fillRect(cx - 34, y + 22, 68, 5); y += 58; x.font = FIG(700, 36); x.fillStyle = tinta; tit.forEach((l, i) => x.fillText(l, cx, y + 38 + i * 46)); y += tit.length * 46; }
    if (d.autor){ x.font = FIG(500, 32); x.fillStyle = tinta; x.fillText(umaLinha(x, d.autor, larg), cx, y + (soTitulo ? 46 : 38)); y += soTitulo ? 60 : 44; }
    if (d.extra){ x.font = FIG(600, 30); const n = x.measureText(d.extra).width + 48; x.strokeStyle = detalhe; x.lineWidth = 3; x.beginPath(); caixa(x, cx - n / 2, y + 20, n, 52, 26); x.stroke(); x.fillStyle = tinta; x.fillText(d.extra, cx, y + 56); }
    marca(x, cx, base, tinta);
    return true;
  }
  function miniatura(id){ // só o fundo, para a fila de escolha
    const t = document.createElement('canvas'); t.width = 132; t.height = 132; const x = t.getContext('2d'); if (!x) return '';
    x.scale(132 / 1080, 132 / 1080); FUNDOS[id][3](x, 1080, 1080, 400, 700); return t.toDataURL('image/png');
  }
  const fontes = () => Promise.all([LIT(40), FIG(500, 32), FIG(600, 32), FIG(700, 36), MAR(46)].map(f => document.fonts?.load(f, 'Aã“”'))).catch(() => {});
  return {TAMANHOS, FUNDOS, LIMITE, desenha, miniatura, fontes, limpa, corta};
})();
