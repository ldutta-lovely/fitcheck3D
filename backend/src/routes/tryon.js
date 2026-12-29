import express from 'express';
import { getTryonProviderStatus } from '../services/tryonProvider.js';

export function createTryonRouter({ env }) {
  const router = express.Router();

  router.get('/providers', (_req, res) => {
    const status = getTryonProviderStatus(env.tryon);
    return res.status(200).json(status);
  });

  return router;
}
