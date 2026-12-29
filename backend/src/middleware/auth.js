import crypto from 'node:crypto';
import { verifyToken } from '../utils/security.js';

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.trim().match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : null;
}

function timingSafeSecretMatch(presented, expected) {
  if (!presented || !expected || typeof presented !== 'string') return false;
  const a = crypto.createHash('sha256').update(presented).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Creates `requireAuth`, `optionalAuth`, and `requirePartner` Express middleware.
 */
export function createAuthMiddleware(authSecret, { partnerConsoleKey = '' } = {}) {
  function requireAuth(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }

    const payload = verifyToken(token, authSecret);
    if (!payload || !payload.sub) {
      return res.status(401).json({
        error: 'Invalid or expired token',
        code: 'INVALID_TOKEN',
      });
    }

    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role || 'user',
    };
    return next();
  }

  function optionalAuth(req, _res, next) {
    const token = extractBearerToken(req);
    if (token) {
      const payload = verifyToken(token, authSecret);
      if (payload && payload.sub) {
        req.user = {
          id: payload.sub,
          email: payload.email,
          role: payload.role || 'user',
        };
      }
    }
    return next();
  }

  function requirePartner(req, res, next) {
    const rawKey = req.headers['x-partner-key'];
    if (Array.isArray(rawKey)) {
      return res.status(400).json({
        error: 'Duplicate X-Partner-Key header is not allowed',
        code: 'VALIDATION_ERROR',
      });
    }
    const presentedKey = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (partnerConsoleKey && presentedKey) {
      if (timingSafeSecretMatch(presentedKey, partnerConsoleKey)) {
        req.user = { id: 'partner-console-key', email: null, role: 'partner' };
        return next();
      }
      return res.status(401).json({
        error: 'Invalid partner API key',
        code: 'UNAUTHORIZED',
      });
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Partner authentication required',
        code: 'UNAUTHORIZED',
      });
    }
    const payload = verifyToken(token, authSecret);
    if (!payload || !payload.sub) {
      return res.status(401).json({
        error: 'Invalid or expired token',
        code: 'INVALID_TOKEN',
      });
    }
    const role = payload.role || 'user';
    if (role !== 'partner' && role !== 'admin') {
      return res.status(403).json({
        error: 'Partner or admin role required',
        code: 'FORBIDDEN',
      });
    }
    req.user = {
      id: payload.sub,
      email: payload.email,
      role,
    };
    return next();
  }

  return { requireAuth, optionalAuth, requirePartner };
}
