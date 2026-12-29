-- O admin muda a meta de páginas por dia com o desafio valendo. A nova vale a partir do dia seguinte, no fuso do grupo, e cada dia é contado pela
-- meta que valia nele: ponto ganho não some, dia sem ponto não ganha depois. Dias por semana e duração continuam fixos.
-- O admin também adia o começo para uma segunda-feira à frente: o desafio volta a ficar marcado e recomeça do zero para todos nesse dia. Leituras, livros
-- e Day streak ficam; só os pontos de antes da data nova deixam de contar. A duração é a mesma e o fim anda junto.
-- Só acrescenta: uma tabela (vazia), uma coluna, três funções, e refaz quatro. Enquanto nenhum admin usa isto, nenhum ponto muda.

-- Só as mudanças. A meta do começo continua em desafios.meta.
create table public.metas (
  desafio uuid not null references public.desafios (id) on delete cascade,
  desde date not null,
  meta integer not null check (meta between 1 and 500),
  por uuid references public.perfis (id) on delete set null,
  criada_em timestamptz not null,
  primary key (desafio, desde)
);
create index metas_por on public.metas (por);
alter table public.metas enable row level security;
revoke all on public.metas from public, anon, authenticated;
grant select on public.metas to authenticated;
create policy ler on public.metas for select to authenticated using (exists (select 1 from public.desafios d where d.id = desafio)); -- quem vê o desafio

create function privado.meta_do_dia(p_desafio uuid, p_dia date) returns integer language sql stable set search_path = '' as $$
  select coalesce((select m.meta from public.metas m where m.desafio = d.id and m.desde <= p_dia order by m.desde desc limit 1), d.meta) from public.desafios d where d.id = p_desafio
$$;

-- Pedir de novo no mesmo dia troca a que ia valer amanhã; pedir a de hoje desiste da mudança.
create function privado.mudar_meta(p_desafio uuid, p_meta integer) returns void language plpgsql security definer set search_path = '' as $$
declare d public.desafios; v_hoje date;
begin
  select * into d from public.desafios where id = p_desafio for update;
  perform privado.exige(found and privado.sou_admin(d.grupo), 'Só um admin muda a meta.');
  v_hoje := privado.hoje(d.grupo);
  perform privado.exige(d.encerrado_em is null and d.cancelado_em is null and d.inicio <= v_hoje, 'Esse desafio não está valendo.');
  perform privado.exige(d.inicio + d.semanas * 7 > v_hoje + 1, 'O desafio termina hoje. A meta nova fica para o próximo.');
  perform privado.exige(p_meta between 1 and 500, 'A meta vai de 1 a 500 páginas.');
  if p_meta = privado.meta_do_dia(d.id, v_hoje) then delete from public.metas where desafio = d.id and desde > v_hoje; return; end if;
  insert into public.metas (desafio, desde, meta, por, criada_em) values (d.id, v_hoje + 1, p_meta, auth.uid(), privado.agora())
  on conflict (desafio, desde) do update set meta = excluded.meta, por = excluded.por, criada_em = excluded.criada_em;
end $$;
create function public.mudar_meta(p_desafio uuid, p_meta integer) returns void language sql volatile security invoker set search_path = '' as 'select privado.mudar_meta($1, $2)';

-- Vazio: nunca adiado. Serve para o app dizer ao grupo por que a colocação recomeçou.
alter table public.desafios add column adiado_em timestamptz;

create function privado.adiar_desafio(p_desafio uuid, p_inicio date) returns void language plpgsql security definer set search_path = '' as $$
declare d public.desafios; v_hoje date;
begin
  select * into d from public.desafios where id = p_desafio for update;
  perform privado.exige(found and privado.sou_admin(d.grupo), 'Só um admin muda o começo.');
  v_hoje := privado.hoje(d.grupo);
  perform privado.exige(d.inicio is not null and d.encerrado_em is null and d.cancelado_em is null and d.inicio + d.semanas * 7 > v_hoje, 'Esse desafio já terminou.');
  perform privado.exige(coalesce(extract(isodow from p_inicio) = 1 and p_inicio > v_hoje and p_inicio <= v_hoje + 63, false), 'Escolha uma segunda-feira das próximas semanas.');
  -- Recomeça do zero com a meta mais nova, valendo desde o primeiro dia.
  update public.desafios set inicio = p_inicio, adiado_em = privado.agora(),
    meta = coalesce((select m.meta from public.metas m where m.desafio = d.id order by m.desde desc limit 1), d.meta) where id = d.id;
  delete from public.metas where desafio = d.id;
end $$;
create function public.adiar_desafio(p_desafio uuid, p_inicio date) returns void language sql volatile security invoker set search_path = '' as 'select privado.adiar_desafio($1, $2)';
revoke all on function privado.meta_do_dia(uuid, date), privado.mudar_meta(uuid, integer), public.mudar_meta(uuid, integer), privado.adiar_desafio(uuid, date), public.adiar_desafio(uuid, date) from public, anon;
grant execute on function privado.meta_do_dia(uuid, date), privado.mudar_meta(uuid, integer), public.mudar_meta(uuid, integer), privado.adiar_desafio(uuid, date), public.adiar_desafio(uuid, date) to authenticated;

/* ---------- as funções que já existiam, com a meta de cada dia ---------- */

