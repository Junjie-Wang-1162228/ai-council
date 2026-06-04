export const rateLimitConfigs = {
  register: {
    max: 10,
    windowMs: 60 * 60 * 1000,
  },
  login: {
    max: 20,
    windowMs: 15 * 60 * 1000,
  },
};

function assertPositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
}

export function createRateLimiter({ max, windowMs, now = () => Date.now() }) {
  assertPositiveInteger(max, 'max');
  assertPositiveInteger(windowMs, 'windowMs');

  const buckets = new Map();

  return {
    consume(key) {
      const normalizedKey = String(key || 'unknown');
      const currentTime = now();
      const existingBucket = buckets.get(normalizedKey);
      const bucket = !existingBucket || currentTime >= existingBucket.resetAt
        ? { count: 0, resetAt: currentTime + windowMs }
        : existingBucket;

      if (bucket.count >= max) {
        buckets.set(normalizedKey, bucket);

        return {
          allowed: false,
          remaining: 0,
          resetAt: bucket.resetAt,
          retryAfterMs: Math.max(0, bucket.resetAt - currentTime),
        };
      }

      bucket.count += 1;
      buckets.set(normalizedKey, bucket);

      return {
        allowed: true,
        remaining: Math.max(0, max - bucket.count),
        resetAt: bucket.resetAt,
        retryAfterMs: 0,
      };
    },
    reset(key) {
      buckets.delete(String(key || 'unknown'));
    },
    clear() {
      buckets.clear();
    },
  };
}

export function getClientIp(request) {
  const forwarded = request?.headers?.get?.('x-forwarded-for');

  if (forwarded) {
    const firstForwardedIp = forwarded
      .split(',')
      .map((part) => part.trim())
      .find(Boolean);

    if (firstForwardedIp) {
      return firstForwardedIp;
    }
  }

  const remoteAddr = request?.headers?.get?.('remoteAddr')
    || request?.headers?.get?.('remote-addr')
    || request?.headers?.get?.('x-real-ip')
    || request?.ip
    || request?.socket?.remoteAddress
    || request?.connection?.remoteAddress;

  return typeof remoteAddr === 'string' && remoteAddr.trim()
    ? remoteAddr.trim()
    : 'unknown';
}

export function checkRateLimit(limiter, request, scope) {
  const ip = getClientIp(request);

  return {
    ip,
    ...limiter.consume(`${scope}:${ip}`),
  };
}

export const registerRateLimiter = createRateLimiter(rateLimitConfigs.register);
export const loginRateLimiter = createRateLimiter(rateLimitConfigs.login);
