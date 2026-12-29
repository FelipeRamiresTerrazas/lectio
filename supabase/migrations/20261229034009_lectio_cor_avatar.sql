-- Prévia do Premium: escolher a cor de fundo do próprio avatar, entre as mesmas 8 do sorteio (privado.novo_perfil), para nenhum desenho perder contraste.
-- Por enquanto só para quem cuida do app; os demais continuam com a cor sorteada. Quando o Premium existir, muda só esta conferência.
create function privado.salvar_cor(p_cor text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exige(auth.uid() is not null, 'Entre na sua conta.');
  perform privado.exige(exists (select 1 from privado.operadores o where o.pessoa = auth.uid()), 'A cor de fundo ainda não pode ser escolhida.');
  perform privado.exige(p_cor in ('#ffd93b', '#8fd0d2', '#f3a38c', '#f4b9cb', '#c9b8ee', '#efe0c6', '#9fc3e8', '#b5d99c'), 'Essa cor não existe. Atualize o aplicativo.');
  update public.perfis set cor = p_cor where id = auth.uid();
end $$;
create function public.salvar_cor(p_cor text) returns void language sql volatile security invoker set search_path = '' as 'select privado.salvar_cor($1)';
revoke all on function privado.salvar_cor(text), public.salvar_cor(text) from public, anon;
grant execute on function privado.salvar_cor(text), public.salvar_cor(text) to authenticated;
