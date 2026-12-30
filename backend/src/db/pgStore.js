import { buildConversionProjections, toPublicClickSummary } from '../utils/partnerProjections.js';

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProfileRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label,
    gender: row.gender,
    heightCm: Number(row.height_cm),
    weightKg: Number(row.weight_kg),
    shape: row.shape,
    skinToneId: row.skin_tone_id,
    fitPref: row.fit_pref,
    customMeasurements: row.custom_measurements ?? null,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLookRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    profileId: row.profile_id ?? null,
    name: row.name,
    swatch: row.swatch,
    gender: row.gender,
    heightCm: Number(row.height_cm),
    weightKg: Number(row.weight_kg),
    shape: row.shape,
    skinToneId: row.skin_tone_id,
    fitPref: row.fit_pref,
    activeOutfitMode: row.active_outfit_mode,
    customMeasurements: row.custom_measurements ?? null,
    topItem: row.top_item ?? null,
    bottomItem: row.bottom_item ?? null,
    dressItem: row.dress_item ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapClickRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id ?? null,
    catalogItemId: row.catalog_item_id ?? null,
    itemRef: row.item_ref ?? null,
    title: row.title,
    platform: row.platform,
    priceInr: Number(row.price_inr),
    commissionRate: Number(row.commission_rate),
    estCommissionInr: Number(row.est_commission_inr),
    recommendedSize: row.recommended_size ?? null,
    targetUrl: row.target_url,
    subId: row.sub_id,
    referrer: row.referrer ?? null,
    userAgent: row.user_agent ?? null,
    ipHash: row.ip_hash ?? null,
    createdAt: row.created_at,
  };
}

function mapSizeChartRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    brand: row.brand,
    gender: row.gender,
    slot: row.slot,
    sizeLabel: row.size_label,
    chestMinCm: row.chest_min_cm !== null ? Number(row.chest_min_cm) : null,
    chestMaxCm: row.chest_max_cm !== null ? Number(row.chest_max_cm) : null,
    waistMinCm: row.waist_min_cm !== null ? Number(row.waist_min_cm) : null,
    waistMaxCm: row.waist_max_cm !== null ? Number(row.waist_max_cm) : null,
    hipMinCm: row.hip_min_cm !== null ? Number(row.hip_min_cm) : null,
    hipMaxCm: row.hip_max_cm !== null ? Number(row.hip_max_cm) : null,
    sourceUrl: row.source_url ?? null,
  };
}

function mapCatalogRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    externalId: row.external_id ?? null,
    title: row.title,
    brand: row.brand,
    platform: row.platform,
    gender: row.gender,
    slot: row.slot,
    style: row.style,
    color: row.color ?? null,
    pattern: row.pattern ?? 'cotton',
    priceInr: Number(row.price_inr),
    mrpInr: row.mrp_inr !== null ? Number(row.mrp_inr) : null,
    rating: row.rating !== null ? Number(row.rating) : null,
    commissionRate: Number(row.commission_rate),
    fabric: row.fabric ?? null,
    productUrl: row.product_url,
    imageUrl: row.image_url ?? null,
    sizeChartBrand: row.size_chart_brand ?? 'Standard',
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

function mapTryonJobRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id ?? null,
    provider: row.provider,
    providerJobId: row.provider_job_id ?? null,
    status: row.status,
    gender: row.gender,
    bodyBand: row.body_band,
    slot: row.slot,
    productUrl: row.product_url,
    garmentImageUrl: row.garment_image_url ?? null,
    modelImageUrl: row.model_image_url ?? null,
    resultImageUrl: row.result_image_url ?? null,
    storageKey: row.storage_key ?? null,
    costInr: Number(row.cost_inr || 0),
    reservedCostInr: Number(row.reserved_cost_inr || 0),
    usageKey: row.usage_key ?? null,
    latencyMs: row.latency_ms !== null ? Number(row.latency_ms) : null,
    errorMessage: row.error_message ?? null,
    cacheKey: row.cache_key ?? null,
    cached: Boolean(row.cached),
    webhookReceivedAt: row.webhook_received_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at ?? null,
  };
}

/**
 * Parameterized PostgreSQL repository store.
 */
