/**
 * Pure catalog grouping, formatting, search, and data-estimation helpers
 * Shared between the storefront UI and unit tests.
 */

export const OMAN_COVERAGE_LABEL = 'عُمان + 54 دولة';

export const SUB_GROUPS = [
  { id: '', label: 'الكل', desc: 'جميع الاشتراكات' },
  { id: 'v', label: 'مشاهدة', desc: 'أفلام ومسلسلات ورياضة' },
  { id: 'g', label: 'ألعاب', desc: 'حسابات ستيم' },
  { id: 't', label: 'أدوات', desc: 'كانفا برو' },
  { id: 'x', label: 'تواصل', desc: 'سناب بلس' },
];

export function normalizeArabicDigits(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[٠-٩]/g, ch => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)));
}

export function formatDays(n) {
  const num = Number(n);
  if (num === 1) return 'يوم واحد';
  if (num === 2) return 'يومان';
  if (num >= 3 && num <= 10) return `${num} أيام`;
  return `${num} يومًا`;
}

export function formatMoneyOmr(baisa) {
  if (baisa == null) return 'السعر قريبًا';
  const rials = baisa / 1000;
  const formatted = baisa % 1000 === 0 ? String(rials) : rials.toFixed(3).replace(/0+$/, '');
  return `${formatted} ريال`;
}

export function formatPrice(baisa) {
  if (baisa == null) return 'السعر قريبًا';
  return baisa < 1000 ? `${baisa} بيسة` : formatMoneyOmr(baisa);
}

export function durationLabel(variant) {
  if (!Array.isArray(variant)) return '';
  return variant[2] || formatDays(variant[0]);
}

/**
 * Parse a country's flat variant array (e.g., Turkey's 40 variants) into:
 * - gbPackages: grouped by data size (e.g., "10 جيجا" -> [7 days, 10 days, 15 days, 30 days])
 * - unlimitedDurations: all unlimited durations with original variantIndex preserved
 */
export function splitCountryPackages(countryProduct) {
  const gbMap = new Map();
  const unlimitedDurations = [];

  const variants = Array.isArray(countryProduct?.d) ? countryProduct.d : [];

  variants.forEach((variant, variantIndex) => {
    const days = variant[0];
    const priceBaisa = variant[1];
    const rawLabel = normalizeArabicDigits(String(variant[2] || ''));

    if (/لامحدود|unlimited/i.test(rawLabel)) {
      unlimitedDurations.push({
        productId: countryProduct.id,
        variantIndex,
        days,
        priceBaisa,
        durationText: formatDays(days),
        fullLabel: `لامحدود · ${formatDays(days)}`,
        rawLabel: variant[2] || `لامحدود · ${formatDays(days)}`,
      });
      return;
    }

    // Match patterns like "1 جيجا يوميًا · يوم واحد" or "10 جيجا إجمالي · 7 أيام" or "500 ميجابايت"
    const sizeMatch = rawLabel.match(/(\d+(?:\.\d+)?)\s*(جيجا|ميجا|ميجابايت|GB|MB)(?:\s*(يوميًا|يوميا))?/i);
    let key;
    let title;
    let big;
    let unit;
    let isDaily = false;
    let sortValue = 9999;

    if (sizeMatch) {
      const amount = sizeMatch[1];
      const rawUnit = sizeMatch[2].toLowerCase();
      isDaily = Boolean(sizeMatch[3]);
      const isMb = rawUnit === 'ميجا' || rawUnit === 'ميجابايت' || rawUnit === 'mb';
      unit = isMb ? 'MB' : 'GB';
      big = amount;
      sortValue = (isMb ? Number(amount) / 1000 : Number(amount)) + (isDaily ? 0.0001 : 0);
      title = isMb
        ? `${amount} ميجابايت${isDaily ? ' يوميًا' : ''}`
        : `${amount} جيجا${isDaily ? ' يوميًا' : ''}`;
      key = `${unit}:${amount}:${isDaily ? 'daily' : 'total'}`;
    } else {
      key = `other:${variantIndex}`;
      title = rawLabel || formatDays(days);
      big = String(days);
      unit = 'GB';
    }

    if (!gbMap.has(key)) {
      gbMap.set(key, {
        key,
        productId: countryProduct.id,
        countryName: countryProduct.t,
        countryFlag: countryProduct.fl || '🌍',
        title,
        big,
        unit,
        isDaily,
        sortValue,
        durations: [],
      });
    }

    gbMap.get(key).durations.push({
      productId: countryProduct.id,
      variantIndex,
      days,
      priceBaisa,
      durationText: formatDays(days),
      fullLabel: `${title} · ${formatDays(days)}`,
      rawLabel: variant[2] || `${title} · ${formatDays(days)}`,
    });
  });

  const gbPackages = Array.from(gbMap.values())
    .sort((a, b) => a.sortValue - b.sortValue)
    .map(pkg => ({
      ...pkg,
      durations: pkg.durations.sort((a, b) => a.days - b.days),
      minPriceBaisa: pkg.durations.reduce(
        (min, d) => (d.priceBaisa != null && (min == null || d.priceBaisa < min) ? d.priceBaisa : min),
        null,
      ),
    }));

  unlimitedDurations.sort((a, b) => a.days - b.days);

  return {
    country: countryProduct,
    gbPackages,
    unlimitedDurations,
  };
}

