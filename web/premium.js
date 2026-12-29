// O que é grátis e o que é Premium. O Premium é de cada pessoa; grupos são grátis, de qualquer tamanho. Ainda não há cobrança nem limite de verdade:
// é uma prévia. Só quem cuida do app (protecao.cuido, que vem do servidor) pode escolher "Grátis" no perfil e ver os cadeados; para os demais, tudo aberto.
// As exceções são as estatísticas e a cor de fundo do avatar: são novas, então por ora só essa conta as vê, para ninguém se acostumar e perder depois.
const Premium = (() => {
  const GRATIS = {
    cor: ['vinho'],
    avatar: ['anao', 'elfo', 'fada', 'mago', 'bruxa', 'vampiro', 'lobisomem', 'fantasma', 'coruja', 'raposa', 'gato', 'cachorro', 'coelho', 'urso', 'capivara', 'sapo'],
    modelo: ['estante', 'grifo', 'pagina', 'cartaz'],
    fundo: [], // a cor sorteada é a que a pessoa já usa, e essa nunca se fecha
    corPost: [''], // a cor do próprio modelo
  };
  // Uma frase por cadeado, sem preço e sem botão de compra.
  const FRASES = {
    avatar: diz`Com o Premium, você escolhe entre os 32 avatares.`,
    fundo: diz`Com o Premium, você escolhe a cor de fundo do seu avatar.`,
    cor: diz`Com o Premium, você escolhe entre as 8 cores do app.`,
    modelo: diz`Com o Premium, você cria posts com os 14 modelos e as 10 cores.`,
    numeros: diz`Com o Premium, você vê seu ritmo de leitura e quando deve terminar o livro.`,
  };
  FRASES.corPost = FRASES.modelo;
  return {GRATIS, FRASES, livre: (tipo, v) => !GRATIS[tipo] || GRATIS[tipo].includes(v ?? '')};
})();
