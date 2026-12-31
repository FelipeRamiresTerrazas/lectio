// O idioma do app: o do celular, ou o que a pessoa escolher em Ajustes. Os textos ficam escritos em português no próprio código, marcados com diz`…`,
// e a versão em inglês de cada um está em ingles.js. testes/idioma.test.mjs falha quando falta um texto em inglês ou quando sobra um português sem a marca.
// O service worker também usa este arquivo, para mostrar as notificações no idioma do aparelho: nada aqui pode depender da página.
const Idioma = (() => {
  const naPagina = typeof document !== 'undefined', LOCAL = 'paginatim-idioma'; // onde a página deixa a escolha para o service worker, que não lê o localStorage
  const doAparelho = () => /^pt\b/i.test(navigator.language || 'pt') ? 'pt' : 'en';
  let escolha = null; if (naPagina) try{ escolha = JSON.parse(localStorage.getItem('lectio:idioma')); }catch{}
  const atual = ['pt', 'en'].includes(escolha) ? escolha : doAparelho(), en = atual === 'en';
  const regiao = !en ? 'pt-BR' : /^en\b/i.test(navigator.language || '') ? navigator.language : 'en-US';
  const faltou = new Set(); // textos sem inglês, para os testes
  const monta = (t, v) => t.replace(/\{(\d+)\}/g, (_, i) => v[i]);
  const chave = p => p.reduce((s, x, i) => s + (i ? `{${i - 1}}` : '') + x, '');
  // Os textos que vêm prontos do banco: recusas das regras e notificações. {0} vale por um número ou um nome.
  const DO_BANCO = {
    'A cor de fundo ainda não pode ser escolhida.': 'The background color can’t be chosen yet.',
    'A meta vai de 1 a 500 páginas.': 'The goal goes from 1 to 500 pages.',
    'A página atual passa do fim do livro.': 'The current page is past the end of the book.',
    'Ainda dá tempo de ler hoje': 'There’s still time to read today',
    'Ainda dá tempo de ler hoje.': 'There’s still time to read today.',
    'Aqui não há o que apagar. Mantenha ou remova.': 'There’s nothing to delete here. Keep or remove.',
    'Capa desconhecida.': 'Unknown cover.',
    'Confira as páginas dos livros que você está lendo.': 'Check the pages of the books you’re reading.',
    'Denúncia para ver': 'Report to review',
    'Entre na sua conta.': 'Sign in to your account.',
    'Escolha um motivo.': 'Choose a reason.',
    'Escolha uma decisão.': 'Choose a decision.',
    'Escolha uma segunda-feira das próximas semanas.': 'Choose a Monday in the coming weeks.',
    'Essa cor não existe. Atualize o aplicativo.': 'That color doesn’t exist. Update the app.',
    'Essa denúncia já foi decidida.': 'That report has already been decided.',
    'Essa leitura ficou guardada por mais de dois dias e não pode mais ser enviada.': 'That reading was saved for more than two days and can’t be sent anymore.',
    'Essa pessoa não está em nenhum grupo seu.': 'That person isn’t in any of your groups.',
    'Essa pessoa não está no grupo.': 'That person isn’t in the group.',
    'Esse desafio já tem data.': 'That challenge already has a date.',
    'Esse desafio já terminou.': 'That challenge is already over.',
    'Esse desafio não está valendo.': 'That challenge isn’t running.',
    'Esse livro não está na sua estante.': 'That book isn’t in your books.',
    'Esse livro tem {0} páginas.': 'That book has {0} pages.',
    'Esta semana já foi do desafio anterior.': 'This week already belonged to the previous challenge.',
    'Esse troféu já foi entregue.': 'That trophy has already been awarded.',
    'Este avatar não existe. Atualize o aplicativo.': 'That avatar doesn’t exist. Update the app.',
    'Este convite não vale mais. Peça um novo a quem convidou você.': 'This invite is no longer valid. Ask whoever invited you for a new one.',
    'Este grupo já tem 50 pessoas.': 'This group already has 50 people.',
    'Este navegador usa um serviço de notificações que o Lectio não conhece.': 'This browser uses a notification service we don’t recognize.',
    'Falta o título.': 'The title is missing.',
    'Foto inválida.': 'Invalid photo.',
    'Fuso horário desconhecido.': 'Unknown time zone.',
    'Informe o número de páginas.': 'Enter the number of pages.',
    'Isso não está mais no grupo.': 'That’s no longer in the group.',
    'Isso é seu. Você mesmo pode apagar.': 'That’s yours. You can delete it yourself.',
    'Leia hoje e chegue a {0} dias de Day streak': 'Read today and reach a {0}-day Day streak',
    'Leitura não encontrada.': 'Reading not found.',
    'Leu {0} página de {1}': 'Read {0} page of {1}',
    'Leu {0} páginas de {1}': 'Read {0} pages of {1}',
    'Terminou {0}': 'Finished {0}',
    'Leitura não encontrada neste grupo.': 'Reading not found in this group.',
    'Lista desconhecida.': 'Unknown list.',
    'Livro não encontrado.': 'Book not found.',
    'Mande de 1 a 500 livros por vez.': 'Send 1 to 500 books at a time.',
    'No grupo {0}. Toque para decidir.': 'In the group {0}. Tap to decide.',
    'O arquivo tem um livro que não consegui entender.': 'The file has a book I couldn’t make sense of.',
    'O comentário precisa ter de 1 a 300 letras.': 'Comments need 1 to 300 letters.',
    'O desafio atual ainda não terminou.': 'The current challenge isn’t over yet.',
    'O desafio já começou: agora só a meta por dia pode mudar.': 'The challenge has started: now only the daily goal can change.',
    'O desafio termina hoje. A meta nova fica para o próximo.': 'The challenge ends today. The new goal will have to wait for the next one.',
    'O nome do grupo precisa ter de 1 a 40 letras.': 'The group name needs 1 to 40 letters.',
    'O nome precisa ter de 1 a 40 letras.': 'The name needs 1 to 40 letters.',
    'O tema pode ter até 30 letras.': 'The theme can have up to 30 letters.',
    'O trecho precisa ter de 1 a 600 letras.': 'Quotes need 1 to 600 letters.',
    'Para sair do grupo, use Sair do grupo.': 'To leave the group, use Leave group.',
    'Que tal começar {0}? Uma página já conta.': 'How about starting {0}? One page already counts.',
    'Quem criou o grupo não pode ser removido dele. Apague o conteúdo ou decida sobre o grupo.': 'The group’s creator can’t be removed from it. Delete the content or decide about the group.',
    'Quem criou o grupo não pode ser removido.': 'The group’s creator can’t be removed.',
    'Quem criou o grupo é sempre admin.': 'The group’s creator is always an admin.',
    'Sua estante chegou ao limite de livros.': 'You’ve reached the limit of books.',
    'Só quem criou o grupo escolhe os admins.': 'Only the group’s creator chooses the admins.',
    'Só um admin cancela o desafio.': 'Only an admin can cancel the challenge.',
    'Só um admin começa o desafio.': 'Only an admin can start the challenge.',
    'Só um admin monta o troféu.': 'Only an admin can design the trophy.',
    'Só um admin muda a meta.': 'Only an admin can change the goal.',
    'Só um admin muda o começo.': 'Only an admin can change the start.',
    'Só um admin pode anular leituras.': 'Only an admin can void readings.',
    'Só um admin pode mudar o nome.': 'Only an admin can change the name.',
    'Só um admin pode mudar o tema.': 'Only an admin can change the theme.',
    'Só um admin pode remover pessoas.': 'Only an admin can remove people.',
    'Só um admin pode restaurar leituras.': 'Only an admin can restore readings.',
    'Só um admin pode trocar o convite.': 'Only an admin can replace the invite.',
    'Só um admin prepara o desafio.': 'Only an admin can set up the challenge.',
    'Trecho não encontrado.': 'Quote not found.',
    'Uma leitura anulada fica como estava para o grupo.': 'A voided reading stays as it was for the group.',
    'Uma leitura anulada fica visível para o grupo e não pode ser apagada.': 'A voided reading stays visible to the group and can’t be deleted.',
    'Uma página já conta.': 'One page already counts.',
    'Você já fez muitas denúncias hoje. Tente de novo amanhã.': 'You’ve sent many reports today. Try again tomorrow.',
    'Você já criou 20 grupos.': 'You’ve already created 20 groups.',
    'Você já estava na página {0}. Informe uma página depois dela.': 'You were already on page {0}. Enter a page after it.',
    'Você não está neste grupo.': 'You’re not in this group.',
    'Você não pode apagar este comentário.': 'You can’t delete this comment.',
    'Você não pode apagar este trecho.': 'You can’t delete this quote.',
    'Você não pode bloquear a si mesmo.': 'You can’t block yourself.',
    'Você não pode decidir esta denúncia.': 'You can’t decide this report.',
    'Você parou na página {0} de {1}.': 'You stopped on page {0} of {1}.',
  };
  const moldes = Object.entries(DO_BANCO).filter(([p]) => p.includes('{0}')).map(([p, e]) => [new RegExp('^' + p.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+?)') + '$', 's'), e]);
  // Uma regra nova no banco, ainda sem inglês, aparece em português: melhor do que esconder o motivo.
  function doBanco(m, idioma = atual){
    if (idioma !== 'en' || typeof m !== 'string') return m; if (Object.hasOwn(DO_BANCO, m)) return DO_BANCO[m];
    for (const [re, e] of moldes){ const x = re.exec(m); if (x) return monta(e, x.slice(1)); }
    faltou.add(m); return m;
  }
  if (naPagina) document.documentElement.lang = en ? 'en' : 'pt-BR';
  return {
    atual, en, regiao, faltou, DO_BANCO, doBanco, ingles: {},
    get escolha(){ return ['pt', 'en'].includes(escolha) ? escolha : 'auto'; },
    ordinal: n => !en ? n + 'º' : n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'),
    diz(partes, ...v){
      const k = chave(partes); if (!en) return monta(k, v);
      const e = Object.hasOwn(this.ingles, k) ? this.ingles[k] : null; if (e === null) faltou.add(k); return monta(e ?? k, v);
    },
    // Trocar recarrega a página: assim nada fica meio num idioma, meio no outro.
    async muda(v){ escolha = v === 'auto' ? null : v; if (escolha) localStorage.setItem('lectio:idioma', JSON.stringify(escolha)); else localStorage.removeItem('lectio:idioma'); await this.guarda(); location.reload(); },
    async guarda(){ try{ await (await caches.open(LOCAL)).put('./idioma', new Response(escolha || 'auto')); }catch{} },
    async noServiceWorker(){ try{ const r = await (await caches.open(LOCAL)).match('./idioma'), v = r && await r.text(); if (['pt', 'en'].includes(v)) return v; }catch{} return doAparelho(); },
  };
})();
const diz = (partes, ...v) => Idioma.diz(partes, ...v);
