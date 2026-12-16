/** Tiny in-process login throttle. Self-host runs a single Next server, so in-memory state is enough;
 *  it resets on restart (documented limitation) and never blocks a successful sign-in. */
export interface LoginLimiter {
  isBlocked: (key: string) => boolean;
  recordFailure: (key: string) => void;
  recordSuccess: (key: string) => void;
}

export function createLoginLimiter(maxAttempts = 10, windowMs = 15 * 60 * 1000, now: () => number = Date.now): LoginLimiter {
  const hits = new Map<string, { count: number; windowStart: number }>();
  const fresh = (key: string) => {
    const t = now();
    const cur = hits.get(key);
    if (!cur || t - cur.windowStart >= windowMs) {
      hits.set(key, { count: 0, windowStart: t });
      return hits.get(key)!;
    }
    return cur;
  };
  return {
    isBlocked: (key) => fresh(key.trim().toLowerCase()).count >= maxAttempts,
    recordFailure: (key) => { fresh(key.trim().toLowerCase()).count++; },
    recordSuccess: (key) => { hits.delete(key.trim().toLowerCase()); },
  };
}

export const loginLimiter = createLoginLimiter();
