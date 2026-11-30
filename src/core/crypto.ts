// Utilidades criptográficas basadas en WebCrypto (nativo, sin dependencias).

const enc = new TextEncoder();

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 32): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

const PBKDF2_ITERATIONS = 310_000; // recomendación OWASP para PBKDF2-HMAC-SHA256

/** Deriva un hash de contraseña con PBKDF2-SHA256 y sal aleatoria. */
export async function hashPassword(password: string, saltHex?: string): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = saltHex ?? randomToken(16);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return { hash: toHex(bits), salt, iterations: PBKDF2_ITERATIONS };
}

/** Comparación en tiempo constante para no filtrar información por tiempos */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password: string, salt: string, expectedHash: string): Promise<boolean> {
  const { hash } = await hashPassword(password, salt);
  return safeEqual(hash, expectedHash);
}
