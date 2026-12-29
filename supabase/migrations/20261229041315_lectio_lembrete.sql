-- Uma notificação só, às 20h, para quem ainda não leu no dia. Ela toma o lugar do aviso de cada leitura.
-- De hora em hora o banco vê quem está às 20h no fuso do próprio grupo. Se há alguém, cria uma ficha de uso único e chama a função "lembrar",
-- que troca a ficha pela lista de quem recebe. Sem ficha válida a função não faz nada, por isso ela não precisa de senha nem de conta.

create table privado.lembretes (pessoa uuid primary key references public.perfis (id) on delete cascade, dia date not null);
create table privado.fichas (ficha uuid primary key default gen_random_uuid(), criada_em timestamptz not null);
alter table privado.lembretes enable row level security;
alter table privado.fichas enable row level security;
revoke all on privado.lembretes, privado.fichas from public, anon, authenticated;

-- O aviso de cada leitura acaba, também para quem ainda usa uma versão antiga do app.
create or replace function privado.preparar_aviso(p_leitura uuid, p_autor uuid) returns jsonb language sql security definer set search_path = '' as 'select null::jsonb';

-- Quem está sem ler hoje, às 20h de lá, e ainda não foi lembrado. O fuso é o do grupo em que entrou por último, como no app. Aparelho que não
-- abre o app há uma semana fica em paz.
create function privado.quem_lembrar() returns table (pessoa uuid, fuso text, dia date) language sql stable security definer set search_path = '' as $$
  select x.pessoa, x.fuso, x.la::date from (
    select p.pessoa, f.fuso, privado.agora() at time zone f.fuso as la
    from (select distinct a.pessoa from privado.aparelhos a where a.visto_em > privado.agora() - interval '7 days') p
    cross join lateral (select coalesce((select g.fuso from public.membros m join public.grupos g on g.id = m.grupo where m.pessoa = p.pessoa and m.saiu_em is null
      order by m.entrou_dia desc, g.criado_em desc limit 1), 'America/Sao_Paulo') as fuso) f) x
  where extract(hour from x.la) = 20
    and not exists (select 1 from privado.lembretes l where l.pessoa = x.pessoa and l.dia = x.la::date)
    and not exists (select 1 from public.leituras l where l.pessoa = x.pessoa and (l.lida_em at time zone x.fuso)::date = x.la::date)
$$;

create function privado.chamar_lembrete(p_url text) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_ficha uuid;
begin
  delete from privado.fichas where criada_em < privado.agora() - interval '1 day';
  if not exists (select 1 from privado.quem_lembrar()) then return false; end if;
  insert into privado.fichas (criada_em) values (privado.agora()) returning ficha into v_ficha;
  perform net.http_post(url := p_url, body := jsonb_build_object('ficha', v_ficha), timeout_milliseconds := 10000);
  return true;
end $$;

-- Troca a ficha pelos lembretes e já marca cada pessoa como lembrada hoje. Ficha usada, vencida ou inventada: nulo.
create function privado.preparar_lembretes(p_ficha uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_agora timestamptz := privado.agora(); v_avisos jsonb;
begin
  delete from privado.fichas where ficha = p_ficha and criada_em > v_agora - interval '10 minutes';
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('lembrete', 0));
  with agora as (
    insert into privado.lembretes (pessoa, dia) select q.pessoa, q.dia from privado.quem_lembrar() q on conflict (pessoa) do update set dia = excluded.dia returning pessoa, dia
  ), quem as (select a.pessoa, a.dia, q.fuso from agora a join privado.quem_lembrar() q on q.pessoa = a.pessoa) -- a consulta ainda vê o banco como estava antes de marcar
  select jsonb_agg(jsonb_build_object(
    'titulo', case when s.dias > 0 then 'Leia hoje e chegue a ' || s.dias + 1 || ' dias de Day streak' else 'Ainda dá tempo de ler hoje' end,
    'corpo', case when b.pag > 0 then 'Você parou na página ' || b.pag || ' de ' || b.titulo || '.' when b.titulo is not null then 'Que tal começar ' || b.titulo || '? Uma página já conta.' else 'Uma página já conta.' end,
    'aparelhos', (select jsonb_agg(jsonb_build_object('endereco', a.endereco, 'chave', a.chave, 'segredo', a.segredo)) from privado.aparelhos a where a.pessoa = q.pessoa and a.visto_em > v_agora - interval '7 days')))
  into v_avisos
  from quem q
  cross join lateral ( -- dias seguidos até ontem
    select count(*)::integer as dias from (select d.dia, row_number() over (order by d.dia desc) as n
      from (select distinct (l.lida_em at time zone q.fuso)::date as dia from public.leituras l where l.pessoa = q.pessoa) d where d.dia < q.dia) c where c.dia = q.dia - c.n::integer) s
  left join lateral (
    select e.pagina_atual as pag, case when char_length(l.titulo) > 80 then left(l.titulo, 79) || '…' else l.titulo end as titulo
    from public.estante e join public.livros l on l.id = e.livro where e.pessoa = q.pessoa and e.lista = 'lendo' and e.pagina_atual < e.paginas order by e.atualizado_em desc limit 1) b on true;
  if v_avisos is null then return null; end if;
  return jsonb_build_object('avisos', v_avisos,
    'selos', (select coalesce(jsonb_object_agg(s.origem, s.selo), '{}') from privado.selos s where s.vence > v_agora + interval '1 hour'));
end $$;
create function public.preparar_lembretes(p_ficha uuid) returns jsonb language sql volatile security invoker set search_path = '' as 'select privado.preparar_lembretes($1)';
revoke all on function privado.quem_lembrar(), privado.chamar_lembrete(text), privado.preparar_lembretes(uuid), public.preparar_lembretes(uuid) from public, anon, authenticated;
grant execute on function privado.preparar_lembretes(uuid), public.preparar_lembretes(uuid) to service_role;

-- Liga o relógio. No banco dos testes essas extensões não existem, e só esta parte não roda.
do $$
begin
  if (select count(*) from pg_catalog.pg_available_extensions where name in ('pg_cron', 'pg_net')) < 2 then return; end if;
  create extension if not exists pg_cron with schema pg_catalog;
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule('lembrete-das-20h', '0 * * * *', $c$select privado.chamar_lembrete('https://nmbzotxeqwalkykrbtwl.supabase.co/functions/v1/lembrar')$c$);
end $$;
