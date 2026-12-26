// Loaded only on the sign-in page.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, RecaptchaVerifier, signInWithPhoneNumber, signOut, type ConfirmationResult } from 'firebase/auth';

const auth = initializeAuth(initializeApp({
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY!,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
}), { persistence: inMemoryPersistence });
if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR) {
  connectAuthEmulator(auth, process.env.NEXT_PUBLIC_FIREBASE_EMULATOR, { disableWarnings: true });
  auth.settings.appVerificationDisabledForTesting = true;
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

/** Returns the token our API checks. Our own session takes over from there, so Firebase is signed out. */
export async function confirmCode(confirmation: ConfirmationResult, code: string): Promise<string> {
  const { user } = await confirmation.confirm(code);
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
    'auth/network-request-failed': 'Could not reach the sign-in service. Check the internet connection.',
  };
  if (messages[code]) return messages[code];
  // Trying again does not help here: something is wrong in the Firebase project. The name says what.
  return `The code could not be sent. Tell your administrator: ${code.slice(5)}.`;
}
export type { ConfirmationResult };
