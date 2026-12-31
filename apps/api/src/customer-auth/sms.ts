import type { AppConfig } from '../common/config.js';
import { Inject, Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service.js';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface OtpMessage { mobile: string; code: string; expiresInMinutes: number }
/** A gateway adapter. send() throws if the gateway did not accept the message. */
export interface SmsSender {
  readonly name: string;
  send(message: OtpMessage): Promise<{ providerMessageId?: string }>;
}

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
  send(): Promise<never> { return Promise.reject(new SmsRefused('not set up', false, true)); }
}
/** Holds only the gateway's own number for the problem, so it is safe to log. certain: the message was not sent, and will not be. */
export class SmsRefused extends Error {
  constructor(readonly reason: string, readonly retry = false, readonly certain = false) { super(`Message refused: ${reason}`); this.name = 'SmsRefused'; }
}
/** What may be logged about a failure. Other errors may hold the number or the code. */
export const smsFailure = (error: unknown): string => (error instanceof SmsRefused ? error.reason : (error as Error).name).slice(0, 100);

/** The connection was never made, so nothing can have been sent. */
export const NOT_REACHED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT']);
export const reasonOf = (error: unknown): string => (error as { cause?: { code?: string } }).cause?.code ?? '';
/** False if there is any doubt, as after a time-out: the message may still arrive. */
export const certainlyNotSent = (error: unknown): boolean => (error instanceof SmsRefused ? error.certain : NOT_REACHED.has(reasonOf(error)));
/** SmartPing said no in its own words, or did not accept the request at all. A 5xx, or a page instead of an answer, says nothing. */
const refused = (status: number, code: unknown): boolean => (status >= 400 && status < 500 && status !== 408) || (status === 200 && Number.isInteger(code) && code !== 200);

