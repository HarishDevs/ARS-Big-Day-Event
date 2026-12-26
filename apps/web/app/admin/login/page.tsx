import type { Metadata } from 'next';
import { Notice } from '../../notice';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Admin sign-in' };

export default function LoginPage() {
  const firebase = !!(process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  return (
    <Notice title="Admin sign-in">
      <LoginForm firebase={firebase} />
    </Notice>
  );
}
