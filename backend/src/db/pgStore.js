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
      const existing = await this.findLookById(id, userId);
      if (!existing) return null;
      const merged = { ...existing, ...patch };
      const res = await pool.query(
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
      return mapLookRow(res.rows[0]);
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
        recentClicks: recentRes.rows.map(mapClickRow),
      };
    },
  };
}
