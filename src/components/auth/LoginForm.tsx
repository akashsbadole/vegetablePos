'use client';
import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { Button, Card, Field, Input } from '@/components/ui/primitives';

export default function LoginForm({ callbackUrl, demoEnabled }: { callbackUrl: string; demoEnabled: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const res = await signIn('credentials', { email: email.trim(), password, redirect: false });
    if (res?.error) { setError('Invalid email or password'); setBusy(false); return; }
    // callbackUrl may be absolute (middleware sends a full URL) — keep only same-origin path.
    let target = '/';
    try {
      const u = new URL(callbackUrl, window.location.origin);
      if (u.origin === window.location.origin) target = `${u.pathname}${u.search}${u.hash}`;
    } catch { /* keep '/' */ }
    window.location.href = target;
  };

  return (
    <main className="grid flex-1 place-items-center p-4">
      <Card className="w-full max-w-sm">
        <h1 className="text-center text-2xl font-extrabold tracking-tight">🥬 Sabzi POS</h1>
        <p className="mb-4 text-center font-semibold text-slate-500">Sign in to open the counter</p>
        <form onSubmit={(e) => void submit(e)} className="space-y-3">
          <Field label="Email"><Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@yourshop.com" /></Field>
          <Field label="Password"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 font-bold text-rose-700 ring-1 ring-rose-200">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? 'Signing in…' : 'Sign in'}</Button>
        </form>
        {demoEnabled && (
          <p className="mt-4 rounded-lg bg-slate-50 p-3 text-center text-sm font-semibold text-slate-600 ring-1 ring-slate-200">
            Demo users — Owner: <span className="font-mono">owner@local / owner1234</span><br />
            Staff: <span className="font-mono">staff@local / staff1234</span>
          </p>
        )}
      </Card>
    </main>
  );
}
