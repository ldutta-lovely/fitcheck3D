import express from 'express';
import { listBackupArchives } from '../db/backup.js';
import { auditAffiliateNetworks } from '../services/affiliateNetworkAudit.js';
import { clicksToCsv } from '../utils/partnerProjections.js';
import { readQueryParam, VALID_PLATFORMS } from '../utils/validators.js';

function parseCommonFilters(req) {
  const daysP = readQueryParam(req.query.days, 'days');
  const platP = readQueryParam(req.query.platform, 'platform');
  for (const p of [daysP, platP]) {
    if (!p.ok) return { ok: false, error: p.error };
  }
  const days = daysP.value !== null ? Number(daysP.value) : 30;
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return { ok: false, error: 'days must be an integer between 1 and 365' };
  }
  const platform = platP.value ? platP.value.toLowerCase() : null;
  if (platform && !VALID_PLATFORMS.includes(platform)) {
    return { ok: false, error: `platform must be one of: ${VALID_PLATFORMS.join(', ')}` };
  }
  return { ok: true, days, platform };
}

/**
 * Day 23: Partner Console Analytics & Export API (protected by `requirePartner`).
 */
export function createPartnerRouter({ store, env, requirePartner, monitor = null, backupScheduler = null }) {
  const router = express.Router();
  router.use(requirePartner);

  router.get('/metrics', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!monitor) {
      return res.status(200).json({ status: 'unavailable', requests: { total: 0 } });
    }
    return res.status(200).json(monitor.getMetricsSnapshot());
  });

  router.get('/backups', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const listed = await listBackupArchives(env?.monitoring?.backupDir || './backups');
      return res.status(200).json({
        retentionDays: env?.monitoring?.backupRetentionDays ?? 14,
        scheduler: backupScheduler
          ? backupScheduler.getStatus()
          : {
              enabled: Boolean(env?.monitoring?.backupScheduleIntervalMs > 0),
              active: false,
              intervalMs: env?.monitoring?.backupScheduleIntervalMs || 0,
              running: false,
              lastStatus: 'unavailable',
            },
        ...listed,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/backups/run', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      if (!backupScheduler) {
        return res.status(503).json({
          error: 'Backup scheduler is not configured in the active storage mode',
          code: 'SERVICE_UNAVAILABLE',
        });
      }
      const runRes = await backupScheduler.triggerRun({ reason: 'partner_manual' });
      if (runRes.skipped) {
        return res.status(409).json({
          error: runRes.error,
          code: 'BACKUP_IN_PROGRESS',
          status: runRes.status,
        });
      }
      if (!runRes.ok) {
        return res.status(runRes.code === 'SERVICE_UNAVAILABLE' ? 503 : 500).json({
          error: runRes.error,
          code: runRes.code || 'BACKUP_FAILED',
          status: runRes.status,
        });
      }
      return res.status(200).json(runRes);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/overview', async (req, res, next) => {
    try {
      const base = parseCommonFilters(req);
      if (!base.ok) return res.status(400).json({ error: base.error, code: 'VALIDATION_ERROR' });

      const cvrP = readQueryParam(req.query.conversionRate, 'conversionRate');
      const apprP = readQueryParam(req.query.approvalRate, 'approvalRate');
      for (const p of [cvrP, apprP]) {
        if (!p.ok) return res.status(400).json({ error: p.error, code: 'VALIDATION_ERROR' });
      }

      const conversionRatePct = cvrP.value !== null ? Number(cvrP.value) : 4;
      if (!Number.isFinite(conversionRatePct) || conversionRatePct < 0.1 || conversionRatePct > 50) {
        return res.status(400).json({
          error: 'conversionRate must be a number between 0.1 and 50',
          code: 'VALIDATION_ERROR',
        });
      }

      const approvalRatePct = apprP.value !== null ? Number(apprP.value) : 85;
      if (!Number.isFinite(approvalRatePct) || approvalRatePct < 1 || approvalRatePct > 100) {
        return res.status(400).json({
          error: 'approvalRate must be a number between 1 and 100',
          code: 'VALIDATION_ERROR',
        });
      }

      const analytics = await store.getPartnerAnalytics({
        days: base.days,
        platform: base.platform,
        conversionRatePct,
        approvalRatePct,
      });

      const networkAudit = auditAffiliateNetworks(env);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        ...analytics,
        networkReadiness: {
          allNetworksProductionReady: networkAudit.allNetworksProductionReady,
          activeCount: networkAudit.activeCount,
          placeholderCount: networkAudit.placeholderCount,
          invalidCount: networkAudit.invalidCount,
          networks: networkAudit.networks,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/clicks', async (req, res, next) => {
    try {
      const base = parseCommonFilters(req);
      if (!base.ok) return res.status(400).json({ error: base.error, code: 'VALIDATION_ERROR' });

      const limitP = readQueryParam(req.query.limit, 'limit');
      const offsetP = readQueryParam(req.query.offset, 'offset');
      const fmtP = readQueryParam(req.query.format, 'format');
      for (const p of [limitP, offsetP, fmtP]) {
        if (!p.ok) return res.status(400).json({ error: p.error, code: 'VALIDATION_ERROR' });
      }

      const limit = limitP.value !== null ? Number(limitP.value) : 50;
      const offset = offsetP.value !== null ? Number(offsetP.value) : 0;
      const format = fmtP.value ? fmtP.value.toLowerCase() : 'json';

      if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
        return res.status(400).json({ error: 'limit must be an integer between 1 and 200', code: 'VALIDATION_ERROR' });
      }
      if (!Number.isInteger(offset) || offset < 0 || offset > 50000) {
        return res.status(400).json({ error: 'offset must be a non-negative integer', code: 'VALIDATION_ERROR' });
      }
      if (format !== 'json' && format !== 'csv') {
        return res.status(400).json({ error: 'format must be json or csv', code: 'VALIDATION_ERROR' });
      }

      const result = await store.listPartnerClicks({
        days: base.days,
        platform: base.platform,
        limit,
        offset,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Total-Count', String(result.total));

      if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="fitcheck-partner-clicks.csv"');
        return res.status(200).send(clicksToCsv(result.clicks));
      }

      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
