# Paginatim

Latim para “página por página”. O nome que as pessoas leem mora em `nome`, em `web/config.js`; `npm run preparar` o leva para o manifesto, o `index.html` e o `sw.js`. Endereço, repositório, projeto do Supabase, chaves guardadas no aparelho e cache continuam `lectio`: trocar esses nomes desligaria quem já instalou.

App web de desafio de leitura entre amigos, instalável no iPhone e no Android.

- `web/`: o que vai para a hospedagem. HTML, CSS e JavaScript sem etapa de compilação. `config.js` tem o endereço e a chave pública do Supabase.
- `web/avatares.js`: os 32 avatares (16 criaturas de fantasia e 16 bichos). Avatar novo entra também na lista aceita pelo banco (`perfis_avatar_conhecido`).
- `web/aparencia.js`: a cor do app (8 opções) e o modo claro ou escuro, guardados só no aparelho. Os tons de cada cor ficam no começo de `web/estilo.css`; `testes/cores.test.mjs` confere a leitura de todas.
- `web/post.js`: a imagem com uma frase do livro para as redes, feita no aparelho (canvas), em 1080 × 1920, 1080 × 1350 e 1080 × 1080. O modelo (14) e a cor (10) são escolhas separadas; modelo novo só usa as cores da paleta. Nada dela vai para o servidor nem para o mural. O post do troféu usa os mesmos tamanhos e cores, com 6 modelos próprios e a medalha do desafio; só entram os pontos da própria pessoa, nunca o nome ou a foto de outra.
- `web/idioma.js` e `web/ingles.js`: português e inglês. O app segue o idioma do celular (português para aparelho em português, inglês para os demais), e a pessoa pode fixar um em Ajustes. No código, todo texto fica em português com a marca diz`…`; o inglês dele fica em `ingles.js`. As recusas e as notificações saem do banco em português, e o aparelho mostra a versão em inglês (`DO_BANCO`, em `idioma.js`). `testes/idioma.test.mjs` falha quando falta ou sobra um texto, no código ou no banco: mudou um, muda o outro. O que as pessoas escrevem não se traduz. Quem usa o app em inglês leva `ingles: true` na conta (`user_metadata`), e os modelos de e-mail do Supabase escolhem o texto por essa marca.
- `supabase/migrations/`: tabelas, regras de acesso e cálculo dos pontos. Leitura por RLS; gravação só por função, que confere quem pede.
- `supabase/functions/buscar-livros/`: busca no Google Books quando há a chave (segredo `GOOGLE_BOOKS_KEY`) e, sem ela ou se o Google falhar, no Open Library, que é aberto e pede uso leve: só buscas feitas por pessoas.
- `supabase/functions/lembrar/`: o lembrete das 20h. De hora em hora o banco (pg_cron) vê quem está às 20h no fuso do grupo, ainda não leu e abriu o app nos últimos 7 dias; se há alguém, chama a função (pg_net) com uma ficha de uso único, e só com ela a função recebe o que enviar. Vale por 3 horas. O texto fala só do livro, da página e do Day streak da própria pessoa. Publicar com `verify_jwt = false`: quem chama é o banco.
- `supabase/functions/avisar/`: dá a chave pública que o navegador pede para ligar as notificações avisa quem pode decidir uma denúncia e avisa os outros do grupo quando alguém lê. O app a chama depois de cada leitura salva; ela espera 30 segundos, que é o tempo de tocar em “Corrigir”, e o banco (`privado.preparar_aviso`) decide quem recebe: no máximo um aviso por hora de cada pessoa, nunca entre bloqueados, nem de leitura de outro dia, anulada ou fora do tema. O par de chaves nasce na função e fica no cofre do Supabase (Vault), nunca no código.
- `supabase/functions/excluir-conta/`: apaga a conta de quem pede, com as fotos. Antes, o banco passa adiante os grupos que a pessoa criou, para os pontos dos outros ficarem. Não apague contas pelo painel do Supabase: ali o grupo de quem criou iria junto.
- `testes/`: regras, acesso, catálogo e telas (jsdom + Postgres). `ferramentas/servidor-local.mjs` imita o Supabase só para teste.

```
npm ci --ignore-scripts
npm run preparar   # refaz ícones, fontes e sw.js; rodar sempre que mexer em web/
npm run teste      # precisa de um Postgres (PGHOST, PGPORT, PGUSER)
npm run local      # app em http://localhost:5173/lectio/ com pessoas de exemplo
```

## No ar
`.github/workflows/publicar.yml` publica só a pasta `web/` no GitHub Pages a cada mudança nela na `main`. Em Settings > Pages, a origem precisa ser "GitHub Actions". O app usa caminhos relativos e funciona em qualquer pasta ou domínio. Outros sites da mesma conta em `github.io` dividem o mesmo domínio com ele, então tudo o que ele guarda no aparelho começa com `lectio`.

