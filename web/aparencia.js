// Cor e modo (claro ou escuro) do app neste aparelho. Vem antes de tudo na página, para ela já abrir na cor escolhida.
// Os tons de cada cor estão em estilo.css; aqui ficam só os dois do topo, que também pintam a barra do celular.
const Aparencia = (() => {
  // id, nome, topo no claro, topo no escuro. A primeira é a de fábrica.
  const CORES = [
    ['vinho', diz`Vinho`, '#6b1238', '#410a24'],
    ['marinho', diz`Marinho`, '#13367c', '#09204c'],
    ['petroleo', diz`Petróleo`, '#024653', '#002b34'],
    ['floresta', diz`Floresta`, '#014826', '#012c15'],
    ['oliva', diz`Oliva`, '#3d3f01', '#242501'],
    ['terracota', diz`Terracota`, '#732801', '#4b1701'],
    ['violeta', diz`Violeta`, '#462378', '#2a144a'],
    ['grafite', diz`Grafite`, '#363941', '#1f2126']
  ];
  const le = k => { try{ return JSON.parse(localStorage.getItem('lectio:' + k)); }catch{ return null; } };
  const valida = c => CORES.some(x => x[0] === c) ? c : CORES[0][0];
  function aplica(modo, cor){
    const raiz = document.documentElement, [id,, claro, escuro] = CORES.find(c => c[0] === valida(cor));
    raiz.dataset.cor = id;
    raiz.style.colorScheme = modo === 'escuro' ? 'dark' : modo === 'claro' ? 'light' : '';
    // Com o modo escolhido à mão, a barra segue o app e não o aparelho.
    document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = modo === 'escuro' || (modo !== 'claro' && (m.getAttribute('media') || '').includes('dark')) ? escuro : claro; });
  }
  aplica(le('modo') || 'auto', le('cor'));
  return {CORES, valida, aplica};
})();
