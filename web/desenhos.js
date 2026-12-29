// Capas, medalhas e ícones, todos desenhados aqui.
const NOME = window.LECTIO.nome; // o nome do app, que mora em config.js
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const limpa = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const hash = s => [...String(s)].reduce((h,c) => (h*31 + c.charCodeAt(0)) >>> 0, 7);

const PANO = [ // fundo, forma, detalhe, texto
  ['#12545a','#f0b7a4','#f7e9d2','#fff'], ['#e2603f','#5b1030','#ffd9a8','#fff'],
  ['#f1d9c4','#a3264f','#2b5d73','#3a0f22'], ['#26406e','#f2c14e','#9cc7d8','#fff'],
  ['#f4b9cb','#7a1540','#fff3e6','#4a0c27'], ['#3b1d4f','#e88fa8','#f6d8b8','#fff'],
  ['#a9d3cf','#0f4a55','#f6f0e2','#0b3038'], ['#8c1f3f','#f3a38c','#ffe6c9','#fff'],
];
const MOTIVO = [
  (a,b) => `<circle cx="50" cy="98" r="30" fill="${a}"/><path d="M0 112h100v38H0z" fill="${b}"/><path d="M20 120h60M30 128h40M40 136h20" stroke="${a}" stroke-width="3"/>`,
  (a,b) => `<path d="M0 92q12-14 25 0t25 0 25 0 25 0v58H0z" fill="${a}"/><path d="M0 114q12-14 25 0t25 0 25 0 25 0v36H0z" fill="${b}"/>`,
  (a,b) => `<path d="M14 150v-38a16 16 0 0 1 32 0v38zM54 150v-38a16 16 0 0 1 32 0v38z" fill="${a}"/><path d="M22 150v-36a8 8 0 0 1 16 0v36zM62 150v-36a8 8 0 0 1 16 0v36z" fill="${b}"/>`,
  (a,b) => `<circle cx="70" cy="86" r="14" fill="${b}"/><path d="M0 128q26-34 56-6t44-10v38H0z" fill="${a}"/>`,
  (a,b) => `<path d="M50 150V78" stroke="${b}" stroke-width="3"/>${[88,104,120].map(y=>`<path d="M50 ${y+12}q-26 0-30-20 26-2 30 20zM50 ${y+12}q26 0 30-20-26-2-30 20z" fill="${a}"/>`).join('')}`,
  (a,b) => [44,34,24,14].map((r,i)=>`<circle cx="50" cy="150" r="${r+18}" fill="${i%2?b:a}"/>`).join(''),
  (a,b) => `<path d="M0 150v-20h25v-18h25V94h25V76h25v74z" fill="${a}"/><circle cx="26" cy="92" r="9" fill="${b}"/>`,
  (a,b) => `<path d="M50 72 84 150H16z" fill="${a}"/><path d="M50 72 62 150H16z" fill="${b}"/>`,
];
const chaveLivro = b => limpa(b.titulo + '|' + (b.autor || '')); // o mesmo livro ganha a mesma capa em todos os aparelhos
function capa(b, larg){
  const h = hash(chaveLivro(b)), p = PANO[h % PANO.length], m = MOTIVO[(h*3 + (h >>> 3)) % MOTIVO.length], mini = larg < 60;
  // A capa desenhada fica por baixo: se a do catálogo não abrir (sem internet, por exemplo), é ela que aparece.
  return `<span class="capa" style="width:${larg}px;background:${p[0]};color:${p[3]}" aria-hidden="true"><svg viewBox="0 0 100 150">${m(p[1],p[2])}<path d="M0 0h5v150H0z" fill="#0002"/><path d="M5 0h1.5v150H5z" fill="#fff3"/></svg>${mini?'':`<b>${esc(b.titulo)}</b><i>${esc(b.autor)}</i>`}${b.capa ? `<img src="${esc(b.capa)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`;
}

const METAIS = {ouro:[diz`Ouro`,'#fff0a8','#eab52c','#8f5c08','#5c3700'], prata:[diz`Prata`,'#ffffff','#b9c3cd','#66717d','#333c46'],
  bronze:[diz`Bronze`,'#ffd2ab','#c37740','#73380f','#42200a'], purpura:[diz`Púrpura`,'#f0a3c3','#8f1d52','#430722','#2a0415']};
