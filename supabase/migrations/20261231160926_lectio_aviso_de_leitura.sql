-- Volta o aviso de cada leitura, a pedido do Felipe (31/12): os outros do grupo sabem quando alguém lê, com no máximo um aviso por hora de cada
-- pessoa. O lembrete das 20h continua. É a mesma função de lectio_protecao, já com temas, leituras anuladas e bloqueios; nada mais muda.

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
