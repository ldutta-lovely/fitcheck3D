const ROUND_2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * Computes baseline and tiered conversion/payout projections from raw outbound click aggregates.
 */
export function buildConversionProjections({
  totalClicks = 0,
  totalGrossInr = 0,
  estTotalCommissionInr = 0,
  conversionRatePct = 4,
  approvalRatePct = 85,
} = {}) {
  const clicks = Number(totalClicks || 0);
  const gross = Number(totalGrossInr || 0);
  const maxCommission = Number(estTotalCommissionInr || 0);
  const avgOrderValueInr = clicks > 0 ? ROUND_2(gross / clicks) : 0;
  const effectiveCommissionRatePct = gross > 0 ? ROUND_2((maxCommission / gross) * 100) : 8.0;

  const projectFor = (cvrPct, label) => {
    const cvr = cvrPct / 100;
    const appr = approvalRatePct / 100;
    const projectedOrders = ROUND_2(clicks * cvr);
    const projectedGrossSalesInr = ROUND_2(gross * cvr);
    const projectedGrossCommissionInr = ROUND_2(maxCommission * cvr);
    const projectedNetPayoutInr = ROUND_2(maxCommission * cvr * appr);
    const monthlyPer10kClicksInr = Math.round(
      10000 * cvr * (avgOrderValueInr || 999) * (effectiveCommissionRatePct / 100) * appr
    );
    return {
      scenario: label,
      conversionRatePct: cvrPct,
      approvalRatePct,
      projectedOrders,
      projectedGrossSalesInr,
      projectedGrossCommissionInr,
      projectedNetPayoutInr,
      monthlyPer10kClicksInr,
    };
  };

  const baseline = projectFor(conversionRatePct, 'selected');
  return {
    conversionRatePct,
    approvalRatePct,
    avgOrderValueInr,
    effectiveCommissionRatePct,
    projectedOrders: baseline.projectedOrders,
    projectedGrossSalesInr: baseline.projectedGrossSalesInr,
    projectedGrossCommissionInr: baseline.projectedGrossCommissionInr,
    projectedNetPayoutInr: baseline.projectedNetPayoutInr,
    scenarios: [
      projectFor(2.0, 'conservative'),
      baseline,
      projectFor(6.5, 'optimistic'),
    ],
  };
}

/**
 * Strips internal tracking/identity fields (ipHash, userAgent, userId) from click records before exposure.
 */
export function toPublicClickSummary(c) {
  if (!c) return null;
  return {
    id: c.id,
    catalogItemId: c.catalogItemId ?? null,
    itemRef: c.itemRef ?? null,
    title: c.title,
    platform: c.platform,
    priceInr: c.priceInr,
    commissionRate: c.commissionRate,
    estCommissionInr: c.estCommissionInr,
    recommendedSize: c.recommendedSize ?? null,
    targetUrl: c.targetUrl,
    subId: c.subId,
    referrer: c.referrer ?? null,
    createdAt: c.createdAt,
  };
}

/**
 * Escapes CSV values cleanly while neutralizing spreadsheet formula injection (=, +, -, @, tab, CR).
 */
export function sanitizeCsvCell(value) {
  let str = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function clicksToCsv(clicks) {
  const headers = [
    'id',
    'createdAt',
    'platform',
    'title',
    'itemRef',
    'recommendedSize',
    'priceInr',
    'commissionRate',
    'estCommissionInr',
    'subId',
    'referrer',
    'targetUrl',
  ];
  const lines = [headers.join(',')];
  for (const row of clicks) {
    lines.push(headers.map((col) => sanitizeCsvCell(row[col])).join(','));
  }
  return lines.join('\r\n');
}
