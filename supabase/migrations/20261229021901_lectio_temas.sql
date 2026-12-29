-- Tema opcional do grupo e, por livro, em quais grupos com tema ele vale.
--   * Grupo sem tema: todo livro vale, como sempre.
--   * Grupo com tema: a pessoa marca uma vez por livro. Enquanto não marca, o livro vale: ninguém perde ponto por não ter visto a pergunta.
--   * O que decide é o momento em que a leitura é registrada. Leitura que não vale num grupo ganha uma linha em "leituras_fora".
--     Por isso criar, trocar ou tirar o tema, ou desmarcar um livro, só muda as próximas leituras: ponto ganho não some.
--   * Marcar um livro que estava desmarcado traz de volta as leituras dele. Desafio encerrado não muda: o placar está congelado em "resultados".
-- Só acrescenta: uma coluna, duas tabelas, duas funções, refaz seis funções e uma regra de acesso com a regra nova.
alter table public.grupos add column tema text check (char_length(btrim(tema)) between 1 and 30);

create table public.livros_no_grupo (
  pessoa uuid not null references public.perfis (id) on delete cascade,
  livro uuid not null references public.livros (id) on delete cascade,
  grupo uuid not null references public.grupos (id) on delete cascade,
  vale boolean not null,
  tema text not null, -- o tema quando a pessoa respondeu: se mudar, o aplicativo pergunta de novo
  primary key (pessoa, livro, grupo)
);
create index livros_no_grupo_livro on public.livros_no_grupo (livro);
create index livros_no_grupo_grupo on public.livros_no_grupo (grupo);

create table public.leituras_fora (
  leitura uuid not null references public.leituras (id) on delete cascade,
  grupo uuid not null references public.grupos (id) on delete cascade,
  primary key (leitura, grupo)
);
create index leituras_fora_grupo on public.leituras_fora (grupo);

alter table public.livros_no_grupo enable row level security;
alter table public.leituras_fora enable row level security;
revoke all on public.livros_no_grupo, public.leituras_fora from public, anon, authenticated;
grant select on public.livros_no_grupo, public.leituras_fora to authenticated;
create policy ler on public.livros_no_grupo for select to authenticated using (pessoa = (select auth.uid()) or privado.sou_membro(grupo));
create policy ler on public.leituras_fora for select to authenticated using (privado.sou_membro(grupo));

create function privado.salvar_tema(p_grupo uuid, p_tema text) returns void language plpgsql security definer set search_path = '' as $$
declare v text := nullif(btrim(regexp_replace(coalesce(p_tema, ''), '\s+', ' ', 'g')), '');
begin
  perform privado.exige(privado.sou_admin(p_grupo), 'Só um admin pode mudar o tema.');
  perform privado.exige(v is null or char_length(v) <= 30, 'O tema pode ter até 30 letras.');
  update public.grupos set tema = v where id = p_grupo;
end $$;

