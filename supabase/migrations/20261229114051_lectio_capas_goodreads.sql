-- Capa de verdade para os livros trazidos do Goodreads, também os que já estão na estante. A função "buscar-livros" procura no catálogo, em nome da
-- pessoa, e só guarda quando não há dúvida de que é o mesmo livro. Cada livro é procurado uma vez. Páginas, listas e leituras não mudam.

create table privado.capas (
  livro uuid primary key references public.livros (id) on delete cascade,
  isbn text check (isbn ~ '^([0-9]{9}[0-9X]|[0-9]{13})$'),
  buscada_em timestamptz -- vazio: ainda não procurada
);
alter table privado.capas enable row level security;
revoke all on privado.capas from public, anon, authenticated;

-- Os próximos da fila, primeiro os que a pessoa está lendo ou vai ler, e quantos faltam ao todo.
create function privado.capas_a_buscar() returns jsonb language sql stable security definer set search_path = '' as $$
  with faltam as (
    select b.id, b.titulo, b.autor, c.isbn, e.lista, e.ordem
    from public.livros b join public.estante e on e.livro = b.id and e.pessoa = b.criado_por left join privado.capas c on c.livro = b.id
    where b.criado_por = auth.uid() and b.google_id like 'goodreads:%' and b.capa_url is null and c.buscada_em is null)
  select jsonb_build_object('faltam', (select count(*) from faltam), 'livros', coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'titulo', f.titulo, 'autor', f.autor, 'isbn', f.isbn) order by f.n)
    from (select *, row_number() over (order by array_position(array['lendo', 'fila', 'quero', 'terminei', 'nao'], lista), case when lista = 'terminei' then -ordem else ordem end, id) as n from faltam order by n limit 4) f), '[]'))
$$;

-- Guarda a capa achada, ou só que já foi procurada. Vale para livro meu, vindo do Goodreads e ainda sem capa.
create function privado.guardar_capa(p_livro uuid, p_capa text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(exists (select 1 from public.livros where id = p_livro and criado_por = auth.uid() and google_id like 'goodreads:%'), 'Livro não encontrado.');
  perform privado.exige(p_capa is null or (p_capa like 'https://covers.openlibrary.org/%' and char_length(p_capa) <= 500), 'Capa desconhecida.');
  update public.livros set capa_url = p_capa where id = p_livro and capa_url is null and p_capa is not null;
  insert into privado.capas (livro, buscada_em) values (p_livro, privado.agora()) on conflict (livro) do update set buscada_em = excluded.buscada_em;
end $$;

create or replace function privado.importar_livros(p_livros jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := auth.uid(); v_n integer;
begin
  perform privado.exige(v_eu is not null, 'Entre na sua conta.');
  perform privado.exige(jsonb_typeof(p_livros) = 'array' and jsonb_array_length(p_livros) between 1 and 500, 'Mande de 1 a 500 livros por vez.');
  perform privado.exige((select count(*) from public.livros where criado_por = v_eu) + jsonb_array_length(p_livros) <= 10000, 'Sua estante chegou ao limite de livros.');
  perform privado.exige(not exists (select 1 from jsonb_array_elements(p_livros) j where (
      j ->> 'id' ~ '^[0-9]{1,20}$' and char_length(btrim(j ->> 'titulo')) between 1 and 200 and char_length(coalesce(j ->> 'autor', '')) <= 200
      and j ->> 'lista' in ('lendo', 'quero', 'terminei', 'nao') and coalesce(j ->> 'paginas', '1') ~ '^[0-9]{1,5}$' and coalesce(j ->> 'pagina', '0') ~ '^[0-9]{1,5}$'
      and coalesce(j ->> 'isbn', '0000000000') ~ '^([0-9]{9}[0-9X]|[0-9]{13})$'
      and coalesce(j ->> 'quando', '2000-01-01') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|1[0-9]|2[0-8])$') is not true), 'O arquivo tem um livro que não consegui entender.');

  insert into public.livros (criado_por, titulo, autor, google_id)
  select v_eu, btrim(j ->> 'titulo'), btrim(coalesce(j ->> 'autor', '')), 'goodreads:' || (j ->> 'id') from jsonb_array_elements(p_livros) j
  on conflict (criado_por, google_id) do nothing;
  -- O ISBN só serve para achar a capa da edição certa.
  insert into privado.capas (livro, isbn)
  select distinct on (b.id) b.id, j ->> 'isbn' from jsonb_array_elements(p_livros) j join public.livros b on b.criado_por = v_eu and b.google_id = 'goodreads:' || (j ->> 'id')
  where j ->> 'isbn' is not null and b.capa_url is null on conflict (livro) do nothing;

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

create function public.capas_a_buscar() returns jsonb language sql stable security invoker set search_path = '' as 'select privado.capas_a_buscar()';
create function public.guardar_capa(p_livro uuid, p_capa text default null) returns void language sql volatile security invoker set search_path = '' as 'select privado.guardar_capa($1, $2)';
revoke all on function privado.capas_a_buscar(), privado.guardar_capa(uuid, text), public.capas_a_buscar(), public.guardar_capa(uuid, text) from public, anon;
grant execute on function privado.capas_a_buscar(), privado.guardar_capa(uuid, text), public.capas_a_buscar(), public.guardar_capa(uuid, text) to authenticated;
