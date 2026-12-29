import express from 'express';
import { hashPassword, signToken, verifyPassword } from '../utils/security.js';
import { validateLoginInput, validateRegisterInput } from '../utils/validators.js';

const DUMMY_SCRYPT_HASH = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;

function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function createAuthRouter({ store, env, requireAuth }) {
  const router = express.Router();

  router.post('/register', async (req, res, next) => {
    try {
      const parsed = validateRegisterInput(req.body);
      if (!parsed.ok) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: parsed.errors,
        });
      }

      const existing = await store.findUserByEmail(parsed.data.email);
      if (existing) {
        return res.status(409).json({
          error: 'An account with this email already exists',
          code: 'EMAIL_EXISTS',
        });
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const user = await store.createUser({
        email: parsed.data.email,
        name: parsed.data.name,
        passwordHash,
      });

      const token = signToken(
        { sub: user.id, email: user.email, role: user.role },
        env.authSecret,
        env.authTtlSeconds
      );

      return res.status(201).json({
        token,
        expiresIn: env.authTtlSeconds,
        user: toPublicUser(user),
      });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({
          error: 'An account with this email already exists',
          code: 'EMAIL_EXISTS',
        });
      }
      return next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = validateLoginInput(req.body);
      if (!parsed.ok) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: parsed.errors,
        });
      }

      const user = await store.findUserByEmail(parsed.data.email);
      if (!user) {
        await verifyPassword(parsed.data.password, DUMMY_SCRYPT_HASH);
        return res.status(401).json({
          error: 'Invalid email or password',
          code: 'INVALID_CREDENTIALS',
        });
      }

      const valid = await verifyPassword(parsed.data.password, user.passwordHash);
      if (!valid) {
        return res.status(401).json({
          error: 'Invalid email or password',
          code: 'INVALID_CREDENTIALS',
        });
      }

      const token = signToken(
        { sub: user.id, email: user.email, role: user.role },
        env.authSecret,
        env.authTtlSeconds
      );

      return res.status(200).json({
        token,
        expiresIn: env.authTtlSeconds,
        user: toPublicUser(user),
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const user = await store.findUserById(req.user.id);
      if (!user) {
        return res.status(404).json({
          error: 'User not found',
          code: 'NOT_FOUND',
        });
      }
      return res.status(200).json({ user: toPublicUser(user) });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
