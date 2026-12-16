import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { NextResponse } from 'next/server';
import { loginLimiter } from '@/lib/ratelimit';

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

// One-time production configuration warnings (never print secrets).
const g = globalThis as unknown as { vposAuthWarned?: boolean };
if (!g.vposAuthWarned && process.env.NODE_ENV === 'production') {
  g.vposAuthWarned = true;
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
    console.warn('[auth] AUTH_SECRET is missing or shorter than 32 characters — set a long random secret (npx auth secret).');
  }
  if (demoUsersEnabled()) {
    console.warn('[auth] Demo users are ENABLED (owner@local / staff@local). Disable AUTH_ALLOW_DEMO_USERS before real use.');
  }
  if (process.env.OWNER_PASSWORD === 'owner1234' || process.env.STAFF_PASSWORD === 'staff1234') {
    console.warn('[auth] A configured password matches a known demo default — change it.');
  }
}

const STAFF_ALLOWED = ['/', '/dashboard', '/queue'];
const trustProxy = (): boolean => process.env.TRUST_PROXY === 'true';

/** API routes staff may call. Owners may call every API route. */
function staffApiAllowed(method: string, path: string): boolean {
  if (path === '/api/sync' && method === 'POST') return true;
  if (path === '/api/print' && method === 'POST') return true;
  if (path === '/api/upi' && (method === 'GET' || method === 'POST')) return true;
  if (path === '/api/reports/daily' && method === 'GET') return true;
  return false;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  // Self-hosted shop server (often a LAN IP/hostname, no AUTH_URL): Auth.js must
  // accept the request Host header or every LAN login fails with UntrustedHost.
  // When AUTH_URL is set (proxied/public hosting) only that canonical origin is
  // trusted. TRUST_PROXY additionally lets our own callback trust forwarded
  // headers — enable it only behind your own reverse proxy.
  trustHost: !process.env.AUTH_URL,
  pages: { signIn: '/login' },
  providers: [
    Credentials({
      credentials: { email: { label: 'Email', type: 'email' }, password: { label: 'Password', type: 'password' } },
      async authorize(creds) {
        const email = String(creds?.email ?? '').trim().toLowerCase();
        const password = String(creds?.password ?? '');
        if (!email || loginLimiter.isBlocked(email)) return null;
        const user = shopUsers().find((u) => u.email === email && u.password === password);
        if (!user) { loginLimiter.recordFailure(email); return null; }
        loginLimiter.recordSuccess(email);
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
      if (path.startsWith('/api/auth') || path === '/login' || path === '/api/health' || path === '/api/upi/webhook') return true;
      // API consumers get JSON, never page redirects: following a redirect turns
      // a sync POST into a page load and the client cannot tell auth failure from success.
      if (path.startsWith('/api/')) {
        if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const role = (session.user as { role?: Role }).role ?? 'staff';
        if (role === 'staff' && !staffApiAllowed(request.method, path)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        return true;
      }
      // Next.js builds request.nextUrl from the server's bind hostname (-H), not the
      // Host header — on a LAN IP/hostname that sends browsers to the wrong origin
      // (and drops the session cookie). Prefer AUTH_URL, then Host headers
      // (forwarded ones only behind a trusted proxy).
      const host = trustProxy()
        ? (request.headers.get('x-forwarded-host') ?? request.headers.get('host'))
        : request.headers.get('host');
      const proto = trustProxy()
        ? (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', ''))
        : request.nextUrl.protocol.replace(':', '');
      const origin = process.env.AUTH_URL ?? (host ? `${proto}://${host}` : request.nextUrl.origin);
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
