import type { AdminSignInWays } from '@bigday/shared-types';

/** What the website was built with. Settings saved in the admin site come before these. */
export const BUILT_IN: NonNullable<AdminSignInWays['firebase']> = {
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '', apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? '', authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
};
