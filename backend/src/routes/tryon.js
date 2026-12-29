import crypto from 'node:crypto';
import express from 'express';
import {
  BODY_BANDS,
  getBodyReference,
  listBodyReferences,
  renderStudioReferenceSvg,
} from '../../data/bodyReferences.js';
import { canonicalizeProductUrl } from '../services/metadataExtractor.js';
import { createTryonStorage } from '../services/storageService.js';
import { createTryonProvider, getTryonProviderStatus } from '../services/tryonProvider.js';
import { safeFetchWithRedirects } from '../utils/ssrfGuard.js';
import { buildCdnAssetUrl, sendCachedAsset } from '../utils/cdnHeaders.js';
import { TRYON_OUTPUT_MIME_TYPES, validateAndReadRasterImage } from '../utils/imageValidator.js';
import { hashIp } from '../utils/security.js';
import { isPlainObject, isUuid, VALID_GENDERS, validateStandardHttpUrl } from '../utils/validators.js';

const VALID_SLOTS = ['top', 'bottom', 'dress'];

export function buildTryonCacheKey({
  gender,
  bodyBand,
  slot,
  productUrl,
  garmentImageUrl = null,
  color = '#c45531',
  style = slot,
}) {
  return crypto
    .createHash('sha256')
    .update(
      `${gender}::${bodyBand}::${slot}::${productUrl}::${garmentImageUrl || ''}::${color}::${style}`
    )
    .digest('hex');
}

function resolveQuotaContext(req, env) {
  const isAuthed = Boolean(req.user?.id);
  const usageKey = isAuthed
    ? `user:${req.user.id}`
    : `ip:${hashIp(req.ip) || 'anon'}`;
  const limit = isAuthed ? env.tryon.dailyUserQuota : env.tryon.dailyAnonQuota;
  return { usageKey, limit };
}

export function resolveBodyBand({ bodyBand, bmi }) {
  const normalizedBand = typeof bodyBand === 'string' ? bodyBand.trim().toLowerCase() : bodyBand;
  if (normalizedBand && BODY_BANDS.includes(normalizedBand)) return normalizedBand;
  const numBmi = Number(bmi);
  if (Number.isFinite(numBmi) && numBmi > 0) {
    if (numBmi < 20) return 'slender';
    if (numBmi < 25) return 'balanced';
    if (numBmi < 30) return 'curvy';
    return 'plus';
  }
  return 'balanced';
}

