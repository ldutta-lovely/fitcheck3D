import { verifyToken } from '../utils/security.js';

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

/**
 * Creates `requireAuth` and `optionalAuth` Express middleware bound to `authSecret`.
 */
export function createAuthMiddleware(authSecret) {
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

  return { requireAuth, optionalAuth };
}
