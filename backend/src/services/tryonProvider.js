import crypto from 'node:crypto';

export const TRYON_PROVIDERS = {
  mock: {
    id: 'mock',
    name: 'FitCheck Local Simulator',
    supportsAsync: true,
    defaultCostInr: 0,
    endpoint: null,
  },
  fashn: {
    id: 'fashn',
    name: 'FASHN Virtual Try-On v1.5',
    supportsAsync: true,
    defaultCostInr: 6.5,
    endpoint: 'https://api.fashn.ai/v1/run',
    statusUrl: (id) => `https://api.fashn.ai/v1/status/${encodeURIComponent(id)}`,
  },
  fal: {
    id: 'fal',
    name: 'fal.ai FASHN / IDM-VTON Queue',
    supportsAsync: true,
    defaultCostInr: 5.5,
    endpoint: 'https://queue.fal.run/fal-ai/fashn/tryon/v1.5',
    statusUrl: (id) => `https://queue.fal.run/fal-ai/fashn/tryon/v1.5/requests/${encodeURIComponent(id)}/status`,
  },
  idm_vton: {
    id: 'idm_vton',
    name: 'IDM-VTON Hosted Inference',
    supportsAsync: true,
    defaultCostInr: 7.0,
    endpoint: 'https://api.replicate.com/v1/predictions',
    statusUrl: (id) => `https://api.replicate.com/v1/predictions/${encodeURIComponent(id)}`,
  },
  replicate: {
    id: 'replicate',
    name: 'Replicate Virtual Try-On',
    supportsAsync: true,
    defaultCostInr: 7.5,
    endpoint: 'https://api.replicate.com/v1/predictions',
    statusUrl: (id) => `https://api.replicate.com/v1/predictions/${encodeURIComponent(id)}`,
  },
};

