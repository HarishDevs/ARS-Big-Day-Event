import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type AppConfig } from '../common/config.js';

/** final: this lead is refused. retry: try this lead later. stop: nothing can be sent now, so leave the other leads alone. */
type Effect = 'final' | 'retry' | 'stop';
export class SalesforceError extends Error {
  constructor(readonly code: string, message: string, readonly effect: Effect, readonly http: number | null = null) { super(message); }
}
export interface LeadField {
  name: string; type: string; length: number; createable: boolean; updateable: boolean; nillable: boolean; defaultedOnCreate: boolean;
  externalId: boolean; unique: boolean; restrictedPicklist: boolean; picklistValues: { value: string; active: boolean }[];
}

const RETRY = new Set(['UNABLE_TO_LOCK_ROW']);
/** The set-up is wrong or a limit is reached, which would refuse every lead in the same way. */
const STOP = new Set(['INVALID_SESSION_ID', 'REQUEST_LIMIT_EXCEEDED', 'API_DISABLED_FOR_ORG', 'API_CURRENTLY_DISABLED', 'INSUFFICIENT_ACCESS', 'INSUFFICIENT_ACCESS_OR_READONLY', 'INVALID_FIELD', 'INVALID_FIELD_FOR_INSERT_UPDATE', 'INVALID_TYPE', 'NOT_FOUND', 'STORAGE_LIMIT_EXCEEDED']);

@Injectable()
export class SalesforceClient {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  get ready(): boolean { return !!this.config.SALESFORCE_LOGIN_URL; }

  /** Signs in with the client credentials flow. The access token is kept only as long as the returned connection. */
  async connect(): Promise<SalesforceConnection> {
    const { SALESFORCE_LOGIN_URL: address, SALESFORCE_CLIENT_ID: id, SALESFORCE_CLIENT_SECRET: secret, SALESFORCE_API_VERSION: version } = this.config;
    if (!address || !id || !secret) throw new SalesforceError('NOT_CONNECTED', 'The Salesforce connection is not set up on the server.', 'stop');
    const signIn = async () => {
      const { status, body } = await send(`${address}/services/oauth2/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }) });
      const token = (body as { access_token?: unknown } | null)?.access_token;
      if (status !== 200 || typeof token !== 'string') throw new SalesforceError('SIGN_IN_FAILED', 'Salesforce refused the sign-in. Check the connected app and the SALESFORCE settings on the server.', 'stop', status);
      return token;
    };
    return new SalesforceConnection(`${address}/services/data/${version}`, signIn, await signIn());
  }
}

export class SalesforceConnection {
  constructor(private readonly base: string, private readonly signIn: () => Promise<string>, private token: string) {}

  async leadFields(): Promise<LeadField[]> {
    return ((await this.request('GET', '/sobjects/Lead/describe')) as { fields: LeadField[] }).fields;
  }

  /** Creates the lead, or updates the one that already has this reference. Sending twice therefore never makes two leads. */
  async upsertLead(externalIdField: string, reference: string, record: Record<string, string>): Promise<string> {
    const reply = await this.request('PATCH', `/sobjects/Lead/${encodeURIComponent(externalIdField)}/${encodeURIComponent(reference)}`, record) as { id?: unknown } | null;
    if (typeof reply?.id !== 'string') throw new SalesforceError('UNEXPECTED_REPLY', 'Salesforce sent a reply without a Lead ID.', 'retry');
    return reply.id;
  }

  private async request(method: string, path: string, record?: object): Promise<unknown> {
    const go = () => send(this.base + path, { method, headers: { Authorization: `Bearer ${this.token}`, ...(record && { 'Content-Type': 'application/json' }) }, ...(record && { body: JSON.stringify(record) }) });
    let reply = await go();
    // The token ran out: sign in once more.
    if (reply.status === 401) { this.token = await this.signIn(); reply = await go(); }
    const { status, body } = reply;
    if (status === 200 || status === 201) return body;
    const first = (Array.isArray(body) ? body[0] : null) as { errorCode?: unknown; message?: unknown } | null;
    const code = typeof first?.errorCode === 'string' ? first.errorCode.slice(0, 100) : `HTTP_${status}`;
    const message = typeof first?.message === 'string' ? first.message : 'Salesforce could not handle the request.';
    throw new SalesforceError(code, message, RETRY.has(code) ? 'retry' : STOP.has(code) || status === 401 || status === 403 || status === 404 || status === 429 || status >= 500 ? 'stop' : 'final', status);
  }
}

async function send(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
  try {
    // A redirect could carry customer details to another address, so none is followed.
    const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    throw new SalesforceError('UNREACHABLE', 'Salesforce could not be reached.', 'stop');
  }
}