const FITAS = {purpura:[diz`Púrpura`,'#c23a7a','#9a2560'], azul:[diz`Azul`,'#2f6d9e','#1f4f78'], verde:[diz`Verde-água`,'#2b8f8a','#1b6965'], coral:[diz`Coral`,'#ee7352','#c4512f'], creme:[diz`Creme`,'#f7ead2','#dcc9a4']};
const EMBLEMAS = {
  coruja:[diz`Coruja`, (d,l)=>`<path d="M-26-32-13-23Q0-28 13-23L26-32Q31-8 26 10 21 33 0 37-21 33-26 10-31-8-26-32z" fill="${d}"/><circle cx="-11" cy="-8" r="9.5" fill="${l}"/><circle cx="11" cy="-8" r="9.5" fill="${l}"/><circle cx="-10" cy="-8" r="4" fill="${d}"/><circle cx="10" cy="-8" r="4" fill="${d}"/><path d="M-4 0h8L0 8z" fill="${l}"/><path d="M-12 14l4 5 4-5m4 0 4 5 4-5M-4 23l4 5 4-5" fill="none" stroke="${l}" stroke-width="2.4"/>`],
  livro:[diz`Livro`, (d,l)=>`<path d="M0-16C-10-26-28-26-37-20V21C-28 15-10 15 0 26 10 15 28 15 37 21V-20C28-26 10-26 0-16z" fill="${d}"/><path d="M0-14V23M-29-10q12-3 21 3M-29 0q12-3 21 3M29-10Q17-13 8-7M29 0Q17-3 8 3" fill="none" stroke="${l}" stroke-width="2.4"/>`],
  pena:[diz`Pena`, (d,l)=>`<path d="M29-38C-6-32-27-8-21 18L-32 37h7l9-16C10 22 32-4 29-38z" fill="${d}"/><path d="M-18 20Q-2-10 21-29M-10 6l-2-13M0-9l1-13M-6 2l15-1" fill="none" stroke="${l}" stroke-width="2.4"/>`],
  lamparina:[diz`Lamparina`, (d,l)=>`<circle cx="-31" cy="0" r="8" fill="none" stroke="${d}" stroke-width="5"/><path d="M-30 2C-26-9-8-11 5-8L27-13C35-14 38-7 31-2 25 13 12 18-3 18-20 18-30 13-30 2zM-13 20H9l5 9h-32z" fill="${d}"/><path d="M31-15C22-23 31-29 30-39 41-31 41-21 31-15z" fill="${d}"/><path d="M-19 4Q-2 9 17 2" fill="none" stroke="${l}" stroke-width="2.4"/>`],
  coluna:[diz`Coluna`, (d,l)=>`<path d="M-30-36h60v8h-60zM-19-16h38v40h-38zM-25 25h50v6h-50zM-31 32h62v6h-62z" fill="${d}"/><circle cx="-20" cy="-20" r="8" fill="${d}"/><circle cx="20" cy="-20" r="8" fill="${d}"/><circle cx="-20" cy="-20" r="3" fill="${l}"/><circle cx="20" cy="-20" r="3" fill="${l}"/><path d="M-10-14v36M0-14v36M10-14v36" stroke="${l}" stroke-width="2.4"/>`],
  estrela:[diz`Estrela`, (d,l)=>`<path d="M0-38 9-12 36-12 15 5 23 32 0 16-23 32-15 5-36-12-9-12z" fill="${d}"/><path d="M0-22 0 6M0 6 15 18M0 6-15 18M0 6 20-5M0 6-20-5" stroke="${l}" stroke-width="2"/>`],
};
let nMed = 0;
// O metal mostra o lugar no desafio. Púrpura só em troféu de antes do pódio.
function medalha(t, larg){
  const [,c1,c2,c3,c4] = METAIS[t.metal], [,f1,f2] = FITAS[t.fita], id = 'm'+(++nMed);
  let folhas = '';
  for (const lado of [-1,1]) for (let i=0;i<9;i++){
    const a = (14 + i*15) * Math.PI/180, r = i%2 ? 61 : 54; // sobe da base pelos dois lados
    const x = (100 + lado*r*Math.sin(a)).toFixed(1), y = (152 + r*Math.cos(a)).toFixed(1);
    const g = (Math.atan2(-Math.sin(a), lado*Math.cos(a))*180/Math.PI + (i%2 ? 1 : -1)*lado*22).toFixed(0);
    folhas += `<ellipse cx="${x}" cy="${y}" rx="9" ry="3.8" transform="rotate(${g} ${x} ${y})" fill="${c4}"/>`;
  }
  return `<svg class="medalha" width="${larg}" viewBox="0 0 200 240" role="img" aria-label="${diz`Medalha ${METAIS[t.metal][0].toLowerCase()}, ${EMBLEMAS[t.medalha][0].toLowerCase()}`}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient><linearGradient id="${id}b" x1="1" y1="1" x2="0" y2="0"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<path d="M46 0h40l34 78H84z" fill="${f2}"/><path d="M154 0h-40L80 78h36z" fill="${f1}"/><path d="M144 0h-8L102 78h8z" fill="#fff5"/>
<ellipse cx="103" cy="158" rx="80" ry="80" fill="#0003"/><circle cx="100" cy="152" r="80" fill="url(#${id})"/><circle cx="100" cy="152" r="74" fill="none" stroke="${c4}" stroke-opacity=".5" stroke-width="3" stroke-dasharray="1 5.4" stroke-linecap="round"/><circle cx="100" cy="152" r="69" fill="url(#${id}b)"/>
<g opacity=".72">${folhas}</g>
<g transform="translate(101.5 153.5) scale(.95)" opacity=".75">${EMBLEMAS[t.medalha][1](c1,c1)}</g><g transform="translate(100 151) scale(.95)">${EMBLEMAS[t.medalha][1](c4,c1)}</g></svg>`;
}

