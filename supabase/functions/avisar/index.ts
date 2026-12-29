// Notificações do Lectio. {acao: 'chave'} devolve a chave pública, que o navegador pede para ligar as notificações;
// {leitura: id} avisa o grupo de uma leitura de quem chamou, meio minuto depois: é o tempo de a pessoa tocar em “Corrigir”. Quem decide se avisa, e quem recebe, é o banco (privado.preparar_aviso).
import {withSupabase} from 'npm:@supabase/server@1';
import {entrega, novoPar, selo, type Aparelho, type Par} from './envio.ts';

declare const EdgeRuntime: {waitUntil(p: Promise<unknown>): void};
const ESPERA = 30_000; // leitura desfeita nesse tempo não existe mais no banco, e então não há aviso
const CONTATO = Deno.env.get('SUPABASE_URL')!; // o serviço de entrega exige um endereço de quem envia

export default {
  fetch: withSupabase({auth: 'user'}, async (req: Request, ctx) => {
    // deno-lint-ignore no-explicit-any
    const banco = async (fn: string, args: Record<string, unknown> = {}): Promise<any> => {
      const {data, error} = await ctx.supabaseAdmin.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return data;
    };
    const chaves = async (): Promise<Par> => JSON.parse(await banco('par_de_chaves') ?? await banco('par_de_chaves', {p_novo: JSON.stringify(await novoPar())}));

    const pedido = await req.json().catch(() => ({}));
    if (pedido.acao === 'chave') return Response.json({chave: (await chaves()).publica});
    if (!/^[0-9a-f-]{36}$/i.test(String(pedido.leitura))) return Response.json({erro: 'pedido'}, {status: 400});

    // Responde já e espera por conta própria: o aviso sai mesmo que a pessoa feche o app.
    EdgeRuntime.waitUntil((async () => {
      await new Promise(r => setTimeout(r, ESPERA));
      const aviso = await banco('preparar_aviso', {p_leitura: pedido.leitura, p_autor: ctx.userClaims!.id});
      if (!aviso) return;
      const par = await chaves(), selos: Record<string, string> = aviso.selos, texto = JSON.stringify({titulo: aviso.titulo, corpo: aviso.corpo, etiqueta: aviso.etiqueta});
      for (const origem of new Set<string>(aviso.aparelhos.map((a: Aparelho) => new URL(a.endereco).origin))) {
        if (selos[origem]) continue;
        const vence = new Date(Date.now() + 12 * 3600e3);
        selos[origem] = await selo(origem, par, CONTATO, vence);
        await banco('guardar_selo', {p_origem: origem, p_selo: selos[origem], p_vence: vence.toISOString()});
      }
      const mortos: string[] = [];
      await Promise.all(aviso.aparelhos.map(async (a: Aparelho) => {
        const origem = new URL(a.endereco).origin;
        const s = await entrega(a, texto, `vapid t=${selos[origem]}, k=${par.publica}`, aviso.etiqueta).catch(() => 0);
        if (s === 404 || s === 410) mortos.push(a.endereco); // a pessoa desligou ou desinstalou
        else if (s < 200 || s >= 300) console.error('Entrega recusada', origem, s); // sem o endereço completo: ele dá acesso ao aparelho
      }));
      if (mortos.length) await banco('esquecer_aparelhos', {p_enderecos: mortos});
    })().catch(e => console.error('Aviso não enviado', e.message)));
    return Response.json({espera: ESPERA / 1000}, {status: 202});
  }),
};
