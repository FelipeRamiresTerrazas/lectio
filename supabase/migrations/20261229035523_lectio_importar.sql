-- Trazer do Goodreads: vários livros de uma vez, sem leitura nenhuma. Sem leitura não há ponto, Day streak nem notificação.

-- O arquivo às vezes vem sem o número de páginas. O livro entra assim mesmo e a pessoa informa quando for ler: só "Lendo" exige páginas.
alter table public.estante alter column paginas drop not null;
alter table public.estante add constraint estante_lendo_tem_paginas check (paginas is not null or lista <> 'lendo');

create or replace function privado.guardar_livro(p_livro uuid, p_lista text, p_paginas integer default null, p_pagina integer default null) returns void language plpgsql security definer set search_path = '' as $$
declare e public.estante; v_total integer; v_pag integer; v_ordem integer;
begin
  perform privado.exige(p_lista in ('lendo', 'fila', 'quero', 'terminei', 'nao'), 'Lista desconhecida.');
  select * into e from public.estante where pessoa = auth.uid() and livro = p_livro for update;
  if not found then
    perform privado.exige(exists (select 1 from public.livros where id = p_livro and criado_por = auth.uid()), 'Livro não encontrado.');
  end if;
  v_total := coalesce(p_paginas, e.paginas);
  -- Só um livro que já estava na estante sem páginas pode continuar sem elas, e nunca em "Lendo".
  perform privado.exige(coalesce(v_total between 1 and 20000, e.livro is not null and p_lista <> 'lendo'), 'Informe o número de páginas.');
  v_pag := case when p_lista = 'terminei' then coalesce(v_total, 0)
                when p_pagina is not null then p_pagina
                when e.lista = 'terminei' then 0
                else coalesce(e.pagina_atual, 0) end;
  perform privado.exige(v_pag between 0 and coalesce(v_total, 0), 'A página atual passa do fim do livro.');
  v_ordem := case when e.lista = p_lista then e.ordem
                  else (select coalesce(max(ordem), 0) + 1 from public.estante where pessoa = auth.uid() and lista = p_lista) end;
  insert into public.estante (pessoa, livro, lista, paginas, pagina_atual, ordem, atualizado_em)
  values (auth.uid(), p_livro, p_lista, v_total, v_pag, v_ordem, privado.agora())
  on conflict (pessoa, livro) do update set lista = excluded.lista, paginas = excluded.paginas,
    pagina_atual = excluded.pagina_atual, ordem = excluded.ordem, atualizado_em = excluded.atualizado_em;
end $$;

-- p_livros: [{id, titulo, autor, lista, paginas, pagina, quando}], na ordem em que devem aparecer. O id é o do livro no Goodreads: trazer o mesmo arquivo
-- outra vez não repete nada, e o que já está na estante fica como está. Devolve quantos entraram.
create function privado.importar_livros(p_livros jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := auth.uid(); v_n integer;
begin
  perform privado.exige(v_eu is not null, 'Entre na sua conta.');
  perform privado.exige(jsonb_typeof(p_livros) = 'array' and jsonb_array_length(p_livros) between 1 and 500, 'Mande de 1 a 500 livros por vez.');
  perform privado.exige((select count(*) from public.livros where criado_por = v_eu) + jsonb_array_length(p_livros) <= 10000, 'Sua estante chegou ao limite de livros.');
  perform privado.exige(not exists (select 1 from jsonb_array_elements(p_livros) j where (
      j ->> 'id' ~ '^[0-9]{1,20}$' and char_length(btrim(j ->> 'titulo')) between 1 and 200 and char_length(coalesce(j ->> 'autor', '')) <= 200
      and j ->> 'lista' in ('lendo', 'quero', 'terminei', 'nao') and coalesce(j ->> 'paginas', '1') ~ '^[0-9]{1,5}$' and coalesce(j ->> 'pagina', '0') ~ '^[0-9]{1,5}$'
      and coalesce(j ->> 'quando', '2000-01-01') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|1[0-9]|2[0-8])$') is not true), 'O arquivo tem um livro que não consegui entender.');

  insert into public.livros (criado_por, titulo, autor, google_id)
  select v_eu, btrim(j ->> 'titulo'), btrim(coalesce(j ->> 'autor', '')), 'goodreads:' || (j ->> 'id') from jsonb_array_elements(p_livros) j
  on conflict (criado_por, google_id) do nothing;

  -- Nas listas em ordem, os importados ficam depois dos que já estavam. "Terminei" mostra o maior número primeiro, por isso conta para baixo.
  insert into public.estante (pessoa, livro, lista, paginas, pagina_atual, ordem, atualizado_em)
  select v_eu, b.id, x.lista, x.paginas, case when x.lista = 'terminei' then coalesce(x.paginas, 0) when x.lista = 'lendo' then x.pagina else 0 end,
    case when x.lista = 'terminei' then (select coalesce(min(e.ordem), 0) from public.estante e where e.pessoa = v_eu and e.lista = 'terminei') - x.n
         else (select coalesce(max(e.ordem), 0) from public.estante e where e.pessoa = v_eu and e.lista = x.lista) + x.n end,
    least(coalesce(x.quando, privado.agora() - interval '1 day'), privado.agora() - interval '1 day') -- o livro que a pessoa já lia aqui continua sendo o da vez
  from (select distinct on (j ->> 'id') j ->> 'id' as id, j ->> 'lista' as lista, (j ->> 'paginas')::integer as paginas, coalesce((j ->> 'pagina')::integer, 0) as pagina,
          (j ->> 'quando')::date::timestamptz as quando, n::integer as n
        from jsonb_array_elements(p_livros) with ordinality t (j, n) order by j ->> 'id', n) x
  join public.livros b on b.criado_por = v_eu and b.google_id = 'goodreads:' || x.id
  on conflict (pessoa, livro) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
exception when check_violation or not_null_violation then
  raise exception 'Confira as páginas dos livros que você está lendo.' using errcode = 'P0001';
end $$;
create function public.importar_livros(p_livros jsonb) returns integer language sql volatile security invoker set search_path = '' as 'select privado.importar_livros($1)';
revoke all on function privado.importar_livros(jsonb), public.importar_livros(jsonb) from public, anon;
grant execute on function privado.importar_livros(jsonb), public.importar_livros(jsonb) to authenticated;
