// As contas de "Suas estatísticas", só com as leituras já registradas. Sem tela e sem rede: entram leituras {livro, paginas, dia}, sai o que mostrar.
// Um número que ainda não dá para dizer com honestidade vem com "falta": o que precisa acontecer para ele aparecer.
const Estatisticas = (() => {
  const MIN_DIAS = 14, MIN_LIDOS = 5, JANELA = 30, RITMO = 14;
  const soma = l => l.reduce((n, x) => n + x.paginas, 0);
  // Quando o livro acaba no ritmo dele nas últimas duas semanas (ou desde que começou, se faz menos).
  function previsao(leituras, hoje, livro){
    if (!livro) return {falta: 'livro'};
    const dele = leituras.filter(x => x.livro === livro.id), resta = livro.total - livro.pag;
    if (resta <= 0) return {falta: 'livro'};
    if (!dele.length) return {falta: 'leitura'};
    const inicio = dele.reduce((a, x) => x.dia < a ? x.dia : a, hoje), dias = Math.min(RITMO, entre(inicio, hoje) + 1), lidas = soma(dele.filter(x => entre(x.dia, hoje) < RITMO));
    if (!lidas) return {falta: 'parado'};
    const faltam = Math.ceil(resta * dias / lidas);
    return {dias, resta, longe: faltam > 730, dia: somaDias(hoje, faltam)};
  }
  // Todos os que estão sendo lidos: a data mais próxima primeiro; os que ainda não têm data ficam no fim.
  function previsoes(leituras, hoje, livros){
    const v = livros.map(l => ({id: l.id, ...previsao(leituras, hoje, l)})).filter(x => x.falta !== 'livro'), peso = x => x.falta === 'parado' ? 2 : x.falta ? 1 : 0;
    return v.length ? v.sort((a, b) => peso(a) - peso(b) || (a.dia || '').localeCompare(b.dia || '')) : [{falta: 'livro'}];
  }
  function conta(leituras, {hoje, livros, terminados}){
    leituras = leituras.filter(x => x.dia <= hoje);
    const porDia = {}; for (const x of leituras) porDia[x.dia] = (porDia[x.dia] || 0) + x.paginas;
    const dias = Object.keys(porDia).sort(), inicio = dias[0], idade = inicio ? entre(inicio, hoje) + 1 : 0, faltamDias = Math.max(0, MIN_DIAS - idade), faltamLidos = Math.max(0, MIN_LIDOS - dias.length);
    const j = Math.min(JANELA, idade), media = faltamDias ? {falta: faltamDias} : {n: soma(leituras.filter(x => entre(x.dia, hoje) < JANELA)) / j, janela: j};
    // Média de cada dia da semana, com os dias em branco. Empate no topo é dito como empate.
    let melhor = faltamDias ? {falta: faltamDias, de: 'dias'} : faltamLidos ? {falta: faltamLidos, de: 'lidos'} : null;
    if (!melhor){
      const s = Array.from({length: 7}, () => ({p: 0, n: 0})); for (let d = inicio; d <= hoje; d = somaDias(d, 1)){ const x = s[(data(d).getDay() + 6) % 7]; x.n++; x.p += porDia[d] || 0; }
      const m = s.map(x => x.p / x.n), topo = Math.max(...m); melhor = {quais: m.flatMap((x, i) => Math.abs(x - topo) < 1e-9 ? [i] : []), n: topo};
    }
    // Os meses, do primeiro com leitura até este, no máximo seis. Um mês vazio no meio aparece vazio.
    const meses = []; if (inicio) for (let [a, m] = hoje.split('-').map(Number), i = 0; i < 6; i++){ const k = `${a}-${String(m).padStart(2, '0')}`; if (k < inicio.slice(0, 7)) break; meses.unshift({mes: k, n: soma(leituras.filter(x => x.dia.startsWith(k)))}); if (--m < 1){ m = 12; a--; } }
    return {paginas: soma(leituras), dias: dias.length, terminados, inicio, media, melhor, meses, previsoes: previsoes(leituras, hoje, livros)};
  }
  return {conta, MIN_DIAS, MIN_LIDOS};
})();