const SMARTPING = 'https://pgapi.smartping.ai/fe/api/v1/message';
/** SmartPing's JSON request. It takes the password in a header, so it is never part of an address that servers write down. */
export class SmartPingSender implements SmsSender {
  readonly name = 'smartping';
  constructor(private readonly config: Pick<AppConfig, 'SMARTPING_USERNAME' | 'SMARTPING_PASSWORD' | 'SMARTPING_SENDER_ID' | 'SMARTPING_TEMPLATE_ID' | 'SMARTPING_ENTITY_ID' | 'SMARTPING_TEXT'>, private readonly address = SMARTPING) {}
  async send({ mobile, code }: OtpMessage) {
    const c = this.config;
    const res = await fetch(this.address, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from(`${c.SMARTPING_USERNAME}:${c.SMARTPING_PASSWORD}`).toString('base64')}` },
      body: JSON.stringify({
        extra: { dltContentId: c.SMARTPING_TEMPLATE_ID, ...(c.SMARTPING_ENTITY_ID && { dltPrincipalEntityId: c.SMARTPING_ENTITY_ID }) },
        message: { recipient: mobile.slice(1), text: c.SMARTPING_TEXT.replace('{code}', code) }, sender: c.SMARTPING_SENDER_ID, unicode: false,
      }),
    });
    // It can answer 200 and still refuse, so only its own word for "accepted" counts.
    const reply = await res.json().catch(() => null) as { state?: unknown; statusCode?: unknown; transactionId?: unknown } | null;
    if (!res.ok || reply?.state !== 'SUBMIT_ACCEPTED') throw new SmsRefused(`http ${res.status}${Number.isInteger(reply?.statusCode) ? `, code ${reply!.statusCode as number}` : ''}`, false, refused(res.status, reply?.statusCode));
    return reply.transactionId ? { providerMessageId: String(reply.transactionId).slice(0, 120) } : {};
  }
}
/** SmartPing through infrastructure/cpanel/bigday-sms.php. The relay holds the SmartPing password and the approved text; it gets the number and the code. */
export class RelaySender implements SmsSender {
  readonly name = 'relay';
  constructor(private readonly config: Pick<AppConfig, 'SMS_RELAY_URL' | 'SMS_RELAY_KEY'>) {}
  async send({ mobile, code }: OtpMessage) {
    const res = await fetch(this.config.SMS_RELAY_URL!, {
      // The relay itself waits up to 8 seconds for SmartPing.
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12_000),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Relay-Key': this.config.SMS_RELAY_KEY! },
      body: JSON.stringify({ mobile: mobile.slice(1), code }),
    });
    const reply = await res.json().catch(() => null) as { accepted?: unknown; id?: unknown; reason?: unknown } | null;
    if (!res.ok || reply?.accepted !== true) {
      const reason = typeof reply?.reason === 'string' && /^[a-z ,]+(\d{1,5}(, code \d{1,5})?)?$/.test(reply.reason) ? `: ${reply.reason}` : '';
      // The relay passes on what SmartPing said, or curl's number: 6 and 7 mean that SmartPing was never reached.
      const said = /^: smartping http (\d+)(?:, code (\d+))?$/.exec(reason);
      const certain = said ? refused(Number(said[1]), said[2] ? Number(said[2]) : undefined) : /curl [67]$/.test(reason) || reason === ': relay not set up' || (res.status >= 400 && res.status < 500 && res.status !== 408);
      throw new SmsRefused(`relay http ${res.status}${reason}`, false, certain);
    }
    return reply.id ? { providerMessageId: String(reply.id).slice(0, 120) } : {};
  }
}
const CEOITBOX = 'https://official.ceoitbox.com/api/v1/whatsapp/sendMessage';
/** WhatsApp through CEOITBox, in the same way as the Power BI website and the Approval System. The template takes the code only. */
export class CeoitboxSender implements SmsSender {
  readonly name = 'ceoitbox';
  constructor(private readonly config: Pick<AppConfig, 'CEOITBOX_API_KEY' | 'CEOITBOX_PHONE_ID' | 'CEOITBOX_TEMPLATE' | 'CEOITBOX_LANGUAGE'>, private readonly address = CEOITBOX) {}
  send({ mobile, code }: OtpMessage) {
    return sendTemplate(this.config, this.address, { templateName: this.config.CEOITBOX_TEMPLATE, language: this.config.CEOITBOX_LANGUAGE, mobile, values: [code] });
  }
}
async function sendTemplate(c: Pick<AppConfig, 'CEOITBOX_API_KEY' | 'CEOITBOX_PHONE_ID'>, address: string, { templateName, language, mobile, values }: { templateName: string; language: string; mobile: string; values: string[] }) {
  const res = await fetch(address, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'x-api-key': c.CEOITBOX_API_KEY!, ...(c.CEOITBOX_PHONE_ID && { 'x-phone-id': c.CEOITBOX_PHONE_ID }) },
    body: JSON.stringify({ templateName, language, to: mobile.slice(1), templateVariables: values }),
  });
  const reply = await res.json().catch(() => null) as { waMessageId?: unknown } | null;
  if (!res.ok || !reply?.waMessageId) throw new SmsRefused(`http ${res.status}`, res.status === 429 || res.status === 503);
  return { providerMessageId: String(reply.waMessageId).slice(0, 120) };
}
/** The values of the gift template, in this order: {{1}} name, {{2}} campaign, {{3}} gift, {{4}} campaign again. The approved text depends on it: see documentation/DEPLOYMENT/WHATSAPP.md. */
export interface GiftThanks { mobile: string; name: string; gift: string; campaign: string }
export interface GiftSender { send(message: GiftThanks): Promise<{ providerMessageId?: string }> }
/** Tells a customer on WhatsApp that the gift was received. */
export class CeoitboxGiftSender implements GiftSender {
  constructor(private readonly config: Pick<AppConfig, 'CEOITBOX_API_KEY' | 'CEOITBOX_PHONE_ID' | 'GIFT_MESSAGE_TEMPLATE' | 'GIFT_MESSAGE_LANGUAGE'>, private readonly address = CEOITBOX) {}
  send({ mobile, name, gift, campaign }: GiftThanks) {
    // WhatsApp refuses values that are empty or have line breaks or long gaps.
    const values = [name, campaign, gift, campaign].map(v => v.replace(/\s+/g, ' ').trim() || '-');
    return sendTemplate(this.config, this.address, { templateName: this.config.GIFT_MESSAGE_TEMPLATE!, language: this.config.GIFT_MESSAGE_LANGUAGE, mobile, values });
  }
}
export const createWhatsAppSender = (config: AppConfig): SmsSender => (config.CEOITBOX_API_KEY ? new CeoitboxSender(config) : new NoSender());
/** Add a gateway here, and its name to SMS_PROVIDER in config.ts. */
export function createSmsSender(config: AppConfig): SmsSender {
  if (config.SMS_PROVIDER === 'smartping') return new SmartPingSender(config);
  if (config.SMS_PROVIDER === 'relay') return new RelaySender(config);
  return config.SMS_PROVIDER === 'file' ? new FileSender() : new NoSender();
}

export const TEST_SENDERS = Symbol('TEST_SENDERS');
/** The gateways as they are set up at this moment. Codes on WhatsApp are only for admins: customers get theirs by SMS. */
@Injectable()
export class Gateways {
  constructor(private readonly settings: SettingsService, @Inject(TEST_SENDERS) private readonly tests: { sms?: SmsSender | undefined; whatsapp?: SmsSender | undefined; gifts?: GiftSender | undefined }) {}
  async sms(): Promise<SmsSender> { return this.tests.sms ?? createSmsSender(await this.settings.current()); }
  /** Null if it is not set up. Whether customers get the message is GIFT_MESSAGE, so that a test works before it is switched on. */
  async gifts(): Promise<GiftSender | null> {
    const config = await this.settings.current();
    return this.tests.gifts ?? (config.CEOITBOX_API_KEY && config.GIFT_MESSAGE_TEMPLATE ? new CeoitboxGiftSender(config) : null);
  }
  async whatsapp(): Promise<SmsSender> { return this.tests.whatsapp ?? createWhatsAppSender(await this.settings.current()); }
}
