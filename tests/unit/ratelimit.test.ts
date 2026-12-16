import { describe, expect, it } from 'vitest';
import { createLoginLimiter } from '@/lib/ratelimit';

describe('login limiter', () => {
  it('blocks after max failures within the window, keyed case-insensitively', () => {
    let now = 1_000_000;
    const lim = createLoginLimiter(3, 60_000, () => now);
    lim.recordFailure('Owner@Local');
    lim.recordFailure('owner@local');
    expect(lim.isBlocked('OWNER@LOCAL')).toBe(false);
    lim.recordFailure('owner@local');
    expect(lim.isBlocked('owner@local')).toBe(true);
    now += 61_000;
    expect(lim.isBlocked('owner@local')).toBe(false);
  });

  it('success resets the counter', () => {
    const lim = createLoginLimiter(2, 60_000, () => 0);
    lim.recordFailure('a@b.c');
    lim.recordSuccess('A@B.C');
    lim.recordFailure('a@b.c');
    expect(lim.isBlocked('a@b.c')).toBe(false);
  });
});
