-- Excluir conta, denunciar, bloquear e aceite dos termos: o que a Google Play pede de um app com conta e conteúdo das pessoas.

/* ---------- anulação sobrevive a quem anulou ---------- */

-- Antes: se o admin que anulou uma leitura apagasse a conta, a anulação sumia junto e a leitura voltava a pontuar.
alter table public.anulacoes alter column por drop not null, drop constraint anulacoes_por_fkey,
  add constraint anulacoes_por_fkey foreign key (por) references public.perfis (id) on delete set null;

/* ---------- tabelas ---------- */

create table public.bloqueios (
  quem uuid not null references public.perfis (id) on delete cascade,
  bloqueado uuid not null references public.perfis (id) on delete cascade,
  quando timestamptz not null default now(),
  primary key (quem, bloqueado), check (quem <> bloqueado)
);
create index bloqueios_bloqueado on public.bloqueios (bloqueado);

-- Quem cuida do app inteiro. Preenchida à mão, no painel do Supabase, com o id da conta de quem responde pelo app.
create table privado.operadores (pessoa uuid primary key references public.perfis (id) on delete cascade);

create table privado.denuncias (
  id uuid primary key default gen_random_uuid(),
  grupo uuid not null references public.grupos (id) on delete cascade,
  tipo text not null check (tipo in ('trecho', 'comentario', 'foto', 'pessoa', 'grupo')),
  alvo uuid not null, -- id do trecho, do comentário, da leitura com a foto, da pessoa ou do grupo
  acusado uuid references public.perfis (id) on delete cascade, -- conta apagada leva junto as denúncias contra ela
  quem uuid references public.perfis (id) on delete set null,
  motivo text not null check (motivo in ('ofensa', 'sexual', 'violencia', 'golpe', 'privacidade', 'direitos', 'menor', 'outro')),
  detalhe text not null default '' check (char_length(detalhe) <= 300),
  copia text not null default '', -- o que estava escrito, ou o caminho da foto, na hora da denúncia
  quando timestamptz not null,
  decisao text check (decisao in ('manter', 'apagar', 'remover')),
  decidido_por uuid references public.perfis (id) on delete set null,
  decidido_em timestamptz,
  avisada boolean not null default false, -- quem pode decidir já recebeu a notificação
  unique (quem, tipo, alvo)
);
create index denuncias_grupo on privado.denuncias (grupo) where decidido_em is null;
create index denuncias_acusado on privado.denuncias (acusado);
create index denuncias_decidido_por on privado.denuncias (decidido_por);

create table privado.aceites (
  pessoa uuid not null references public.perfis (id) on delete cascade,
  versao text not null check (char_length(versao) between 1 and 20),
  quando timestamptz not null,
  primary key (pessoa, versao)
);

alter table public.bloqueios enable row level security;
alter table privado.operadores enable row level security;
alter table privado.denuncias enable row level security;
alter table privado.aceites enable row level security;
revoke all on public.bloqueios, privado.operadores, privado.denuncias, privado.aceites from public, anon, authenticated;

/* ---------- bloqueio ---------- */

-- Vale nos dois sentidos: quem bloqueou não vê a pessoa, e ela não vê quem bloqueou. Ela não é avisada.
create function privado.ha_bloqueio(p_pessoa uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bloqueios b
    where (b.quem = (select auth.uid()) and b.bloqueado = p_pessoa) or (b.quem = p_pessoa and b.bloqueado = (select auth.uid())))
$$;

create function privado.denunciei(p_tipo text, p_alvo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.denuncias d where d.quem = (select auth.uid()) and d.tipo = p_tipo and d.alvo = p_alvo)
$$;

