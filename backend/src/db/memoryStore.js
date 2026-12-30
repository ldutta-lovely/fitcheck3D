import crypto from 'node:crypto';
import { BRAND_SIZE_CHARTS } from '../../data/brandSizeCharts.js';
import { SEED_CATALOG_ITEMS } from '../../data/catalogSeed.js';
import { buildConversionProjections, toPublicClickSummary } from '../utils/partnerProjections.js';

function clone(obj) {
  return obj === null || obj === undefined ? obj : structuredClone(obj);
}

/**
 * In-memory repository matching PgStore's exact async contract for tests and local zero-DB runs.
 */
export function createMemoryStore() {
  const users = [];
  const profiles = [];
  const looks = [];
  const clicks = [];
  const sizeCharts = BRAND_SIZE_CHARTS.map((r, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    ...r,
  }));
  const parsedUrlCache = new Map();
  const tryonJobs = new Map();
  const tryonResultCache = new Map();
  const tryonDailyUsage = new Map();
  const catalogItems = SEED_CATALOG_ITEMS.map((item, i) => ({
    id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    ...item,
    createdAt: new Date(Date.now() - i * 1000).toISOString(),
  }));

  return {
    mode: 'memory',

    async healthCheck() {
      return { ok: true, status: 'memory', message: 'Using in-memory store' };
    },

    async close() {},

    // ---- Users ----
    async createUser({ email, name, passwordHash, role = 'user' }) {
      const exists = users.find((u) => u.email === email);
      if (exists) {
        const err = new Error('Email already registered');
        err.code = '23505';
        throw err;
      }
      const now = new Date().toISOString();
      const user = {
        id: crypto.randomUUID(),
        email,
        name,
        passwordHash,
        role,
        createdAt: now,
        updatedAt: now,
      };
      users.push(user);
      return clone(user);
    },

    async findUserByEmail(email) {
      const found = users.find((u) => u.email === email);
      return found ? clone(found) : null;
    },

    async findUserById(id) {
      const found = users.find((u) => u.id === id);
      return found ? clone(found) : null;
    },

    // ---- Body Profiles ----
    async listProfilesByUser(userId) {
      return profiles
        .filter((p) => p.userId === userId)
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.updatedAt.localeCompare(a.updatedAt))
        .map(clone);
    },

    async findProfileById(id, userId) {
      const found = profiles.find((p) => p.id === id && p.userId === userId);
      return found ? clone(found) : null;
    },

    async createProfile(userId, data) {
      const now = new Date().toISOString();
      if (data.isDefault) {
        for (const p of profiles) {
          if (p.userId === userId) p.isDefault = false;
        }
      }
      const profile = {
        id: crypto.randomUUID(),
        userId,
        label: data.label,
        gender: data.gender,
        heightCm: data.heightCm,
        weightKg: data.weightKg,
        shape: data.shape,
        skinToneId: data.skinToneId,
        fitPref: data.fitPref,
        customMeasurements: data.customMeasurements ?? null,
        isDefault: Boolean(data.isDefault),
        createdAt: now,
        updatedAt: now,
      };
      profiles.push(profile);
      return clone(profile);
    },

    async updateProfile(id, userId, patch) {
      const idx = profiles.findIndex((p) => p.id === id && p.userId === userId);
      if (idx === -1) return null;
      if (patch.isDefault) {
        for (const p of profiles) {
          if (p.userId === userId) p.isDefault = false;
        }
      }
      profiles[idx] = {
        ...profiles[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      return clone(profiles[idx]);
    },

    async deleteProfile(id, userId) {
      const idx = profiles.findIndex((p) => p.id === id && p.userId === userId);
      if (idx === -1) return false;
      profiles.splice(idx, 1);
      return true;
    },

    // ---- Saved Looks ----
    async listLooksByUser(userId) {
      return looks
        .filter((l) => l.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(clone);
    },

    async findLookById(id, userId) {
      const found = looks.find((l) => l.id === id && l.userId === userId);
      return found ? clone(found) : null;
    },

    async createLook(userId, data) {
      const now = new Date().toISOString();
      const look = {
        id: crypto.randomUUID(),
        userId,
        profileId: data.profileId ?? null,
        name: data.name,
        swatch: data.swatch,
        gender: data.gender,
        heightCm: data.heightCm,
        weightKg: data.weightKg,
        shape: data.shape,
        skinToneId: data.skinToneId,
        fitPref: data.fitPref,
        activeOutfitMode: data.activeOutfitMode,
        customMeasurements: data.customMeasurements ?? null,
        topItem: data.topItem ?? null,
        bottomItem: data.bottomItem ?? null,
        dressItem: data.dressItem ?? null,
        createdAt: now,
        updatedAt: now,
      };
      looks.push(look);
      return clone(look);
    },

    async updateLook(id, userId, patch) {
      const idx = looks.findIndex((l) => l.id === id && l.userId === userId);
      if (idx === -1) return null;
      looks[idx] = {
        ...looks[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      return clone(looks[idx]);
    },

    async deleteLook(id, userId) {
      const idx = looks.findIndex((l) => l.id === id && l.userId === userId);
      if (idx === -1) return false;
      looks.splice(idx, 1);
      return true;
    },

    // ---- Affiliate Clicks & Stats ----
    async recordClick(data) {
      const entry = {
        id: crypto.randomUUID(),
        userId: data.userId ?? null,
        catalogItemId: data.catalogItemId ?? null,
        itemRef: data.itemRef ?? null,
        title: data.title,
        platform: data.platform,
        priceInr: data.priceInr,
        commissionRate: data.commissionRate,
        estCommissionInr: data.estCommissionInr,
        recommendedSize: data.recommendedSize ?? null,
        targetUrl: data.targetUrl,
        subId: data.subId,
        referrer: data.referrer ?? null,
        userAgent: data.userAgent ?? null,
        ipHash: data.ipHash ?? null,
        createdAt: new Date().toISOString(),
      };
      clicks.unshift(entry);
      if (clicks.length > 5000) {
        clicks.length = 5000;
      }
      return clone(entry);
    },

    async getClickStats({ days = 30, limit = 20, platform = null } = {}) {
      const cutoffMs = Date.now() - days * 86400000;
      const filtered = clicks.filter((c) => {
        if (new Date(c.createdAt).getTime() < cutoffMs) return false;
        if (platform && c.platform !== platform) return false;
        return true;
      });

      const byPlatformMap = new Map();
      let totalGrossInr = 0;
      let estTotalCommissionInr = 0;

      for (const c of filtered) {
        totalGrossInr += c.priceInr;
        estTotalCommissionInr += c.estCommissionInr;
        const prev = byPlatformMap.get(c.platform) || {
          platform: c.platform,
          clicks: 0,
          grossInr: 0,
          estCommissionInr: 0,
        };
        prev.clicks += 1;
        prev.grossInr += c.priceInr;
        prev.estCommissionInr = Math.round((prev.estCommissionInr + c.estCommissionInr) * 100) / 100;
        byPlatformMap.set(c.platform, prev);
      }

      const totalClicks = filtered.length;
      const avgOrder = totalClicks > 0 ? totalGrossInr / totalClicks : 999;
      const projected10kClicksInr = Math.round(10000 * 0.04 * avgOrder * 0.08);

      return {
        windowDays: days,
        platformFilter: platform,
        totalClicks,
        totalGrossInr,
        estTotalCommissionInr: Math.round(estTotalCommissionInr * 100) / 100,
        projected10kClicksInr,
        byPlatform: Array.from(byPlatformMap.values()).sort((a, b) => b.clicks - a.clicks),
        recentClicks: filtered.slice(0, limit).map((c) => toPublicClickSummary(c)),
      };
    },

    async getPartnerAnalytics({
      days = 30,
      platform = null,
      conversionRatePct = 4,
      approvalRatePct = 85,
    } = {}) {
      const cutoffMs = Date.now() - days * 86400000;
      const filtered = clicks.filter((c) => {
        if (new Date(c.createdAt).getTime() < cutoffMs) return false;
        if (platform && c.platform !== platform) return false;
        return true;
      });

      let totalGrossInr = 0;
      let estTotalCommissionInr = 0;
      const uniqueIps = new Set();
      const byPlatformMap = new Map();
      const dailyMap = new Map();
      const itemMap = new Map();
      const sizeMap = new Map();
      const cvr = conversionRatePct / 100;
      const appr = approvalRatePct / 100;

      for (const c of filtered) {
        totalGrossInr += c.priceInr;
        estTotalCommissionInr += c.estCommissionInr;
        if (c.ipHash) uniqueIps.add(c.ipHash);

        const pPrev = byPlatformMap.get(c.platform) || {
          platform: c.platform,
          clicks: 0,
          grossInr: 0,
          estCommissionInr: 0,
        };
        pPrev.clicks += 1;
        pPrev.grossInr += c.priceInr;
        pPrev.estCommissionInr = Math.round((pPrev.estCommissionInr + c.estCommissionInr) * 100) / 100;
        byPlatformMap.set(c.platform, pPrev);

        const dateStr = String(c.createdAt).slice(0, 10);
        const dPrev = dailyMap.get(dateStr) || {
          date: dateStr,
          clicks: 0,
          grossInr: 0,
          estCommissionInr: 0,
          projectedNetPayoutInr: 0,
        };
        dPrev.clicks += 1;
        dPrev.grossInr += c.priceInr;
        dPrev.estCommissionInr = Math.round((dPrev.estCommissionInr + c.estCommissionInr) * 100) / 100;
        dPrev.projectedNetPayoutInr = Math.round(dPrev.estCommissionInr * cvr * appr * 100) / 100;
        dailyMap.set(dateStr, dPrev);

        const itemKey = `${c.itemRef || ''}::${c.title}::${c.platform}`;
        const iPrev = itemMap.get(itemKey) || {
          itemRef: c.itemRef ?? null,
          title: c.title,
          platform: c.platform,
          clicks: 0,
          grossInr: 0,
          estCommissionInr: 0,
        };
        iPrev.clicks += 1;
        iPrev.grossInr += c.priceInr;
        iPrev.estCommissionInr = Math.round((iPrev.estCommissionInr + c.estCommissionInr) * 100) / 100;
        itemMap.set(itemKey, iPrev);

        const sizeLabel = c.recommendedSize || 'Unmatched';
        sizeMap.set(sizeLabel, (sizeMap.get(sizeLabel) || 0) + 1);
      }

      const tryonList = Array.from(tryonJobs.values()).filter(
        (j) => new Date(j.createdAt).getTime() >= cutoffMs
      );
      const tryonSummary = {
        totalJobs: tryonList.length,
        completedJobs: tryonList.filter((j) => j.status === 'completed').length,
        cachedHits: tryonList.filter((j) => Boolean(j.cached)).length,
        totalSpendInr: Math.round(
          tryonList.reduce((sum, j) => sum + Number(j.costInr || 0), 0) * 100
        ) / 100,
      };

      const totalClicks = filtered.length;
      const projections = buildConversionProjections({
        totalClicks,
        totalGrossInr,
        estTotalCommissionInr,
        conversionRatePct,
        approvalRatePct,
      });

      return {
        windowDays: days,
        platformFilter: platform,
        summary: {
          totalClicks,
          uniqueVisitors: uniqueIps.size,
          totalGrossInr,
          estTotalCommissionInr: Math.round(estTotalCommissionInr * 100) / 100,
        },
        projections,
        byPlatform: Array.from(byPlatformMap.values())
          .sort((a, b) => b.clicks - a.clicks)
          .map((row) => ({
            ...row,
            projectedNetPayoutInr: Math.round(row.estCommissionInr * cvr * appr * 100) / 100,
          })),
        dailySeries: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
        topItems: Array.from(itemMap.values())
          .sort((a, b) => b.clicks - a.clicks || b.grossInr - a.grossInr)
          .slice(0, 10)
          .map((item) => ({
            itemRef: item.itemRef,
            title: item.title,
            platform: item.platform,
            clicks: item.clicks,
            avgPriceInr: Math.round((item.grossInr / item.clicks) * 100) / 100,
            projectedNetPayoutInr: Math.round(item.estCommissionInr * cvr * appr * 100) / 100,
          })),
        byRecommendedSize: Array.from(sizeMap.entries())
          .map(([recommendedSize, count]) => ({ recommendedSize, clicks: count }))
          .sort((a, b) => b.clicks - a.clicks),
        tryonSummary,
      };
    },

    async listPartnerClicks({ days = 30, platform = null, limit = 50, offset = 0 } = {}) {
      const cutoffMs = Date.now() - days * 86400000;
      const filtered = clicks.filter((c) => {
        if (new Date(c.createdAt).getTime() < cutoffMs) return false;
        if (platform && c.platform !== platform) return false;
        return true;
      });
      return {
        total: filtered.length,
        limit,
        offset,
        clicks: filtered.slice(offset, offset + limit).map((c) => toPublicClickSummary(c)),
      };
    },

    // ---- Brand Size Charts & Catalog (Week 2) ----
    async listBrandSizeCharts({ brand = null, gender = null, slot = null } = {}) {
      const bLower = brand ? brand.toLowerCase() : null;
      return sizeCharts
        .filter((r) => {
          if (bLower && r.brand.toLowerCase() !== bLower) return false;
          if (gender && r.gender !== gender) return false;
          if (slot && r.slot !== slot) return false;
          return true;
        })
        .map(clone);
    },

    async listCatalogItems({
      gender = null,
      platform = null,
      slot = null,
      style = null,
      brand = null,
      q = null,
      minPrice = null,
      maxPrice = null,
      sort = 'relevance',
      page = 1,
      limit = 24,
    } = {}) {
      const qLower = q ? q.toLowerCase() : null;
      const bLower = brand ? brand.toLowerCase() : null;

      let filtered = catalogItems.filter((item) => {
        if (!item.isActive) return false;
        if (gender && item.gender !== gender) return false;
        if (platform && item.platform !== platform) return false;
        if (slot && item.slot !== slot) return false;
        if (style && item.style !== style) return false;
        if (bLower && item.brand.toLowerCase() !== bLower) return false;
        if (minPrice !== null && item.priceInr < minPrice) return false;
        if (maxPrice !== null && item.priceInr > maxPrice) return false;
        if (qLower) {
          const hay = `${item.title} ${item.brand} ${item.fabric || ''} ${item.style}`.toLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      });

      if (sort === 'price_asc') {
        filtered = [...filtered].sort((a, b) => a.priceInr - b.priceInr);
      } else if (sort === 'price_desc') {
        filtered = [...filtered].sort((a, b) => b.priceInr - a.priceInr);
      } else if (sort === 'rating') {
        filtered = [...filtered].sort((a, b) => (b.rating || 0) - (a.rating || 0));
      }

      const total = filtered.length;
      const offset = (page - 1) * limit;
      const items = filtered.slice(offset, offset + limit).map(clone);

      return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
    },

    async findCatalogItem(idOrExternalId) {
      const found = catalogItems.find(
        (i) => i.isActive && (i.id === idOrExternalId || i.externalId === idOrExternalId)
      );
      return found ? clone(found) : null;
    },

    // ---- Parsed URL Cache (Week 3: Day 13) ----
    async getCachedParsedUrl(cacheKey) {
      const entry = parsedUrlCache.get(cacheKey);
      if (!entry) return null;
      if (Date.now() >= entry.expiresAtMs) {
        parsedUrlCache.delete(cacheKey);
        return null;
      }
      return clone(entry);
    },

    async upsertCachedParsedUrl({ cacheKey, itemId, platform, payload, source, confidence, ttlMs }) {
      const expiresAtMs = Date.now() + ttlMs;
      const entry = {
        cacheKey,
        itemId,
        platform,
        payload,
        source,
        confidence,
        expiresAtMs,
        expiresAt: new Date(expiresAtMs).toISOString(),
      };
      parsedUrlCache.set(cacheKey, entry);
      if (parsedUrlCache.size > 2000) {
        const oldestKey = parsedUrlCache.keys().next().value;
        parsedUrlCache.delete(oldestKey);
      }
      return clone(entry);
    },

    // ---- Try-On Jobs, Cache & Quotas (Week 4) ----
    async createTryonJob(data) {
      const now = new Date().toISOString();
      const job = {
        id: crypto.randomUUID(),
        userId: data.userId ?? null,
        provider: data.provider,
        providerJobId: data.providerJobId ?? null,
        status: data.status || 'queued',
        gender: data.gender,
        bodyBand: data.bodyBand,
        slot: data.slot,
        productUrl: data.productUrl,
        garmentImageUrl: data.garmentImageUrl ?? null,
        modelImageUrl: data.modelImageUrl ?? null,
        resultImageUrl: data.resultImageUrl ?? null,
        storageKey: data.storageKey ?? null,
        costInr: data.costInr ?? 0,
        reservedCostInr: data.reservedCostInr ?? 0,
        usageKey: data.usageKey ?? null,
        latencyMs: data.latencyMs ?? null,
        errorMessage: data.errorMessage ?? null,
        cacheKey: data.cacheKey ?? null,
        cached: Boolean(data.cached),
        webhookReceivedAt: data.webhookReceivedAt ?? null,
        createdAt: now,
        updatedAt: now,
        completedAt: data.completedAt ?? null,
      };
      tryonJobs.set(job.id, job);
      if (tryonJobs.size > 1000) {
        const oldestJobId = tryonJobs.keys().next().value;
        tryonJobs.delete(oldestJobId);
      }
      return clone(job);
    },

    async updateTryonJob(id, patch) {
      const existing = tryonJobs.get(id);
      if (!existing) return null;
      const updated = {
        ...existing,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      tryonJobs.set(id, updated);
      return clone(updated);
    },

    async findTryonJobById(id) {
      const found = tryonJobs.get(id);
      return found ? clone(found) : null;
    },

    async findTryonJobByProviderJobId(provider, providerJobId) {
      if (!provider || !providerJobId) return null;
      let match = null;
      for (const job of tryonJobs.values()) {
        if (job.provider === provider && job.providerJobId === providerJobId) {
          match = job;
        }
      }
      return match ? clone(match) : null;
    },

    async getTryonCache(cacheKey) {
      const hit = tryonResultCache.get(cacheKey);
      if (!hit) return null;
      if (Date.now() >= hit.expiresAtMs) {
        tryonResultCache.delete(cacheKey);
        return null;
      }
      return clone(hit);
    },

    async upsertTryonCache({ cacheKey, gender, bodyBand, slot, productUrl, resultImageUrl, storageKey, provider, ttlMs }) {
      const nowMs = Date.now();
      const expiresAtMs = nowMs + ttlMs;
      const entry = {
        cacheKey,
        gender,
        bodyBand,
        slot,
        productUrl,
        resultImageUrl,
        storageKey,
        provider,
        expiresAtMs,
        expiresAt: new Date(expiresAtMs).toISOString(),
      };
      tryonResultCache.set(cacheKey, entry);
      if (tryonResultCache.size > 500) {
        for (const [k, v] of tryonResultCache.entries()) {
          if (nowMs >= v.expiresAtMs) tryonResultCache.delete(k);
        }
        while (tryonResultCache.size > 500) {
          const oldestCacheKey = tryonResultCache.keys().next().value;
          tryonResultCache.delete(oldestCacheKey);
        }
      }
      return clone(entry);
    },

    async getTryonUsage(usageKey) {
      const dateStr = new Date().toISOString().slice(0, 10);
      const k = `${usageKey}::${dateStr}`;
      const row = tryonDailyUsage.get(k) || { requestCount: 0, spendInr: 0, usageDate: dateStr };
      let totalDailySpendInr = 0;
      for (const entry of tryonDailyUsage.values()) {
        if (entry.usageDate === dateStr) {
          totalDailySpendInr += Number(entry.spendInr || 0);
        }
      }
      return {
        ...clone(row),
        totalDailySpendInr: Math.round(totalDailySpendInr * 100) / 100,
      };
    },

    async consumeTryonQuota({ usageKey, dailyLimit, costInr = 0, dailySpendCapInr = 500 }) {
      const dateStr = new Date().toISOString().slice(0, 10);
      for (const [oldKey, oldEntry] of tryonDailyUsage.entries()) {
        if (oldEntry.usageDate !== dateStr) tryonDailyUsage.delete(oldKey);
      }

      const k = `${usageKey}::${dateStr}`;
      const row = tryonDailyUsage.get(k) || { requestCount: 0, spendInr: 0, usageDate: dateStr };
      if (row.requestCount >= dailyLimit) {
        return {
          allowed: false,
          reason: 'DAILY_QUOTA_EXCEEDED',
          used: row.requestCount,
          limit: dailyLimit,
          remaining: 0,
        };
      }

      let totalDailySpend = 0;
      for (const entry of tryonDailyUsage.values()) {
        if (entry.usageDate === dateStr) {
          totalDailySpend += Number(entry.spendInr || 0);
        }
      }
      if (dailySpendCapInr > 0 && costInr > 0 && totalDailySpend + costInr > dailySpendCapInr) {
        return {
          allowed: false,
          reason: 'DAILY_SPEND_CAP_EXCEEDED',
          used: row.requestCount,
          limit: dailyLimit,
          remaining: Math.max(0, dailyLimit - row.requestCount),
        };
      }

      const next = {
        requestCount: row.requestCount + 1,
        spendInr: Math.round((row.spendInr + costInr) * 100) / 100,
        usageDate: dateStr,
      };
      tryonDailyUsage.set(k, next);
      return {
        allowed: true,
        used: next.requestCount,
        limit: dailyLimit,
        remaining: Math.max(0, dailyLimit - next.requestCount),
      };
    },

    async refundTryonQuota({ usageKey, costInr = 0 }) {
      const dateStr = new Date().toISOString().slice(0, 10);
      const k = `${usageKey}::${dateStr}`;
      const row = tryonDailyUsage.get(k);
      if (!row) return;
      row.requestCount = Math.max(0, row.requestCount - 1);
      row.spendInr = Math.max(0, Math.round((row.spendInr - costInr) * 100) / 100);
      tryonDailyUsage.set(k, row);
    },
  };
}
