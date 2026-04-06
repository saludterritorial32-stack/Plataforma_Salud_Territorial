/**
 * encryptionService.ts
 * ─────────────────────────────────────────────────────────────
 * Cifrado AES-256-GCM para datos sensibles en reposo (GDPR / Ley 1581).
 *
 * Formato de almacenamiento (una sola columna TEXT en BD):
 *   iv_hex(32 chars) : tag_hex(32 chars) : datos_hex
 *
 * La ENCRYPTION_KEY debe ser un hex de 64 caracteres (32 bytes = 256 bits).
 * Generar con:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 * ─────────────────────────────────────────────────────────────
 */

import crypto from 'crypto';

const ALGORITHM  = 'aes-256-gcm';
const IV_LENGTH  = 16; // 128 bits
const KEY_LENGTH = 32; // 256 bits

// ─── Obtener clave desde env (lazy, para evitar crash en import) ──
function getKey(): Buffer {
  const keyHex = process.env.ENCRYPTION_KEY;
  if (!keyHex || keyHex.length < 64) {
    throw new Error(
      '[Encryption] ENCRYPTION_KEY debe ser un hex de 64 caracteres (32 bytes).\n' +
      'Generar con: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }
  return Buffer.from(keyHex.slice(0, 64), 'hex');
}

// ─── API principal: formato cadena única ──────────────────────

/**
 * Cifra texto plano con AES-256-GCM.
 *
 * @returns Cadena en formato "iv_hex:tag_hex:datos_hex" lista para guardar en BD
 */
export function cifrar(texto: string): string {
  if (!texto) return '';

  const key    = getKey();
  const iv     = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(texto, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Descifra una cadena "iv_hex:tag_hex:datos_hex" almacenada en BD.
 * Lanza error si el auth tag GCM no coincide (integridad comprometida).
 *
 * @returns Texto plano original, o '' si la entrada está vacía
 */
export function descifrar(datos: string): string {
  if (!datos || !datos.includes(':')) return '';

  const partes = datos.split(':');
  if (partes.length !== 3) {
    throw new Error('[Encryption] Formato inválido. Se esperaba "iv:tag:datos"');
  }

  const [ivHex, tagHex, encHex] = partes;
  const key       = getKey();
  const iv        = Buffer.from(ivHex, 'hex');
  const tag       = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(encHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  try {
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error(
      '[Encryption] Fallo de autenticación GCM: los datos pueden estar manipulados o la clave es incorrecta.'
    );
  }
}

// ─── Aliases para compatibilidad con código existente ────────
// encrypt() / decrypt() usan el mismo formato interno.

export interface EncryptResult {
  /** Formato "iv_hex:tag_hex:datos_hex" — guardar en una sola columna */
  encoded: string;
}

/** @deprecated Usar cifrar() directamente */
export function encrypt(plaintext: string): EncryptResult {
  return { encoded: cifrar(plaintext) };
}

/** @deprecated Usar descifrar() directamente */
export function decrypt(encoded: string): string {
  return descifrar(encoded);
}

// ─── Utilidad: generar clave válida ──────────────────────────
/**
 * Genera una ENCRYPTION_KEY válida para .env.
 * Uso: node -e "const e=require('./dist/services/encryptionService'); console.log(e.generateKey())"
 */
export function generateKey(): string {
  return crypto.randomBytes(KEY_LENGTH).toString('hex');
}
