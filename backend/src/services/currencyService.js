export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'AED'];

export const CURRENCY_META = {
  INR: { code: 'INR', symbol: '₹', decimals: 0, locale: 'en-IN', defaultRatePerInr: 1 },
  USD: { code: 'USD', symbol: '$', decimals: 2, locale: 'en-US', defaultRatePerInr: 0.0119 },
  GBP: { code: 'GBP', symbol: '£', decimals: 2, locale: 'en-GB', defaultRatePerInr: 0.0094 },
  EUR: { code: 'EUR', symbol: '€', decimals: 2, locale: 'en-IE', defaultRatePerInr: 0.0110 },
  AED: { code: 'AED', symbol: 'AED ', decimals: 2, locale: 'en-AE', defaultRatePerInr: 0.0437 },
};

export function parseCurrencyRatesConfig(rawJson) {
  const rates = Object.fromEntries(
    SUPPORTED_CURRENCIES.map((code) => [code, CURRENCY_META[code].defaultRatePerInr])
  );
  if (!rawJson || typeof rawJson !== 'string' || !rawJson.trim()) {
    return rates;
  }
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return rates;
    }
    for (const code of SUPPORTED_CURRENCIES) {
      if (code === 'INR') continue;
      const val = Number(parsed[code]);
      if (Number.isFinite(val) && val > 0 && val < 1000) {
        rates[code] = val;
      }
    }
  } catch {
    return rates;
  }
  return rates;
}

export function normalizeCurrencyCode(rawCode, { defaultCode = null } = {}) {
  if (rawCode === undefined || rawCode === null) return defaultCode;
  if (typeof rawCode !== 'string') return null;
  const trimmed = rawCode.trim().toUpperCase();
  if (!trimmed) return defaultCode;
  return SUPPORTED_CURRENCIES.includes(trimmed) ? trimmed : null;
}

function roundForCurrency(amount, code) {
  const meta = CURRENCY_META[code] || CURRENCY_META.INR;
  const factor = 10 ** meta.decimals;
  return Math.round(amount * factor) / factor;
}

export function convertFromInr(amountInr, targetCurrency = 'INR', ratesMap = null) {
  if (amountInr === null || amountInr === undefined) return null;
  const numericInr = Number(amountInr);
  if (!Number.isFinite(numericInr) || numericInr < 0) return null;
  const code = normalizeCurrencyCode(targetCurrency, { defaultCode: 'INR' });
  if (!code) return null;
  const activeRates = ratesMap || parseCurrencyRatesConfig();
  const rate = code === 'INR' ? 1 : Number(activeRates[code]);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return roundForCurrency(numericInr * rate, code);
}

export function convertCurrencyAmount(amount, fromCurrency, toCurrency, ratesMap = null) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    return { ok: false, error: 'amount must be a non-negative finite number' };
  }
  const fromCode = normalizeCurrencyCode(fromCurrency);
  const toCode = normalizeCurrencyCode(toCurrency);
  if (!fromCode || !toCode) {
    return {
      ok: false,
      error: `from and to currencies must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
    };
  }
  const activeRates = ratesMap || parseCurrencyRatesConfig();
  const fromRate = fromCode === 'INR' ? 1 : Number(activeRates[fromCode]);
  const toRate = toCode === 'INR' ? 1 : Number(activeRates[toCode]);
  if (!Number.isFinite(fromRate) || fromRate <= 0 || !Number.isFinite(toRate) || toRate <= 0) {
    return { ok: false, error: 'Configured exchange rate must be positive' };
  }

  const amountInInr = fromCode === 'INR' ? numericAmount : numericAmount / fromRate;
  const convertedAmount = roundForCurrency(
    toCode === 'INR' ? amountInInr : amountInInr * toRate,
    toCode
  );
  const effectiveRate = Math.round((toRate / fromRate) * 1000000) / 1000000;

  return {
    ok: true,
    from: fromCode,
    to: toCode,
    amount: roundForCurrency(numericAmount, fromCode),
    convertedAmount,
    formatted: formatCurrency(convertedAmount, toCode),
    rate: effectiveRate,
  };
}

export function formatCurrency(amount, currencyCode = 'INR') {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) return null;
  const code = normalizeCurrencyCode(currencyCode, { defaultCode: 'INR' }) || 'INR';
  const meta = CURRENCY_META[code];
  const val = roundForCurrency(Number(amount), code);
  return `${meta.symbol}${val.toLocaleString(meta.locale, {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  })}`;
}

export function getCurrencyCatalog(ratesMap = null) {
  const activeRates = ratesMap || parseCurrencyRatesConfig();
  return SUPPORTED_CURRENCIES.map((code) => {
    const meta = CURRENCY_META[code];
    const ratePerInr = code === 'INR' ? 1 : Number(activeRates[code] ?? meta.defaultRatePerInr);
    const sample1000 = convertFromInr(1000, code, activeRates);
    return {
      code,
      symbol: meta.symbol.trim(),
      decimals: meta.decimals,
      ratePerInr,
      sampleFrom1000Inr: sample1000,
      sampleFormatted: formatCurrency(sample1000, code),
    };
  });
}
