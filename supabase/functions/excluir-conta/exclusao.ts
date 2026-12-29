// Apaga primeiro as fotos, que o banco não alcança, e depois a conta. Se as fotos falharem, a conta fica e a pessoa tenta de novo.
type Erro = {message: string} | null;
type Pasta = {
  list(pasta: string, o: {limit: number}): Promise<{data: {name: string}[] | null; error: Erro}>;
  remove(caminhos: string[]): Promise<{error: Erro}>;
};
export async function apagaFotos(fotos: Pasta, pessoa: string): Promise<number> {
  let n = 0;
  for (let volta = 0; volta < 200; volta++) { // sempre a primeira página: o que já saiu não volta na lista
    const {data, error} = await fotos.list(pessoa, {limit: 100});
    if (error) throw new Error('listar fotos: ' + error.message);
    if (!data?.length) return n;
    const r = await fotos.remove(data.map(f => `${pessoa}/${f.name}`));
    if (r.error) throw new Error('apagar fotos: ' + r.error.message);
    n += data.length;
  }
  throw new Error('fotos demais');
}