/**
 * Organize the Oman + 54 catalog into clean GB packages and Unlimited durations.
 */
export function buildOmanCatalog(catalog) {
  const list = Array.isArray(catalog) ? catalog : [];
  const gbProducts = list
    .filter(item => item.fam === 'gb')
    .map(item => ({
      productId: item.id,
      title: item.t,
      big: item.big,
      unit: item.unit,
      tag: item.tag || '',
      durations: item.d.map((variant, variantIndex) => ({
        productId: item.id,
        variantIndex,
        days: variant[0],
        priceBaisa: variant[1],
        durationText: formatDays(variant[0]),
        fullLabel: `${item.t} · ${formatDays(variant[0])}`,
      })),
      minPriceBaisa: item.d.reduce(
        (min, variant) => (variant[1] != null && (min == null || variant[1] < min) ? variant[1] : min),
        null,
      ),
    }));

  const unProduct = list.find(item => item.fam === 'un');
  const unlimitedDurations = unProduct
    ? unProduct.d.map((variant, variantIndex) => ({
        productId: unProduct.id,
        variantIndex,
        days: variant[0],
        priceBaisa: variant[1],
        durationText: formatDays(variant[0]),
        fullLabel: `لامحدود · ${formatDays(variant[0])}`,
      }))
    : [];

  return {
    coverageLabel: OMAN_COVERAGE_LABEL,
    gbPackages: gbProducts,
    unlimitedProduct: unProduct || null,
    unlimitedDurations,
  };
}

/**
 * Organize all countries from the catalog.
 */
export function buildCountriesCatalog(catalog) {
  const list = Array.isArray(catalog) ? catalog : [];
  return list
    .filter(item => item.fam === 'ct')
    .map(country => {
      const split = splitCountryPackages(country);
      const allPrices = country.d
        .map(v => v[1])
        .filter(p => typeof p === 'number' && p > 0);
      return {
        id: country.id,
        name: country.t,
        big: country.big,
        flag: country.fl || '🌍',
        gbPackages: split.gbPackages,
        unlimitedDurations: split.unlimitedDurations,
        totalOptions: country.d.length,
        minPriceBaisa: allPrices.length ? Math.min(...allPrices) : null,
      };
    });
}

/**
 * Organize digital subscriptions from the catalog.
 */