create function privado.bloquear(p_pessoa uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  perform privado.exige(p_pessoa <> auth.uid(), 'Você não pode bloquear a si mesmo.');
  perform privado.exige(privado.conheco(p_pessoa), 'Essa pessoa não está em nenhum grupo seu.');
  insert into public.bloqueios (quem, bloqueado, quando) values (auth.uid(), p_pessoa, privado.agora()) on conflict do nothing;
end $$;

create function privado.desbloquear(p_pessoa uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.bloqueios where quem = auth.uid() and bloqueado = p_pessoa
$$;

drop policy ler on public.trechos;
create policy ler on public.trechos for select to authenticated using (privado.sou_membro(grupo) and not privado.ha_bloqueio(pessoa) and not privado.denunciei('trecho', id));
drop policy ler on public.comentarios;
create policy ler on public.comentarios for select to authenticated using (exists (select 1 from public.trechos t where t.id = comentarios.trecho)
  and not privado.ha_bloqueio(pessoa) and not privado.denunciei('comentario', id));
drop policy ler on public.marcas;
create policy ler on public.marcas for select to authenticated using (exists (select 1 from public.trechos t where t.id = marcas.trecho) and not privado.ha_bloqueio(pessoa));

-- Os pontos continuam à vista, porque o desafio é do grupo. Some o que a pessoa publica: trechos, comentários, marcas e fotos.
drop policy lectio_fotos_ver on storage.objects;
create policy lectio_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and ((storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.leituras l where l.foto = objects.name and not privado.ha_bloqueio(l.pessoa) and not privado.denunciei('foto', l.id))));

-- Quem está bloqueado também não comenta nem marca o que é da outra pessoa.
create or replace function privado.comentar(p_trecho uuid, p_texto text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(exists (select 1 from public.trechos t where t.id = p_trecho and privado.sou_membro(t.grupo) and not privado.ha_bloqueio(t.pessoa)), 'Trecho não encontrado.');
  perform privado.exige(char_length(btrim(p_texto)) between 1 and 300, 'O comentário precisa ter de 1 a 300 letras.');
  insert into public.comentarios (trecho, pessoa, texto, quando) values (p_trecho, auth.uid(), btrim(p_texto), privado.agora());
end $$;
create or replace function privado.marcar_trecho(p_trecho uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(exists (select 1 from public.trechos t where t.id = p_trecho and privado.sou_membro(t.grupo) and not privado.ha_bloqueio(t.pessoa)), 'Trecho não encontrado.');
  delete from public.marcas where trecho = p_trecho and pessoa = auth.uid();
  if not found then insert into public.marcas (trecho, pessoa) values (p_trecho, auth.uid()); end if;
end $$;

/* ---------- denúncia ---------- */

create function privado.denunciar(p_grupo uuid, p_tipo text, p_alvo uuid, p_motivo text, p_detalhe text default '') returns void language plpgsql security definer set search_path = '' as $$
declare v_acusado uuid; v_copia text; v_eu uuid := auth.uid();
begin
  perform privado.exige(privado.sou_membro(p_grupo), 'Você não está neste grupo.');
  perform privado.exige(p_motivo in ('ofensa', 'sexual', 'violencia', 'golpe', 'privacidade', 'direitos', 'menor', 'outro'), 'Escolha um motivo.');
  if p_tipo = 'trecho' then
    select t.pessoa, t.trecho || case when t.texto <> '' then E'\n' || t.texto else '' end into v_acusado, v_copia from public.trechos t where t.id = p_alvo and t.grupo = p_grupo;
  elsif p_tipo = 'comentario' then
    select c.pessoa, c.texto into v_acusado, v_copia from public.comentarios c join public.trechos t on t.id = c.trecho where c.id = p_alvo and t.grupo = p_grupo;
  elsif p_tipo = 'foto' then
    select l.pessoa, l.foto into v_acusado, v_copia from public.leituras l join public.membros m on m.pessoa = l.pessoa and m.grupo = p_grupo and m.saiu_em is null
    where l.id = p_alvo and l.foto is not null and privado.vejo_leitura(l.id, l.pessoa, l.lida_em);
  elsif p_tipo = 'pessoa' then
    select p.id, p.nome into v_acusado, v_copia from public.membros m join public.perfis p on p.id = m.pessoa where m.grupo = p_grupo and m.pessoa = p_alvo;
  elsif p_tipo = 'grupo' then
    select g.criador, g.nome into v_acusado, v_copia from public.grupos g where g.id = p_grupo and g.id = p_alvo;
  end if;
  perform privado.exige(v_copia is not null, 'Isso não está mais no grupo.');
  perform privado.exige(v_acusado <> v_eu, 'Isso é seu. Você mesmo pode apagar.');
  perform privado.exige((select count(*) from privado.denuncias where quem = v_eu and quando > privado.agora() - interval '1 day') < 30, 'Você já fez muitas denúncias hoje. Tente de novo amanhã.');
  insert into privado.denuncias (grupo, tipo, alvo, acusado, quem, motivo, detalhe, copia, quando)
  values (p_grupo, p_tipo, p_alvo, v_acusado, v_eu, p_motivo, left(btrim(coalesce(p_detalhe, '')), 300), v_copia, privado.agora())
  on conflict (quem, tipo, alvo) do nothing;
end $$;

-- Denúncia contra um admin, ou contra o grupo, só quem cuida do app decide. Quem fez a denúncia também não decide sobre ela.
create function privado.pode_decidir(p_pessoa uuid, d privado.denuncias) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.operadores o where o.pessoa = p_pessoa)
    or (d.quem is distinct from p_pessoa and d.acusado <> p_pessoa and d.tipo <> 'grupo'
      and exists (select 1 from public.membros m join public.grupos g on g.id = m.grupo
        where m.grupo = d.grupo and m.pessoa = p_pessoa and m.saiu_em is null and (m.admin or g.todos_admin or g.criador = m.pessoa))
      and not exists (select 1 from public.membros m join public.grupos g on g.id = m.grupo
        where m.grupo = d.grupo and m.pessoa = d.acusado and m.saiu_em is null and (m.admin or g.todos_admin or g.criador = m.pessoa)))
$$;
create function privado.posso_decidir(d privado.denuncias) returns boolean language sql stable security definer set search_path = '' as $$
  select privado.pode_decidir(auth.uid(), d)
$$;

-- O que o app precisa saber para esconder: quem eu bloqueei (com nome, para desfazer), com quem há bloqueio e o que denunciei.
create function privado.minha_protecao() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'bloqueei', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome) order by p.nome), '[]') from public.bloqueios b join public.perfis p on p.id = b.bloqueado where b.quem = auth.uid()),
    'esconder', (select coalesce(jsonb_agg(distinct case when b.quem = auth.uid() then b.bloqueado else b.quem end), '[]') from public.bloqueios b where auth.uid() in (b.quem, b.bloqueado)),
    'denunciei', (select coalesce(jsonb_agg(d.alvo), '[]') from privado.denuncias d where d.quem = auth.uid() and d.tipo in ('trecho', 'comentario', 'foto')),
    'termos', (select a.versao from privado.aceites a where a.pessoa = auth.uid() order by a.quando desc limit 1),
    'cuido', exists (select 1 from privado.operadores o where o.pessoa = auth.uid()),
    'denuncias', (select coalesce(jsonb_agg(d.grupo), '[]') from privado.denuncias d where d.decidido_em is null and privado.posso_decidir(d))) -- uma por denúncia, para contar por grupo
