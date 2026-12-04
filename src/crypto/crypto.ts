export interface BookParams {
  version: number;
  kdf: 'PBKDF2-SHA-256';
  iterations: number;
  salt: string;
}

export const MAGIC = 'NK1';
export const FORMAT_VERSION = 1;
export const IV_LENGTH = 12;
export const HEADER_LENGTH = 4; // 3 bytes magic + 1 byte version
export const TAG_LENGTH = 16;
export const VERIFY_PLAINTEXT = 'nuoteku-knyga-ok';

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Derive a non-extractable AES-256-GCM CryptoKey from password and params.
 * Uses only the first 32 bytes of PBKDF2-SHA-256 output, matching encrypt.mjs.
 */
export async function deriveKey(password: string, params: BookParams): Promise<CryptoKey> {
  if (params.version !== FORMAT_VERSION || params.kdf !== 'PBKDF2-SHA-256') {
    throw new Error('Nicht unterstützte Krypto-Parameter.');
  }
  const subtle = globalThis.crypto.subtle;
  const passwordBytes = new TextEncoder().encode(password);
  const baseKey = await subtle.importKey('raw', passwordBytes, 'PBKDF2', false, ['deriveKey']);
  const saltBytes = base64ToBytes(params.salt);

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: params.iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['decrypt']
  );
}

/**
 * Decrypt a packet formatted as: "NK1" (3 B) | version (1 B) | IV (12 B) | ciphertext + tag.
 */
export async function decryptPacket(packet: ArrayBuffer, key: CryptoKey): Promise<ArrayBuffer> {
  const minLength = HEADER_LENGTH + IV_LENGTH + TAG_LENGTH;
  if (packet.byteLength < minLength) {
    throw new Error('Verschlüsseltes Paket ist beschädigt oder zu kurz.');
  }

  const bytes = new Uint8Array(packet);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2]);
  if (magic !== MAGIC) {
    throw new Error('Ungültiges Paketformat (Magic-Header fehlt).');
  }
  const version = bytes[3];
  if (version !== FORMAT_VERSION) {
    throw new Error(`Nicht unterstützte Paketversion: ${version}`);
  }

  const iv = bytes.slice(HEADER_LENGTH, HEADER_LENGTH + IV_LENGTH);
  const ciphertext = bytes.slice(HEADER_LENGTH + IV_LENGTH);

  return globalThis.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    key,
    ciphertext
  );
}

export async function decryptJson<T>(packet: ArrayBuffer, key: CryptoKey): Promise<T> {
  const plain = await decryptPacket(packet, key);
  const text = new TextDecoder().decode(plain);
  return JSON.parse(text) as T;
}

export async function verifyKey(packet: ArrayBuffer, key: CryptoKey): Promise<boolean> {
  try {
    const plain = await decryptPacket(packet, key);
    const text = new TextDecoder().decode(plain);
    return text === VERIFY_PLAINTEXT;
  } catch {
    return false;
  }
}