## Regras do desafio
Três telas: Hoje (o registro já aberto na página que cumpre a meta e quem do grupo já leu), Grupo (os cinco primeiros e a própria pessoa, com a lista inteira num toque, e o mural) e Livros. O perfil abre pelo avatar do topo; cor, notificações, grupos e conta ficam em Ajustes, dentro dele. Foto, frase e “Compartilhar”, que abre a imagem pronta para as redes, vêm depois do registro; modelo, cor e tamanho da imagem ficam em “Mudar visual”. Ao cumprir a meta caem confetes (`web/confetes.js`), uma vez por dia e nunca para quem pediu menos movimento no aparelho. “Corrigir” desfaz a leitura inteira. Num livro ainda na primeira página, um número grande (mais de 50 páginas e de 3 metas) abre a pergunta “Você leu N páginas hoje?”: quem já estava lendo diz onde começou hoje, e só isso conta. Quem abre um convite vê nome do grupo, criador, número de leitores e meta antes de ter conta (`espiar_convite`, a única função aberta a quem não entrou). `google: true` em `web/config.js` põe o botão do Google em primeiro lugar. Livro na página 0 pergunta uma vez se a pessoa já o estava lendo e, se sim, em que página estava; a resposta fica no aparelho (`lectio:partida`), e a página vai para o livro sem virar leitura.

Meta do dia cumprida = 1 ponto, no máximo N por semana (de segunda a domingo). Páginas a mais não pontuam; sessões do dia somam; foto é opcional. No fim do desafio, ouro para o 1º lugar, prata para o 2º (grupo com 3 leitores ou mais) e bronze para o 3º (4 ou mais); empate divide o lugar e pula o seguinte, e quem não pontuou fica sem. Troféu de antes do pódio tem `lugar` vazio e guarda o metal escolhido. A sequência de semanas conta por semana completa. O Day streak conta dias seguidos com qualquer leitura não anulada, mesmo abaixo da meta; hoje sem ler ainda não quebra. O dia vira à meia-noite do grupo. Uma leitura feita sem internet vale no dia em que foi feita, se chegar em até 48 horas e antes do fim do desafio.

## Denunciar e bloquear
Bloquear esconde frases, comentários e fotos nos dois sentidos; nome, pontos e livro continuam na colocação. Denúncia vai para os admins do grupo; contra um admin ou contra o grupo, só para quem cuida do app. Essa pessoa precisa estar em `privado.operadores` (id da conta, à mão, no painel do Supabase). Os endereços `#excluir` e `#denuncias` abrem direto essas telas.

## Entrada
Conta com e-mail e senha, ou Google (o botão só aparece com `google: true` em `web/config.js`). O código do convite vai junto da conta nova (`user_metadata.convite`), porque o link do e-mail pode abrir em outro navegador; vale uma vez, só para quem está sem grupo, e quem decide se o convite serve continua sendo o banco. O nome digitado no cadastro vira o nome no grupo. O mesmo e-mail nas duas entradas cai na mesma conta.
O app pergunta ao Supabase se o Google está ligado e avisa quando não está. Funciona com "Confirm email" ligado ou desligado, mas:
- sem remetente próprio (Authentication > Emails > SMTP), o Supabase só manda e-mail para a equipe do projeto. Com a confirmação ligada, ninguém mais consegue criar conta por e-mail; com ela desligada, qualquer pessoa cria conta com um e-mail que não é dela.
- com o remetente configurado, `enviaEmail: true` em `web/config.js` libera o "Esqueci minha senha". Se o envio for desligado, volte para `false`.
- os links dos e-mails usam o fluxo implícito, para abrir em qualquer navegador: no iPhone eles abrem no Safari, não no app instalado.

## Trazer do Goodreads
`web/goodreads.js` lê no aparelho o CSV que o site do Goodreads exporta, e só título, autor, páginas, lista, data e o número do livro vão para o servidor. `importar_livros` grava em partes de até 500, sem criar leitura: não há ponto, Day streak nem notificação.
- Trazer o mesmo arquivo de novo não repete livros, e o que já está na estante não muda.
- Sem o número de páginas, o livro entra assim mesmo; só "Lendo" exige páginas.
- Listas criadas pela pessoa lá: o que foi lido vai para "Terminei", o resto para "Quero ler".

## Premium (prévia)
O Premium é de cada pessoa; grupos são grátis e sem limite. Nada é cobrado ainda, e o servidor não limita nada.
- O que é grátis e as frases dos cadeados estão em `web/premium.js`. Só quem está em `privado.operadores` vê, no Perfil, a chave Grátis/Premium; para os demais, tudo fica aberto, e as estatísticas e a cor de fundo do avatar, que são novas, nem aparecem.
- O que a pessoa já usa (cor, avatar) nunca se fecha.
- A cor de fundo do avatar (`salvar_cor`) por enquanto só pode ser trocada por quem está em `privado.operadores`; os outros ficam com a sorteada.
- As estatísticas (`web/estatisticas.js`) usam só as leituras já registradas da própria pessoa. A média e o dia da semana aparecem com 14 dias de uso; os meses, com leituras em dois meses.

## Falta ligar
1. Google: cliente OAuth com retorno em `https://nmbzotxeqwalkykrbtwl.supabase.co/auth/v1/callback`, colado em Authentication > Providers > Google.
2. ~~Endereço do app em Authentication > URL Configuration~~: feito. É `https://feliperamiresterrazas.github.io/lectio/` em Site URL e também em Redirect URLs; se o endereço do app mudar, troque os dois.
3. `GOOGLE_BOOKS_KEY` nos segredos das Edge Functions (reforço; a busca já funciona sem ela).

Notificações: ligadas. Dependem das funções `avisar` e `lembrar` publicadas e das migrações `lectio_lembrete` e `lectio_aviso_de_leitura`; `notificacoes: false` em `web/config.js` esconde tudo. São ligadas por padrão: no primeiro registro de leitura, o celular pergunta uma vez se pode, e quem já deixou é inscrito ao abrir o app. Quem as desliga em Ajustes fica desligado naquele aparelho até religar. No iPhone, só chegam com o app na tela de início (iOS 16.4 ou mais novo).
