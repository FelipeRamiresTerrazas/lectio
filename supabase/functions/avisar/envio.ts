// Web Push com o que o próprio ambiente já tem (WebCrypto): VAPID (RFC 8292) e cifra da mensagem (RFC 8291). Sem rede fora de "entrega",
// para poder ser testado com os exemplos oficiais.
export type Aparelho = {endereco: string; chave: string; segredo: string};
export type Par = {publica: string; privada: JsonWebKey};

const EC = {name: 'ECDH', namedCurve: 'P-256'}, ASSINA = {name: 'ECDSA', namedCurve: 'P-256'};
const bytes = (s: string) => new TextEncoder().encode(s);
export const de64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const em64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const junta = (...p: Uint8Array[]) => { const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };

export async function novoPar(): Promise<Par> {
  const k = await crypto.subtle.generateKey(ASSINA, true, ['sign', 'verify']) as CryptoKeyPair;
  return {publica: em64(await crypto.subtle.exportKey('raw', k.publicKey)), privada: await crypto.subtle.exportKey('jwk', k.privateKey)};
}

// Prova ao serviço de entrega que o aviso é do Lectio. "contato" é um endereço onde o serviço pode achar o responsável.
export async function selo(origem: string, par: Par, contato: string, vence: Date) {
  const k = await crypto.subtle.importKey('jwk', par.privada, ASSINA, false, ['sign']);
  const corpo = [{typ: 'JWT', alg: 'ES256'}, {aud: origem, exp: Math.floor(vence.getTime() / 1000), sub: contato}].map(o => em64(bytes(JSON.stringify(o)))).join('.');
  return `${corpo}.${em64(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, k, bytes(corpo)))}`;
}

async function hkdf(sal: Uint8Array, material: ArrayBuffer | Uint8Array, info: Uint8Array, tamanho: number) {
  const k = await crypto.subtle.importKey('raw', material as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt: sal as BufferSource, info: info as BufferSource}, k, tamanho * 8));
}

// Só o aparelho consegue abrir: nem o serviço de entrega lê o texto.
export async function cifra(texto: string, ap: Pick<Aparelho, 'chave' | 'segredo'>, fixo?: {sal: Uint8Array; par: CryptoKeyPair}) {
  const par = fixo?.par ?? await crypto.subtle.generateKey(EC, true, ['deriveBits']) as CryptoKeyPair, sal = fixo?.sal ?? crypto.getRandomValues(new Uint8Array(16));
  const dele = de64(ap.chave), meu = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const comum = await crypto.subtle.deriveBits({name: 'ECDH', public: await crypto.subtle.importKey('raw', dele, EC, false, [])}, par.privateKey, 256);
  const material = await hkdf(de64(ap.segredo), comum, junta(bytes('WebPush: info\0'), dele, meu), 32);
  const chave = await crypto.subtle.importKey('raw', await hkdf(sal, material, bytes('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(sal, material, bytes('Content-Encoding: nonce\0'), 12);
  const fechado = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, chave, junta(bytes(texto), new Uint8Array([2]))));
  return junta(sal, new Uint8Array([0, 0, 16, 0, meu.length]), meu, fechado);
}

export async function entrega(ap: Aparelho, texto: string, autorizacao: string, assunto: string, vale = 43200) {
  const r = await fetch(ap.endereco, {
    method: 'POST', body: await cifra(texto, ap), redirect: 'manual', signal: AbortSignal.timeout(10000),
    headers: {Authorization: autorizacao, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(vale), Urgency: 'normal', Topic: assunto},
  });
  await r.body?.cancel();
  return r.status;
}
