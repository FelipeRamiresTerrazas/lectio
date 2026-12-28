-- Lectio: grupos fechados, estantes, leituras, pontos, troféus e mural.
--
-- Como o acesso funciona:
--   * LER: as tabelas têm RLS. Cada pessoa só enxerga o que é dela ou dos grupos em que está.
--   * GRAVAR: o navegador não grava em tabela nenhuma. Toda gravação passa por uma função do esquema
--     "privado" (que confere quem pede e as regras), chamada por uma função de mesmo nome em "public".
--   * PONTOS: calculados aqui, a partir das leituras. O navegador só informa a página em que a pessoa parou.
--   * DIA: sempre no fuso do grupo.

create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

/* ---------- tabelas ---------- */

create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  cor text not null default '#ffd93b' check (cor ~ '^#[0-9a-f]{6}$'),
  criado_em timestamptz not null default now()
);

create table public.livros (
  id uuid primary key default gen_random_uuid(),
  criado_por uuid not null references public.perfis (id) on delete cascade,
  google_id text check (char_length(google_id) <= 40),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 200),
  autor text not null default '' check (char_length(autor) <= 200),
  capa_url text check (capa_url like 'https://books.google.com/%' and char_length(capa_url) <= 500),
  criado_em timestamptz not null default now(),
  unique (criado_por, google_id)
);

create table public.estante (
  pessoa uuid not null references public.perfis (id) on delete cascade,
  livro uuid not null references public.livros (id) on delete cascade,
  lista text not null check (lista in ('lendo', 'fila', 'quero', 'terminei', 'nao')),
  paginas integer not null check (paginas between 1 and 20000),
  pagina_atual integer not null default 0 check (pagina_atual >= 0),
  ordem integer not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (pessoa, livro),
  check (pagina_atual <= paginas)
);
create index estante_livro on public.estante (livro);

create table public.leituras (
  id uuid primary key,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  livro uuid not null references public.livros (id) on delete cascade,
  de integer not null check (de >= 0),
  ate integer not null,
  paginas integer not null generated always as (ate - de) stored,
  lida_em timestamptz not null,
  registrada_em timestamptz not null,
  foto text,
  check (ate > de)
);
create index leituras_pessoa_quando on public.leituras (pessoa, lida_em);
create index leituras_livro on public.leituras (livro);
create index leituras_foto on public.leituras (foto) where foto is not null;

create table public.grupos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  fuso text not null default 'America/Sao_Paulo',
  criador uuid not null references public.perfis (id) on delete cascade,
  todos_admin boolean not null default false,
  criado_em timestamptz not null default now()
);
create index grupos_criador on public.grupos (criador);

create table public.membros (
  grupo uuid not null references public.grupos (id) on delete cascade,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  admin boolean not null default false,
  entrou_dia date not null,
  saiu_em timestamptz,
  primary key (grupo, pessoa)
);
create index membros_pessoa on public.membros (pessoa);

create table public.convites (
  grupo uuid primary key references public.grupos (id) on delete cascade,
  codigo text not null unique
);

create table public.desafios (
  id uuid primary key default gen_random_uuid(),
  grupo uuid not null references public.grupos (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  meta integer not null check (meta between 1 and 500),
  freq integer not null check (freq between 1 and 7),
  semanas integer not null check (semanas between 1 and 12),
  medalha text not null check (medalha in ('coruja', 'livro', 'pena', 'lamparina', 'coluna', 'estrela')),
  metal text not null check (metal in ('ouro', 'prata', 'bronze', 'purpura')),
  fita text not null check (fita in ('purpura', 'azul', 'verde', 'coral', 'creme')),
  frase text not null default '' check (char_length(frase) <= 90),
  inicio date check (extract(isodow from inicio) = 1), -- sempre uma segunda; vazio enquanto só preparado
  encerrado_em timestamptz,
  cancelado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index desafios_grupo on public.desafios (grupo, inicio);
create unique index desafios_um_preparado on public.desafios (grupo) where inicio is null;
create unique index desafios_um_aberto on public.desafios (grupo)
  where inicio is not null and encerrado_em is null and cancelado_em is null;

-- Placar congelado no encerramento: mexer em leituras antigas não muda um desafio que já acabou.
create table public.resultados (
  desafio uuid not null references public.desafios (id) on delete cascade,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  semana date not null,
  pontos integer not null,
  primary key (desafio, pessoa, semana)
);
create index resultados_pessoa on public.resultados (pessoa);

create table public.trofeus (
  desafio uuid not null references public.desafios (id) on delete cascade,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  pontos integer not null,
  dia date not null,
  primary key (desafio, pessoa)
);
create index trofeus_pessoa on public.trofeus (pessoa);

create table public.anulacoes (
  leitura uuid not null references public.leituras (id) on delete cascade,
  grupo uuid not null references public.grupos (id) on delete cascade,
  por uuid not null references public.perfis (id) on delete cascade,
  motivo text not null default '' check (char_length(motivo) <= 140),
  quando timestamptz not null default now(),
  primary key (leitura, grupo)
);
create index anulacoes_grupo on public.anulacoes (grupo);
create index anulacoes_por on public.anulacoes (por);

create table public.trechos (
  id uuid primary key,
  grupo uuid not null references public.grupos (id) on delete cascade,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  livro uuid not null references public.livros (id) on delete cascade,
  pagina integer check (pagina > 0),
  trecho text not null check (char_length(btrim(trecho)) between 1 and 600),
  texto text not null default '' check (char_length(texto) <= 300),
  quando timestamptz not null default now()
);
create index trechos_grupo on public.trechos (grupo, quando desc);
create index trechos_pessoa on public.trechos (pessoa);
create index trechos_livro on public.trechos (livro);

create table public.comentarios (
  id uuid primary key default gen_random_uuid(),
  trecho uuid not null references public.trechos (id) on delete cascade,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 1 and 300),
  quando timestamptz not null default now()
);
create index comentarios_trecho on public.comentarios (trecho, quando);
create index comentarios_pessoa on public.comentarios (pessoa);

create table public.marcas (
  trecho uuid not null references public.trechos (id) on delete cascade,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  primary key (trecho, pessoa)
);
create index marcas_pessoa on public.marcas (pessoa);

/* ---------- leitura só pelas regras, gravação só por função ---------- */

alter table public.perfis enable row level security;
alter table public.livros enable row level security;
alter table public.estante enable row level security;
alter table public.leituras enable row level security;
alter table public.grupos enable row level security;
alter table public.membros enable row level security;
alter table public.convites enable row level security;
alter table public.desafios enable row level security;
alter table public.resultados enable row level security;
alter table public.trofeus enable row level security;
alter table public.anulacoes enable row level security;
alter table public.trechos enable row level security;
alter table public.comentarios enable row level security;
alter table public.marcas enable row level security;

revoke all on public.perfis, public.livros, public.estante, public.leituras, public.grupos, public.membros, public.convites,
  public.desafios, public.resultados, public.trofeus, public.anulacoes, public.trechos, public.comentarios, public.marcas from public, anon, authenticated;
grant select on public.perfis, public.livros, public.estante, public.leituras, public.grupos, public.membros, public.convites,
  public.desafios, public.resultados, public.trofeus, public.anulacoes, public.trechos, public.comentarios, public.marcas to authenticated;