create or replace function privado.placar(p_desafio uuid) returns table (pessoa uuid, semana date, pontos integer)
language sql stable set search_path = '' as $$
  with d as (
    select x.*, g.fuso, x.inicio + x.semanas * 7 as depois
    from public.desafios x join public.grupos g on g.id = x.grupo
    where x.id = p_desafio and x.inicio is not null
  ), somas as (
    select l.pessoa, (l.lida_em at time zone d.fuso)::date as dia, sum(l.paginas) as paginas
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
    group by 1, 2
  ), dias as (
    select s.pessoa, s.dia from somas s cross join d where s.paginas >= privado.meta_do_dia(d.id, s.dia)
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

create or replace function public.espiar_convite(p_codigo text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nome', g.nome, 'tema', g.tema, 'criador', p.nome, 'cor', p.cor, 'avatar', p.avatar,
    'pessoas', (select count(*) from public.membros m where m.grupo = g.id and m.saiu_em is null),
    'so_quem_criou', not g.todos_admin and not exists (select 1 from public.membros m where m.grupo = g.id and m.admin and m.saiu_em is null and m.pessoa <> g.criador),
    'meta', (select privado.meta_do_dia(d.id, privado.hoje(g.id)) from public.desafios d where d.grupo = g.id and d.inicio is not null and d.encerrado_em is null and d.cancelado_em is null),
    'comeca', (select d.inicio from public.desafios d where d.grupo = g.id and d.inicio > privado.hoje(g.id) and d.encerrado_em is null and d.cancelado_em is null),
    'meta_nova', (select m.meta from public.desafios d join public.metas m on m.desafio = d.id and m.desde > privado.hoje(g.id) where d.grupo = g.id and d.encerrado_em is null and d.cancelado_em is null))
  from public.convites c join public.grupos g on g.id = c.grupo join public.perfis p on p.id = g.criador
  where c.codigo = lower(btrim(p_codigo))
$$;

create or replace function privado.salvar_desafio(p_grupo uuid, p_nome text, p_meta integer, p_freq integer, p_semanas integer, p_medalha text, p_metal text, p_fita text, p_frase text, p_desafio uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_desafio;
begin
  perform privado.exige(privado.sou_admin(p_grupo), 'Só um admin prepara o desafio.');
  if v_id is null then select id into v_id from public.desafios where grupo = p_grupo and inicio is null; end if;
  if v_id is null then
    insert into public.desafios (grupo, nome, meta, freq, semanas, medalha, metal, fita, frase)
    values (p_grupo, btrim(p_nome), p_meta, p_freq, p_semanas, p_medalha, p_metal, p_fita, btrim(p_frase)) returning id into v_id;
  else
    update public.desafios set nome = btrim(p_nome), meta = p_meta, freq = p_freq, semanas = p_semanas,
      medalha = p_medalha, metal = p_metal, fita = p_fita, frase = btrim(p_frase)
    where id = v_id and grupo = p_grupo and cancelado_em is null and (inicio is null or inicio > privado.hoje(p_grupo));
    perform privado.exige(found, 'O desafio já começou: agora só a meta por dia pode mudar.');
  end if;
  return v_id;
end $$;

create or replace function public.carregar(p_grupo uuid default null) returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_eu uuid := auth.uid(); g public.grupos; d public.desafios; v_hoje date; v_desde date; v_fuso text; v_metal text;
begin
  if v_eu is null then raise exception 'Entre na sua conta.' using errcode = 'P0001'; end if;
  select x.* into g from public.grupos x join public.membros m on m.grupo = x.id
  where m.pessoa = v_eu and m.saiu_em is null order by (x.id = p_grupo) desc nulls last, m.entrou_dia desc, x.criado_em desc limit 1;
  if g.id is not null then perform privado.encerrar_vencidos(g.id); end if;
  v_hoje := privado.hoje(g.id);
  v_fuso := coalesce(g.fuso, 'America/Sao_Paulo');
  select x.* into d from public.desafios x where x.grupo = g.id and x.inicio is not null and x.cancelado_em is null order by x.inicio desc limit 1;
  -- O metal vem do lugar. Só os desafios encerrados antes do pódio guardam o metal que alguém escolheu.
  v_metal := case when d.encerrado_em is not null and not exists (select 1 from public.trofeus t where t.desafio = d.id and t.lugar is not null) then d.metal else 'ouro' end;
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
    'desafio', case when d.id is not null then jsonb_build_object('id', d.id, 'nome', d.nome, 'meta', privado.meta_do_dia(d.id, v_hoje), 'freq', d.freq, 'semanas', d.semanas,
      'adiado', d.adiado_em is not null, 'metaInicial', d.meta, 'metas', (select coalesce(jsonb_agg(jsonb_build_object('desde', m.desde, 'meta', m.meta) order by m.desde), '[]') from public.metas m where m.desafio = d.id),
      'inicio', d.inicio, 'encerrado', d.encerrado_em is not null,
      'trofeu', jsonb_build_object('medalha', d.medalha, 'metal', v_metal, 'fita', d.fita, 'frase', d.frase)) end,
    'proximo', (select jsonb_build_object('id', x.id, 'nome', x.nome, 'meta', x.meta, 'freq', x.freq, 'semanas', x.semanas,
      'trofeu', jsonb_build_object('medalha', x.medalha, 'metal', 'ouro', 'fita', x.fita, 'frase', x.frase))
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
    'protecao', privado.minha_protecao(),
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
      select coalesce(jsonb_agg(jsonb_build_object('quem', t.pessoa, 'desafio', x.nome, 'desafioId', x.id, 'dia', t.dia, 'lugar', coalesce(t.lugar, 1),
        'trofeu', jsonb_build_object('medalha', x.medalha, 'metal', case t.lugar when 1 then 'ouro' when 2 then 'prata' when 3 then 'bronze' else x.metal end, 'fita', x.fita, 'frase', x.frase)) order by t.dia desc), '[]')
      from public.trofeus t join public.desafios x on x.id = t.desafio where t.pessoa = v_eu or x.grupo = g.id)
  );
end $$;