$$;

-- As denúncias esperando a minha decisão. Quem denunciou não aparece.
create function privado.denuncias_abertas() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'grupo', d.grupo, 'nomeGrupo', g.nome, 'tipo', d.tipo, 'alvo', d.alvo, 'acusado', d.acusado, 'nome', p.nome,
    'motivo', d.motivo, 'detalhe', d.detalhe, 'copia', d.copia, 'quando', d.quando) order by d.quando), '[]')
  from privado.denuncias d join public.grupos g on g.id = d.grupo left join public.perfis p on p.id = d.acusado
  where auth.uid() is not null and d.decidido_em is null and privado.posso_decidir(d)
$$;

-- manter: fica como está. apagar: tira o conteúdo. remover: tira o conteúdo e a pessoa do grupo.
create function privado.decidir_denuncia(p_id uuid, p_decisao text) returns void language plpgsql security definer set search_path = '' as $$
declare d privado.denuncias;
begin
  select * into d from privado.denuncias where id = p_id for update;
  perform privado.exige(d.id is not null and privado.posso_decidir(d), 'Você não pode decidir esta denúncia.');
  perform privado.exige(d.decidido_em is null, 'Essa denúncia já foi decidida.');
  perform privado.exige(p_decisao in ('manter', 'apagar', 'remover'), 'Escolha uma decisão.');
  perform privado.exige(p_decisao <> 'apagar' or d.tipo not in ('pessoa', 'grupo'), 'Aqui não há o que apagar. Mantenha ou remova.');
  if p_decisao <> 'manter' then
    if d.tipo = 'trecho' then delete from public.trechos where id = d.alvo;
    elsif d.tipo = 'comentario' then delete from public.comentarios where id = d.alvo;
    elsif d.tipo = 'foto' then update public.leituras set foto = null where id = d.alvo and foto = d.copia;
    end if;
  end if;
  if p_decisao = 'remover' and d.tipo = 'grupo' then
    delete from public.grupos where id = d.grupo; return; -- leva a denúncia junto
  elsif p_decisao = 'remover' then
    perform privado.exige(not exists (select 1 from public.grupos where id = d.grupo and criador = d.acusado), 'Quem criou o grupo não pode ser removido dele. Apague o conteúdo ou decida sobre o grupo.');
    update public.membros set saiu_em = privado.agora(), admin = false where grupo = d.grupo and pessoa = d.acusado and saiu_em is null;
    update public.convites set codigo = privado.novo_codigo() where grupo = d.grupo;
  end if;
  update privado.denuncias set decisao = p_decisao, decidido_por = auth.uid(), decidido_em = privado.agora()
    where id = d.id or (tipo = d.tipo and alvo = d.alvo and grupo = d.grupo and decidido_em is null);
  -- A cópia do que foi denunciado não fica guardada para sempre.
  delete from privado.denuncias where decidido_em < privado.agora() - interval '90 days';
