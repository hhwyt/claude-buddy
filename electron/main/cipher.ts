// Secrets at rest (Z-01): AES-256-GCM (iv 12 bytes | tag 16 bytes | ciphertext). The 32-byte key is a file next to
// the state (~/.claudebuddy/data-key.bin, 0600 in a 0700 folder), shared by the App, the guard and claude-buddy.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Cipher, FileSystem } from '../core/types';

export function aesCipher(key: Uint8Array): Cipher {
  if (key.length !== 32) throw new Error('key must be 32 bytes');
  return {
    encrypt(text) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
      return new Uint8Array(Buffer.concat([iv, c.getAuthTag(), body]));
    },
    decrypt(data) {
      const buf = Buffer.from(data);
      const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
      d.setAuthTag(buf.subarray(12, 28));
      return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
    },
  };
}

/** The 32-byte data key in keyFile, made on first use */
export function loadDataKey(fs: FileSystem, keyFile: string): Uint8Array {
  const saved = fs.readBytes(keyFile);
  if (saved && saved.length === 32) return new Uint8Array(saved);
  const key = new Uint8Array(randomBytes(32));
  fs.writeBytes(keyFile, key, 0o600);
  return key;
}
