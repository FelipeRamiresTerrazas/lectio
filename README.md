# Lectio

App web de desafio de leitura entre amigos, instalável no iPhone e no Android.

- `web/`: o que vai para a hospedagem. HTML, CSS e JavaScript sem etapa de compilação. `config.js` tem o endereço e a chave pública do Supabase.
- `supabase/migrations/`: tabelas, regras de acesso e cálculo dos pontos. Leitura por RLS; gravação só por função, que confere quem pede.
- `supabase/functions/buscar-livros/`: busca no Google Books quando há a chave (segredo `GOOGLE_BOOKS_KEY`) e, sem ela ou se o Google falhar, no Open Library, que é aberto e pede uso leve: só buscas feitas por pessoas.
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
Meta do dia cumprida = 1 ponto, no máximo N por semana (de segunda a domingo). Páginas a mais não pontuam; sessões do dia somam; foto é opcional. Empate em primeiro: todos ganham o troféu. A sequência conta por semana completa. O dia vira à meia-noite do grupo. Uma leitura feita sem internet vale no dia em que foi feita, se chegar em até 48 horas e antes do fim do desafio.

## Entrada
Conta com e-mail e senha, ou Google. O nome digitado no cadastro vira o nome no grupo. O mesmo e-mail nas duas entradas cai na mesma conta.
O app pergunta ao Supabase se o Google está ligado e avisa quando não está. Funciona com "Confirm email" ligado ou desligado, mas:
- sem remetente próprio (Authentication > Emails > SMTP), o Supabase só manda e-mail para a equipe do projeto. Com a confirmação ligada, ninguém mais consegue criar conta por e-mail; com ela desligada, qualquer pessoa cria conta com um e-mail que não é dela.
- com o remetente configurado, passe `enviaEmail` para `true` em `web/config.js` para liberar o "Esqueci minha senha".
- os links dos e-mails usam o fluxo implícito, para abrir em qualquer navegador: no iPhone eles abrem no Safari, não no app instalado.

## Falta ligar
1. Google: cliente OAuth com retorno em `https://nmbzotxeqwalkykrbtwl.supabase.co/auth/v1/callback`, colado em Authentication > Providers > Google.
2. Endereço do app em Authentication > URL Configuration: `https://feliperamiresterrazas.github.io/lectio/` em Site URL e também em Redirect URLs.
3. `GOOGLE_BOOKS_KEY` nos segredos das Edge Functions.
