import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Chiffrement authentifié AES-256-GCM (module natif node:crypto).
 *
 * - Clé de 32 octets fournie par l'environnement du serveur (jamais en base,
 *   jamais exposée au frontend sous préfixe VITE_*).
 * - Nonce unique par chiffrement (96 bits) + tag d'authentification (128 bits).
 * - Format de stockage versionné (encryptionKeyVersion) pour préparer la rotation.
 * - Toute donnée altérée (ciphertext, nonce ou authTag) est rejetée immédiatement.
 */
export interface EncryptedPayload {
  ciphertext: string;
  nonce: string;
  authTag: string;
  keyVersion: number;
}

let cachedKey: Buffer | null = null;

function masterKey(): Buffer {
  if (cachedKey) return cachedKey;

  const raw = env.ENCRYPTION_MASTER_KEY.trim();
  let key: Buffer;

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, 'hex');
  } else {
    key = Buffer.from(raw, 'base64');
  }

  if (key.length !== 32) {
    throw new Error(
      'ENCRYPTION_MASTER_KEY invalide : fournir exactement 32 octets (base64 ou hex). ' +
        'Générer avec : node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"',
    );
  }

  cachedKey = key;
  return key;
}

/** Chiffre une valeur — retourne un stockage versionné (base64). */
export function encryptValue(plaintext: string): EncryptedPayload {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);

  return {
    ciphertext: ciphertext.toString('base64'),
    nonce: nonce.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion: env.ENCRYPTION_KEY_VERSION,
  };
}

/** Déchiffre une valeur — lève une erreur si les données ont été altérées. */
export function decryptValue(payload: EncryptedPayload): string {
  if (payload.keyVersion !== env.ENCRYPTION_KEY_VERSION) {
    throw new Error(`Version de clé de chiffrement inconnue : ${payload.keyVersion}`);
  }

  const decipher = createDecipheriv('aes-256-gcm', masterKey(), Buffer.from(payload.nonce, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));

  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(), // lève si le tag d'authentification ne correspond pas
  ]);

  return plaintext.toString('utf8');
}

/** Empreinte courte de la clé (diagnostic sans révéler la clé). */
export function keyFingerprint(): string {
  return createHash('sha256').update(masterKey()).digest('hex').slice(0, 16);
}
