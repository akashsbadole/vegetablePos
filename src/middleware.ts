import { auth } from '@/auth';

export default auth;

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/.*|.*\\.(?:png|svg|ico|csv)$).*)'],
};
