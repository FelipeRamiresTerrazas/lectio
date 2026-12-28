/* ---------- ajudantes ---------- */

-- O relógio fica numa função só para os testes poderem avançar os dias.
create function privado.agora() returns timestamptz language sql stable set search_path = '' as $$ select now() $$;

create function privado.hoje(p_grupo uuid) returns date language sql stable security definer set search_path = '' as $$
  select (privado.agora() at time zone coalesce((select g.fuso from public.grupos g where g.id = p_grupo), 'America/Sao_Paulo'))::date
$$;

create function privado.sou_membro(p_grupo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membros m where m.grupo = p_grupo and m.pessoa = (select auth.uid()) and m.saiu_em is null)
$$;

create function privado.sou_admin(p_grupo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membros m join public.grupos g on g.id = m.grupo
    where m.grupo = p_grupo and m.pessoa = (select auth.uid()) and m.saiu_em is null
      and (m.admin or g.todos_admin or g.criador = m.pessoa))
$$;

create function privado.sou_criador(p_grupo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.grupos g where g.id = p_grupo and g.criador = (select auth.uid()))
$$;

-- Alguém que está, ou já esteve, num grupo meu (para mostrar nome em trechos e troféus antigos).
create function privado.conheco(p_pessoa uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membros eu join public.membros ela on ela.grupo = eu.grupo
    where eu.pessoa = (select auth.uid()) and eu.saiu_em is null and ela.pessoa = p_pessoa)
$$;

-- Alguém que está agora num grupo meu.
create function privado.colega(p_pessoa uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membros eu join public.membros ela on ela.grupo = eu.grupo
    where eu.pessoa = (select auth.uid()) and eu.saiu_em is null and ela.pessoa = p_pessoa and ela.saiu_em is null)
$$;

-- O grupo só vê leituras feitas a partir do dia em que a pessoa entrou nele.
create function privado.vejo_leitura(p_pessoa uuid, p_lida_em timestamptz) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membros eu
    join public.membros ela on ela.grupo = eu.grupo
    join public.grupos g on g.id = eu.grupo
    where eu.pessoa = (select auth.uid()) and eu.saiu_em is null and ela.pessoa = p_pessoa and ela.saiu_em is null
      and (p_lida_em at time zone g.fuso)::date >= ela.entrou_dia)
$$;

create function privado.grupo_do_desafio(p_desafio uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select grupo from public.desafios where id = p_desafio
$$;

create function privado.exige(p_ok boolean, p_mensagem text) returns void language plpgsql set search_path = '' as $$
begin
  if p_ok is not true then raise exception '%', p_mensagem using errcode = 'P0001'; end if;
end $$;

/* ---------- pontos ---------- */

-- Uma linha por pessoa e semana. Meta do dia cumprida = 1 ponto, no máximo "freq" por semana.
-- Leitura registrada depois do último dia do desafio não conta, então tanto faz quando ele é encerrado.
create function privado.placar(p_desafio uuid) returns table (pessoa uuid, semana date, pontos integer)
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

-- Semanas seguidas com a meta semanal completa. A semana em aberto não quebra a sequência,
-- e semanas sem desafio não contam nem a favor nem contra.
create function privado.sequencias(p_grupo uuid) returns table (pessoa uuid, semanas integer)
language sql stable set search_path = '' as $$
  with s as (
    select p.pessoa, p.semana, p.pontos >= d.freq as completa
    from public.desafios d cross join lateral privado.placar(d.id) p
    where d.grupo = p_grupo and d.cancelado_em is null and p.semana <= privado.hoje(p_grupo)
  ), quebra as (
    select s.pessoa, max(s.semana) filter (where not s.completa and s.semana + 7 <= privado.hoje(p_grupo)) as ultima
    from s group by s.pessoa
  )
  select q.pessoa, count(s.semana)::integer
  from quebra q left join s on s.pessoa = q.pessoa and s.completa and (q.ultima is null or s.semana > q.ultima)
  group by q.pessoa
$$;

-- Encerra o desafio cujo último dia já passou e entrega o troféu a todos os empatados em primeiro.
create function privado.encerrar_vencidos(p_grupo uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d public.desafios; v_hoje date := privado.hoje(p_grupo);
begin
  if not privado.sou_membro(p_grupo) then return; end if;
  for d in select * from public.desafios x where x.grupo = p_grupo and x.encerrado_em is null and x.cancelado_em is null
             and x.inicio + x.semanas * 7 <= v_hoje for update loop
    insert into public.resultados (desafio, pessoa, semana, pontos) select d.id, p.pessoa, p.semana, p.pontos from privado.placar(d.id) p;
    insert into public.trofeus (desafio, pessoa, pontos, dia)
      select d.id, t.pessoa, t.total, d.inicio + d.semanas * 7 - 1
      from (select r.pessoa, sum(r.pontos)::integer as total, max(sum(r.pontos)) over () as maior
            from public.resultados r where r.desafio = d.id group by r.pessoa) t
      where t.total = t.maior and t.total > 0;
    update public.desafios set encerrado_em = privado.agora() where id = d.id;
  end loop;
end $$;

/* ---------- quem enxerga o quê ---------- */

create policy ler on public.perfis for select to authenticated using (id = (select auth.uid()) or privado.conheco(id));
create policy ler on public.estante for select to authenticated using (pessoa = (select auth.uid()) or (lista = 'lendo' and privado.colega(pessoa)));
create policy ler on public.leituras for select to authenticated using (pessoa = (select auth.uid()) or privado.vejo_leitura(pessoa, lida_em));
create policy ler on public.grupos for select to authenticated using (privado.sou_membro(id));
create policy ler on public.membros for select to authenticated using (privado.sou_membro(grupo));
create policy ler on public.convites for select to authenticated using (privado.sou_admin(grupo));
create policy ler on public.desafios for select to authenticated using (privado.sou_membro(grupo)
  or exists (select 1 from public.trofeus t where t.desafio = desafios.id and t.pessoa = (select auth.uid())));
create policy ler on public.resultados for select to authenticated using (exists (select 1 from public.desafios d where d.id = resultados.desafio));
create policy ler on public.trofeus for select to authenticated using (pessoa = (select auth.uid()) or privado.sou_membro(privado.grupo_do_desafio(desafio)));
create policy ler on public.anulacoes for select to authenticated using (privado.sou_membro(grupo));
create policy ler on public.trechos for select to authenticated using (privado.sou_membro(grupo));
create policy ler on public.comentarios for select to authenticated using (exists (select 1 from public.trechos t where t.id = comentarios.trecho));
create policy ler on public.marcas for select to authenticated using (exists (select 1 from public.trechos t where t.id = marcas.trecho));
-- Um livro aparece para quem o cadastrou e para quem o vê numa estante, leitura ou trecho que já pode ver.
create policy ler on public.livros for select to authenticated using (criado_por = (select auth.uid())
  or exists (select 1 from public.estante e where e.livro = livros.id)
  or exists (select 1 from public.leituras l where l.livro = livros.id)
  or exists (select 1 from public.trechos t where t.livro = livros.id));

/* ---------- fotos ---------- */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 1048576, array['image/jpeg']) on conflict (id) do nothing;

-- Caminho: <pessoa>/<leitura>.jpg. Quem vê a leitura vê a foto; só a dona envia e apaga.
create policy lectio_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy lectio_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and ((storage.foldername(name))[1] = (select auth.uid())::text or exists (select 1 from public.leituras l where l.foto = objects.name)));
create policy lectio_fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
