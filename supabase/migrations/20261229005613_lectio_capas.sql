-- Aceita também as capas do Open Library, o catálogo aberto usado enquanto não há chave do Google. O código do livro lá começa com "ol:",
-- então nunca se confunde com um do Google.
alter table public.livros drop constraint livros_capa_url_check;
alter table public.livros add constraint livros_capa_url_check check ((capa_url like 'https://books.google.com/%' or capa_url like 'https://covers.openlibrary.org/%') and char_length(capa_url) <= 500);

create or replace function privado.salvar_livro(p_titulo text, p_autor text, p_google_id text default null, p_capa_url text default null) returns uuid language plpgsql security definer set search_path = '' as $$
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
          case when p_capa_url like 'https://books.google.com/%' or p_capa_url like 'https://covers.openlibrary.org/%' then left(p_capa_url, 500) end)
  returning id into v_id;
  return v_id;
end $$;
