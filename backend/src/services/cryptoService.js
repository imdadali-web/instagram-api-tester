import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { AppError } from '../middleware/errorMiddleware.js';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEY_BYTES = 32;

function parseEncryptionKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') {
    return null;
  }
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const base64Buf = Buffer.from(trimmed, 'base64');
  if (base64Buf.length === KEY_BYTES) {
    return base64Buf;
  }
  throw new Error('TOKEN_ENCRYPTION_KEY must be a 32-byte hex (64 chars) or base64 key.');
}

/**
 * Creates AES-256-GCM encryption/decryption helpers for platform access tokens.
 */
export function createCryptoService({ encryptionKey }) {
  const keyBuffer = parseEncryptionKey(encryptionKey);

  function requireKey() {
    if (!keyBuffer) {
      throw new AppError({
        statusCode: 500,
        code: 'CONFIG_ERROR',
        message: 'Server token encryption key (TOKEN_ENCRYPTION_KEY) is not configured.',
        failedStage: 'config',
      });
    }
    return keyBuffer;
  }

  function encryptToken(plaintext) {
    if (typeof plaintext !== 'string' || !plaintext) {
      throw new AppError({
        statusCode: 500,
        code: 'CRYPTO_ERROR',
        message: 'Cannot encrypt an empty credential.',
      });
    }

    const key = requireKey();
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      ciphertext: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
      keyVersion: 1,
    };
  }

  function decryptToken({ ciphertext, iv, authTag }) {
    const key = requireKey();
    try {
      const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64'));
      decipher.setAuthTag(Buffer.from(authTag, 'base64'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      throw new AppError({
        statusCode: 500,
        code: 'CRYPTO_DECRYPT_FAILED',
        message: 'Stored credential could not be decrypted. Reconnect the affected account.',
        failedStage: 'auth',
      });
    }
  }

  return { encryptToken, decryptToken };
}
