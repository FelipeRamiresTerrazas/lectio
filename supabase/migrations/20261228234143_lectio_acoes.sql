/* ---------- conta ---------- */

create function privado.novo_perfil() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := btrim(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nome'), ''), nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1), 'Leitor'));
  v_cores text[] := array['#ffd93b', '#8fd0d2', '#f3a38c', '#f4b9cb', '#c9b8ee', '#efe0c6', '#9fc3e8', '#b5d99c'];
begin
  insert into public.perfis (id, nome, cor)
  values (new.id, coalesce(nullif(btrim(left(v_nome, 40)), ''), 'Leitor'), v_cores[1 + (('x' || substr(replace(new.id::text, '-', ''), 1, 6))::bit(24)::integer % 8)]);
  return new;
end $$;
create trigger lectio_novo_perfil after insert on auth.users for each row execute function privado.novo_perfil();

create function privado.salvar_perfil(p_nome text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(char_length(btrim(p_nome)) between 1 and 40, 'O nome precisa ter de 1 a 40 letras.');
  update public.perfis set nome = btrim(p_nome) where id = auth.uid();
end $$;

/* ---------- livros e estante ---------- */

create function privado.salvar_livro(p_titulo text, p_autor text, p_google_id text default null, p_capa_url text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  perform privado.exige(char_length(btrim(p_titulo)) between 1 and 200, 'Falta o título.');
  if p_google_id is not null then
    select id into v_id from public.livros where criado_por = auth.uid() and google_id = p_google_id;
    if found then return v_id; end if;
  end if;
  insert into public.livros (criado_por, titulo, autor, google_id, capa_url)
  values (auth.uid(), btrim(p_titulo), left(btrim(coalesce(p_autor, '')), 200), p_google_id,
          case when p_capa_url like 'https://books.google.com/%' then left(p_capa_url, 500) end)
  returning id into v_id;
  return v_id;
end $$;

-- Põe ou move um livro de lista. p_pagina serve para quem já começou o livro antes de usar o app: não vira leitura.
create function privado.guardar_livro(p_livro uuid, p_lista text, p_paginas integer default null, p_pagina integer default null) returns void language plpgsql security definer set search_path = '' as $$
declare e public.estante; v_total integer; v_pag integer; v_ordem integer;
begin
  perform privado.exige(p_lista in ('lendo', 'fila', 'quero', 'terminei', 'nao'), 'Lista desconhecida.');
  select * into e from public.estante where pessoa = auth.uid() and livro = p_livro for update;
  if not found then
    perform privado.exige(exists (select 1 from public.livros where id = p_livro and criado_por = auth.uid()), 'Livro não encontrado.');
  end if;
  v_total := coalesce(p_paginas, e.paginas);
  perform privado.exige(v_total between 1 and 20000, 'Informe o número de páginas.');
  v_pag := case when p_lista = 'terminei' then v_total
                when p_pagina is not null then p_pagina
                when e.lista = 'terminei' then 0
                else coalesce(e.pagina_atual, 0) end;
  perform privado.exige(v_pag between 0 and v_total, 'A página atual passa do fim do livro.');
  v_ordem := case when e.lista = p_lista then e.ordem
                  else (select coalesce(max(ordem), 0) + 1 from public.estante where pessoa = auth.uid() and lista = p_lista) end;
  insert into public.estante (pessoa, livro, lista, paginas, pagina_atual, ordem, atualizado_em)
  values (auth.uid(), p_livro, p_lista, v_total, v_pag, v_ordem, privado.agora())
  on conflict (pessoa, livro) do update set lista = excluded.lista, paginas = excluded.paginas,
    pagina_atual = excluded.pagina_atual, ordem = excluded.ordem, atualizado_em = excluded.atualizado_em;
end $$;

create function privado.tirar_livro(p_livro uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.estante where pessoa = auth.uid() and livro = p_livro
$$;

create function privado.ordenar_fila(p_livros uuid[]) returns void language sql security definer set search_path = '' as $$
  update public.estante e set ordem = o.n
  from unnest(p_livros) with ordinality o (livro, n)
  where e.pessoa = auth.uid() and e.livro = o.livro and e.lista = 'fila'
$$;

/* ---------- leituras ---------- */

-- p_id vem do aparelho, para uma leitura guardada sem internet poder ser reenviada sem duplicar.
-- A página inicial é a que está na estante, nunca a que o navegador diz. O aparelho manda há quantos segundos a leitura foi
-- feita, e não a hora: assim um celular com o relógio errado não muda o dia. Vale por até 48 horas.
create function privado.registrar_leitura(p_id uuid, p_livro uuid, p_ate integer, p_segundos_atras integer default 0, p_foto text default null) returns void language plpgsql security definer set search_path = '' as $$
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
  update public.estante set pagina_atual = p_ate, atualizado_em = v_agora,
    lista = case when p_ate = e.paginas then 'terminei' else 'lendo' end,
    ordem = case when e.lista = 'lendo' and p_ate < e.paginas then e.ordem
                 else (select coalesce(max(x.ordem), 0) + 1 from public.estante x where x.pessoa = auth.uid() and x.lista = case when p_ate = e.paginas then 'terminei' else 'lendo' end) end
  where pessoa = auth.uid() and livro = p_livro;
end $$;

create function privado.apagar_leitura(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l public.leituras;
begin
  select * into l from public.leituras where id = p_id and pessoa = auth.uid() for update;
  perform privado.exige(found, 'Leitura não encontrada.');
  perform privado.exige(not exists (select 1 from public.anulacoes where leitura = p_id), 'Uma leitura anulada fica visível para o grupo e não pode ser apagada.');
  delete from public.leituras where id = p_id;
  update public.estante set pagina_atual = l.de, lista = case when lista = 'terminei' then 'lendo' else lista end
  where pessoa = l.pessoa and livro = l.livro and pagina_atual = l.ate;
end $$;

create function privado.anular_leitura(p_leitura uuid, p_grupo uuid, p_motivo text default '') returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(privado.sou_admin(p_grupo), 'Só um admin pode anular leituras.');
  perform privado.exige(exists (
    select 1 from public.leituras l join public.membros m on m.pessoa = l.pessoa and m.grupo = p_grupo and m.saiu_em is null
    join public.grupos g on g.id = p_grupo
    where l.id = p_leitura and (l.lida_em at time zone g.fuso)::date >= m.entrou_dia), 'Leitura não encontrada neste grupo.');
  insert into public.anulacoes (leitura, grupo, por, motivo, quando)
  values (p_leitura, p_grupo, auth.uid(), left(btrim(coalesce(p_motivo, '')), 140), privado.agora())
  on conflict do nothing;
end $$;

create function privado.restaurar_leitura(p_leitura uuid, p_grupo uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(privado.sou_admin(p_grupo), 'Só um admin pode restaurar leituras.');
  delete from public.anulacoes where leitura = p_leitura and grupo = p_grupo;
end $$;

/* ---------- grupos ---------- */

create function privado.novo_codigo() returns text language sql volatile set search_path = '' as $$
  select substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
$$;

create function privado.criar_grupo(p_nome text, p_fuso text default 'America/Sao_Paulo') returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  perform privado.exige(char_length(btrim(p_nome)) between 1 and 40, 'O nome do grupo precisa ter de 1 a 40 letras.');
  perform privado.exige(exists (select 1 from pg_catalog.pg_timezone_names where name = p_fuso), 'Fuso horário desconhecido.');
  perform privado.exige((select count(*) from public.grupos where criador = auth.uid()) < 20, 'Você já criou 20 grupos.');
  insert into public.grupos (nome, fuso, criador) values (btrim(p_nome), p_fuso, auth.uid()) returning id into v_id;
  insert into public.membros (grupo, pessoa, admin, entrou_dia) values (v_id, auth.uid(), true, privado.hoje(v_id));
  insert into public.convites (grupo, codigo) values (v_id, privado.novo_codigo());
  return v_id;
end $$;

create function privado.renomear_grupo(p_grupo uuid, p_nome text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(privado.sou_admin(p_grupo), 'Só um admin pode mudar o nome.');
  perform privado.exige(char_length(btrim(p_nome)) between 1 and 40, 'O nome do grupo precisa ter de 1 a 40 letras.');
  update public.grupos set nome = btrim(p_nome) where id = p_grupo;
end $$;

-- O que a pessoa vê antes de aceitar: só com o código em mãos e com conta aberta.
create function privado.ver_convite(p_codigo text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  select jsonb_build_object('grupo', g.id, 'nome', g.nome, 'criador', p.nome,
    'pessoas', (select count(*) from public.membros m where m.grupo = g.id and m.saiu_em is null),
    'ja_estou', privado.sou_membro(g.id)) into v
  from public.convites c join public.grupos g on g.id = c.grupo join public.perfis p on p.id = g.criador
  where c.codigo = lower(btrim(p_codigo));
  perform privado.exige(v is not null, 'Este convite não vale mais. Peça um novo a quem convidou você.');
  return v;
end $$;

create function privado.entrar_no_grupo(p_codigo text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_grupo uuid;
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  select grupo into v_grupo from public.convites where codigo = lower(btrim(p_codigo));
  perform privado.exige(found, 'Este convite não vale mais. Peça um novo a quem convidou você.');
  if privado.sou_membro(v_grupo) then return v_grupo; end if;
  perform 1 from public.grupos where id = v_grupo for update;
  perform privado.exige((select count(*) from public.membros where grupo = v_grupo and saiu_em is null) < 50, 'Este grupo já tem 50 pessoas.');
  -- Quem saiu e volta mantém o dia em que entrou da primeira vez, e com ele os pontos.
  insert into public.membros (grupo, pessoa, entrou_dia) values (v_grupo, auth.uid(), privado.hoje(v_grupo))
  on conflict (grupo, pessoa) do update set saiu_em = null, admin = false;
  return v_grupo;
end $$;

create function privado.trocar_convite(p_grupo uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v text := privado.novo_codigo();
begin
  perform privado.exige(privado.sou_admin(p_grupo), 'Só um admin pode trocar o convite.');
  update public.convites set codigo = v where grupo = p_grupo;
  return v;
end $$;

create function privado.definir_admin(p_grupo uuid, p_pessoa uuid, p_admin boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(privado.sou_criador(p_grupo), 'Só quem criou o grupo escolhe os admins.');
  perform privado.exige(p_pessoa <> auth.uid(), 'Quem criou o grupo é sempre admin.');
  update public.membros set admin = p_admin where grupo = p_grupo and pessoa = p_pessoa and saiu_em is null;
  perform privado.exige(found, 'Essa pessoa não está no grupo.');
end $$;

create function privado.definir_todos_admins(p_grupo uuid, p_todos boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(privado.sou_criador(p_grupo), 'Só quem criou o grupo escolhe os admins.');
  update public.grupos set todos_admin = p_todos where id = p_grupo;
end $$;

-- Remover também troca o convite, para a pessoa não voltar pelo link antigo.
create function privado.remover_pessoa(p_grupo uuid, p_pessoa uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(privado.sou_admin(p_grupo), 'Só um admin pode remover pessoas.');
  perform privado.exige(p_pessoa <> auth.uid(), 'Para sair do grupo, use Sair do grupo.');
  perform privado.exige(not exists (select 1 from public.grupos where id = p_grupo and criador = p_pessoa), 'Quem criou o grupo não pode ser removido.');
  update public.membros set saiu_em = privado.agora(), admin = false where grupo = p_grupo and pessoa = p_pessoa and saiu_em is null;
  perform privado.exige(found, 'Essa pessoa não está no grupo.');
  update public.convites set codigo = privado.novo_codigo() where grupo = p_grupo;
end $$;

-- Se quem sai criou o grupo, ele passa para um admin ou, sem outro admin, para quem entrou primeiro.
create function privado.sair_do_grupo(p_grupo uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_novo uuid;
begin
  perform privado.exige(privado.sou_membro(p_grupo), 'Você não está neste grupo.');
  if privado.sou_criador(p_grupo) then
    select pessoa into v_novo from public.membros where grupo = p_grupo and pessoa <> auth.uid() and saiu_em is null
    order by admin desc, entrou_dia, pessoa limit 1;
    if found then
      update public.grupos set criador = v_novo where id = p_grupo;
      update public.membros set admin = true where grupo = p_grupo and pessoa = v_novo;
    end if;
  end if;
  update public.membros set saiu_em = privado.agora(), admin = false where grupo = p_grupo and pessoa = auth.uid();
end $$;

/* ---------- desafio e troféu ---------- */

-- Meta, vezes por semana e duração só mudam antes de o desafio começar.
create function privado.salvar_desafio(p_grupo uuid, p_nome text, p_meta integer, p_freq integer, p_semanas integer, p_medalha text, p_metal text, p_fita text, p_frase text, p_desafio uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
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
    perform privado.exige(found, 'Meta e pontuação travam quando o desafio começa.');
  end if;
  return v_id;
end $$;

create function privado.salvar_trofeu(p_desafio uuid, p_medalha text, p_metal text, p_fita text, p_frase text) returns void language plpgsql security definer set search_path = '' as $$
declare d public.desafios;
begin
  select * into d from public.desafios where id = p_desafio;
  perform privado.exige(found and privado.sou_admin(d.grupo), 'Só um admin monta o troféu.');
  perform privado.exige(d.encerrado_em is null and d.cancelado_em is null
    and (d.inicio is null or d.inicio + d.semanas * 7 > privado.hoje(d.grupo)), 'Esse troféu já foi entregue.');
  update public.desafios set medalha = p_medalha, metal = p_metal, fita = p_fita, frase = btrim(p_frase) where id = p_desafio;
end $$;

create function privado.comecar_desafio(p_desafio uuid, p_nesta_semana boolean) returns date language plpgsql security definer set search_path = '' as $$
declare d public.desafios; v_hoje date; v_segunda date;
begin
  select * into d from public.desafios where id = p_desafio for update;
  perform privado.exige(found and privado.sou_admin(d.grupo), 'Só um admin começa o desafio.');
  perform privado.exige(d.inicio is null, 'Esse desafio já tem data.');
  perform privado.encerrar_vencidos(d.grupo);
  perform privado.exige(not exists (select 1 from public.desafios x where x.grupo = d.grupo and x.inicio is not null and x.encerrado_em is null and x.cancelado_em is null), 'O desafio atual ainda não terminou.');
  v_hoje := privado.hoje(d.grupo);
  v_segunda := v_hoje - (extract(isodow from v_hoje)::integer - 1) + case when p_nesta_semana then 0 else 7 end;
  -- Um desafio encerrado nesta mesma semana não pode dividir a semana com o novo.
  perform privado.exige(not exists (select 1 from public.desafios x where x.grupo = d.grupo and x.encerrado_em is not null and x.inicio + x.semanas * 7 > v_segunda), 'Esta semana já foi do desafio anterior.');
  update public.desafios set inicio = v_segunda where id = p_desafio;
  return v_segunda;
end $$;

create function privado.cancelar_desafio(p_desafio uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d public.desafios;
begin
  select * into d from public.desafios where id = p_desafio for update;
  perform privado.exige(found and privado.sou_admin(d.grupo), 'Só um admin cancela o desafio.');
  perform privado.exige(d.encerrado_em is null and (d.inicio is null or d.inicio + d.semanas * 7 > privado.hoje(d.grupo)), 'Esse desafio já terminou.');
  if d.inicio is null then delete from public.desafios where id = p_desafio;
  else update public.desafios set cancelado_em = privado.agora() where id = p_desafio; end if;
end $$;

/* ---------- mural ---------- */

create function privado.publicar_trecho(p_id uuid, p_grupo uuid, p_livro uuid, p_trecho text, p_pagina integer default null, p_texto text default '') returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(privado.sou_membro(p_grupo), 'Você não está neste grupo.');
  perform privado.exige(exists (select 1 from public.livros where id = p_livro and criado_por = auth.uid()), 'Livro não encontrado.');
  perform privado.exige(char_length(btrim(p_trecho)) between 1 and 600, 'O trecho precisa ter de 1 a 600 letras.');
  insert into public.trechos (id, grupo, pessoa, livro, pagina, trecho, texto, quando)
  values (p_id, p_grupo, auth.uid(), p_livro, nullif(greatest(p_pagina, 0), 0), btrim(p_trecho), left(btrim(coalesce(p_texto, '')), 300), privado.agora())
  on conflict (id) do nothing;
end $$;

create function privado.apagar_trecho(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.trechos t where t.id = p_id and ((t.pessoa = auth.uid() and privado.sou_membro(t.grupo)) or privado.sou_admin(t.grupo));
  perform privado.exige(found, 'Você não pode apagar este trecho.');
end $$;

create function privado.comentar(p_trecho uuid, p_texto text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(exists (select 1 from public.trechos t where t.id = p_trecho and privado.sou_membro(t.grupo)), 'Trecho não encontrado.');
  perform privado.exige(char_length(btrim(p_texto)) between 1 and 300, 'O comentário precisa ter de 1 a 300 letras.');
  insert into public.comentarios (trecho, pessoa, texto, quando) values (p_trecho, auth.uid(), btrim(p_texto), privado.agora());
end $$;

create function privado.apagar_comentario(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.comentarios c using public.trechos t
  where c.id = p_id and t.id = c.trecho and ((c.pessoa = auth.uid() and privado.sou_membro(t.grupo)) or privado.sou_admin(t.grupo));
  perform privado.exige(found, 'Você não pode apagar este comentário.');
end $$;

create function privado.marcar_trecho(p_trecho uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(exists (select 1 from public.trechos t where t.id = p_trecho and privado.sou_membro(t.grupo)), 'Trecho não encontrado.');
  delete from public.marcas where trecho = p_trecho and pessoa = auth.uid();
  if not found then insert into public.marcas (trecho, pessoa) values (p_trecho, auth.uid()); end if;
end $$;

/* ---------- a tela inteira numa chamada só ---------- */

-- Roda com as permissões de quem chama: tudo aqui passa pelas regras de leitura acima.
create function public.carregar(p_grupo uuid default null) returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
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
    'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome) order by x.nome), '[]')
               from public.grupos x join public.membros m on m.grupo = x.id where m.pessoa = v_eu and m.saiu_em is null),
    'grupo', case when g.id is not null then jsonb_build_object('id', g.id, 'nome', g.nome, 'fuso', g.fuso, 'criador', g.criador,
      'todosAdmin', g.todos_admin, 'convite', (select c.codigo from public.convites c where c.grupo = g.id)) end,
    'pessoas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'cor', p.cor,
        'ativo', m.saiu_em is null, 'admin', m.admin, 'livro', b.livro, 'pag', b.pagina_atual, 'total', b.paginas,
        'pontos', coalesce(r.pontos, '[]'), 'seq', coalesce(s.semanas, 0)) order by p.nome), '[]')
      from public.membros m join public.perfis p on p.id = m.pessoa
      left join lateral (select e.livro, e.pagina_atual, e.paginas from public.estante e
        where e.pessoa = p.id and e.lista = 'lendo' order by e.atualizado_em desc limit 1) b on true
      left join (select t.pessoa, jsonb_agg(t.pontos order by t.semana) as pontos from privado.placar(d.id) t group by t.pessoa) r on r.pessoa = p.id
      left join privado.sequencias(g.id) s on s.pessoa = p.id
      where m.grupo = g.id),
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
        'conta', m.grupo is not null,
        'anulada', case when a.leitura is not null then jsonb_build_object('por', a.por, 'motivo', a.motivo) end) order by l.lida_em desc), '[]')
      from public.leituras l
      left join public.membros m on m.grupo = g.id and m.pessoa = l.pessoa and m.saiu_em is null and (l.lida_em at time zone v_fuso)::date >= m.entrou_dia
      left join public.anulacoes a on a.leitura = l.id and a.grupo = g.id
      where l.lida_em >= (v_desde::timestamp at time zone v_fuso) and (l.pessoa = v_eu or m.grupo is not null)),
    'minhasPaginas', (select coalesce(sum(l.paginas), 0) from public.leituras l where l.pessoa = v_eu),
    'estante', (select coalesce(jsonb_agg(jsonb_build_object('livro', e.livro, 'lista', e.lista, 'pag', e.pagina_atual, 'total', e.paginas, 'quando', e.atualizado_em)
      order by e.ordem, e.atualizado_em), '[]') from public.estante e where e.pessoa = v_eu),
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

/* ---------- portas de entrada ---------- */

-- Para cada função de gravação de "privado", uma de mesmo nome e mesmos argumentos em "public", sem privilégio próprio.
do $$
declare f record; v_nomes text[] := array[
  'salvar_perfil', 'salvar_livro', 'guardar_livro', 'tirar_livro', 'ordenar_fila',
  'registrar_leitura', 'apagar_leitura', 'anular_leitura', 'restaurar_leitura',
  'criar_grupo', 'renomear_grupo', 'ver_convite', 'entrar_no_grupo', 'trocar_convite', 'definir_admin', 'definir_todos_admins', 'remover_pessoa', 'sair_do_grupo',
  'salvar_desafio', 'salvar_trofeu', 'comecar_desafio', 'cancelar_desafio',
  'publicar_trecho', 'apagar_trecho', 'comentar', 'apagar_comentario', 'marcar_trecho'];
begin
  for f in select p.oid, p.proname, pg_get_function_arguments(p.oid) as args, pg_get_function_identity_arguments(p.oid) as ident,
             pg_get_function_result(p.oid) as volta, (select string_agg('$' || n, ', ') from generate_series(1, p.pronargs) n) as passa
           from pg_proc p where p.pronamespace = 'privado'::regnamespace loop
    execute format('revoke all on function privado.%I(%s) from public, anon', f.proname, f.ident);
    execute format('grant execute on function privado.%I(%s) to authenticated', f.proname, f.ident);
    if f.proname = any (v_nomes) then
      execute format('create function public.%I(%s) returns %s language sql volatile security invoker set search_path = '''' as %L',
        f.proname, f.args, f.volta, format('select privado.%I(%s)', f.proname, f.passa));
      execute format('revoke all on function public.%I(%s) from public, anon', f.proname, f.ident);
      execute format('grant execute on function public.%I(%s) to authenticated', f.proname, f.ident);
    end if;
  end loop;
end $$;
revoke all on function public.carregar(uuid) from public, anon;
grant execute on function public.carregar(uuid) to authenticated;
revoke all on function privado.novo_perfil() from authenticated;

