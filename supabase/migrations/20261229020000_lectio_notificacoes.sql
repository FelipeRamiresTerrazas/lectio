-- Notificações: quando alguém registra uma leitura, os outros do grupo recebem um aviso no celular.
-- Só acrescenta; nada do que existia muda. As tabelas ficam em "privado", fora do alcance do aplicativo.

/* ---------- tabelas ---------- */

-- Cada aparelho em que a pessoa ligou as notificações. O endereço vem do navegador e leva ao serviço de entrega dele.
create table privado.aparelhos (
  endereco text primary key check (char_length(endereco) <= 1000 and endereco ~
    '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  pessoa uuid not null references public.perfis (id) on delete cascade,
  chave text not null check (chave ~ '^[A-Za-z0-9_-]{87}$'),
  segredo text not null check (segredo ~ '^[A-Za-z0-9_-]{22}$'),
  visto_em timestamptz not null
);
create index aparelhos_pessoa on privado.aparelhos (pessoa);

-- Avisos já enviados: evita repetir a mesma leitura e enviar demais.
create table privado.avisos (
  leitura uuid primary key,
  pessoa uuid not null references public.perfis (id) on delete cascade,
  quando timestamptz not null
);
create index avisos_pessoa on privado.avisos (pessoa, quando);

-- Autorização assinada para cada serviço de entrega, reaproveitada até vencer.
create table privado.selos (origem text primary key, selo text not null, vence timestamptz not null);

alter table privado.aparelhos enable row level security;
alter table privado.avisos enable row level security;
alter table privado.selos enable row level security;
revoke all on privado.aparelhos, privado.avisos, privado.selos from public, anon, authenticated;

/* ---------- o que cada pessoa pode fazer ---------- */

create function privado.ligar_avisos(p_endereco text, p_chave text, p_segredo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  -- O aparelho passa a ser de quem está com a conta aberta nele agora.
  insert into privado.aparelhos (endereco, pessoa, chave, segredo, visto_em) values (p_endereco, auth.uid(), p_chave, p_segredo, privado.agora())
  on conflict (endereco) do update set pessoa = excluded.pessoa, chave = excluded.chave, segredo = excluded.segredo, visto_em = excluded.visto_em;
  delete from privado.aparelhos where pessoa = auth.uid() and endereco not in
    (select x.endereco from privado.aparelhos x where x.pessoa = auth.uid() order by x.visto_em desc, x.endereco limit 10);
exception when check_violation then
  raise exception 'Este navegador usa um serviço de notificações que o Lectio não conhece.' using errcode = 'P0001';
end $$;

create function privado.desligar_avisos(p_endereco text) returns void language sql security definer set search_path = '' as $$
  delete from privado.aparelhos where endereco = p_endereco and pessoa = auth.uid()
$$;

/* ---------- só para a função que envia ---------- */

-- Decide se uma leitura vira aviso, para quem, e já marca como enviada. Devolve nulo quando não há o que enviar.
create function privado.preparar_aviso(p_leitura uuid, p_autor uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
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
      and not exists (select 1 from public.anulacoes n where n.leitura = l.id and n.grupo = g.id));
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

create function privado.esquecer_aparelhos(p_enderecos text[]) returns void language sql security definer set search_path = '' as $$
  delete from privado.aparelhos where endereco = any (p_enderecos)
$$;

create function privado.guardar_selo(p_origem text, p_selo text, p_vence timestamptz) returns void language sql security definer set search_path = '' as $$
  insert into privado.selos values (p_origem, p_selo, p_vence) on conflict (origem) do update set selo = excluded.selo, vence = excluded.vence
$$;

-- O par de chaves que identifica o Lectio nasce dentro da função que envia e mora no cofre do projeto. Quem chegar primeiro vale.
create function privado.par_de_chaves(p_novo text default null) returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  perform pg_advisory_xact_lock(hashtextextended('lectio:par', 0));
  select decrypted_secret into v from vault.decrypted_secrets where name = 'lectio_notificacoes';
  if v is null and p_novo is not null then
    perform vault.create_secret(p_novo, 'lectio_notificacoes', 'Chaves das notificações do Lectio. Trocar desliga as notificações de todos.'); v := p_novo;
  end if;
  return v;
end $$;

/* ---------- portas de entrada ---------- */

do $$
declare f record;
begin
  for f in select p.oid, p.proname, pg_get_function_arguments(p.oid) as args, pg_get_function_identity_arguments(p.oid) as ident,
             pg_get_function_result(p.oid) as volta, (select string_agg('$' || n, ', ') from generate_series(1, p.pronargs) n) as passa,
             case when p.proname in ('ligar_avisos', 'desligar_avisos') then 'authenticated' else 'service_role' end as papel
           from pg_proc p where p.pronamespace = 'privado'::regnamespace
             and p.proname in ('ligar_avisos', 'desligar_avisos', 'preparar_aviso', 'esquecer_aparelhos', 'guardar_selo', 'par_de_chaves') loop
    execute format('revoke all on function privado.%I(%s) from public, anon, authenticated', f.proname, f.ident);
    execute format('grant execute on function privado.%I(%s) to %I', f.proname, f.ident, f.papel);
    execute format('create function public.%I(%s) returns %s language sql volatile security invoker set search_path = '''' as %L',
      f.proname, f.args, f.volta, format('select privado.%I(%s)', f.proname, f.passa));
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated, service_role', f.proname, f.ident);
    execute format('grant execute on function public.%I(%s) to %I', f.proname, f.ident, f.papel);
  end loop;
end $$;
grant usage on schema privado to service_role;
