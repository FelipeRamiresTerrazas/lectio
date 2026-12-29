-- Pódio: no fim do desafio, ouro para o 1º lugar, prata para o 2º e bronze para o 3º.

-- Vazio nos troféus de antes do pódio: eram só de quem venceu, com o metal escolhido no desafio, e continuam assim.
alter table public.trofeus add column lugar smallint check (lugar between 1 and 3);

-- Empate divide o lugar, e o seguinte é pulado. Prata em grupo com 3 leitores ou mais, bronze com 4 ou mais. Sem pontos, sem medalha.
create or replace function privado.encerrar_vencidos(p_grupo uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d public.desafios; v_hoje date := privado.hoje(p_grupo);
begin
  if not privado.sou_membro(p_grupo) then return; end if;
  for d in select * from public.desafios x where x.grupo = p_grupo and x.encerrado_em is null and x.cancelado_em is null
             and x.inicio + x.semanas * 7 <= v_hoje for update loop
    insert into public.resultados (desafio, pessoa, semana, pontos) select d.id, p.pessoa, p.semana, p.pontos from privado.placar(d.id) p;
    insert into public.trofeus (desafio, pessoa, pontos, dia, lugar)
      select d.id, t.pessoa, t.total, d.inicio + d.semanas * 7 - 1, t.lugar
      from (select r.pessoa, sum(r.pontos)::integer as total, rank() over (order by sum(r.pontos) desc) as lugar, count(*) over () as leitores
            from public.resultados r where r.desafio = d.id group by r.pessoa) t
      where t.total > 0 and (t.lugar = 1 or t.lugar = 2 and t.leitores >= 3 or t.lugar = 3 and t.leitores >= 4);
    update public.desafios set encerrado_em = privado.agora() where id = d.id;
  end loop;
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
    'desafio', case when d.id is not null then jsonb_build_object('id', d.id, 'nome', d.nome, 'meta', d.meta, 'freq', d.freq, 'semanas', d.semanas,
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