export function createTryonRouter({ store, env, fetchImpl, lookupFn, skipDnsCheck, optionalAuth, postLimiter } = {}) {
  const router = express.Router();
  const storageMode = store?.mode === 'memory' ? 'memory' : 'disk';
  const storage = createTryonStorage({
    mode: storageMode,
    baseDir: env.tryon.storageDir,
  });
  const provider = createTryonProvider({
    tryonConfig: env.tryon,
    fetchImpl,
    pollIntervalMs: env.nodeEnv === 'test' ? 15 : 250,
  });
  const inFlightJobs = new Map();

  router.get('/providers', (_req, res) => {
    const status = getTryonProviderStatus(env.tryon);
    return res.status(200).json(status);
  });

  router.get('/references', (req, res) => {
    if (Array.isArray(req.query.gender) || Array.isArray(req.query.bodyBand)) {
      return res.status(400).json({
        error: 'Duplicate gender or bodyBand query parameter is not allowed',
        code: 'BAD_REQUEST',
      });
    }
    const gender = req.query.gender !== undefined ? String(req.query.gender).trim().toLowerCase() : undefined;
    const bodyBand = req.query.bodyBand !== undefined ? String(req.query.bodyBand).trim().toLowerCase() : undefined;

    if (gender !== undefined && gender !== '' && !VALID_GENDERS.includes(gender)) {
      return res.status(400).json({
        error: `gender filter must be one of: ${VALID_GENDERS.join(', ')}`,
        code: 'BAD_REQUEST',
      });
    }
    if (bodyBand !== undefined && bodyBand !== '' && !BODY_BANDS.includes(bodyBand)) {
      return res.status(400).json({
        error: `bodyBand filter must be one of: ${BODY_BANDS.join(', ')}`,
        code: 'BAD_REQUEST',
      });
    }

    const references = listBodyReferences({
      gender: gender || undefined,
      bodyBand: bodyBand || undefined,
      referenceBaseUrl: env.tryon.referenceBaseUrl,
    });
    return res.json({ count: references.length, references });
  });

  router.get('/references/:gender/:band/preview', (req, res) => {
    const svg = renderStudioReferenceSvg({ gender: req.params.gender, bodyBand: req.params.band });
    if (!svg) {
      return res.status(404).json({
        error: 'Studio body reference not found',
        code: 'NOT_FOUND',
      });
    }
    return sendCachedAsset(req, res, {
      payload: svg,
      contentType: 'image/svg+xml; charset=utf-8',
      maxAgeSeconds: 86400,
      staleWhileRevalidateSeconds: 604800,
    });
  });

  router.get('/assets/:key', async (req, res, next) => {
    try {
      const obj = await storage.getObject(req.params.key);
      if (!obj.ok) {
        return res.status(obj.reason === 'INVALID_KEY' ? 400 : 404).json({
          error: obj.reason === 'INVALID_KEY' ? 'Invalid asset key' : 'Try-on asset not found',
          code: obj.reason === 'INVALID_KEY' ? 'INVALID_ID' : 'NOT_FOUND',
        });
      }
      return sendCachedAsset(req, res, {
        payload: obj.buffer,
        contentType: obj.mimeType,
        maxAgeSeconds: 604800,
        staleWhileRevalidateSeconds: 2592000,
        immutable: true,
      });
    } catch (err) {
      return next(err);
    }
  });

  const authOpt = optionalAuth || ((_req, _res, next) => next());
  const applyPostLimiter = postLimiter || ((_req, _res, next) => next());

  router.get('/quota', authOpt, async (req, res, next) => {
    try {
      const { usageKey, limit } = resolveQuotaContext(req, env);
      const usage = await store.getTryonUsage(usageKey);
      const used = Number(usage?.requestCount || 0);
      const spendInr = Number(usage?.spendInr || 0);
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        usageKey,
        limit,
        used,
        remaining: Math.max(0, limit - used),
        spendInr,
        dailySpendCapInr: env.tryon.dailySpendCapInr,
        usageDate: usage?.usageDate || new Date().toISOString().slice(0, 10),
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', applyPostLimiter, authOpt, async (req, res, next) => {
    try {
      if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: 'Request body must be a JSON object', code: 'BAD_REQUEST' });
      }

      const gender = req.body.gender;
      if (!VALID_GENDERS.includes(gender)) {
        return res.status(422).json({ error: 'gender must be female or male', code: 'VALIDATION_ERROR' });
      }

      const slot = req.body.slot || 'top';
      if (!VALID_SLOTS.includes(slot)) {
        return res.status(422).json({ error: 'slot must be top, bottom, or dress', code: 'VALIDATION_ERROR' });
      }
      if (gender === 'male' && slot === 'dress') {
        return res.status(422).json({ error: 'dress slot is only supported for female try-on', code: 'VALIDATION_ERROR' });
      }

      let bodyBandInput = req.body.bodyBand;
      if (bodyBandInput !== undefined && bodyBandInput !== null) {
        const normalizedInput = typeof bodyBandInput === 'string' ? bodyBandInput.trim().toLowerCase() : null;
        if (!normalizedInput || !BODY_BANDS.includes(normalizedInput)) {
          return res.status(422).json({
            error: `bodyBand must be one of: ${BODY_BANDS.join(', ')}`,
            code: 'VALIDATION_ERROR',
          });
        }
        bodyBandInput = normalizedInput;
      }
      if (req.body.bmi !== undefined && req.body.bmi !== null) {
        const numericBmi = Number(req.body.bmi);
        if (!Number.isFinite(numericBmi) || numericBmi < 10 || numericBmi > 80) {
          return res.status(422).json({
            error: 'bmi must be a valid number between 10 and 80',
            code: 'VALIDATION_ERROR',
          });
        }
      }
      if (req.body.refresh !== undefined && typeof req.body.refresh !== 'boolean') {
        return res.status(422).json({
          error: 'refresh must be a boolean',
          code: 'VALIDATION_ERROR',
        });
      }
      const bodyBand = resolveBodyBand({ bodyBand: bodyBandInput, bmi: req.body.bmi });

      const urlCheck = validateStandardHttpUrl(req.body.productUrl);
      if (!urlCheck.ok) {
        return res.status(422).json({
          error: `Invalid productUrl: ${urlCheck.error}`,
          code: 'VALIDATION_ERROR',
        });
      }
      const productUrl = canonicalizeProductUrl(urlCheck.url);

      let garmentImageUrl = null;
      if (req.body.garmentImageUrl !== undefined && req.body.garmentImageUrl !== null) {
        const imgCheck = validateStandardHttpUrl(req.body.garmentImageUrl);
        if (!imgCheck.ok) {
          return res.status(422).json({
            error: `Invalid garmentImageUrl: ${imgCheck.error}`,
            code: 'VALIDATION_ERROR',
          });
        }
        garmentImageUrl = imgCheck.url;
      }

      const providerStatus = provider.getStatus();
      const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : 'Garment Try-On';
      const style = typeof req.body.style === 'string' ? req.body.style.trim().slice(0, 40) : slot;
      const color = typeof req.body.color === 'string' ? req.body.color.trim().slice(0, 24) : '#c45531';
      const modelImageUrl =
        getBodyReference({
          gender,
          bodyBand,
          referenceBaseUrl: env.tryon.referenceBaseUrl,
        })?.modelImageUrl || `/api/tryon/references/${gender}/${bodyBand}/preview`;
      const cacheKey = buildTryonCacheKey({
        gender,
        bodyBand,
        slot,
        productUrl,
        garmentImageUrl,
        color,
        style,
      });

      const forceRefresh = req.body.refresh === true;
      const inFlightKey = `${cacheKey}::${req.user?.id ? `user:${req.user.id}` : 'anon'}`;
      let resolveInFlight = null;
      let settledInFlight = null;

      if (!forceRefresh) {
        const activePromise = inFlightJobs.get(inFlightKey);
        if (activePromise) {
          const sharedJob = await activePromise;
          if (sharedJob) {
            const latest = (await store.findTryonJobById(sharedJob.id)) || sharedJob;
            return res.status(202).json({
              cached: false,
              deduplicated: true,
              job: latest,
              pollUrl: `/api/tryon/${latest.id}`,
            });
          }
        }
        const slotPromise = new Promise((r) => {
          resolveInFlight = r;
        });
        if (inFlightJobs.size > 500) {
          const oldestInFlight = inFlightJobs.keys().next().value;
          inFlightJobs.delete(oldestInFlight);
        }
        inFlightJobs.set(inFlightKey, slotPromise);
      }

      const releaseSlot = () => {
        if (resolveInFlight) {
          resolveInFlight(null);
          resolveInFlight = null;
          inFlightJobs.delete(inFlightKey);
        }
      };

      try {
        if (!forceRefresh) {
          const cachedHit = await store.getTryonCache(cacheKey);
          const canServeProvider =
            cachedHit && (cachedHit.provider !== 'mock' || providerStatus.provider === 'mock');
          if (canServeProvider) {
            const assetCheck = await storage.getObject(cachedHit.storageKey);
            if (assetCheck.ok) {
              const activeResultUrl = cachedHit.storageKey
                ? buildCdnAssetUrl(`/api/tryon/assets/${cachedHit.storageKey}`, env.cdnAssetBaseUrl)
                : cachedHit.resultImageUrl;
              const cachedJob = await store.createTryonJob({
                userId: req.user?.id ?? null,
                provider: cachedHit.provider || providerStatus.provider,
                status: 'completed',
                gender,
                bodyBand,
                slot,
                productUrl,
                garmentImageUrl,
                modelImageUrl,
                resultImageUrl: activeResultUrl,
                storageKey: cachedHit.storageKey,
                costInr: 0,
                latencyMs: 1,
                cacheKey,
                cached: true,
                completedAt: new Date().toISOString(),
              });
              releaseSlot();
              res.setHeader('X-Cache', 'HIT');
              return res.status(200).json({
                cached: true,
                costInr: 0,
                job: cachedJob,
                pollUrl: `/api/tryon/${cachedJob.id}`,
              });
            }
          }
        }

        if (!providerStatus.configured) {
          releaseSlot();
          return res.status(503).json({
            error: `Try-on provider '${providerStatus.provider}' is not configured`,
            code: 'SERVICE_UNAVAILABLE',
          });
        }
        if (!providerStatus.withinCap) {
          releaseSlot();
          return res.status(422).json({
            error: 'Try-on provider cost exceeds configured per-request cap',
            code: 'COST_CAP_EXCEEDED',
          });
        }

        const { usageKey, limit } = resolveQuotaContext(req, env);
        const chargedCost = providerStatus.estimatedCostInr ?? 0;
        const quotaRes = await store.consumeTryonQuota({
          usageKey,
          dailyLimit: limit,
          costInr: chargedCost,
          dailySpendCapInr: env.tryon.dailySpendCapInr,
        });
        if (!quotaRes.allowed) {
          releaseSlot();
          const now = new Date();
          const utcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
          const retryAfterSec = Math.max(60, Math.ceil((utcMidnight - now.getTime()) / 1000));
          res.setHeader('Retry-After', String(retryAfterSec));
          return res.status(429).json({
            error:
              quotaRes.reason === 'DAILY_SPEND_CAP_EXCEEDED'
                ? 'Daily try-on spend cap reached; please try again tomorrow'
                : `Daily try-on quota exceeded (${quotaRes.used}/${quotaRes.limit} used today)`,
            code: 'QUOTA_EXCEEDED',
            reason: quotaRes.reason,
            used: quotaRes.used,
            limit: quotaRes.limit,
            remaining: quotaRes.remaining,
          });
        }

        const job = await store.createTryonJob({
          userId: req.user?.id ?? null,
          provider: providerStatus.provider,
          status: 'queued',
          gender,
          bodyBand,
          slot,
          productUrl,
          garmentImageUrl,
          modelImageUrl,
          cacheKey,
        });

        settledInFlight = Promise.resolve(job);
        if (resolveInFlight) {
          inFlightJobs.set(inFlightKey, settledInFlight);
          resolveInFlight(job);
          resolveInFlight = null;
        }

        const startedAt = Date.now();
        const failJobAndRefund = async (errorMessage, providerJobId = null) => {
          await store.updateTryonJob(job.id, {
            status: 'failed',
            ...(providerJobId ? { providerJobId } : {}),
            errorMessage,
            latencyMs: Date.now() - startedAt,
            completedAt: new Date().toISOString(),
          });
          if (typeof store.refundTryonQuota === 'function') {
            await store.refundTryonQuota({ usageKey, costInr: chargedCost });
          }
        };

        setImmediate(async () => {
          try {
            await store.updateTryonJob(job.id, { status: 'processing' });
            const submitRes = await provider.submitJob({
              gender,
              bodyBand,
              slot,
              style,
              title,
              color,
              productUrl,
              garmentImageUrl,
              modelImageUrl: job.modelImageUrl,
            });

            if (!submitRes.ok) {
              await failJobAndRefund(submitRes.error || submitRes.code || 'Try-on generation failed');
              return;
            }

            let outBuf = submitRes.outputBuffer;
            let mimeType = submitRes.mimeType || 'image/png';
            let ext = submitRes.ext || 'png';

            if (!outBuf && submitRes.remoteOutputUrl) {
              const dl = await safeFetchWithRedirects(submitRes.remoteOutputUrl, {
                fetchImpl,
                lookupFn,
                skipDnsCheck: skipDnsCheck ?? (env.nodeEnv === 'test' && !lookupFn),
                timeoutMs: 8000,
                maxRedirects: 2,
              });
              if (!dl.ok || !dl.response?.ok) {
                await failJobAndRefund(
                  'Failed to download generated try-on output safely',
                  submitRes.providerJobId
                );
                return;
              }
              const validated = await validateAndReadRasterImage(dl.response, {
                maxBytes: 8 * 1024 * 1024,
                allowedMimeTypes: TRYON_OUTPUT_MIME_TYPES,
              });
              if (!validated.ok) {
                await failJobAndRefund(validated.error, submitRes.providerJobId);
                return;
              }
              outBuf = validated.buffer;
              mimeType = validated.mimeType;
              ext = validated.ext;
            }

            if (!outBuf || outBuf.length === 0) {
              await failJobAndRefund(
                'Try-on provider completed without image payload',
                submitRes.providerJobId
              );
              return;
            }

            const key = `tryon_${job.id.replace(/-/g, '')}.${ext}`;
            const stored = await storage.putObject({ key, buffer: outBuf, mimeType });

            const publicResultUrl = buildCdnAssetUrl(stored.publicPath, env.cdnAssetBaseUrl);
            await store.updateTryonJob(job.id, {
              status: 'completed',
              providerJobId: submitRes.providerJobId,
              resultImageUrl: publicResultUrl,
              storageKey: stored.key,
              costInr: submitRes.costInr ?? 0,
              latencyMs: Date.now() - startedAt,
              completedAt: new Date().toISOString(),
            });
            await store.upsertTryonCache({
              cacheKey,
              gender,
              bodyBand,
              slot,
              productUrl,
              resultImageUrl: publicResultUrl,
              storageKey: stored.key,
              provider: providerStatus.provider,
              ttlMs: env.tryon.cacheTtlMs,
            });
          } catch (bgErr) {
            await failJobAndRefund(bgErr?.message || 'Unexpected try-on worker failure');
          } finally {
            if (inFlightJobs.get(inFlightKey) === settledInFlight) {
              inFlightJobs.delete(inFlightKey);
            }
          }
        });

        res.setHeader('X-Cache', 'MISS');
        return res.status(202).json({
          cached: false,
          quota: {
            used: quotaRes.used,
            limit: quotaRes.limit,
            remaining: quotaRes.remaining,
          },
          job,
          pollUrl: `/api/tryon/${job.id}`,
        });
      } catch (innerErr) {
        releaseSlot();
        throw innerErr;
      }
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', authOpt, async (req, res, next) => {
    try {
      if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid try-on job ID', code: 'INVALID_ID' });
      }
      const job = await store.findTryonJobById(req.params.id);
      if (!job || (job.userId && req.user?.id !== job.userId)) {
        return res.status(404).json({ error: 'Try-on job not found', code: 'NOT_FOUND' });
      }
      return res.status(200).json({ job });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
