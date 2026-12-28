import express from 'express';
import { isShapeValidForGender, isUuid, validateProfileInput } from '../utils/validators.js';

export function createProfilesRouter({ store, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const profiles = await store.listProfilesByUser(req.user.id);
      return res.status(200).json({ profiles });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = validateProfileInput(req.body, { partial: false });
      if (!parsed.ok) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: parsed.errors,
        });
      }

      const profile = await store.createProfile(req.user.id, parsed.data);
      return res.status(201).json({ profile });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid profile ID', code: 'INVALID_ID' });
      }
      const profile = await store.findProfileById(req.params.id, req.user.id);
      if (!profile) {
        return res.status(404).json({ error: 'Profile not found', code: 'NOT_FOUND' });
      }
      return res.status(200).json({ profile });
    } catch (err) {
      return next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid profile ID', code: 'INVALID_ID' });
      }
      const parsed = validateProfileInput(req.body, { partial: true });
      if (!parsed.ok) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: parsed.errors,
        });
      }
      if (Object.keys(parsed.data).length === 0) {
        return res.status(400).json({
          error: 'At least one updatable field is required',
          code: 'VALIDATION_ERROR',
        });
      }

      const existing = await store.findProfileById(req.params.id, req.user.id);
      if (!existing) {
        return res.status(404).json({ error: 'Profile not found', code: 'NOT_FOUND' });
      }
      const nextGender = parsed.data.gender ?? existing.gender;
      const nextShape = parsed.data.shape ?? existing.shape;
      if (!isShapeValidForGender(nextShape, nextGender)) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: [`shape '${nextShape}' is not valid for gender '${nextGender}'`],
        });
      }

      const profile = await store.updateProfile(req.params.id, req.user.id, parsed.data);
      return res.status(200).json({ profile });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid profile ID', code: 'INVALID_ID' });
      }
      const deleted = await store.deleteProfile(req.params.id, req.user.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Profile not found', code: 'NOT_FOUND' });
      }
      return res.status(200).json({ deleted: true, id: req.params.id });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
