import crypto from 'node:crypto';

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
        recentClicks: filtered.slice(0, limit).map(clone),
      };
    },
  };
}
