import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { maskMobile } from '@bigday/validation';
import { CONFIG, type AppConfig } from './config.js';

@Injectable()
export class CryptoService {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  /** Finds the same value again without storing it. The purpose keeps hashes of different things apart. */
  lookupHash(purpose: 'mobile' | 'ip' | 'otp' | 'admin-otp', value: string): string {
    return createHmac('sha256', this.config.MOBILE_HASH_KEY).update(`${purpose}:${value}`).digest('hex');
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.config.MOBILE_ENCRYPTION_KEY, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv, cipher.getAuthTag(), body].map(p => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
  }

  /** For staff: all ten digits, without +91, which Excel would read as a formula. A damaged record shows its last four and does not stop the list. */
  showMobile({ mobileEncrypted, mobileLast4 }: { mobileEncrypted: string; mobileLast4: string }): string {
    try { return this.decrypt(mobileEncrypted).slice(-10); } catch { return maskMobile(mobileLast4); }
  }

  decrypt(stored: string): string {
    const [version, iv, tag, body] = stored.split('.');
    if (version !== 'v1' || !iv || !tag || body === undefined) throw new Error('Unknown encrypted value format');
    const decipher = createDecipheriv('aes-256-gcm', this.config.MOBILE_ENCRYPTION_KEY, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return decipher.update(Buffer.from(body, 'base64url'), undefined, 'utf8') + decipher.final('utf8');
  }
}