end $$;

-- A foto denunciada sai do armazenamento pela mão de quem decidiu, logo depois da decisão.
create function privado.foto_condenada(p_nome text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.denuncias d where d.tipo = 'foto' and d.copia = p_nome and d.decisao in ('apagar', 'remover') and d.decidido_por = (select auth.uid()))
$$;
create policy lectio_fotos_moderar_ver on storage.objects for select to authenticated using (bucket_id = 'fotos' and privado.foto_condenada(name));
create policy lectio_fotos_moderar_apagar on storage.objects for delete to authenticated using (bucket_id = 'fotos' and privado.foto_condenada(name));

/* ---------- termos ---------- */

create function privado.aceitar_termos(p_versao text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  insert into privado.aceites (pessoa, versao, quando) values (auth.uid(), p_versao, privado.agora()) on conflict do nothing;
end $$;

/* ---------- excluir a conta ---------- */

-- Para quem um grupo passa quando quem o criou vai embora: a mesma regra de "Sair do grupo".
create function privado.herdeiro(p_grupo uuid, p_pessoa uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select m.pessoa from public.membros m where m.grupo = p_grupo and m.pessoa <> p_pessoa and m.saiu_em is null order by m.admin desc, m.entrou_dia, m.pessoa limit 1
$$;

-- O que a tela de confirmação mostra antes de apagar.
create function privado.antes_de_excluir() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'leituras', (select count(*) from public.leituras where pessoa = auth.uid()),
    'fotos', (select count(*) from public.leituras where pessoa = auth.uid() and foto is not null),
    'trechos', (select count(*) from public.trechos where pessoa = auth.uid()),
    'trofeus', (select count(*) from public.trofeus where pessoa = auth.uid()),
    'grupos', (select coalesce(jsonb_agg(jsonb_build_object('nome', g.nome, 'passa', p.nome) order by g.nome), '[]')
      from public.grupos g left join public.perfis p on p.id = privado.herdeiro(g.id, auth.uid())
      where g.criador = auth.uid() and (p.id is not null or privado.sou_membro(g.id))))
$$;

-- Numa transação só: passa os grupos adiante e apaga a pessoa. Se algo falhar, nada muda.
-- Sem o primeiro passo, apagar quem criou um grupo apagaria o grupo inteiro, com os pontos de todo mundo.
create function privado.excluir_conta(p_pessoa uuid) returns void language plpgsql security definer set search_path = '' as $$
declare g record; v_novo uuid;
begin
  for g in select id from public.grupos where criador = p_pessoa order by id for update loop
    v_novo := privado.herdeiro(g.id, p_pessoa);
    if v_novo is not null then
      update public.grupos set criador = v_novo where id = g.id;
      update public.membros set admin = true where grupo = g.id and pessoa = v_novo;
    end if; -- sem ninguém mais, o grupo vai junto
  end loop;
  delete from auth.users where id = p_pessoa; -- leva perfil, livros, estante, leituras, trechos, comentários, troféus, aparelhos e sessões
end $$;

/* ---------- notificações e tela, na versão dos temas, com os bloqueios ---------- */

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
      and not exists (select 1 from public.leituras_fora f where f.leitura = l.id and f.grupo = g.id))
    and not exists (select 1 from public.bloqueios b where (b.quem = a.pessoa and b.bloqueado = p_autor) or (b.quem = p_autor and b.bloqueado = a.pessoa));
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

