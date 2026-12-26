import { Inject, Injectable, Logger } from '@nestjs/common';
import { createRemoteJWKSet, errors, jwtVerify, UnsecuredJWT, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { AppError } from '../common/app-error.js';
import { SettingsService } from '../settings/settings.service.js';

export const FIREBASE_KEYS = Symbol('FIREBASE_KEYS');
/** Google's public keys for Firebase ID tokens. No private key is needed to check a token. */
export const googleKeys = () => createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'), { timeoutDuration: 5000 });
/** The code must have been entered this recently, so an old token cannot start a session. */
const MAX_SIGN_IN_AGE_SECONDS = 600;

@Injectable()
export class FirebaseService {
  private readonly logger = new Logger('Firebase');
  constructor(private readonly settings: SettingsService, @Inject(FIREBASE_KEYS) private readonly keys: JWTVerifyGetKey) {}

  /** Proves who someone is, not what they may do. */
  async verify(idToken: string): Promise<{ uid: string; mobile: string } | { email: string }> {
    const { FIREBASE_PROJECT_ID: projectId, FIREBASE_AUTH_EMULATOR: emulator } = await this.settings.current();
    if (!projectId) throw new AppError('SERVICE_UNAVAILABLE', 503, 'Admin sign-in is not set up yet.');
    const expected = { issuer: `https://securetoken.google.com/${projectId}`, audience: projectId, requiredClaims: ['sub', 'iat', 'exp', 'auth_time'], clockTolerance: 30 };
    let claims: JWTPayload;
    try {
      // config.ts allows the emulator only outside production and only for demo- projects.
      claims = emulator
        ? UnsecuredJWT.decode(idToken, expected).payload
        : (await jwtVerify(idToken, this.keys, { ...expected, algorithms: ['RS256'] })).payload;
    } catch (error) {
      if (error instanceof errors.JWKSTimeout || !(error instanceof errors.JOSEError)) {
        this.logger.error({ event: 'keys-unavailable', name: (error as Error).name });
        throw new AppError('SERVICE_UNAVAILABLE', 503, 'Sign-in could not be checked. Please try again.');
      }
      throw this.refused();
    }
    const { sub, phone_number: mobile, email, email_verified: verified, auth_time: signedInAt } = claims as JWTPayload & Record<'phone_number' | 'email' | 'email_verified' | 'auth_time', unknown>;
    const provider = (claims.firebase as { sign_in_provider?: unknown } | undefined)?.sign_in_provider;
    const age = typeof signedInAt === 'number' ? Date.now() / 1000 - signedInAt : NaN;
    if (!sub || !(age > -30 && age < MAX_SIGN_IN_AGE_SECONDS)) throw this.refused();
    if (provider === 'phone' && typeof mobile === 'string') return { uid: sub, mobile };
    // Email with a password is also on in this Firebase project, and anyone can make such an account. Only Google proves an address.
    if (provider === 'google.com' && typeof email === 'string' && verified === true) return { email: email.toLowerCase() };
    throw this.refused();
  }

  private refused() {
    return new AppError('UNAUTHENTICATED', 401, 'Sign-in failed. Please try again.');
  }
}