-- p_grupos: os grupos com tema em que o livro vale. Nos outros grupos com tema da pessoa ele deixa de valer.
create function privado.marcar_livro(p_livro uuid, p_grupos uuid[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(exists (select 1 from public.estante where pessoa = auth.uid() and livro = p_livro), 'Esse livro não está na sua estante.');
  insert into public.livros_no_grupo (pessoa, livro, grupo, vale, tema)
  select auth.uid(), p_livro, g.id, g.id = any (coalesce(p_grupos, '{}')), g.tema
  from public.grupos g join public.membros m on m.grupo = g.id and m.pessoa = auth.uid() and m.saiu_em is null where g.tema is not null
  on conflict (pessoa, livro, grupo) do update set vale = excluded.vale, tema = excluded.tema;
  delete from public.leituras_fora f using public.leituras l, public.livros_no_grupo x
  where l.id = f.leitura and l.pessoa = auth.uid() and l.livro = p_livro
    and x.pessoa = l.pessoa and x.livro = l.livro and x.grupo = f.grupo and x.vale;
end $$;

create function public.salvar_tema(p_grupo uuid, p_tema text) returns void language sql volatile security invoker set search_path = '' as 'select privado.salvar_tema($1, $2)';
create function public.marcar_livro(p_livro uuid, p_grupos uuid[]) returns void language sql volatile security invoker set search_path = '' as 'select privado.marcar_livro($1, $2)';
revoke all on function privado.salvar_tema(uuid, text), privado.marcar_livro(uuid, uuid[]), public.salvar_tema(uuid, text), public.marcar_livro(uuid, uuid[]) from public, anon;
grant execute on function privado.salvar_tema(uuid, text), privado.marcar_livro(uuid, uuid[]), public.salvar_tema(uuid, text), public.marcar_livro(uuid, uuid[]) to authenticated;

-- Leitura que não vale num grupo também não aparece (nem a foto dela) para quem só tem aquele grupo em comum.
create function privado.vejo_leitura(p_leitura uuid, p_pessoa uuid, p_lida_em timestamptz) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membros eu
    join public.membros ela on ela.grupo = eu.grupo
    join public.grupos g on g.id = eu.grupo
    where eu.pessoa = (select auth.uid()) and eu.saiu_em is null and ela.pessoa = p_pessoa and ela.saiu_em is null
      and (p_lida_em at time zone g.fuso)::date >= ela.entrou_dia
      and not exists (select 1 from public.leituras_fora f where f.leitura = p_leitura and f.grupo = g.id))
$$;
revoke all on function privado.vejo_leitura(uuid, uuid, timestamptz) from public, anon;
grant execute on function privado.vejo_leitura(uuid, uuid, timestamptz) to authenticated;
alter policy ler on public.leituras using (pessoa = (select auth.uid()) or privado.vejo_leitura(id, pessoa, lida_em));

/* ---------- as funções que já existiam, com a regra nova ---------- */

create or replace function public.espiar_convite(p_codigo text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nome', g.nome, 'tema', g.tema, 'criador', p.nome, 'cor', p.cor, 'avatar', p.avatar,
    'pessoas', (select count(*) from public.membros m where m.grupo = g.id and m.saiu_em is null),
    'so_quem_criou', not g.todos_admin and not exists (select 1 from public.membros m where m.grupo = g.id and m.admin and m.saiu_em is null and m.pessoa <> g.criador),
    'meta', (select d.meta from public.desafios d where d.grupo = g.id and d.inicio is not null and d.encerrado_em is null and d.cancelado_em is null))
  from public.convites c join public.grupos g on g.id = c.grupo join public.perfis p on p.id = g.criador
  where c.codigo = lower(btrim(p_codigo))
$$;

create or replace function privado.placar(p_desafio uuid) returns table (pessoa uuid, semana date, pontos integer)
language sql stable set search_path = '' as $$
  with d as (
    select x.*, g.fuso, x.inicio + x.semanas * 7 as depois
    from public.desafios x join public.grupos g on g.id = x.grupo
    where x.id = p_desafio and x.inicio is not null
  ), dias as (
    select l.pessoa, (l.lida_em at time zone d.fuso)::date as dia
    from d
    join public.membros m on m.grupo = d.grupo and m.saiu_em is null
    join public.leituras l on l.pessoa = m.pessoa
      and l.lida_em >= (d.inicio::timestamp at time zone d.fuso)
      and l.lida_em < (d.depois::timestamp at time zone d.fuso)
      and l.registrada_em < (d.depois::timestamp at time zone d.fuso)
      and (l.lida_em at time zone d.fuso)::date >= m.entrou_dia
    where d.encerrado_em is null
      and not exists (select 1 from public.anulacoes a where a.leitura = l.id and a.grupo = d.grupo)
      and not exists (select 1 from public.leituras_fora f where f.leitura = l.id and f.grupo = d.grupo)
    group by 1, 2, d.meta
    having sum(l.paginas) >= d.meta
  )
  select m.pessoa, s.semana, least(d.freq, count(dias.dia))::integer
  from d
  join public.membros m on m.grupo = d.grupo and m.saiu_em is null
  cross join lateral (select d.inicio + 7 * n as semana from generate_series(0, d.semanas - 1) n) s
  left join dias on dias.pessoa = m.pessoa and dias.dia >= s.semana and dias.dia < s.semana + 7
  where d.encerrado_em is null
  group by m.pessoa, s.semana, d.freq
  union all
  select r.pessoa, r.semana, r.pontos from public.resultados r join d on d.id = r.desafio where d.encerrado_em is not null
$$;

create or replace function privado.registrar_leitura(p_id uuid, p_livro uuid, p_ate integer, p_segundos_atras integer default 0, p_foto text default null) returns void language plpgsql security definer set search_path = '' as $$
declare e public.estante; v_agora timestamptz := privado.agora(); v_quando timestamptz := privado.agora() - make_interval(secs => greatest(coalesce(p_segundos_atras, 0), 0));
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  select * into e from public.estante where pessoa = auth.uid() and livro = p_livro for update;
  perform privado.exige(found, 'Esse livro não está na sua estante.');
  if exists (select 1 from public.leituras where id = p_id and pessoa = auth.uid()) then return; end if;
  perform privado.exige(v_quando > v_agora - interval '48 hours', 'Essa leitura ficou guardada por mais de dois dias e não pode mais ser enviada.');
  perform privado.exige(p_ate > e.pagina_atual, 'Você já estava na página ' || e.pagina_atual || '. Informe uma página depois dela.');
  perform privado.exige(p_ate <= e.paginas, 'Esse livro tem ' || e.paginas || ' páginas.');
  perform privado.exige(p_foto is null or p_foto = auth.uid() || '/' || p_id || '.jpg', 'Foto inválida.');
  insert into public.leituras (id, pessoa, livro, de, ate, lida_em, registrada_em, foto)
  values (p_id, auth.uid(), p_livro, e.pagina_atual, p_ate, v_quando, v_agora, p_foto);
  insert into public.leituras_fora (leitura, grupo)
  select p_id, x.grupo from public.livros_no_grupo x join public.grupos g on g.id = x.grupo
    join public.membros m on m.grupo = x.grupo and m.pessoa = x.pessoa and m.saiu_em is null
  where x.pessoa = auth.uid() and x.livro = p_livro and not x.vale and g.tema is not null;
  update public.estante set pagina_atual = p_ate, atualizado_em = v_agora,
    lista = case when p_ate = e.paginas then 'terminei' else 'lendo' end,
    ordem = case when e.lista = 'lendo' and p_ate < e.paginas then e.ordem
                 else (select coalesce(max(x.ordem), 0) + 1 from public.estante x where x.pessoa = auth.uid() and x.lista = case when p_ate = e.paginas then 'terminei' else 'lendo' end) end
  where pessoa = auth.uid() and livro = p_livro;
end $$;

create or replace function privado.ver_convite(p_codigo text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  select jsonb_build_object('grupo', g.id, 'nome', g.nome, 'tema', g.tema, 'criador', p.nome,
    'pessoas', (select count(*) from public.membros m where m.grupo = g.id and m.saiu_em is null),
    'ja_estou', privado.sou_membro(g.id)) into v
  from public.convites c join public.grupos g on g.id = c.grupo join public.perfis p on p.id = g.criador
  where c.codigo = lower(btrim(p_codigo));
  perform privado.exige(v is not null, 'Este convite não vale mais. Peça um novo a quem convidou você.');
  return v;
end $$;

create or replace function privado.preparar_aviso(p_leitura uuid, p_autor uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_agora timestamptz := privado.agora(); l public.leituras; v_nome text; v_titulo text; v_total integer; v_aparelhos jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('aviso:' || p_autor, 0));
  select * into l from public.leituras where id = p_leitura and pessoa = p_autor;
  if not found or exists (select 1 from privado.avisos where leitura = p_leitura) then return null; end if;
  -- No máximo um aviso por hora de cada pessoa.
  if exists (select 1 from privado.avisos where pessoa = p_autor and quando > v_agora - interval '1 hour') then return null; end if;
  select jsonb_agg(jsonb_build_object('endereco', a.endereco, 'chave', a.chave, 'segredo', a.segredo)) into v_aparelhos
  from privado.aparelhos a
  where a.pessoa <> p_autor and exists (
    select 1 from public.membros ela
    join public.membros eu on eu.grupo = ela.grupo and eu.pessoa = a.pessoa and eu.saiu_em is null
    join public.grupos g on g.id = ela.grupo
    where ela.pessoa = p_autor and ela.saiu_em is null
      and (l.lida_em at time zone g.fuso)::date >= ela.entrou_dia
      and (l.lida_em at time zone g.fuso)::date = privado.hoje(g.id) -- leitura de ontem, enviada depois, não avisa
      and not exists (select 1 from public.anulacoes n where n.leitura = l.id and n.grupo = g.id)
      and not exists (select 1 from public.leituras_fora f where f.leitura = l.id and f.grupo = g.id));
  if v_aparelhos is null then return null; end if;
  delete from privado.avisos where quando < v_agora - interval '7 days';
  insert into privado.avisos (leitura, pessoa, quando) values (p_leitura, p_autor, v_agora);
  select p.nome into v_nome from public.perfis p where p.id = p_autor;
  select b.titulo, e.paginas into v_titulo, v_total from public.livros b left join public.estante e on e.livro = b.id and e.pessoa = p_autor where b.id = l.livro;
  v_titulo := case when char_length(v_titulo) > 80 then left(v_titulo, 79) || '…' else v_titulo end;
  return jsonb_build_object('titulo', v_nome,
    'corpo', case when l.ate = v_total then 'Terminou ' || v_titulo else 'Leu ' || l.paginas || case when l.paginas = 1 then ' página de ' else ' páginas de ' end || v_titulo end,
    'etiqueta', replace(p_autor::text, '-', ''), 'aparelhos', v_aparelhos,
    'selos', (select coalesce(jsonb_object_agg(s.origem, s.selo), '{}') from privado.selos s where s.vence > v_agora + interval '1 hour'));
end $$;

create or replace function public.carregar(p_grupo uuid default null) returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_eu uuid := auth.uid(); g public.grupos; d public.desafios; v_hoje date; v_desde date; v_fuso text;
begin
  if v_eu is null then raise exception 'Entre na sua conta.' using errcode = 'P0001'; end if;
  select x.* into g from public.grupos x join public.membros m on m.grupo = x.id
  where m.pessoa = v_eu and m.saiu_em is null order by (x.id = p_grupo) desc nulls last, m.entrou_dia desc, x.criado_em desc limit 1;
  if g.id is not null then perform privado.encerrar_vencidos(g.id); end if;
  v_hoje := privado.hoje(g.id);
  v_fuso := coalesce(g.fuso, 'America/Sao_Paulo');
  select x.* into d from public.desafios x where x.grupo = g.id and x.inicio is not null and x.cancelado_em is null order by x.inicio desc limit 1;
  v_desde := least(coalesce(d.inicio, v_hoje), v_hoje - 27);

  return jsonb_build_object(
    'eu', v_eu, 'hoje', v_hoje,
    'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'tema', x.tema) order by x.nome), '[]')
               from public.grupos x join public.membros m on m.grupo = x.id where m.pessoa = v_eu and m.saiu_em is null),
    'grupo', case when g.id is not null then jsonb_build_object('id', g.id, 'nome', g.nome, 'tema', g.tema, 'fuso', g.fuso, 'criador', g.criador,
      'todosAdmin', g.todos_admin, 'convite', (select c.codigo from public.convites c where c.grupo = g.id)) end,
    'pessoas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'cor', p.cor,
        'ativo', m.saiu_em is null, 'admin', m.admin, 'livro', b.livro, 'pag', b.pagina_atual, 'total', b.paginas,
        'pontos', coalesce(r.pontos, '[]'), 'seq', coalesce(s.semanas, 0)) order by p.nome), '[]')
      from public.membros m join public.perfis p on p.id = m.pessoa
      left join lateral (select e.livro, e.pagina_atual, e.paginas from public.estante e
        where e.pessoa = p.id and e.lista = 'lendo'
          and not (g.tema is not null and exists (select 1 from public.livros_no_grupo x where x.pessoa = p.id and x.livro = e.livro and x.grupo = g.id and not x.vale))
        order by e.atualizado_em desc limit 1) b on true
      left join (select t.pessoa, jsonb_agg(t.pontos order by t.semana) as pontos from privado.placar(d.id) t group by t.pessoa) r on r.pessoa = p.id
      left join privado.sequencias(g.id) s on s.pessoa = p.id
      where m.grupo = g.id),
    'avatares', (select coalesce(jsonb_object_agg(p.id, p.avatar), '{}') from public.perfis p where p.avatar is not null), -- só a própria pessoa e os conhecidos dela, por RLS
    'dias', (select coalesce(jsonb_object_agg(s.pessoa, jsonb_build_object('n', s.dias, 'hoje', s.leu_hoje)), '{}') from privado.dias_seguidos(g.id) s),
    'desafio', case when d.id is not null then jsonb_build_object('id', d.id, 'nome', d.nome, 'meta', d.meta, 'freq', d.freq, 'semanas', d.semanas,
      'inicio', d.inicio, 'encerrado', d.encerrado_em is not null,
      'trofeu', jsonb_build_object('medalha', d.medalha, 'metal', d.metal, 'fita', d.fita, 'frase', d.frase)) end,
    'proximo', (select jsonb_build_object('id', x.id, 'nome', x.nome, 'meta', x.meta, 'freq', x.freq, 'semanas', x.semanas,
      'trofeu', jsonb_build_object('medalha', x.medalha, 'metal', x.metal, 'fita', x.fita, 'frase', x.frase))
      from public.desafios x where x.grupo = g.id and x.inicio is null),
    'leituras', (
      select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'quem', l.pessoa, 'livro', l.livro, 'dia', (l.lida_em at time zone v_fuso)::date,
        'de', l.de, 'ate', l.ate, 'paginas', l.paginas, 'foto', l.foto, 'quando', l.lida_em,
        'depois', l.registrada_em - l.lida_em > interval '30 minutes',
        'conta', m.grupo is not null and f.leitura is null, 'fora', f.leitura is not null,
        'anulada', case when a.leitura is not null then jsonb_build_object('por', a.por, 'motivo', a.motivo) end) order by l.lida_em desc), '[]')
      from public.leituras l
      left join public.membros m on m.grupo = g.id and m.pessoa = l.pessoa and m.saiu_em is null and (l.lida_em at time zone v_fuso)::date >= m.entrou_dia
      left join public.anulacoes a on a.leitura = l.id and a.grupo = g.id
      left join public.leituras_fora f on f.leitura = l.id and f.grupo = g.id
      where l.lida_em >= (v_desde::timestamp at time zone v_fuso) and (l.pessoa = v_eu or (m.grupo is not null and f.leitura is null))),
    'minhasPaginas', (select coalesce(sum(l.paginas), 0) from public.leituras l where l.pessoa = v_eu),
    'estante', (select coalesce(jsonb_agg(jsonb_build_object('livro', e.livro, 'lista', e.lista, 'pag', e.pagina_atual, 'total', e.paginas, 'quando', e.atualizado_em)
      order by e.ordem, e.atualizado_em), '[]') from public.estante e where e.pessoa = v_eu),
    'valem', (select coalesce(jsonb_agg(jsonb_build_object('livro', x.livro, 'grupo', x.grupo, 'vale', x.vale, 'tema', x.tema)), '[]') from public.livros_no_grupo x where x.pessoa = v_eu),
    'livros', (
      select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'titulo', b.titulo, 'autor', b.autor, 'capa', b.capa_url, 'google', b.google_id, 'meu', b.criado_por = v_eu)), '[]')
      from public.livros b),
    'trechos', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'quem', t.pessoa, 'livro', t.livro, 'pag', t.pagina, 'trecho', t.trecho, 'texto', t.texto,
        'dia', (t.quando at time zone v_fuso)::date,
        'gostei', (select coalesce(jsonb_agg(k.pessoa), '[]') from public.marcas k where k.trecho = t.id),
        'com', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'quem', c.pessoa, 'texto', c.texto) order by c.quando), '[]') from public.comentarios c where c.trecho = t.id))
        order by t.quando desc), '[]')
      from (select * from public.trechos x where x.grupo = g.id order by x.quando desc limit 100) t),
    'trofeus', (
      select coalesce(jsonb_agg(jsonb_build_object('quem', t.pessoa, 'desafio', x.nome, 'desafioId', x.id, 'dia', t.dia,
        'trofeu', jsonb_build_object('medalha', x.medalha, 'metal', x.metal, 'fita', x.fita, 'frase', x.frase)) order by t.dia desc), '[]')
      from public.trofeus t join public.desafios x on x.id = t.desafio where t.pessoa = v_eu or x.grupo = g.id)
  );
end $$;
