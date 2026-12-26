import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const SMS_SENDER = Symbol('SMS_SENDER');
/** Local testing. Nothing is sent; the code goes to a file that Git ignores. */
class FileSender {
    name = 'file';
    file = fileURLToPath(new URL('../../../../.dev/sms-outbox.txt', import.meta.url));
    async send({ mobile, code }) {
        await mkdir(path.dirname(this.file), { recursive: true });
        await appendFile(this.file, `${new Date().toISOString()} ...${mobile.slice(-4)} code ${code}\n`);
        return {};
    }
}
class NoSender {
    name = 'none';
    send() { return Promise.reject(new Error('No SMS provider is set up')); }
}
/** Add a gateway here, and its name to SMS_PROVIDER in config.ts. */
export const createSmsSender = (provider) => (provider === 'file' ? new FileSender() : new NoSender());
//# sourceMappingURL=sms.js.map