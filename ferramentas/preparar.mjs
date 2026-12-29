// Monta o que é gerado em web/: ícones, fontes, biblioteca do Supabase e o service worker com a lista de arquivos.
import {copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
const w = p => new URL('../web/' + p, import.meta.url), m = p => new URL('../node_modules/' + p, import.meta.url);
for (const d of ['icones', 'fontes', 'vendor']) mkdirSync(w(d), {recursive: true});

copyFileSync(m('@supabase/supabase-js/dist/umd/supabase.js'), w('vendor/supabase.js'));
for (const [de, para] of [['@fontsource/marcellus/files/marcellus-latin-400-normal', 'marcellus'], ['@fontsource/google-sans/files/google-sans-latin-500-normal', 'google-sans'], ['@fontsource-variable/figtree/files/figtree-latin-wght-normal', 'figtree'],
  ['@fontsource-variable/literata/files/literata-latin-wght-normal', 'literata'], ['@fontsource-variable/literata/files/literata-latin-wght-italic', 'literata-italico']]) copyFileSync(m(de + '.woff2'), w(`fontes/${para}.woff2`));

// As licenças das fontes (OFL) e da biblioteca (MIT) pedem que o texto vá junto com a cópia.
writeFileSync(w('vendor/LICENCAS.txt'), ['@fontsource/marcellus', '@fontsource/google-sans', '@fontsource-variable/figtree', '@fontsource-variable/literata', '@supabase/supabase-js'].map(p => `==== ${p} ====\n${readFileSync(m(p + '/LICENSE'), 'utf8').trim()}\n`).join('\n'));

// Três lombadas numa prateleira; a do meio passa da linha da meta.
const lombada = (x, y, l, cor) => `<path d="M${x} ${y + 10}q0-10 10-10h${l - 20}q10 0 10 10V372H${x}z" fill="${cor}"/><path d="M${x + l - 16} ${y + 4}q16-2 16 10V372h-16z" fill="#0002"/><path d="M${x} ${y + 48}h${l}v30H${x}z" fill="#ffd93b"/>`;
const arte = `${lombada(126, 190, 78, '#8fd0d2')}${lombada(212, 122, 88, '#f4b9cb')}${lombada(308, 214, 78, '#ee7f5f')}<path d="M96 372h320v26H96z" fill="#480a24"/><path d="M96 372h320v7H96z" fill="#a3365f"/>`;
const svg = (raio, escala = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${raio}" fill="#6b1238"/><g transform="translate(256 260) scale(${escala}) translate(-256 -260)">${arte}</g></svg>`;
writeFileSync(w('icones/lectio.svg'), svg(112, 1.12));
for (const [nome, px, s] of [['192.png', 192, svg(112, 1.12)], ['512.png', 512, svg(112, 1.12)], ['mascara-512.png', 512, svg(0, .94)], ['apple-180.png', 180, svg(0, 1.12)]])
  await sharp(Buffer.from(s), {density: 300}).resize(px, px).png().toFile(w('icones/' + nome).pathname);

// Ícone pequeno da barra do Android: ele usa só o contorno, então é branco no transparente.
const barra = (x, y, l) => `<rect x="${x}" y="${y}" width="${l}" height="${78 - y}" rx="3"/>`;
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><g fill="#fff">${barra(20, 34, 16)}${barra(40, 16, 18)}${barra(62, 40, 16)}<rect x="12" y="80" width="72" height="6" rx="2"/></g></svg>`), {density: 300}).resize(96, 96).png().toFile(w('icones/selo-96.png').pathname);

// O nome do app mora em web/config.js; daqui ele vai para os três lugares que não conseguem lê-lo de lá.
const nome = /nome: '([^']+)'/.exec(readFileSync(w('config.js'), 'utf8'))[1], troca = (f, ...pares) => { let t = readFileSync(w(f), 'utf8'); for (const [re, v] of pares){ if (!re.test(t)) throw new Error(`${f}: não achei ${re}`); t = t.replace(re, v); } writeFileSync(w(f), t); };
troca('manifest.webmanifest', [/"name": "[^"]*"/, `"name": "${nome}"`], [/"short_name": "[^"]*"/, `"short_name": "${nome}"`]);
troca('index.html', [/<title>[^<]*/, `<title>${nome}`], [/(apple-mobile-web-app-title" content=")[^"]*/, `$1${nome}`], [/<h1>[^<]*/, `<h1>${nome}`]);

const lista = d => readdirSync(w(d)).flatMap(f => statSync(w(d + f)).isDirectory() ? lista(d + f + '/') : [d + f]);
const arquivos = lista('').filter(f => f !== 'sw.js' && !f.endsWith('.txt') && !f.startsWith('.') && !f.startsWith('_')).sort(), h = createHash('sha256');
for (const f of arquivos) h.update(f).update(readFileSync(w(f)));
const versao = 'lectio-' + h.digest('hex').slice(0, 12);
writeFileSync(w('sw.js'), readFileSync(new URL('sw-modelo.js', import.meta.url), 'utf8').replace('__VERSAO__', versao).replace('__NOME__', nome).replace('__CASCA__', JSON.stringify(['./', ...arquivos.filter(f => f !== 'index.html')])));
console.log(versao, arquivos.length, 'arquivos');
