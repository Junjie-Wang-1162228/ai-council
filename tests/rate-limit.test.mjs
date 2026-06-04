import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createRateLimiter,
  getClientIp,
} from '../lib/rate-limit.mjs';

test('createRateLimiter allows max attempts per window and rejects overflow', () => {
  let now = 0;
  const limiter = createRateLimiter({
    max: 2,
    windowMs: 1000,
    now: () => now,
  });

  assert.deepEqual(limiter.consume('ip:127.0.0.1'), {
    allowed: true,
    remaining: 1,
    resetAt: 1000,
    retryAfterMs: 0,
  });
  assert.deepEqual(limiter.consume('ip:127.0.0.1'), {
    allowed: true,
    remaining: 0,
    resetAt: 1000,
    retryAfterMs: 0,
  });
  assert.deepEqual(limiter.consume('ip:127.0.0.1'), {
    allowed: false,
    remaining: 0,
    resetAt: 1000,
    retryAfterMs: 1000,
  });

  now = 1000;

  assert.deepEqual(limiter.consume('ip:127.0.0.1'), {
    allowed: true,
    remaining: 1,
    resetAt: 2000,
    retryAfterMs: 0,
  });
});

test('createRateLimiter tracks independent keys separately', () => {
  const limiter = createRateLimiter({
    max: 1,
    windowMs: 1000,
    now: () => 10,
  });

  assert.equal(limiter.consume('ip:one').allowed, true);
  assert.equal(limiter.consume('ip:one').allowed, false);
  assert.equal(limiter.consume('ip:two').allowed, true);
});

test('getClientIp prefers x-forwarded-for and falls back to remoteAddr', () => {
  const forwardedRequest = new Request('https://example.test', {
    headers: {
      'x-forwarded-for': ' 203.0.113.10, 198.51.100.7 ',
      remoteAddr: '192.0.2.5',
    },
  });
  const remoteAddrRequest = new Request('https://example.test', {
    headers: {
      remoteAddr: '192.0.2.5',
    },
  });

  assert.equal(getClientIp(forwardedRequest), '203.0.113.10');
  assert.equal(getClientIp(remoteAddrRequest), '192.0.2.5');
});