function sanitizeSvgText(value, fallback, maxLen = 40) {
  return String(value || fallback)
    .replace(/[<>&"']/g, '')
    .trim()
    .slice(0, maxLen) || fallback;
}

function renderMockTryonSvg({ gender, bodyBand, slot, style, title, color }) {
  const safeTitle = sanitizeSvgText(title, 'Outfit Preview', 40);
  const safeStyle = sanitizeSvgText(style || slot, slot || 'top', 40);
  const swatch = /^#[0-9a-f]{3,8}$/i.test(String(color || '')) ? color : '#c45531';
  const bandWidth =
    bodyBand === 'slender' ? 54 : bodyBand === 'balanced' ? 66 : bodyBand === 'curvy' ? 78 : 90;
  const cx = 200;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="540" viewBox="0 0 400 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f6f2eb"/>
      <stop offset="100%" stop-color="#e8e0d3"/>
    </linearGradient>
  </defs>
  <rect width="400" height="540" fill="url(#bg)"/>
  <ellipse cx="${cx}" cy="485" rx="95" ry="14" fill="#d3c9b8"/>
  <circle cx="${cx}" cy="92" r="24" fill="#d8ab88"/>
  <rect x="${cx - bandWidth / 2}" y="126" width="${bandWidth}" height="${slot === 'bottom' ? 70 : 148}" rx="18" fill="${swatch}" opacity="0.92"/>
  <rect x="${cx - bandWidth * 0.44}" y="270" width="${bandWidth * 0.4}" height="190" rx="12" fill="${slot === 'top' ? '#2c3540' : swatch}" opacity="0.88"/>
  <rect x="${cx + bandWidth * 0.04}" y="270" width="${bandWidth * 0.4}" height="190" rx="12" fill="${slot === 'top' ? '#2c3540' : swatch}" opacity="0.88"/>
  <rect x="24" y="20" width="352" height="44" rx="12" fill="#fdfcfa" stroke="#dfd8cc"/>
  <text x="40" y="46" font-family="sans-serif" font-size="13" font-weight="700" fill="#1a1917">${safeTitle}</text>
  <text x="200" y="518" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="600" fill="#5b554c">FitCheck AI Preview · ${gender.toUpperCase()} · ${bodyBand.toUpperCase()} · ${safeStyle}</text>
</svg>`;
}

/**
 * Evaluates provider readiness & enforces per-request cost caps without leaking secrets.
 */
export function getTryonProviderStatus(tryonConfig) {
  const meta = TRYON_PROVIDERS[tryonConfig.provider] || TRYON_PROVIDERS.mock;
  const requiresKey = meta.id !== 'mock';
  const configured = !requiresKey || Boolean(tryonConfig.apiKey);
  const estimatedCostInr = meta.id === 'mock' ? 0 : tryonConfig.costPerRunInr;
  const withinCap = estimatedCostInr <= tryonConfig.maxCostInr;

  return {
    provider: meta.id,
    name: meta.name,
    configured,
    webhookConfigured: Boolean(tryonConfig.webhookSecret),
    supportsAsync: meta.supportsAsync,
    estimatedCostInr,
    maxCostInr: tryonConfig.maxCostInr,
    withinCap,
    ready: configured && withinCap,
  };
}

export function extractOutputUrl(data) {
  if (!data || typeof data !== 'object') return null;
  const fromOutput = Array.isArray(data.output) ? data.output[0] : data.output;
  if (typeof fromOutput === 'string' && fromOutput.trim()) return fromOutput.trim();
  if (typeof data.output_url === 'string' && data.output_url.trim()) return data.output_url.trim();
  if (typeof data.result_url === 'string' && data.result_url.trim()) return data.result_url.trim();
  if (typeof data.image?.url === 'string' && data.image.url.trim()) return data.image.url.trim();
  if (Array.isArray(data.images) && typeof data.images[0]?.url === 'string' && data.images[0].url.trim()) {
    return data.images[0].url.trim();
  }
  return null;
}

export function isTerminalFailureStatus(rawStatus) {
  const s = String(rawStatus || '').trim().toLowerCase();
  return s === 'failed' || s === 'canceled' || s === 'cancelled' || s === 'error';
}

export function verifyTryonWebhookSignature({ rawBody, signatureHeader, secret }) {
  if (!secret || typeof secret !== 'string' || !secret.trim()) {
    return { ok: false, reason: 'SECRET_NOT_CONFIGURED' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { ok: false, reason: 'MISSING_SIGNATURE' };
  }
  const trimmed = signatureHeader.trim();
  const hex = trimmed.toLowerCase().startsWith('sha256=')
    ? trimmed.slice(7).trim()
    : trimmed;
  if (!/^[0-9a-f]{64}$/i.test(hex)) {
    return { ok: false, reason: 'INVALID_SIGNATURE' };
  }
  const payloadBuf = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(String(rawBody || ''), 'utf8');
  const expectedDigest = crypto.createHmac('sha256', secret).update(payloadBuf).digest();
  const providedDigest = Buffer.from(hex, 'hex');
  if (providedDigest.length !== expectedDigest.length || !crypto.timingSafeEqual(providedDigest, expectedDigest)) {
    return { ok: false, reason: 'INVALID_SIGNATURE' };
  }
  return { ok: true };
}

function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
    const onAbort = () => {
      clearTimeout(t);
      reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
    };
    const t = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

/**
 * Creates a provider adapter capable of running mock simulation locally or calling live VTON APIs.
 */
export function createTryonProvider({
  tryonConfig,
  fetchImpl = globalThis.fetch,
  pollIntervalMs = 250,
  maxPollAttempts = 12,
} = {}) {
  const status = getTryonProviderStatus(tryonConfig);

  async function submitJob(input) {
    if (!status.configured) {
      return {
        ok: false,
        code: 'PROVIDER_NOT_CONFIGURED',
        error: `TRYON_API_KEY is missing for provider '${status.provider}'`,
      };
    }
    if (!status.withinCap) {
      return {
        ok: false,
        code: 'COST_CAP_EXCEEDED',
        error: `Estimated cost (INR ${status.estimatedCostInr}) exceeds per-request cap (INR ${status.maxCostInr})`,
      };
    }

    if (status.provider === 'mock') {
      const svg = renderMockTryonSvg(input);
      return {
        ok: true,
        providerJobId: `mock_${crypto.randomBytes(6).toString('hex')}`,
        status: 'completed',
        costInr: 0,
        outputBuffer: Buffer.from(svg, 'utf8'),
        mimeType: 'image/svg+xml',
        ext: 'svg',
      };
    }

    const meta = TRYON_PROVIDERS[status.provider];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), tryonConfig.providerTimeoutMs || 10000);
    try {
      const authHeader =
        status.provider === 'fal'
          ? `Key ${tryonConfig.apiKey}`
          : status.provider === 'replicate' || status.provider === 'idm_vton'
          ? `Token ${tryonConfig.apiKey}`
          : `Bearer ${tryonConfig.apiKey}`;

      const payload =
        status.provider === 'fashn' || status.provider === 'fal'
          ? {
              model_image: input.modelImageUrl,
              garment_image: input.garmentImageUrl,
              category: input.slot === 'bottom' ? 'bottoms' : input.slot === 'dress' ? 'one-pieces' : 'tops',
            }
          : {
              input: {
                human_img: input.modelImageUrl,
                garm_img: input.garmentImageUrl,
                garment_des: input.title || 'apparel item',
              },
            };

      const res = await fetchImpl(meta.endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        return {
          ok: false,
          code: 'PROVIDER_HTTP_ERROR',
          error: `Try-on provider returned HTTP ${res.status}`,
        };
      }
      const data = await res.json();
      const providerJobId = String(data.id || data.request_id || crypto.randomUUID());

      if (isTerminalFailureStatus(data.status)) {
        return {
          ok: false,
          code: 'PROVIDER_FAILED',
          error: data.error || 'Try-on provider reported job failure',
        };
      }

      let outputUrl = extractOutputUrl(data);
      if (!outputUrl && typeof meta.statusUrl === 'function') {
        const statusEndpoint = meta.statusUrl(providerJobId);
        for (let attempt = 0; attempt < maxPollAttempts && !outputUrl; attempt++) {
          await abortableDelay(pollIntervalMs, controller.signal);
          const pollRes = await fetchImpl(statusEndpoint, {
            method: 'GET',
            signal: controller.signal,
            headers: { Authorization: authHeader },
          });
          if (!pollRes.ok) {
            return {
              ok: false,
              code: 'PROVIDER_HTTP_ERROR',
              error: `Try-on status polling returned HTTP ${pollRes.status}`,
            };
          }
          const pollData = await pollRes.json();
          if (isTerminalFailureStatus(pollData.status)) {
            return {
              ok: false,
              code: 'PROVIDER_FAILED',
              error: pollData.error || 'Try-on provider reported job failure',
            };
          }
          outputUrl = extractOutputUrl(pollData);
        }
      }

      if (!outputUrl) {
        return {
          ok: false,
          code: 'PROVIDER_TIMEOUT',
          error: 'Try-on provider did not return an output image URL before timeout',
        };
      }

      return {
        ok: true,
        providerJobId,
        status: 'completed',
        costInr: status.estimatedCostInr,
        remoteOutputUrl: outputUrl,
      };
    } catch (err) {
      return {
        ok: false,
        code: err?.name === 'AbortError' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_ERROR',
        error: err?.message || 'Try-on provider request failed',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getStatus: () => ({ ...status }),
    submitJob,
  };
}
