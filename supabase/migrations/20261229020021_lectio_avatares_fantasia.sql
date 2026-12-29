-- Mais avatares: 16 criaturas de fantasia, além dos 16 bichos. Só alarga a lista aceita; nenhuma linha muda.
alter table public.perfis
  drop constraint perfis_avatar_conhecido,
  add constraint perfis_avatar_conhecido check (avatar in
    ('coruja', 'raposa', 'gato', 'cachorro', 'coelho', 'urso', 'leao', 'elefante', 'capivara', 'tucano', 'preguica', 'sapo', 'pinguim', 'tartaruga', 'polvo', 'dragao',
     'anao', 'elfo', 'fada', 'mago', 'bruxa', 'vampiro', 'lobisomem', 'sereia', 'fantasma', 'duende', 'ogro', 'ciclope', 'medusa', 'unicornio', 'fenix', 'curupira'));
