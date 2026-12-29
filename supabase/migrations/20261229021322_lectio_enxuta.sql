-- Versão enxuta: foto depois da leitura e convite que se apresenta antes de haver conta. Só acrescenta duas funções.

-- Põe, troca ou tira (nulo) a foto de uma leitura própria. O arquivo já subiu, na pasta da pessoa; aqui só se liga um ao outro.
create function privado.por_foto(p_id uuid, p_foto text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.leituras where id = p_id and pessoa = auth.uid() for update;
  perform privado.exige(found, 'Leitura não encontrada.');
  perform privado.exige(not exists (select 1 from public.anulacoes where leitura = p_id), 'Uma leitura anulada fica como estava para o grupo.');
  perform privado.exige(p_foto is null or p_foto ~ ('^' || auth.uid() || '/' || p_id || '(-[0-9a-f]{8})?\.jpg$'), 'Foto inválida.');
  update public.leituras set foto = p_foto where id = p_id;
end $$;
create function public.por_foto(p_id uuid, p_foto text) returns void language sql volatile security invoker set search_path = '' as 'select privado.por_foto($1, $2)';
revoke all on function privado.por_foto(uuid, text), public.por_foto(uuid, text) from public, anon;
grant execute on function privado.por_foto(uuid, text), public.por_foto(uuid, text) to authenticated;

-- O que quem recebeu o link vê sem ter conta. É a única função aberta a quem não entrou, por isso é "security definer" direto em
-- "public" (o esquema "privado" continua fechado) e devolve só o necessário: nada de outras pessoas, leituras, livros ou códigos internos.
-- Sem o código certo, de 20 letras sorteadas, a resposta é nula.
create function public.espiar_convite(p_codigo text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nome', g.nome, 'criador', p.nome, 'cor', p.cor, 'avatar', p.avatar,
    'pessoas', (select count(*) from public.membros m where m.grupo = g.id and m.saiu_em is null),
    'so_quem_criou', not g.todos_admin and not exists (select 1 from public.membros m where m.grupo = g.id and m.admin and m.saiu_em is null and m.pessoa <> g.criador),
    'meta', (select d.meta from public.desafios d where d.grupo = g.id and d.inicio is not null and d.encerrado_em is null and d.cancelado_em is null))
  from public.convites c join public.grupos g on g.id = c.grupo join public.perfis p on p.id = g.criador
  where c.codigo = lower(btrim(p_codigo))
$$;
revoke all on function public.espiar_convite(text) from public;
grant execute on function public.espiar_convite(text) to anon, authenticated;
