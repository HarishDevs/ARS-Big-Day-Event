// Loaded only on the sign-in page.
import type { AdminSignInWays } from '@bigday/shared-types';
import { initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, connectAuthEmulator, GoogleAuthProvider, inMemoryPersistence, initializeAuth, RecaptchaVerifier, signInWithPhoneNumber, signInWithPopup, signOut, type Auth, type User, type ConfirmationResult } from 'firebase/auth';

export type WebSettings = NonNullable<AdminSignInWays['firebase']>;
let auth: Auth;
/** Call this first. Later calls change nothing: Firebase can be started once on a page. */
export function connect({ apiKey, authDomain, projectId }: WebSettings): void {
  if (auth) return;
  auth = initializeAuth(initializeApp({ apiKey, authDomain, projectId }), { persistence: inMemoryPersistence });
  if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR) {
    connectAuthEmulator(auth, process.env.NEXT_PUBLIC_FIREBASE_EMULATOR, { disableWarnings: true });
    auth.settings.appVerificationDisabledForTesting = true;
  }
}

export async function sendCode(mobile: string, container: HTMLElement): Promise<ConfirmationResult> {
  // A reCAPTCHA can be used once, so each attempt gets its own element.
  const element = container.appendChild(document.createElement('div'));
  const verifier = new RecaptchaVerifier(auth, element, { size: 'invisible' });
  try {
    return await signInWithPhoneNumber(auth, mobile, verifier);
  } finally {
    verifier.clear();
    element.remove();
  }
}

export const confirmCode = async (confirmation: ConfirmationResult, code: string) => tokenOf((await confirmation.confirm(code)).user);

/** Opens Google's window. Call it straight after a click, or the browser blocks the window. */
export async function google(): Promise<string> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return tokenOf((await signInWithPopup(auth, provider, browserPopupRedirectResolver)).user);
}

/** Returns the token our API checks. Our own session takes over from there, so Firebase is signed out. */
async function tokenOf(user: User): Promise<string> {
  const token = await user.getIdToken();
  await signOut(auth);
  return token;
}

export function firebaseMessage(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code !== 'string' || !code.startsWith('auth/')) return null;
  const messages: Record<string, string> = {
    'auth/invalid-verification-code': 'That code is not correct.',
    'auth/code-expired': 'This code has expired. Please ask for a new one.',
    'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
    'auth/quota-exceeded': 'No more codes can be sent right now. Please try again later.',
    'auth/popup-blocked': 'The browser blocked the Google window. Allow pop-ups for this site and try again.',
    'auth/popup-closed-by-user': 'The Google window was closed before you signed in.',
    'auth/cancelled-popup-request': 'The Google window was closed before you signed in.',
    'auth/network-request-failed': 'Could not reach the sign-in service. Check the internet connection.',
  };
  if (messages[code]) return messages[code];
  // Trying again does not help here: something is wrong in the Firebase project. The name says what.
  return `Firebase could not do this (${code.slice(5)}). Please use another way to sign in.`;
}
export type { ConfirmationResult };
