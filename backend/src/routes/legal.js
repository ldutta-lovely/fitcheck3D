import express from 'express';
import {
  buildLegalDocuments,
  DEFAULT_COMPLIANCE_EMAIL,
  LEGAL_VERSION,
  renderLegalDocumentHtml,
} from '../../data/legalDocuments.js';
import { readQueryParam } from '../utils/validators.js';

/**
 * Resolves `?format=json|html` safely, rejecting duplicate or unsupported values.
 */
function resolveOutputFormat(req, defaultFormat = 'json') {
  const fmtParam = readQueryParam(req.query.format, 'format');
  if (!fmtParam.ok) return { ok: false, error: fmtParam.error };
  if (fmtParam.value !== null) {
    const normalized = fmtParam.value.toLowerCase();
    if (normalized !== 'json' && normalized !== 'html') {
      return { ok: false, error: 'format query parameter must be json or html' };
    }
    return { ok: true, format: normalized };
  }
  if (defaultFormat === 'html') {
    const wantsJson = req.accepts(['html', 'json']) === 'json';
    return { ok: true, format: wantsJson ? 'json' : 'html' };
  }
  return { ok: true, format: 'json' };
}

/**
 * Creates compliance & legal documentation routes for `/api/legal` (JSON default)
 * and `/legal` (HTML default for human/affiliate reviewer crawlers).
 */
export function createLegalRouter({ env, defaultFormat = 'json' } = {}) {
  const router = express.Router();
  const docs = buildLegalDocuments({
    contactEmail: env?.legalContactEmail || DEFAULT_COMPLIANCE_EMAIL,
  });

  router.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.json({
      version: LEGAL_VERSION,
      contactEmail: docs.privacy.contactEmail,
      disclosureBanner: docs['affiliate-disclosure'].disclosureStatement,
      documents: Object.values(docs).map((d) => ({
        slug: d.slug,
        title: d.title,
        version: d.version,
        apiUrl: `/api/legal/${d.slug}`,
        pageUrl: `/legal/${d.slug}`,
      })),
    });
  });

  router.get('/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const doc = Object.prototype.hasOwnProperty.call(docs, slug) ? docs[slug] : null;
    if (!doc) {
      return res.status(404).json({
        error: 'Legal document not found',
        code: 'NOT_FOUND',
      });
    }

    const fmtRes = resolveOutputFormat(req, defaultFormat);
    if (!fmtRes.ok) {
      return res.status(400).json({
        error: fmtRes.error,
        code: 'VALIDATION_ERROR',
      });
    }

    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (fmtRes.format === 'html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      res.setHeader('X-Frame-Options', 'DENY');
      return res.status(200).send(renderLegalDocumentHtml(doc));
    }

    return res.status(200).json({ document: doc });
  });

  return router;
}
