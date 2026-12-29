-- Day streak: quantos dias seguidos cada pessoa leu. Qualquer leitura vale, mesmo abaixo da meta; leitura anulada no grupo não vale.
-- O dia de hoje sem leitura não quebra a conta até a meia-noite do grupo. Só o número é visível aos colegas, não as leituras de antes
-- de a pessoa entrar no grupo. Nada do que já existe muda; "carregar" ganha o campo "dias".
create function privado.dias_seguidos(p_grupo uuid) returns table (pessoa uuid, dias integer, leu_hoje boolean)
language sql stable security definer set search_path = '' as $$
  with quem as (
    select auth.uid() as id where auth.uid() is not null
    union
    select m.pessoa from public.membros m where m.grupo = p_grupo and m.saiu_em is null and privado.sou_membro(p_grupo)
  ), lidos as (
    select distinct l.pessoa, (l.lida_em at time zone coalesce(g.fuso, 'America/Sao_Paulo'))::date as dia
    from quem q join public.leituras l on l.pessoa = q.id left join public.grupos g on g.id = p_grupo
    where not exists (select 1 from public.anulacoes a where a.leitura = l.id and a.grupo = p_grupo)
  ), corridas as ( -- dias em fila têm a mesma âncora
    select x.pessoa, x.dia, x.dia + (row_number() over (partition by x.pessoa order by x.dia desc))::integer as ancora, max(x.dia) over (partition by x.pessoa) as ultimo
    from lidos x where x.dia <= privado.hoje(p_grupo)
  )
  select q.id, count(c.dia)::integer, coalesce(bool_or(c.ultimo = privado.hoje(p_grupo)), false)
  from quem q left join corridas c on c.pessoa = q.id and c.ancora = c.ultimo + 1 and c.ultimo >= privado.hoje(p_grupo) - 1
  group by q.id
$$;
revoke all on function privado.dias_seguidos(uuid) from public, anon;
grant execute on function privado.dias_seguidos(uuid) to authenticated;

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
