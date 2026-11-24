import { hash, verify, argon2id } from 'argon2';

/**
 * Hachage de mots de passe Argon2id (code applicatif manuel, aucune
 * cryptographie artisanale). Paramètres recommandés OWASP :
 * m = 19456 KiB, t = 2, p = 1.
 */
export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, {
    type: argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(storedHash: string, plain: string): Promise<boolean> {
  try {
    return await verify(storedHash, plain);
  } catch {
    return false;
  }
}

/**
 * Hachage factice pour égaliser la durée des réponses de connexion
 * (évite l'énumération d'emails par différence de temps de réponse).
 */
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$MTIzNDU2Nzg5MGFiY2RlZg$Zm9vYmFyYmF6cXV1eGZvb2JhcmJhem9vbmlpeA';

export async function fakeVerifyTiming(): Promise<void> {
  try {
    await verify(DUMMY_HASH, 'timing-equalizer-value');
  } catch {
    // ignoré volontairement — objectif uniquement : consommer du temps CPU
  }
}