export function buildSubscriptionsCatalog(catalog) {
  const list = Array.isArray(catalog) ? catalog : [];
  return list
    .filter(item => item.fam === 'sub')
    .map(item => ({
      productId: item.id,
      group: item.grp || 'v',
      color: item.c || '#1648D8',
      title: item.t,
      big: item.big,
      checkout: item.checkout || 'whatsapp',
      durations: item.d.map((variant, variantIndex) => ({
        productId: item.id,
        variantIndex,
        days: variant[0],
        priceBaisa: variant[1],
        durationText: durationLabel(variant),
        fullLabel: `${item.t} · ${durationLabel(variant)}`,
      })),
      minPriceBaisa: item.d.reduce(
        (min, variant) => (variant[1] != null && (min == null || variant[1] < min) ? variant[1] : min),
        null,
      ),
    }));
}

/**
 * Global search across Oman+54 GB/Unlimited, countries, and subscriptions.
 */
export function searchCatalog(catalog, rawQuery) {
  const q = normalizeArabicDigits(String(rawQuery || ''))
    .trim()
    .toLowerCase();
  if (!q) return { omanGb: [], omanUnlimited: [], countries: [], subscriptions: [] };
  const compact = q.replace(/\s+/g, '');

  const oman = buildOmanCatalog(catalog);
  const countries = buildCountriesCatalog(catalog);
  const subs = buildSubscriptionsCatalog(catalog);

  const omanMatch = (text) => {
    const hay = normalizeArabicDigits(text).toLowerCase().replace(/\s+/g, '');
    return hay.includes(compact);
  };

  const omanGb = oman.gbPackages.filter(pkg =>
    omanMatch(`${pkg.title} ${pkg.big} ${pkg.unit} جيجا عمان عُمان 54 oman esim`),
  );

  const omanUnlimited = omanMatch('لامحدود unlimited عمان عُمان 54 oman esim انترنت مفتوح')
    ? oman.unlimitedDurations
    : [];

  const matchedCountries = countries.filter(c =>
    omanMatch(`${c.name} ${c.big} شريحة دولة esim`),
  );

  const matchedSubs = subs.filter(s =>
    omanMatch(`${s.title} ${s.big} اشتراك رقمي`),
  );

  return {
    omanGb,
    omanUnlimited,
    countries: matchedCountries,
    subscriptions: matchedSubs,
  };
}

/**
 * Data consumption estimator & plan recommendation.
 */
export function estimateDataUsage({ days, videoHours, mapsHours, socialHours }) {
  const safeDays = Math.max(1, Math.min(30, Math.round(Number(days) || 1)));
  const safeVideo = Math.max(0, Math.min(12, Number(videoHours) || 0));
  const safeMaps = Math.max(0, Math.min(12, Number(mapsHours) || 0));
  const safeSocial = Math.max(0, Math.min(12, Number(socialHours) || 0));
  const totalGb = safeDays * (safeVideo * 0.5 + safeMaps * 0.05 + safeSocial * 0.3 + 0.1);
  return {
    days: safeDays,
    totalGb: Math.round(totalGb * 10) / 10,
  };
}

export function recommendGbPlan(catalog, { days, videoHours, mapsHours, socialHours }, isVariantOrderable = () => true) {
  const estimate = estimateDataUsage({ days, videoHours, mapsHours, socialHours });
  const oman = buildOmanCatalog(catalog);
  let best = null;

  for (const pkg of oman.gbPackages) {
    const capacityGb = pkg.unit === 'MB' ? parseFloat(pkg.big) / 1000 : parseFloat(pkg.big);
    if (capacityGb < estimate.totalGb) continue;

    for (const dur of pkg.durations) {
      if (
        dur.days >= estimate.days &&
        dur.priceBaisa != null &&
        isVariantOrderable(pkg.productId, dur.variantIndex) &&
        (!best || dur.priceBaisa < best.priceBaisa)
      ) {
        best = {
          pkg,
          duration: dur,
          priceBaisa: dur.priceBaisa,
        };
      }
    }
  }

  return { estimate, best };
}