-- A denúncia nova avisa quem pode decidir, uma vez só. O texto não diz quem denunciou, nem de quem, nem o quê.
create function privado.preparar_aviso_denuncia(p_autor uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_grupo text; v_ids uuid[]; v_aparelhos jsonb;
begin
  with novas as (update privado.denuncias set avisada = true where quem = p_autor and not avisada and decidido_em is null returning id)
  select array_agg(id) into v_ids from novas;
  if v_ids is null then return null; end if;
  select jsonb_agg(jsonb_build_object('endereco', a.endereco, 'chave', a.chave, 'segredo', a.segredo)) into v_aparelhos
  from privado.aparelhos a where a.pessoa <> p_autor and exists (select 1 from privado.denuncias d where d.id = any (v_ids) and privado.pode_decidir(a.pessoa, d));
  if v_aparelhos is null then return null; end if;
  select string_agg(distinct g.nome, ', ') into v_grupo from privado.denuncias d join public.grupos g on g.id = d.grupo where d.id = any (v_ids);
  return jsonb_build_object('titulo', 'Denúncia para ver', 'corpo', 'No grupo ' || v_grupo || '. Toque para decidir.', 'etiqueta', 'denuncia', 'abre', 'denuncias', 'aparelhos', v_aparelhos,
    'selos', (select coalesce(jsonb_object_agg(s.origem, s.selo), '{}') from privado.selos s where s.vence > privado.agora() + interval '1 hour'));
end $$;
create function public.preparar_aviso_denuncia(p_autor uuid) returns jsonb language sql volatile security invoker set search_path = '' as 'select privado.preparar_aviso_denuncia($1)';
revoke all on function privado.preparar_aviso_denuncia(uuid), public.preparar_aviso_denuncia(uuid) from public, anon, authenticated;
grant execute on function privado.preparar_aviso_denuncia(uuid), public.preparar_aviso_denuncia(uuid) to service_role;

/* ---------- portas de entrada ---------- */

do $$
declare f record; v_app text[] := array['bloquear', 'desbloquear', 'minha_protecao', 'denunciar', 'denuncias_abertas', 'decidir_denuncia', 'aceitar_termos', 'antes_de_excluir'];
begin
  for f in select p.oid, p.proname, pg_get_function_arguments(p.oid) as args, pg_get_function_identity_arguments(p.oid) as ident, pg_get_function_result(p.oid) as volta,
             (select string_agg('$' || n, ', ') from generate_series(1, p.pronargs) n) as passa,
             case when p.proname = 'excluir_conta' then 'service_role' else 'authenticated' end as papel
           from pg_proc p where p.pronamespace = 'privado'::regnamespace
             and p.proname = any (v_app || array['excluir_conta', 'ha_bloqueio', 'denunciei', 'pode_decidir', 'posso_decidir', 'foto_condenada', 'herdeiro']) loop
    execute format('revoke all on function privado.%I(%s) from public, anon, authenticated', f.proname, f.ident);
    -- As regras de leitura chamam estas três com a conta de quem usa o app.
    if f.proname in ('ha_bloqueio', 'denunciei', 'foto_condenada') then execute format('grant execute on function privado.%I(%s) to authenticated', f.proname, f.ident); end if;
    if f.proname = any (v_app || 'excluir_conta'::text) then
      execute format('grant execute on function privado.%I(%s) to %I', f.proname, f.ident, f.papel);
      execute format('create function public.%I(%s) returns %s language sql volatile security invoker set search_path = '''' as %L',
        f.proname, f.args, f.volta, format('select privado.%I(%s)', f.proname, coalesce(f.passa, '')));
      execute format('revoke all on function public.%I(%s) from public, anon, authenticated, service_role', f.proname, f.ident);
      execute format('grant execute on function public.%I(%s) to %I', f.proname, f.ident, f.papel);
    end if;
  end loop;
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
      select coalesce(jsonb_agg(jsonb_build_object('quem', t.pessoa, 'desafio', x.nome, 'desafioId', x.id, 'dia', t.dia,
        'trofeu', jsonb_build_object('medalha', x.medalha, 'metal', x.metal, 'fita', x.fita, 'frase', x.frase)) order by t.dia desc), '[]')
      from public.trofeus t join public.desafios x on x.id = t.desafio where t.pessoa = v_eu or x.grupo = g.id)
  );
end $$;
