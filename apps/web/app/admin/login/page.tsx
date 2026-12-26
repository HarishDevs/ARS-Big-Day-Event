import type { Metadata } from 'next';
import { Notice } from '../../notice';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Admin sign-in' };

export default function LoginPage() {
  return (
    <Notice title="Admin sign-in" icon="shield">
      <LoginForm />
    </Notice>
  );
}
