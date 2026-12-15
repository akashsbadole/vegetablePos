import { demoUsersEnabled } from '@/auth';
import LoginForm from '@/components/auth/LoginForm';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  const { callbackUrl } = await searchParams;
  return <LoginForm callbackUrl={callbackUrl || '/'} demoEnabled={demoUsersEnabled()} />;
}
