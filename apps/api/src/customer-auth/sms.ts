import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface OtpMessage { mobile: string; code: string; expiresInMinutes: number }
/** A gateway adapter. send() throws if the gateway did not accept the message. */
export interface SmsSender {
  readonly name: string;
  send(message: OtpMessage): Promise<{ providerMessageId?: string }>;
}
export const SMS_SENDER = Symbol('SMS_SENDER');

/** Local testing. Nothing is sent; the code goes to a file that Git ignores. */
class FileSender implements SmsSender {
  readonly name = 'file';
  private readonly file = fileURLToPath(new URL('../../../../.dev/sms-outbox.txt', import.meta.url));
  async send({ mobile, code }: OtpMessage) {
    await mkdir(path.dirname(this.file), { recursive: true });
    await appendFile(this.file, `${new Date().toISOString()} ...${mobile.slice(-4)} code ${code}\n`);
    return {};
  }
}
class NoSender implements SmsSender {
  readonly name = 'none';
  send(): Promise<never> { return Promise.reject(new Error('No SMS provider is set up')); }
}
/** Add a gateway here, and its name to SMS_PROVIDER in config.ts. */
export const createSmsSender = (provider: 'none' | 'file'): SmsSender => (provider === 'file' ? new FileSender() : new NoSender());
