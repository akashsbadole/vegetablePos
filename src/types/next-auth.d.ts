export {};

declare module 'next-auth' {
  interface User { role?: 'owner' | 'staff' }
  interface Session { user: { name?: string | null; email?: string | null; image?: string | null; role?: 'owner' | 'staff' } }
}

declare module 'next-auth/jwt' {
  interface JWT { role?: 'owner' | 'staff' }
}