export function createPgStore(pool, healthCheckFn, closeFn) {
  return {
    mode: 'postgres',

    async healthCheck() {
      return healthCheckFn();
    },

    async close() {
      return closeFn();
    },

    async createUser({ email, name, passwordHash, role = 'user' }) {
      const res = await pool.query(
        `INSERT INTO users (email, name, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, name, password_hash, role, created_at, updated_at`,
        [email, name, passwordHash, role]
      );
      return mapUserRow(res.rows[0]);
    },

    async findUserByEmail(email) {
      const res = await pool.query(
        `SELECT id, email, name, password_hash, role, created_at, updated_at
         FROM users WHERE email = $1`,
        [email]
      );
      return mapUserRow(res.rows[0]);
    },

    async findUserById(id) {
      const res = await pool.query(
        `SELECT id, email, name, password_hash, role, created_at, updated_at
         FROM users WHERE id = $1`,
        [id]
      );
      return mapUserRow(res.rows[0]);
    },

    async listProfilesByUser(userId) {
      const res = await pool.query(
        `SELECT * FROM body_profiles
         WHERE user_id = $1
         ORDER BY is_default DESC, updated_at DESC`,
        [userId]
      );
      return res.rows.map(mapProfileRow);
    },

    async findProfileById(id, userId) {
      const res = await pool.query(
        `SELECT * FROM body_profiles WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );
      return mapProfileRow(res.rows[0]);
    },

    async createProfile(userId, data) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (data.isDefault) {
          await client.query(
            `UPDATE body_profiles SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1`,
            [userId]
          );
        }
        const res = await client.query(
          `INSERT INTO body_profiles (
            user_id, label, gender, height_cm, weight_kg, shape,
            skin_tone_id, fit_pref, custom_measurements, is_default
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
          RETURNING *`,
          [
            userId,
            data.label,
            data.gender,
            data.heightCm,
            data.weightKg,
            data.shape,
            data.skinToneId,
            data.fitPref,
            data.customMeasurements ? JSON.stringify(data.customMeasurements) : null,
            Boolean(data.isDefault),
          ]
        );
        await client.query('COMMIT');
        return mapProfileRow(res.rows[0]);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async updateProfile(id, userId, patch) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const existingRes = await client.query(
          `SELECT * FROM body_profiles WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [id, userId]
        );
        if (existingRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return null;
        }
        if (patch.isDefault) {
          await client.query(
            `UPDATE body_profiles SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1`,
            [userId]
          );
        }
        const current = mapProfileRow(existingRes.rows[0]);
        const merged = { ...current, ...patch };
        const res = await client.query(
          `UPDATE body_profiles SET
            label = $3,
            gender = $4,
            height_cm = $5,
            weight_kg = $6,
            shape = $7,
            skin_tone_id = $8,
            fit_pref = $9,
            custom_measurements = $10::jsonb,
            is_default = $11,
            updated_at = NOW()
          WHERE id = $1 AND user_id = $2
          RETURNING *`,
          [
            id,
            userId,
            merged.label,
            merged.gender,
            merged.heightCm,
            merged.weightKg,
            merged.shape,
            merged.skinToneId,
            merged.fitPref,
            merged.customMeasurements ? JSON.stringify(merged.customMeasurements) : null,
            Boolean(merged.isDefault),
          ]
        );
        await client.query('COMMIT');
        return mapProfileRow(res.rows[0]);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async deleteProfile(id, userId) {
      const res = await pool.query(
        `DELETE FROM body_profiles WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );
      return res.rowCount > 0;
    },

    async listLooksByUser(userId) {
      const res = await pool.query(
        `SELECT * FROM saved_looks WHERE user_id = $1 ORDER BY created_at DESC`,
        [userId]
      );
      return res.rows.map(mapLookRow);
    },

    async findLookById(id, userId) {
      const res = await pool.query(
        `SELECT * FROM saved_looks WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );
      return mapLookRow(res.rows[0]);
    },

    async createLook(userId, data) {
      const res = await pool.query(
        `INSERT INTO saved_looks (
          user_id, profile_id, name, swatch, gender, height_cm, weight_kg,
          shape, skin_tone_id, fit_pref, active_outfit_mode,
          custom_measurements, top_item, bottom_item, dress_item
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb)
        RETURNING *`,
        [
          userId,
          data.profileId ?? null,
          data.name,
          data.swatch,
          data.gender,
          data.heightCm,
          data.weightKg,
          data.shape,
          data.skinToneId,
          data.fitPref,
          data.activeOutfitMode,
          data.customMeasurements ? JSON.stringify(data.customMeasurements) : null,
          data.topItem ? JSON.stringify(data.topItem) : null,
          data.bottomItem ? JSON.stringify(data.bottomItem) : null,
          data.dressItem ? JSON.stringify(data.dressItem) : null,
        ]
      );
      return mapLookRow(res.rows[0]);
    },

    async updateLook(id, userId, patch) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const existingRes = await client.query(
          `SELECT * FROM saved_looks WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [id, userId]
        );
        if (existingRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return null;
        }
        const existing = mapLookRow(existingRes.rows[0]);
        const merged = { ...existing, ...patch };
        const res = await client.query(
          `UPDATE saved_looks SET
            profile_id = $3,
            name = $4,
            swatch = $5,
            gender = $6,
            height_cm = $7,
            weight_kg = $8,
            shape = $9,
            skin_tone_id = $10,
            fit_pref = $11,
            active_outfit_mode = $12,
            custom_measurements = $13::jsonb,
            top_item = $14::jsonb,
            bottom_item = $15::jsonb,
            dress_item = $16::jsonb,
            updated_at = NOW()
          WHERE id = $1 AND user_id = $2
          RETURNING *`,
          [
            id,
            userId,
            merged.profileId ?? null,
            merged.name,
            merged.swatch,
            merged.gender,
            merged.heightCm,
            merged.weightKg,
            merged.shape,
            merged.skinToneId,
            merged.fitPref,
            merged.activeOutfitMode,
            merged.customMeasurements ? JSON.stringify(merged.customMeasurements) : null,
            merged.topItem ? JSON.stringify(merged.topItem) : null,
            merged.bottomItem ? JSON.stringify(merged.bottomItem) : null,
            merged.dressItem ? JSON.stringify(merged.dressItem) : null,
          ]
        );
        await client.query('COMMIT');
        return mapLookRow(res.rows[0]);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async deleteLook(id, userId) {
      const res = await pool.query(
        `DELETE FROM saved_looks WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );
      return res.rowCount > 0;
    },

    async recordClick(data) {
      const res = await pool.query(
        `INSERT INTO affiliate_clicks (
          user_id, catalog_item_id, item_ref, title, platform,
          price_inr, commission_rate, est_commission_inr, recommended_size,
          target_url, sub_id, referrer, user_agent, ip_hash
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        RETURNING *`,
        [
          data.userId ?? null,
          data.catalogItemId ?? null,
          data.itemRef ?? null,
          data.title,
          data.platform,
          data.priceInr,
          data.commissionRate,
          data.estCommissionInr,
          data.recommendedSize ?? null,
          data.targetUrl,
          data.subId,
          data.referrer ?? null,
          data.userAgent ?? null,
          data.ipHash ?? null,
        ]
      );
      return mapClickRow(res.rows[0]);
    },

    async getClickStats({ days = 30, limit = 20, platform = null } = {}) {
      const params = [days];
      let where = `created_at >= NOW() - ($1::int * INTERVAL '1 day')`;
      if (platform) {
        params.push(platform);
        where += ` AND platform = $2`;
      }

      const aggRes = await pool.query(
        `SELECT
          COUNT(*)::int AS total_clicks,
          COALESCE(SUM(price_inr), 0)::bigint AS total_gross_inr,
          COALESCE(SUM(est_commission_inr), 0)::numeric(12, 2) AS est_total_commission_inr
         FROM affiliate_clicks
         WHERE ${where}`,
        params
      );

      const platformRes = await pool.query(
        `SELECT
          platform,
          COUNT(*)::int AS clicks,
          COALESCE(SUM(price_inr), 0)::bigint AS gross_inr,
          COALESCE(SUM(est_commission_inr), 0)::numeric(12, 2) AS est_commission_inr
         FROM affiliate_clicks
         WHERE ${where}
         GROUP BY platform
         ORDER BY clicks DESC`,
        params
      );

      const recentParams = [...params, limit];
      const recentRes = await pool.query(
        `SELECT * FROM affiliate_clicks
         WHERE ${where}
         ORDER BY created_at DESC
         LIMIT $${recentParams.length}`,
        recentParams
      );

      const agg = aggRes.rows[0];
      const totalClicks = Number(agg?.total_clicks || 0);
      const totalGrossInr = Number(agg?.total_gross_inr || 0);
      const estTotalCommissionInr = Number(agg?.est_total_commission_inr || 0);
      const avgOrder = totalClicks > 0 ? totalGrossInr / totalClicks : 999;
      const projected10kClicksInr = Math.round(10000 * 0.04 * avgOrder * 0.08);

      return {
        windowDays: days,
        platformFilter: platform,
        totalClicks,
        totalGrossInr,
        estTotalCommissionInr,
        projected10kClicksInr,
        byPlatform: platformRes.rows.map((r) => ({
          platform: r.platform,
          clicks: Number(r.clicks),
          grossInr: Number(r.gross_inr),
          estCommissionInr: Number(r.est_commission_inr),
        })),
        recentClicks: recentRes.rows.map((r) => toPublicClickSummary(mapClickRow(r))),
      };
    },

    async getPartnerAnalytics({
      days = 30,
      platform = null,
      conversionRatePct = 4,
      approvalRatePct = 85,
    } = {}) {
      const params = [days];
      let where = `created_at >= NOW() - ($1::int * INTERVAL '1 day')`;
      if (platform) {
        params.push(platform);
        where += ` AND platform = $2`;
      }
      const cvr = conversionRatePct / 100;
      const appr = approvalRatePct / 100;

      const [aggRes, platformRes, dailyRes, topItemsRes, sizeRes, tryonRes] = await Promise.all([
        pool.query(
          `SELECT
            COUNT(*)::int AS total_clicks,
            COUNT(DISTINCT ip_hash)::int AS unique_visitors,
            COALESCE(SUM(price_inr), 0)::bigint AS total_gross_inr,
            COALESCE(SUM(est_commission_inr), 0)::numeric(12, 2) AS est_total_commission_inr
           FROM affiliate_clicks
           WHERE ${where}`,
          params
        ),
        pool.query(
          `SELECT
            platform,
            COUNT(*)::int AS clicks,
            COALESCE(SUM(price_inr), 0)::bigint AS gross_inr,
            COALESCE(SUM(est_commission_inr), 0)::numeric(12, 2) AS est_commission_inr
           FROM affiliate_clicks
           WHERE ${where}
           GROUP BY platform
           ORDER BY clicks DESC`,
          params
        ),
        pool.query(
          `SELECT
            (created_at AT TIME ZONE 'UTC')::date::text AS day,
            COUNT(*)::int AS clicks,
            COALESCE(SUM(price_inr), 0)::bigint AS gross_inr,
            COALESCE(SUM(est_commission_inr), 0)::numeric(12, 2) AS est_commission_inr
           FROM affiliate_clicks
           WHERE ${where}
           GROUP BY day
           ORDER BY day ASC`,
          params
        ),
        pool.query(
          `SELECT
            item_ref,
            title,
            platform,
            COUNT(*)::int AS clicks,
            COALESCE(SUM(price_inr), 0)::bigint AS gross_inr,
            COALESCE(SUM(est_commission_inr), 0)::numeric(12, 2) AS est_commission_inr
           FROM affiliate_clicks
           WHERE ${where}
           GROUP BY item_ref, title, platform
           ORDER BY clicks DESC, gross_inr DESC
           LIMIT 10`,
          params
        ),
        pool.query(
          `SELECT
            COALESCE(recommended_size, 'Unmatched') AS recommended_size,
            COUNT(*)::int AS clicks
           FROM affiliate_clicks
           WHERE ${where}
           GROUP BY COALESCE(recommended_size, 'Unmatched')
           ORDER BY clicks DESC`,
          params
        ),
        pool.query(
          `SELECT
            COUNT(*)::int AS total_jobs,
            COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_jobs,
            COUNT(*) FILTER (WHERE cached = TRUE)::int AS cached_hits,
            COALESCE(SUM(cost_inr), 0)::numeric(12, 2) AS total_spend_inr
           FROM tryon_jobs
           WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')`,
          [days]
        ),
      ]);

      const agg = aggRes.rows[0];
      const totalClicks = Number(agg?.total_clicks || 0);
      const totalGrossInr = Number(agg?.total_gross_inr || 0);
      const estTotalCommissionInr = Number(agg?.est_total_commission_inr || 0);
      const projections = buildConversionProjections({
        totalClicks,
        totalGrossInr,
        estTotalCommissionInr,
        conversionRatePct,
        approvalRatePct,
      });

      const tr = tryonRes.rows[0];
      return {
        windowDays: days,
        platformFilter: platform,
        summary: {
          totalClicks,
          uniqueVisitors: Number(agg?.unique_visitors || 0),
          totalGrossInr,
          estTotalCommissionInr,
        },
        projections,
        byPlatform: platformRes.rows.map((r) => {
          const estComm = Number(r.est_commission_inr);
          return {
            platform: r.platform,
            clicks: Number(r.clicks),
            grossInr: Number(r.gross_inr),
            estCommissionInr: estComm,
            projectedNetPayoutInr: Math.round(estComm * cvr * appr * 100) / 100,
          };
        }),
        dailySeries: dailyRes.rows.map((r) => {
          const estComm = Number(r.est_commission_inr);
          return {
            date: r.day,
            clicks: Number(r.clicks),
            grossInr: Number(r.gross_inr),
            estCommissionInr: estComm,
            projectedNetPayoutInr: Math.round(estComm * cvr * appr * 100) / 100,
          };
        }),
        topItems: topItemsRes.rows.map((r) => {
          const cnt = Number(r.clicks);
          const estComm = Number(r.est_commission_inr);
          return {
            itemRef: r.item_ref ?? null,
            title: r.title,
            platform: r.platform,
            clicks: cnt,
            avgPriceInr: cnt > 0 ? Math.round((Number(r.gross_inr) / cnt) * 100) / 100 : 0,
            projectedNetPayoutInr: Math.round(estComm * cvr * appr * 100) / 100,
          };
        }),
        byRecommendedSize: sizeRes.rows.map((r) => ({
          recommendedSize: r.recommended_size,
          clicks: Number(r.clicks),
        })),
        tryonSummary: {
          totalJobs: Number(tr?.total_jobs || 0),
          completedJobs: Number(tr?.completed_jobs || 0),
          cachedHits: Number(tr?.cached_hits || 0),
          totalSpendInr: Number(tr?.total_spend_inr || 0),
        },
      };
    },

    async listPartnerClicks({ days = 30, platform = null, limit = 50, offset = 0 } = {}) {
      const params = [days];
      let where = `created_at >= NOW() - ($1::int * INTERVAL '1 day')`;
      if (platform) {
        params.push(platform);
        where += ` AND platform = $2`;
      }
      const [countRes, rowsRes] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS total FROM affiliate_clicks WHERE ${where}`, params),
        pool.query(
          `SELECT id, created_at, platform, title, item_ref, recommended_size,
                  price_inr, commission_rate, est_commission_inr, sub_id, referrer, target_url
           FROM affiliate_clicks
           WHERE ${where}
           ORDER BY created_at DESC
           LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
          [...params, limit, offset]
        ),
      ]);
      return {
        total: Number(countRes.rows[0]?.total || 0),
        limit,
        offset,
        clicks: rowsRes.rows.map((r) => ({
          id: r.id,
          createdAt: r.created_at,
          platform: r.platform,
          title: r.title,
          itemRef: r.item_ref ?? null,
          recommendedSize: r.recommended_size ?? null,
          priceInr: Number(r.price_inr),
          commissionRate: Number(r.commission_rate),
          estCommissionInr: Number(r.est_commission_inr),
          subId: r.sub_id,
          referrer: r.referrer ?? null,
          targetUrl: r.target_url,
        })),
      };
    },

    async listBrandSizeCharts({ brand = null, gender = null, slot = null } = {}) {
      const clauses = [];
      const params = [];
      if (brand) {
        params.push(brand);
        clauses.push(`LOWER(brand) = LOWER($${params.length})`);
      }
      if (gender) {
        params.push(gender);
        clauses.push(`gender = $${params.length}`);
      }
      if (slot) {
        params.push(slot);
        clauses.push(`slot = $${params.length}`);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const res = await pool.query(
        `SELECT * FROM brand_size_charts ${where}
         ORDER BY brand ASC, gender ASC, slot ASC, COALESCE(chest_min_cm, waist_min_cm, hip_min_cm, 0) ASC`,
        params
      );
      return res.rows.map(mapSizeChartRow);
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
      const clauses = ['is_active = TRUE'];
      const params = [];
      if (gender) {
        params.push(gender);
        clauses.push(`gender = $${params.length}`);
      }
      if (platform) {
        params.push(platform);
        clauses.push(`platform = $${params.length}`);
      }
      if (slot) {
        params.push(slot);
        clauses.push(`slot = $${params.length}`);
      }
      if (style) {
        params.push(style);
        clauses.push(`style = $${params.length}`);
      }
      if (brand) {
        params.push(brand);
        clauses.push(`LOWER(brand) = LOWER($${params.length})`);
      }
      if (minPrice !== null) {
        params.push(minPrice);
        clauses.push(`price_inr >= $${params.length}`);
      }
      if (maxPrice !== null) {
        params.push(maxPrice);
        clauses.push(`price_inr <= $${params.length}`);
      }
      if (q) {
        const escapedQ = q.replace(/[\\%_]/g, '\\$&');
        params.push(`%${escapedQ}%`);
        const idx = params.length;
        clauses.push(
          `(title ILIKE $${idx} ESCAPE '\\' OR brand ILIKE $${idx} ESCAPE '\\' OR COALESCE(fabric, '') ILIKE $${idx} ESCAPE '\\' OR style ILIKE $${idx} ESCAPE '\\')`
        );
      }

      const orderMap = {
        price_asc: 'price_inr ASC, id ASC',
        price_desc: 'price_inr DESC, id ASC',
        rating: 'rating DESC NULLS LAST, id ASC',
        relevance: 'created_at DESC, id ASC',
      };
      const orderBy = orderMap[sort] || orderMap.relevance;
      const where = `WHERE ${clauses.join(' AND ')}`;

      const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM catalog_items ${where}`, params);
      const total = Number(countRes.rows[0]?.total || 0);

      const offset = (page - 1) * limit;
      const listParams = [...params, limit, offset];
      const listRes = await pool.query(
        `SELECT * FROM catalog_items ${where} ORDER BY ${orderBy} LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      return {
        items: listRes.rows.map(mapCatalogRow),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
    },

    async findCatalogItem(idOrExternalId) {
      const isUuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idOrExternalId
      );
      const res = isUuidLike
        ? await pool.query(`SELECT * FROM catalog_items WHERE is_active = TRUE AND id = $1`, [idOrExternalId])
        : await pool.query(`SELECT * FROM catalog_items WHERE is_active = TRUE AND external_id = $1`, [idOrExternalId]);
      return mapCatalogRow(res.rows[0]);
    },

    async getCachedParsedUrl(cacheKey) {
      const res = await pool.query(
        `SELECT canonical_url, item_id, platform, payload, source, confidence, expires_at
         FROM parsed_url_cache
         WHERE canonical_url = $1 AND expires_at > NOW()`,
        [cacheKey]
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        cacheKey: row.canonical_url,
        itemId: row.item_id,
        platform: row.platform,
        payload: row.payload,
        source: row.source,
        confidence: row.confidence,
        expiresAt: row.expires_at,
      };
    },

    async upsertCachedParsedUrl({ cacheKey, itemId, platform, payload, source, confidence, ttlMs }) {
      const expiresAt = new Date(Date.now() + ttlMs);
      const res = await pool.query(
        `INSERT INTO parsed_url_cache (
          canonical_url, item_id, platform, payload, source, confidence, expires_at
        ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
        ON CONFLICT (canonical_url) DO UPDATE SET
          item_id = EXCLUDED.item_id,
          platform = EXCLUDED.platform,
          payload = EXCLUDED.payload,
          source = EXCLUDED.source,
          confidence = EXCLUDED.confidence,
          expires_at = EXCLUDED.expires_at,
          updated_at = NOW()
        RETURNING canonical_url, item_id, platform, payload, source, confidence, expires_at`,
        [cacheKey, itemId, platform, JSON.stringify(payload), source, confidence, expiresAt]
      );
      const row = res.rows[0];
      return {
        cacheKey: row.canonical_url,
        itemId: row.item_id,
        platform: row.platform,
        payload: row.payload,
        source: row.source,
        confidence: row.confidence,
        expiresAt: row.expires_at,
      };
    },

    async createTryonJob(data) {
      const res = await pool.query(
        `INSERT INTO tryon_jobs (
          user_id, provider, provider_job_id, status, gender, body_band, slot,
          product_url, garment_image_url, model_image_url, result_image_url, storage_key,
          cost_inr, reserved_cost_inr, usage_key, latency_ms, error_message, cache_key,
          cached, webhook_received_at, completed_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
        RETURNING *`,
        [
          data.userId ?? null,
          data.provider,
          data.providerJobId ?? null,
          data.status || 'queued',
          data.gender,
          data.bodyBand,
          data.slot,
          data.productUrl,
          data.garmentImageUrl ?? null,
          data.modelImageUrl ?? null,
          data.resultImageUrl ?? null,
          data.storageKey ?? null,
          data.costInr ?? 0,
          data.reservedCostInr ?? 0,
          data.usageKey ?? null,
          data.latencyMs ?? null,
          data.errorMessage ?? null,
          data.cacheKey ?? null,
          Boolean(data.cached),
          data.webhookReceivedAt ?? null,
          data.completedAt ?? null,
        ]
      );
      return mapTryonJobRow(res.rows[0]);
    },

    async updateTryonJob(id, patch) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ex = await client.query(`SELECT * FROM tryon_jobs WHERE id = $1 FOR UPDATE`, [id]);
        if (ex.rowCount === 0) {
          await client.query('ROLLBACK');
          return null;
        }
        const cur = mapTryonJobRow(ex.rows[0]);
        const m = { ...cur, ...patch };
        const res = await client.query(
          `UPDATE tryon_jobs SET
            provider_job_id = $2,
            status = $3,
            result_image_url = $4,
            storage_key = $5,
            cost_inr = $6,
            latency_ms = $7,
            error_message = $8,
            webhook_received_at = $9,
            completed_at = $10,
            updated_at = NOW()
          WHERE id = $1
          RETURNING *`,
          [
            id,
            m.providerJobId ?? null,
            m.status,
            m.resultImageUrl ?? null,
            m.storageKey ?? null,
            m.costInr ?? 0,
            m.latencyMs ?? null,
            m.errorMessage ?? null,
            m.webhookReceivedAt ?? null,
            m.completedAt ?? null,
          ]
        );
        await client.query('COMMIT');
        return mapTryonJobRow(res.rows[0]);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async findTryonJobById(id) {
      const res = await pool.query(`SELECT * FROM tryon_jobs WHERE id = $1`, [id]);
      return mapTryonJobRow(res.rows[0]);
    },

    async findTryonJobByProviderJobId(provider, providerJobId) {
      if (!provider || !providerJobId) return null;
      const res = await pool.query(
        `SELECT * FROM tryon_jobs
         WHERE provider = $1 AND provider_job_id = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [provider, providerJobId]
      );
      return mapTryonJobRow(res.rows[0]);
    },

    async getTryonCache(cacheKey) {
      const res = await pool.query(
        `SELECT * FROM tryon_result_cache WHERE cache_key = $1 AND expires_at > NOW()`,
        [cacheKey]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        cacheKey: r.cache_key,
        gender: r.gender,
        bodyBand: r.body_band,
        slot: r.slot,
        productUrl: r.product_url,
        resultImageUrl: r.result_image_url,
        storageKey: r.storage_key,
        provider: r.provider,
        expiresAt: r.expires_at,
      };
    },

    async upsertTryonCache({ cacheKey, gender, bodyBand, slot, productUrl, resultImageUrl, storageKey, provider, ttlMs }) {
      const expiresAt = new Date(Date.now() + ttlMs);
      const res = await pool.query(
        `INSERT INTO tryon_result_cache (
          cache_key, gender, body_band, slot, product_url, result_image_url, storage_key, provider, expires_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (cache_key) DO UPDATE SET
          result_image_url = EXCLUDED.result_image_url,
          storage_key = EXCLUDED.storage_key,
          provider = EXCLUDED.provider,
          expires_at = EXCLUDED.expires_at,
          updated_at = NOW()
        RETURNING *`,
        [cacheKey, gender, bodyBand, slot, productUrl, resultImageUrl, storageKey, provider, expiresAt]
      );
      const r = res.rows[0];
      return {
        cacheKey: r.cache_key,
        gender: r.gender,
        bodyBand: r.body_band,
        slot: r.slot,
        productUrl: r.product_url,
        resultImageUrl: r.result_image_url,
        storageKey: r.storage_key,
        provider: r.provider,
        expiresAt: r.expires_at,
      };
    },

    async getTryonUsage(usageKey) {
      const [userRes, totalRes] = await Promise.all([
        pool.query(
          `SELECT request_count, spend_inr, usage_date::text
           FROM tryon_daily_usage
           WHERE usage_key = $1 AND usage_date = CURRENT_DATE`,
          [usageKey]
        ),
        pool.query(
          `SELECT COALESCE(SUM(spend_inr), 0) AS total_spend
           FROM tryon_daily_usage
           WHERE usage_date = CURRENT_DATE`
        ),
      ]);
      const r = userRes.rows[0];
      return {
        requestCount: Number(r?.request_count || 0),
        spendInr: Number(r?.spend_inr || 0),
        totalDailySpendInr: Number(totalRes.rows[0]?.total_spend || 0),
        usageDate: r?.usage_date || new Date().toISOString().slice(0, 10),
      };
    },

    async consumeTryonQuota({ usageKey, dailyLimit, costInr = 0, dailySpendCapInr = 500 }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (dailySpendCapInr > 0 && costInr > 0) {
          await client.query(`SELECT pg_advisory_xact_lock(hashtext('tryon_daily_spend'))`);
        }
        await client.query(
          `INSERT INTO tryon_daily_usage (usage_key, usage_date, request_count, spend_inr)
           VALUES ($1, CURRENT_DATE, 0, 0)
           ON CONFLICT (usage_key, usage_date) DO NOTHING`,
          [usageKey]
        );
        const curRes = await client.query(
          `SELECT request_count, spend_inr FROM tryon_daily_usage
           WHERE usage_key = $1 AND usage_date = CURRENT_DATE FOR UPDATE`,
          [usageKey]
        );
        const used = Number(curRes.rows[0].request_count);

        if (used >= dailyLimit) {
          await client.query('ROLLBACK');
          return { allowed: false, reason: 'DAILY_QUOTA_EXCEEDED', used, limit: dailyLimit, remaining: 0 };
        }
        if (dailySpendCapInr > 0 && costInr > 0) {
          const totalRes = await client.query(
            `SELECT COALESCE(SUM(spend_inr), 0) AS total_spend
             FROM tryon_daily_usage
             WHERE usage_date = CURRENT_DATE`
          );
          const totalSpend = Number(totalRes.rows[0]?.total_spend || 0);
          if (totalSpend + costInr > dailySpendCapInr) {
            await client.query('ROLLBACK');
            return {
              allowed: false,
              reason: 'DAILY_SPEND_CAP_EXCEEDED',
              used,
              limit: dailyLimit,
              remaining: Math.max(0, dailyLimit - used),
            };
          }
        }

        const upd = await client.query(
          `UPDATE tryon_daily_usage
           SET request_count = request_count + 1, spend_inr = spend_inr + $2
           WHERE usage_key = $1 AND usage_date = CURRENT_DATE
           RETURNING request_count`,
          [usageKey, costInr]
        );
        await client.query('COMMIT');
        const nextUsed = Number(upd.rows[0].request_count);
        return {
          allowed: true,
          used: nextUsed,
          limit: dailyLimit,
          remaining: Math.max(0, dailyLimit - nextUsed),
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async refundTryonQuota({ usageKey, costInr = 0 }) {
      await pool.query(
        `UPDATE tryon_daily_usage
         SET request_count = GREATEST(0, request_count - 1),
             spend_inr = GREATEST(0, spend_inr - $2)
         WHERE usage_key = $1 AND usage_date = CURRENT_DATE`,
        [usageKey, costInr]
      );
    },
  };
}
