import express from 'express';
import { isShapeValidForGender, isUuid, readQueryParam, validateLookInput } from '../utils/validators.js';

export function createLooksRouter({ store, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const limitP = readQueryParam(req.query.limit, 'limit');
      const offsetP = readQueryParam(req.query.offset, 'offset');
      if (!limitP.ok) return res.status(400).json({ error: limitP.error, code: 'VALIDATION_ERROR' });
      if (!offsetP.ok) return res.status(400).json({ error: offsetP.error, code: 'VALIDATION_ERROR' });
      const limitRaw = limitP.value !== null ? Number(limitP.value) : 50;
      const offsetRaw = offsetP.value !== null ? Number(offsetP.value) : 0;
      if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 100) {
        return res.status(400).json({ error: 'limit must be an integer between 1 and 100', code: 'VALIDATION_ERROR' });
      }
      if (!Number.isInteger(offsetRaw) || offsetRaw < 0) {
        return res.status(400).json({ error: 'offset must be a non-negative integer', code: 'VALIDATION_ERROR' });
      }
      const allLooks = await store.listLooksByUser(req.user.id);
      const looks = allLooks.slice(offsetRaw, offsetRaw + limitRaw);
      return res.status(200).json({ looks, total: allLooks.length, limit: limitRaw, offset: offsetRaw });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = validateLookInput(req.body, { partial: false });
      if (!parsed.ok) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: parsed.errors,
        });
      }

      if (parsed.data.profileId) {
        const ownsProfile = await store.findProfileById(parsed.data.profileId, req.user.id);
        if (!ownsProfile) {
          return res.status(404).json({
            error: 'Referenced body profile not found',
            code: 'NOT_FOUND',
          });
        }
      }

      const look = await store.createLook(req.user.id, parsed.data);
      return res.status(201).json({ look });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid look ID', code: 'INVALID_ID' });
      }
      const look = await store.findLookById(req.params.id, req.user.id);
      if (!look) {
        return res.status(404).json({ error: 'Saved look not found', code: 'NOT_FOUND' });
      }
      return res.status(200).json({ look });
    } catch (err) {
      return next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid look ID', code: 'INVALID_ID' });
      }
      const parsed = validateLookInput(req.body, { partial: true });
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

      const existing = await store.findLookById(req.params.id, req.user.id);
      if (!existing) {
        return res.status(404).json({ error: 'Saved look not found', code: 'NOT_FOUND' });
      }
      const nextGender = parsed.data.gender ?? existing.gender;
      const nextShape = parsed.data.shape ?? existing.shape;
      const nextMode = parsed.data.activeOutfitMode ?? existing.activeOutfitMode;
      if (!isShapeValidForGender(nextShape, nextGender)) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: [`shape '${nextShape}' is not valid for gender '${nextGender}'`],
        });
      }
      if (nextGender === 'male' && nextMode === 'dress') {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: ['activeOutfitMode dress is only supported for female looks'],
        });
      }

      if (parsed.data.profileId) {
        const ownsProfile = await store.findProfileById(parsed.data.profileId, req.user.id);
        if (!ownsProfile) {
          return res.status(404).json({
            error: 'Referenced body profile not found',
            code: 'NOT_FOUND',
          });
        }
      }

      const look = await store.updateLook(req.params.id, req.user.id, parsed.data);
      return res.status(200).json({ look });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid look ID', code: 'INVALID_ID' });
      }
      const deleted = await store.deleteLook(req.params.id, req.user.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Saved look not found', code: 'NOT_FOUND' });
      }
      return res.status(200).json({ deleted: true, id: req.params.id });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