const ICONES = {
  caneta: '<path d="M4.5 19.5l.9-4L16 4.9a1.8 1.8 0 0 1 2.6 0l.5.5a1.8 1.8 0 0 1 0 2.6L8.5 18.6z"/><path d="M14 7l3 3"/>',
  hoje:'<path d="M4 20h16M6 20V7h4v13M10 20V4h4v16M14 20l0-12 4-1 2.5 12.5"/>',
  grupo:'<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v3M8 20h8M10 17h4v3h-4z"/>',
  mural:'<path d="M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5"/>',
  estante:'<path d="M4 4h16v16H4zM4 12h16M8 5v6M11 5v6M15 13v6M12 13v6"/>',
  mais:'<path d="M12 5v14M5 12h14"/>', celular:'<path d="M7 3h10v18H7zM10.5 18h3"/>', fogo:'<path d="M12 3c1 4 5.5 5.5 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.3 2 2.500C10.5 8.5 10.5 6 12 3z"/>', menos:'<path d="M5 12h14"/>',
  sol:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  lua:'<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  busca:'<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>', fechar:'<path d="m6 6 12 12M18 6 6 18"/>',
  desfaz:'<path d="M5 12a7 7 0 1 1 2.2 5.1M5 6.5V12h5.5"/>',
  pontos:'<path d="M12 5.5v.01M12 12v.01M12 18.5v.01" stroke-width="3"/>', bandeira:'<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>', proibido:'<circle cx="12" cy="12" r="8"/><path d="m6.5 6.5 11 11"/>',
  volta:'<path d="m14 6-6 6 6 6"/>', vai:'<path d="m10 6 6 6-6 6"/>', cima:'<path d="m6 14 6-6 6 6"/>', baixo:'<path d="m6 10 6 6 6-6"/>',
  foto:'<path d="M4 8h4l1.5-2.5h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
  envia:'<circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="5.5" r="2.6"/><circle cx="17.5" cy="18.5" r="2.6"/><path d="m8.3 10.7 6.9-3.9M8.3 13.3l6.9 3.9"/>',
  cadeado:'<path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  certo:'<path d="m5 12.5 4.5 4.5L19 7.5"/>', marca:'<path d="M7 4h10v16l-5-4-5 4z"/>', coracao:'<path d="M12 20S4 15.2 4 9.4A4.4 4.4 0 0 1 12 6.9a4.4 4.4 0 0 1 8 2.5C20 15.2 12 20 12 20z"/>',
  convite:'<path d="M12 15V4M8 7.5 12 3.5l4 4M6 11H5v9h14v-9h-1"/>',
  engrenagem:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const ic = (n,c='') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`;
