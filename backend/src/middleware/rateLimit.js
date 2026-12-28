/**
 * Lightweight sliding-window in-memory rate limiter keyed by client IP.
 */
export function createRateLimiter({ windowMs = 60_000, max = 60, enabled = true } = {}) {
  const hits = new Map();

  return function rateLimit(req, res, next) {
    if (!enabled) return next();

    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      // Bound memory growth when many unique IPs hit the endpoint
      if (hits.size > 5000) {
        for (const [k, v] of hits.entries()) {
          if (now >= v.resetAt) hits.delete(k);
        }
      }
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests, please try again shortly',
        code: 'RATE_LIMITED',
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  };
}
