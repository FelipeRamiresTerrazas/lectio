// Exclui a conta de quem chamou, e só dela: o id vem da sessão, nunca do pedido. Publicar com verify_jwt ligado.
import {withSupabase} from 'npm:@supabase/server@1';
import {apagaFotos} from './exclusao.ts';

export default {
  fetch: withSupabase({auth: 'user'}, async (req: Request, ctx) => {
    const {confirmo} = await req.json().catch(() => ({}));
    if (confirmo !== 'EXCLUIR') return Response.json({erro: 'confirmar'}, {status: 400});
    const pessoa = ctx.userClaims!.id;
    try {
      await apagaFotos(ctx.supabaseAdmin.storage.from('fotos'), pessoa);
      const {error} = await ctx.supabaseAdmin.rpc('excluir_conta', {p_pessoa: pessoa});
      if (error) throw new Error('excluir_conta: ' + error.message);
      return Response.json({ok: true});
    } catch (e) {
      console.error('Conta não excluída', (e as Error).message);
      return Response.json({erro: 'tente'}, {status: 500});
    }
  }),
};
