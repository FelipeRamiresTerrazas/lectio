// Endereço e chave pública do projeto de dados. Esta chave pode ficar à vista: quem protege os dados são as regras do banco.
// enviaEmail: passe para true quando o projeto tiver um remetente próprio (Authentication > Emails > SMTP). Sem ele, o Supabase só manda
// e-mail para a equipe do projeto, e o app avisa que ainda não dá para recuperar a senha.
// notificacoes: false esconde as notificações do app. Elas precisam da migração lectio_notificacoes e da função avisar no projeto.
// google: passe para true quando a entrada pelo Google estiver configurada no projeto; o botão dela sobe para o primeiro lugar.
// nome: o nome do app em tudo o que as pessoas leem; `npm run preparar` o leva para o manifesto, o index.html e o sw.js.
// O resto continua “lectio” de propósito (endereço, chaves guardadas no aparelho, cache, projeto): trocar isso desligaria quem já instalou.
window.LECTIO = {nome: 'Paginatim', enviaEmail: false, google: false, notificacoes: true, url: 'https://nmbzotxeqwalkykrbtwl.supabase.co', chave: 'sb_publishable__XWd2KJoD7UweKGfRAX6dg_41a9k1-t'};
