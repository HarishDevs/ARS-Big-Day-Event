var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import { CONFIG } from '../common/config.js';
export class SalesforceError extends Error {
    code;
    effect;
    http;
    constructor(code, message, effect, http = null) {
        super(message);
        this.code = code;
        this.effect = effect;
        this.http = http;
    }
}
const RETRY = new Set(['UNABLE_TO_LOCK_ROW']);
/** The set-up is wrong or a limit is reached, which would refuse every lead in the same way. */
const STOP = new Set(['INVALID_SESSION_ID', 'REQUEST_LIMIT_EXCEEDED', 'API_DISABLED_FOR_ORG', 'API_CURRENTLY_DISABLED', 'INSUFFICIENT_ACCESS', 'INSUFFICIENT_ACCESS_OR_READONLY', 'INVALID_FIELD', 'INVALID_FIELD_FOR_INSERT_UPDATE', 'INVALID_TYPE', 'NOT_FOUND', 'STORAGE_LIMIT_EXCEEDED']);
let SalesforceClient = class SalesforceClient {
    config;
    constructor(config) {
        this.config = config;
    }
    get ready() { return !!this.config.SALESFORCE_LOGIN_URL; }
    /** Signs in with the client credentials flow. The access token is kept only as long as the returned connection. */
    async connect() {
        const { SALESFORCE_LOGIN_URL: address, SALESFORCE_CLIENT_ID: id, SALESFORCE_CLIENT_SECRET: secret, SALESFORCE_API_VERSION: version } = this.config;
        if (!address || !id || !secret)
            throw new SalesforceError('NOT_CONNECTED', 'The Salesforce connection is not set up on the server.', 'stop');
        const signIn = async () => {
            const { status, body } = await send(`${address}/services/oauth2/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }) });
            const token = body?.access_token;
            if (status !== 200 || typeof token !== 'string')
                throw new SalesforceError('SIGN_IN_FAILED', 'Salesforce refused the sign-in. Check the connected app and the SALESFORCE settings on the server.', 'stop', status);
            return token;
        };
        return new SalesforceConnection(`${address}/services/data/${version}`, signIn, await signIn());
    }
};
SalesforceClient = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG)),
    __metadata("design:paramtypes", [Object])
], SalesforceClient);
export { SalesforceClient };
export class SalesforceConnection {
    base;
    signIn;
    token;
    constructor(base, signIn, token) {
        this.base = base;
        this.signIn = signIn;
        this.token = token;
    }
    async leadFields() {
        return (await this.request('GET', '/sobjects/Lead/describe')).fields;
    }
    /** Creates the lead, or updates the one that already has this reference. Sending twice therefore never makes two leads. */
    async upsertLead(externalIdField, reference, record) {
        const reply = await this.request('PATCH', `/sobjects/Lead/${encodeURIComponent(externalIdField)}/${encodeURIComponent(reference)}`, record);
        if (typeof reply?.id !== 'string')
            throw new SalesforceError('UNEXPECTED_REPLY', 'Salesforce sent a reply without a Lead ID.', 'retry');
        return reply.id;
    }
    async request(method, path, record) {
        const go = () => send(this.base + path, { method, headers: { Authorization: `Bearer ${this.token}`, ...(record && { 'Content-Type': 'application/json' }) }, ...(record && { body: JSON.stringify(record) }) });
        let reply = await go();
        // The token ran out: sign in once more.
        if (reply.status === 401) {
            this.token = await this.signIn();
            reply = await go();
        }
        const { status, body } = reply;
        if (status === 200 || status === 201)
            return body;
        const first = (Array.isArray(body) ? body[0] : null);
        const code = typeof first?.errorCode === 'string' ? first.errorCode.slice(0, 100) : `HTTP_${status}`;
        const message = typeof first?.message === 'string' ? first.message : 'Salesforce could not handle the request.';
        throw new SalesforceError(code, message, RETRY.has(code) ? 'retry' : STOP.has(code) || status === 401 || status === 403 || status === 404 || status === 429 || status >= 500 ? 'stop' : 'final', status);
    }
}
async function send(url, init) {
    try {
        // A redirect could carry customer details to another address, so none is followed.
        const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) });
        return { status: res.status, body: await res.json().catch(() => null) };
    }
    catch {
        throw new SalesforceError('UNREACHABLE', 'Salesforce could not be reached.', 'stop');
    }
}
//# sourceMappingURL=client.js.map