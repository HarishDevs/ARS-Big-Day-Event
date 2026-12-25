import type { Metadata } from 'next';
import { Notice } from '../../notice';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Admin sign-in' };

export default function LoginPage() {
  const ready = !!(process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  return (
    <Notice title="Admin sign-in">
      {ready ? <LoginForm /> : <p>Sign-in is not set up yet. Add the Firebase settings first.</p>}
    </Notice>
  );
}
