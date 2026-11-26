import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCountriesCatalog,
  buildOmanCatalog,
  buildSubscriptionsCatalog,
  formatPrice,
  recommendGbPlan,
  searchCatalog,
  splitCountryPackages,
} from './catalog-utils.js';

// Load the real catalog file to verify against actual store data
const rawCatalog = fs.readFileSync(new URL('../catalog.v2026-11-17.js', import.meta.url), 'utf8').trim();
const CATALOG = JSON.parse(rawCatalog.slice('globalThis.NX_CATALOG = '.length, -1));

test('buildOmanCatalog separates GB packages and Unlimited durations cleanly', () => {
  const oman = buildOmanCatalog(CATALOG);
  assert.equal(oman.coverageLabel, 'عُمان + 54 دولة');
  assert.equal(oman.gbPackages.length, 9);
  assert.equal(oman.unlimitedDurations.length, 14);

  const gb10 = oman.gbPackages.find(p => p.productId === 'gb10');
  assert.ok(gb10);
  assert.equal(gb10.durations.length, 3);
  assert.deepEqual(gb10.durations.map(d => d.days), [10, 15, 30]);
  assert.equal(gb10.minPriceBaisa, 2400);
});

test('splitCountryPackages groups Turkey variants into per-size GB packages and separate Unlimited durations', () => {
  const turkey = CATALOG.find(item => item.id === 'c-tr');
  const split = splitCountryPackages(turkey);

  // Turkey has 1GB daily, 2GB daily, 3GB daily, 3GB, 5GB, 10GB, 20GB, 30GB, 50GB
  assert.equal(split.gbPackages.length, 9);
  assert.equal(split.unlimitedDurations.length, 14);

  const tr10 = split.gbPackages.find(p => p.big === '10' && !p.isDaily);
  assert.ok(tr10);
  assert.equal(tr10.title, '10 جيجا');
  assert.deepEqual(tr10.durations.map(d => d.days), [7, 10, 15, 30]);
  // Variant indices preserved accurately against catalog.v2026-11-17.js
  assert.deepEqual(tr10.durations.map(d => d.variantIndex), [13, 14, 15, 16]);
  assert.equal(tr10.minPriceBaisa, 2200);
});

test('buildCountriesCatalog lists all 9 countries and buildSubscriptionsCatalog lists all subscriptions', () => {
  const countries = buildCountriesCatalog(CATALOG);
  assert.equal(countries.length, 9);
  assert.equal(countries[0].name, 'تركيا');

  const subs = buildSubscriptionsCatalog(CATALOG);
  assert.equal(subs.length, 11);
  assert.equal(subs[0].productId, 's-nf');
});

test('searchCatalog finds countries, GB packages, unlimited, and subscriptions', () => {
  const trResults = searchCatalog(CATALOG, 'تركيا');
  assert.equal(trResults.countries.length, 1);
  assert.equal(trResults.countries[0].id, 'c-tr');

  const nfResults = searchCatalog(CATALOG, 'نتفليكس');
  assert.equal(nfResults.subscriptions.length, 1);

  const gb10Results = searchCatalog(CATALOG, '10 جيجا');
  assert.ok(gb10Results.omanGb.some(p => p.productId === 'gb10'));
});

test('formatPrice and recommendGbPlan compute accurate OMR formatting and plan suggestions', () => {
  assert.equal(formatPrice(450), '450 بيسة');
  assert.equal(formatPrice(2400), '2.4 ريال');
  assert.equal(formatPrice(10000), '10 ريال');

  const rec = recommendGbPlan(CATALOG, { days: 7, videoHours: 0.5, mapsHours: 1, socialHours: 2 });
  assert.equal(rec.estimate.totalGb, 7);
  assert.ok(rec.best);
  assert.equal(rec.best.pkg.productId, 'gb10');
});
