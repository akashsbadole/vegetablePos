import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { NextResponse } from 'next/server';

export type Role = 'owner' | 'staff';

interface ShopUser { email: string; password: string; role: Role; name: string }

function shopUsers(): ShopUser[] {
  const users: ShopUser[] = [];
  if (process.env.OWNER_EMAIL && process.env.OWNER_PASSWORD) {
    users.push({ email: process.env.OWNER_EMAIL.toLowerCase(), password: process.env.OWNER_PASSWORD, role: 'owner', name: 'Owner' });
  }
  if (process.env.STAFF_EMAIL && process.env.STAFF_PASSWORD) {
    users.push({ email: process.env.STAFF_EMAIL.toLowerCase(), password: process.env.STAFF_PASSWORD, role: 'staff', name: 'Staff' });
  }
  if (!users.length && process.env.AUTH_ALLOW_DEMO_USERS === 'true') {
    users.push({ email: 'owner@local', password: 'owner1234', role: 'owner', name: 'Owner (demo)' });
    users.push({ email: 'staff@local', password: 'staff1234', role: 'staff', name: 'Staff (demo)' });
  }
  return users;
}

export const demoUsersEnabled = (): boolean => process.env.AUTH_ALLOW_DEMO_USERS === 'true' && !process.env.OWNER_EMAIL;

const STAFF_ALLOWED = ['/', '/dashboard'];

export const { handlers, signIn, signOut, auth } = NextAuth({
  // Self-hosted shop server (often LAN IP/hostname): trust the incoming Host header.
  // Behind a public reverse proxy, set AUTH_URL to your canonical URL instead and remove this.
  trustHost: true,
  pages: { signIn: '/login' },
  providers: [
    Credentials({
      credentials: { email: { label: 'Email', type: 'email' }, password: { label: 'Password', type: 'password' } },
      async authorize(creds) {
        const email = String(creds?.email ?? '').trim().toLowerCase();
        const password = String(creds?.password ?? '');
        const user = shopUsers().find((u) => u.email === email && u.password === password);
        if (!user) return null;
        return { id: `${user.role}-${user.email}`, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.role = (user as { role?: Role }).role ?? 'staff';
      return token;
    },
    async session({ session, token }) {
      if (session.user) (session.user as { role?: Role }).role = (token.role as Role | undefined) ?? 'staff';
      return session;
    },
    authorized({ auth: session, request }) {
      const path = request.nextUrl.pathname;
      if (path.startsWith('/api/auth') || path === '/login') return true;
      // Next.js builds request.nextUrl from the server's bind hostname (-H), not the
      // Host header — on a LAN IP/hostname that sends browsers to the wrong origin
      // (and drops the session cookie). Always derive the origin from Host headers.
      const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
      const proto = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
      const origin = host ? `${proto}://${host}` : request.nextUrl.origin;
      if (!session?.user) {
        const signIn = new URL('/login', origin);
        signIn.searchParams.set('callbackUrl', `${origin}${path}${request.nextUrl.search}`);
        return NextResponse.redirect(signIn);
      }
      const role = (session.user as { role?: Role }).role ?? 'staff';
      if (role === 'owner') return true;
      const allowed = STAFF_ALLOWED.some((p) => (p === '/' ? path === '/' : path.startsWith(p)));
      if (allowed) return true;
      return NextResponse.redirect(new URL('/', origin));
    },
  },
});
