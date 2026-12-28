import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND_SIZE_CHARTS } from '../../data/brandSizeCharts.js';
import { SEED_CATALOG_ITEMS } from '../../data/catalogSeed.js';
import { closePool, getPool } from './pool.js';

/**
 * Idempotently seeds brand_size_charts and catalog_items into PostgreSQL.
 */
export async function runSeed(pool) {
  if (!pool) {
    throw new Error('Cannot run seed: DATABASE_URL is not configured.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const row of BRAND_SIZE_CHARTS) {
      await client.query(
        `INSERT INTO brand_size_charts (
          brand, gender, slot, size_label,
          chest_min_cm, chest_max_cm, waist_min_cm, waist_max_cm,
          hip_min_cm, hip_max_cm, source_url
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (brand, gender, slot, size_label) DO UPDATE SET
          chest_min_cm = EXCLUDED.chest_min_cm,
          chest_max_cm = EXCLUDED.chest_max_cm,
          waist_min_cm = EXCLUDED.waist_min_cm,
          waist_max_cm = EXCLUDED.waist_max_cm,
          hip_min_cm = EXCLUDED.hip_min_cm,
          hip_max_cm = EXCLUDED.hip_max_cm,
          source_url = EXCLUDED.source_url`,
        [
          row.brand,
          row.gender,
          row.slot,
          row.sizeLabel,
          row.chestMinCm,
          row.chestMaxCm,
          row.waistMinCm,
          row.waistMaxCm,
          row.hipMinCm,
          row.hipMaxCm,
          row.sourceUrl,
        ]
      );
    }

    for (const item of SEED_CATALOG_ITEMS) {
      await client.query(
        `INSERT INTO catalog_items (
          external_id, title, brand, platform, gender, slot, style,
          color, pattern, price_inr, mrp_inr, rating, commission_rate,
          fabric, product_url, image_url, size_chart_brand, is_active
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT (external_id) DO UPDATE SET
          title = EXCLUDED.title,
          brand = EXCLUDED.brand,
          platform = EXCLUDED.platform,
          gender = EXCLUDED.gender,
          slot = EXCLUDED.slot,
          style = EXCLUDED.style,
          color = EXCLUDED.color,
          pattern = EXCLUDED.pattern,
          price_inr = EXCLUDED.price_inr,
          mrp_inr = EXCLUDED.mrp_inr,
          rating = EXCLUDED.rating,
          commission_rate = EXCLUDED.commission_rate,
          fabric = EXCLUDED.fabric,
          product_url = EXCLUDED.product_url,
          image_url = EXCLUDED.image_url,
          size_chart_brand = EXCLUDED.size_chart_brand,
          is_active = EXCLUDED.is_active,
          updated_at = NOW()`,
        [
          item.externalId,
          item.title,
          item.brand,
          item.platform,
          item.gender,
          item.slot,
          item.style,
          item.color,
          item.pattern,
          item.priceInr,
          item.mrpInr,
          item.rating,
          item.commissionRate,
          item.fabric,
          item.productUrl,
          item.imageUrl,
          item.sizeChartBrand,
          item.isActive,
        ]
      );
    }

    await client.query('COMMIT');
    return {
      sizeChartsCount: BRAND_SIZE_CHARTS.length,
      catalogItemsCount: SEED_CATALOG_ITEMS.length,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pool = getPool();
  runSeed(pool)
    .then(async (res) => {
      console.log(`[seed] seeded ${res.sizeChartsCount} size chart rows and ${res.catalogItemsCount} catalog items`);
      await closePool();
    })
    .catch(async (err) => {
      console.error('[seed] failed:', err.message);
      await closePool();
      process.exit(1);
    });
}
