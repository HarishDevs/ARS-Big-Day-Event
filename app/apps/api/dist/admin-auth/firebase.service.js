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
import { Inject, Injectable, Logger } from '@nestjs/common';
import { createRemoteJWKSet, errors, jwtVerify, UnsecuredJWT } from 'jose';
import { AppError } from '../common/app-error.js';
import { CONFIG } from '../common/config.js';
export const FIREBASE_KEYS = Symbol('FIREBASE_KEYS');
/** Google's public keys for Firebase ID tokens. No private key is needed to check a token. */
export const googleKeys = () => createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'), { timeoutDuration: 5000 });
/** The code must have been entered this recently, so an old token cannot start a session. */
const MAX_SIGN_IN_AGE_SECONDS = 600;
let FirebaseService = class FirebaseService {
    config;
    keys;
    logger = new Logger('Firebase');
    constructor(config, keys) {
        this.config = config;
        this.keys = keys;
    }
    /** Proves who someone is, not what they may do. */
    async verify(idToken) {
        const projectId = this.config.FIREBASE_PROJECT_ID;
        if (!projectId)
            throw new AppError('SERVICE_UNAVAILABLE', 503, 'Admin sign-in is not set up yet.');
        const expected = { issuer: `https://securetoken.google.com/${projectId}`, audience: projectId, requiredClaims: ['sub', 'iat', 'exp', 'auth_time'], clockTolerance: 30 };
        let claims;
        try {
            // config.ts allows the emulator only outside production and only for demo- projects.
            claims = this.config.FIREBASE_AUTH_EMULATOR
                ? UnsecuredJWT.decode(idToken, expected).payload
                : (await jwtVerify(idToken, this.keys, { ...expected, algorithms: ['RS256'] })).payload;
        }
        catch (error) {
            if (error instanceof errors.JWKSTimeout || !(error instanceof errors.JOSEError)) {
                this.logger.error({ event: 'keys-unavailable', name: error.name });
                throw new AppError('SERVICE_UNAVAILABLE', 503, 'Sign-in could not be checked. Please try again.');
            }
            throw this.refused();
        }
        const { sub, phone_number: mobile, auth_time: signedInAt } = claims;
        const provider = claims.firebase?.sign_in_provider;
        const age = typeof signedInAt === 'number' ? Date.now() / 1000 - signedInAt : NaN;
        if (!sub || typeof mobile !== 'string' || provider !== 'phone' || !(age > -30 && age < MAX_SIGN_IN_AGE_SECONDS))
            throw this.refused();
        return { uid: sub, mobile };
    }
    refused() {
        return new AppError('UNAUTHENTICATED', 401, 'Sign-in failed. Please ask for a new code.');
    }
};
FirebaseService = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG)),
    __param(1, Inject(FIREBASE_KEYS)),
    __metadata("design:paramtypes", [Object, Function])
], FirebaseService);
export { FirebaseService };
//# sourceMappingURL=firebase.service.js.map