import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Jetons opaques cryptographiquement sûrs :
 * - le jeton brut n'est JAMAIS stocké en base (empreinte SHA-256 uniquement) ;
 * - le jeton est placé dans un cookie httpOnly côté contrôleur.
 */

/** Génère un jeton opaque aléatoire (256 bits, URL-safe). */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Empreinte SHA-256 hexadécimale d'un jeton. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Comparaison à temps constant (évite les attaques temporelles). */
export function safeCompare(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, 'utf8');
  const bufferB = Buffer.from(b, 'utf8');
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}
