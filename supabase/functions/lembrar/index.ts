// O lembrete das 20h. Quem chama é o próprio banco, de hora em hora, com uma ficha de uso único que ele acabou de criar (privado.chamar_lembrete).
// Aqui não há conta aberta: sem uma ficha válida, a função não recebe nada para enviar.
import {withSupabase} from 'npm:@supabase/server@1';
import {entrega, selo, type Aparelho, type Par} from './envio.ts';

declare const EdgeRuntime: {waitUntil(p: Promise<unknown>): void};
const VALE = 3 * 3600; // celular desligado às 20h não recebe o lembrete na manhã seguinte
const CONTATO = Deno.env.get('SUPABASE_URL')!;

export default {
  fetch: withSupabase({auth: 'none'}, async (req: Request, ctx) => {
    // deno-lint-ignore no-explicit-any
    const banco = async (fn: string, args: Record<string, unknown> = {}): Promise<any> => {
      const {data, error} = await ctx.supabaseAdmin.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return data;
    };
    const {ficha} = await req.json().catch(() => ({}));
    if (!/^[0-9a-f-]{36}$/i.test(String(ficha))) return Response.json({erro: 'ficha'}, {status: 401});
    const r = await banco('preparar_lembretes', {p_ficha: ficha}).catch(e => { console.error('Lembrete não preparado', e.message); return null; });
    if (!r) return Response.json({erro: 'ficha'}, {status: 401});

    EdgeRuntime.waitUntil((async () => {
      const chaves = await banco('par_de_chaves'); if (!chaves) return;
      const par: Par = JSON.parse(chaves), selos: Record<string, string> = r.selos, mortos: string[] = [];
      const envios: {a: Aparelho; origem: string; texto: string}[] = r.avisos.flatMap((v: {titulo: string; corpo: string; aparelhos: Aparelho[]}) =>
        v.aparelhos.map(a => ({a, origem: new URL(a.endereco).origin, texto: JSON.stringify({titulo: v.titulo, corpo: v.corpo, etiqueta: 'lembrete', abre: 'hoje'})})));
      for (const origem of new Set(envios.map(e => e.origem))) {
        if (selos[origem]) continue;
        const vence = new Date(Date.now() + 12 * 3600e3);
        selos[origem] = await selo(origem, par, CONTATO, vence);
        await banco('guardar_selo', {p_origem: origem, p_selo: selos[origem], p_vence: vence.toISOString()});
      }
      for (let i = 0; i < envios.length; i += 50) await Promise.all(envios.slice(i, i + 50).map(async ({a, origem, texto}) => {
        const s = await entrega(a, texto, `vapid t=${selos[origem]}, k=${par.publica}`, 'lembrete', VALE).catch(() => 0);
        if (s === 404 || s === 410) mortos.push(a.endereco); // a pessoa desligou ou desinstalou
        else if (s < 200 || s >= 300) console.error('Entrega recusada', origem, s); // sem o endereço completo: ele dá acesso ao aparelho
      }));
      if (mortos.length) await banco('esquecer_aparelhos', {p_enderecos: mortos});
    })().catch(e => console.error('Lembrete não enviado', e.message)));
    return Response.json({ok: true}, {status: 202});
  }),
};
