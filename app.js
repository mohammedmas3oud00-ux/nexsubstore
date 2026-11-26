import {
  buildCountriesCatalog,
  buildOmanCatalog,
  buildSubscriptionsCatalog,
  formatPrice,
  OMAN_COVERAGE_LABEL,
  recommendGbPlan,
  searchCatalog,
  SUB_GROUPS,
} from './lib/catalog-utils.js';

const CATALOG = Array.isArray(globalThis.NX_CATALOG) ? globalThis.NX_CATALOG : [];
const CATALOG_VERSION = '2026-11-17';
const WA_NUMBER = '96877225953';
const PAY_INFO = { bank: '', number: '94799019', holder: '' };

const omanData = buildOmanCatalog(CATALOG);
const countriesData = buildCountriesCatalog(CATALOG);
const subsData = buildSubscriptionsCatalog(CATALOG);

const state = {
  // 'home' | 'oman' | 'countries' | 'country' | 'subscriptions' | 'search'
  view: 'home',
  omanTab: 'gb', // 'gb' | 'un'
  countryId: '',
  countryTab: 'gb', // 'gb' | 'un'
  subGroup: '',
  query: '',
  countryQuery: '',
};

let availability = { provider: null, mode: null, catalog_version: CATALOG_VERSION, variants: [] };
let availabilityLoading = true;
let activeModal = null; // { title, subtitle, productId, isSub, durations: [...], selectedIndex }
let submitting = false;
let requestKey = null;
let lastFocusedElement = null;

const $ = id => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function waLink(message) {
  return `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`;
}

function isOrderable(productId, variantIndex, isSub = false) {
  if (isSub) {
    const product = CATALOG.find(item => item.id === productId);
    return product?.checkout === 'site';
  }
  return (
    availability.catalog_version === CATALOG_VERSION &&
    Array.isArray(availability.variants) &&
    availability.variants.includes(`${productId}:${variantIndex}`)
  );
}

function renderBreadcrumbs() {
  const bar = $('store-breadcrumbs');
  if (!bar) return;

  const crumbs = [{ label: 'الأقسام الرئيسية', action: 'home' }];
  let backTarget = '';

  if (state.view === 'oman') {
    backTarget = 'home';
    crumbs.push({ label: `الشرائح (${OMAN_COVERAGE_LABEL})`, action: 'oman' });
    crumbs.push({ label: state.omanTab === 'gb' ? 'باقات الجيجا' : 'باقات اللامحدود' });
  } else if (state.view === 'countries') {
    backTarget = 'home';
    crumbs.push({ label: 'شرائح الدول' });
  } else if (state.view === 'country') {
    backTarget = 'countries';
    const country = countriesData.find(c => c.id === state.countryId);
    crumbs.push({ label: 'شرائح الدول', action: 'countries' });
    if (country) {
      crumbs.push({ label: country.name, action: 'country' });
      crumbs.push({ label: state.countryTab === 'gb' ? 'باقات الجيجا' : 'باقات اللامحدود' });
    }
  } else if (state.view === 'subscriptions') {
    backTarget = 'home';
    crumbs.push({ label: 'الاشتراكات الرقمية' });
  } else if (state.view === 'search') {
    backTarget = 'home';
    crumbs.push({ label: `نتائج البحث: ${state.query}` });
  }

  const backHtml = backTarget
    ? `<button type="button" class="back-btn" data-nav="${backTarget}">→ رجوع</button>`
    : '';

  bar.innerHTML =
    backHtml +
    crumbs
      .map((crumb, idx) => {
        const isLast = idx === crumbs.length - 1;
        const sep = idx > 0 ? '<span class="crumb-sep" aria-hidden="true">/</span>' : '';
        if (isLast || !crumb.action) {
          return `${sep}<span class="crumb-current">${escapeHtml(crumb.label)}</span>`;
        }
        return `${sep}<button type="button" class="crumb-btn" data-nav="${crumb.action}">${escapeHtml(crumb.label)}</button>`;
      })
      .join('');
}

function renderHomeView() {
  return `
    <div class="dept-grid">
      <button type="button" class="dept-card" data-dept="oman">
        <div class="dept-top">
          <span class="dept-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
          </span>
          <span class="dept-kicker">شرائح eSIM · ${omanData.gbPackages.length + 1} فئات</span>
          <h3>الشرائح (${OMAN_COVERAGE_LABEL})</h3>
          <p>شرائح eSIM تغطي سلطنة عُمان و54 دولة. ادخل القسم لاستعراض باقات الجيجا وباقات اللامحدود كل قسم على حدة.</p>
        </div>
        <div class="dept-footer">
          <span>دخول قسم الشرائح</span>
          <span aria-hidden="true">←</span>
        </div>
      </button>

      <button type="button" class="dept-card" data-dept="countries">
        <div class="dept-top">
          <span class="dept-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
          </span>
          <span class="dept-kicker">${countriesData.length} دولة مستقلة</span>
          <h3>شرائح الدول</h3>
          <p>كل دولة لوحدها بشرائحها وأقسامها الخاصة من باقات الجيجا وباقات اللامحدود بجميع المدد المتاحة.</p>
        </div>
        <div class="dept-footer">
          <span>تصفح الدول</span>
          <span aria-hidden="true">←</span>
        </div>
      </button>

      <button type="button" class="dept-card" data-dept="subscriptions">
        <div class="dept-top">
          <span class="dept-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          </span>
          <span class="dept-kicker">${subsData.length} اشتراك رقمي</span>
          <h3>الاشتراكات الرقمية</h3>
          <p>نتفليكس بريميوم، شاهد VIP، أو إس إن بلس، سناب بلس، كانفا برو، ستيم وغيرها بأسعار بالريال العُماني.</p>
        </div>
        <div class="dept-footer">
          <span>عرض الاشتراكات</span>
          <span aria-hidden="true">←</span>
        </div>
      </button>
    </div>
  `;
}

function renderOmanView() {
  const isGb = state.omanTab === 'gb';
  const header = `
    <div class="view-header">
      <div class="view-header-info">
        <div>
          <h3>شرائح ${OMAN_COVERAGE_LABEL}</h3>
          <p>قسمان منفصلان: اختر قسم باقات الجيجا أو قسم باقات اللامحدود، ثم اختر حجم الباقة لعرض جميع المدد المتاحة.</p>
        </div>
      </div>
    </div>
    <div class="split-sections-nav" role="tablist" aria-label="أقسام شرائح عُمان + 54 دولة">
      <button type="button" class="split-sec-btn ${isGb ? 'active' : ''}" role="tab" aria-selected="${isGb}" data-oman-tab="gb">
        <div>
          <strong>باقات الجيجا</strong>
          <span>اختر حجم البيانات (1 إلى 50 جيجا) لتظهر كل المدد المتاحة</span>
        </div>
        <span class="split-sec-count">${omanData.gbPackages.length} أحجام</span>
      </button>
      <button type="button" class="split-sec-btn ${!isGb ? 'active' : ''}" role="tab" aria-selected="${!isGb}" data-oman-tab="un">
        <div>
          <strong>باقات اللامحدود</strong>
          <span>إنترنت مفتوح بلا حدود بجميع المدد من يوم واحد إلى 30 يومًا</span>
        </div>
        <span class="split-sec-count">${omanData.unlimitedDurations.length} مدة</span>
      </button>
    </div>
  `;

  if (isGb) {
    const cards = omanData.gbPackages
      .map(pkg => {
        const durCount = pkg.durations.length;
        return `
          <button type="button" class="pkg-card" data-open-oman-gb="${escapeHtml(pkg.productId)}">
            <div>
              <div class="pkg-head">
                <span class="pkg-size">${escapeHtml(pkg.big)}<small>${escapeHtml(pkg.unit)}</small></span>
                ${pkg.tag ? `<span class="pkg-note">${escapeHtml(pkg.tag)}</span>` : ''}
              </div>
              <div class="pkg-title">${escapeHtml(pkg.title)}</div>
              <div class="pkg-meta">${OMAN_COVERAGE_LABEL} · ${durCount} ${durCount === 1 ? 'مدة متاحة' : 'مدد متاحة'}</div>
            </div>
            <div class="pkg-bottom">
              <div class="pkg-price">
                <small>تبدأ من</small>
                <strong>${escapeHtml(formatPrice(pkg.minPriceBaisa))}</strong>
              </div>
              <span class="pkg-cta">عرض المدد ←</span>
            </div>
          </button>
        `;
      })
      .join('');
    return `${header}<div class="cards-grid">${cards}</div>`;
  }

  const unlimitedCards = omanData.unlimitedDurations
    .map(
      (dur, idx) => `
        <button type="button" class="un-card" data-open-oman-un="${idx}">
          <div class="un-card-top">
            <span class="un-days">${escapeHtml(dur.durationText)}</span>
            <span class="un-price">${escapeHtml(formatPrice(dur.priceBaisa))}</span>
          </div>
          <span class="un-sub">إنترنت لامحدود · ${OMAN_COVERAGE_LABEL}</span>
        </button>
      `,
    )
    .join('');

  return `${header}<div class="cards-grid-4">${unlimitedCards}</div>`;
}

function renderCountriesView() {
  const q = state.countryQuery.trim().toLowerCase();
  const filtered = q
    ? countriesData.filter(c => `${c.name} ${c.big}`.toLowerCase().includes(q))
    : countriesData;

  const header = `
    <div class="view-header">
      <div class="view-header-info">
        <div>
          <h3>شرائح الدول</h3>
          <p>اختر الدولة للدخول إلى صفحتها الخاصة واستعراض باقات الجيجا واللامحدود الخاصة بها.</p>
        </div>
      </div>
      <div class="store-search-wrap" style="max-width:300px">
        <label for="country-filter" class="sr-only">ابحث عن دولة</label>
        <input id="country-filter" type="search" value="${escapeHtml(state.countryQuery)}" placeholder="ابحث عن دولة...">
      </div>
    </div>
  `;

  if (!filtered.length) {
    return `${header}<div class="empty-box"><h4>لا توجد دولة مطابقة</h4><p>جرّب كتابة اسم دولة آخر أو تواصل معنا عبر واتساب.</p></div>`;
  }

  const cards = filtered
    .map(c => {
      const meta =
        c.totalOptions > 0
          ? `${c.gbPackages.length} باقات جيجا · ${c.unlimitedDurations.length} باقات لامحدود · تبدأ من ${formatPrice(c.minPriceBaisa)}`
          : 'باقات الجيجا واللامحدود متوفرة عند الطلب';
      return `
        <button type="button" class="country-card" data-open-country="${escapeHtml(c.id)}">
          <div class="country-main">
            <span class="country-flag" aria-hidden="true">${escapeHtml(c.flag)}</span>
            <div>
              <span class="country-name">${escapeHtml(c.name)}</span>
              <span class="country-meta">${escapeHtml(meta)}</span>
            </div>
          </div>
          <span class="country-arrow">عرض الباقات ←</span>
        </button>
      `;
    })
    .join('');

  return `${header}<div class="cards-grid">${cards}</div>`;
}

function renderSingleCountryView() {
  const country = countriesData.find(c => c.id === state.countryId);
  if (!country) {
    state.view = 'countries';
    return renderCountriesView();
  }

  const isGb = state.countryTab === 'gb';
  const header = `
    <div class="view-header">
      <div class="view-header-info">
        <span class="view-flag" aria-hidden="true">${escapeHtml(country.flag)}</span>
        <div>
          <h3>شرائح eSIM ${escapeHtml(country.name)}</h3>
          <p>جميع باقات ${escapeHtml(country.name)} مقسّمة إلى قسم باقات الجيجا وقسم باقات اللامحدود.</p>
        </div>
      </div>
    </div>
    <div class="split-sections-nav" role="tablist" aria-label="أقسام شرائح ${escapeHtml(country.name)}">
      <button type="button" class="split-sec-btn ${isGb ? 'active' : ''}" role="tab" aria-selected="${isGb}" data-country-tab="gb">
        <div>
          <strong>باقات الجيجا · ${escapeHtml(country.name)}</strong>
          <span>اختر حجم الباقة لمشاهدة جميع المدد المتاحة</span>
        </div>
        <span class="split-sec-count">${country.gbPackages.length} أحجام</span>
      </button>
      <button type="button" class="split-sec-btn ${!isGb ? 'active' : ''}" role="tab" aria-selected="${!isGb}" data-country-tab="un">
        <div>
          <strong>باقات اللامحدود · ${escapeHtml(country.name)}</strong>
          <span>باقات إنترنت لامحدود بجميع المدد المتاحة</span>
        </div>
        <span class="split-sec-count">${country.unlimitedDurations.length} مدة</span>
      </button>
    </div>
  `;

  if (isGb) {
    if (!country.gbPackages.length) {
      return `
        ${header}
        <div class="empty-box">
          <h4>باقات الجيجا لدولة ${escapeHtml(country.name)}</h4>
          <p>اطلب أحدث باقات الجيجا والأسعار لدولة ${escapeHtml(country.name)} مباشرة عبر واتساب وسنجهّز لك الشريحة فورًا.</p>
          <a class="btn btn-whatsapp" href="${waLink(`مرحبا، أريد باقات الجيجا لشريحة eSIM ${country.name}`)}" target="_blank" rel="noopener">اطلب باقات ${escapeHtml(country.name)} عبر واتساب</a>
        </div>
      `;
    }

    const cards = country.gbPackages
      .map(pkg => {
        const durCount = pkg.durations.length;
        return `
          <button type="button" class="pkg-card" data-open-country-gb="${escapeHtml(country.id)}|${escapeHtml(pkg.key)}">
            <div>
              <div class="pkg-head">
                <span class="pkg-size">${escapeHtml(pkg.big)}<small>${escapeHtml(pkg.unit)}</small></span>
                ${pkg.isDaily ? '<span class="pkg-note">يوميًا</span>' : ''}
              </div>
              <div class="pkg-title">${escapeHtml(pkg.title)}</div>
              <div class="pkg-meta">${escapeHtml(country.name)} · ${durCount} ${durCount === 1 ? 'مدة متاحة' : 'مدد متاحة'}</div>
            </div>
            <div class="pkg-bottom">
              <div class="pkg-price">
                <small>تبدأ من</small>
                <strong>${escapeHtml(formatPrice(pkg.minPriceBaisa))}</strong>
              </div>
              <span class="pkg-cta">عرض المدد ←</span>
            </div>
          </button>
        `;
      })
      .join('');

    return `${header}<div class="cards-grid">${cards}</div>`;
  }

  if (!country.unlimitedDurations.length) {
    return `
      ${header}
      <div class="empty-box">
        <h4>باقات اللامحدود لدولة ${escapeHtml(country.name)}</h4>
        <p>تواصل معنا عبر واتساب لمعرفة أحدث أسعار باقات الإنترنت اللامحدود لدولة ${escapeHtml(country.name)}.</p>
        <a class="btn btn-whatsapp" href="${waLink(`مرحبا، أريد باقات اللامحدود لشريحة eSIM ${country.name}`)}" target="_blank" rel="noopener">اطلب باقة لامحدود ${escapeHtml(country.name)}</a>
      </div>
    `;
  }

  const unlimitedCards = country.unlimitedDurations
    .map(
      (dur, idx) => `
        <button type="button" class="un-card" data-open-country-un="${escapeHtml(country.id)}|${idx}">
          <div class="un-card-top">
            <span class="un-days">${escapeHtml(dur.durationText)}</span>
            <span class="un-price">${escapeHtml(formatPrice(dur.priceBaisa))}</span>
          </div>
          <span class="un-sub">إنترنت لامحدود · ${escapeHtml(country.name)}</span>
        </button>
      `,
    )
    .join('');

  return `${header}<div class="cards-grid-4">${unlimitedCards}</div>`;
}

function renderSubscriptionsView() {
  const filtered = state.subGroup ? subsData.filter(s => s.group === state.subGroup) : subsData;
  const tabsHtml = SUB_GROUPS.map(
    g => `
      <button type="button" class="seg-tab ${state.subGroup === g.id ? 'active' : ''}" role="tab" aria-selected="${state.subGroup === g.id}" data-sub-group="${g.id}">
        ${escapeHtml(g.label)}
      </button>
    `,
  ).join('');

  const header = `
    <div class="view-header">
      <div class="view-header-info">
        <div>
          <h3>الاشتراكات الرقمية</h3>
          <p>اختر الاشتراك لمشاهدة جميع المدد والباقات المتاحة بالريال العُماني.</p>
        </div>
      </div>
      <div class="seg-tabs" role="tablist" aria-label="تصنيفات الاشتراكات الرقمية">${tabsHtml}</div>
    </div>
  `;

  const cards = filtered
    .map(sub => {
      const durCount = sub.durations.length;
      return `
        <button type="button" class="sub-card" data-open-sub="${escapeHtml(sub.productId)}">
          <div class="sub-banner" style="background:${escapeHtml(sub.color)}">${escapeHtml(sub.big)}</div>
          <div class="sub-body">
            <div>
              <div class="pkg-title">${escapeHtml(sub.title)}</div>
              <div class="pkg-meta">${durCount} ${durCount === 1 ? 'خيار متاح' : 'خيارات متاحة'}</div>
            </div>
            <div class="pkg-bottom">
              <div class="pkg-price">
                <small>تبدأ من</small>
                <strong>${escapeHtml(formatPrice(sub.minPriceBaisa))}</strong>
              </div>
              <span class="pkg-cta">عرض المدد ←</span>
            </div>
          </div>
        </button>
      `;
    })
    .join('');

  return `${header}<div class="cards-grid">${cards}</div>`;
}

function renderSearchView() {
  const results = searchCatalog(CATALOG, state.query);
  const total =
    results.omanGb.length +
    (results.omanUnlimited.length ? 1 : 0) +
    results.countries.length +
    results.subscriptions.length;

  if (!total) {
    return `
      <div class="empty-box">
        <h4>لا توجد نتائج مطابقة لـ "${escapeHtml(state.query)}"</h4>
        <p>جرّب البحث باسم دولة مثل "تركيا" أو حجم باقة مثل "10 جيجا" أو اشتراك مثل "نتفليكس".</p>
        <button type="button" class="btn btn-outline" data-nav="home">العودة إلى الأقسام الرئيسية</button>
      </div>
    `;
  }

  let html = '';

  if (results.countries.length) {
    html += `
      <div class="search-group">
        <div class="search-group-title">شرائح الدول (${results.countries.length})</div>
        <div class="cards-grid">
          ${results.countries
            .map(
              c => `
                <button type="button" class="country-card" data-open-country="${escapeHtml(c.id)}">
                  <div class="country-main">
                    <span class="country-flag" aria-hidden="true">${escapeHtml(c.flag)}</span>
                    <div>
                      <span class="country-name">${escapeHtml(c.name)}</span>
                      <span class="country-meta">${c.totalOptions > 0 ? `${c.gbPackages.length} جيجا · ${c.unlimitedDurations.length} لامحدود` : 'باقات عند الطلب'}</span>
                    </div>
                  </div>
                  <span class="country-arrow">عرض الباقات ←</span>
                </button>
              `,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  if (results.omanGb.length) {
    html += `
      <div class="search-group">
        <div class="search-group-title">باقات الجيجا — ${OMAN_COVERAGE_LABEL} (${results.omanGb.length})</div>
        <div class="cards-grid">
          ${results.omanGb
            .map(
              pkg => `
                <button type="button" class="pkg-card" data-open-oman-gb="${escapeHtml(pkg.productId)}">
                  <div>
                    <div class="pkg-head">
                      <span class="pkg-size">${escapeHtml(pkg.big)}<small>${escapeHtml(pkg.unit)}</small></span>
                    </div>
                    <div class="pkg-title">${escapeHtml(pkg.title)}</div>
                    <div class="pkg-meta">${OMAN_COVERAGE_LABEL} · ${pkg.durations.length} مدد متاحة</div>
                  </div>
                  <div class="pkg-bottom">
                    <div class="pkg-price"><small>تبدأ من</small><strong>${escapeHtml(formatPrice(pkg.minPriceBaisa))}</strong></div>
                    <span class="pkg-cta">عرض المدد ←</span>
                  </div>
                </button>
              `,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  if (results.omanUnlimited.length) {
    html += `
      <div class="search-group">
        <div class="search-group-title">باقات اللامحدود — ${OMAN_COVERAGE_LABEL} (${results.omanUnlimited.length})</div>
        <div class="cards-grid-4">
          ${results.omanUnlimited
            .map(
              (dur, idx) => `
                <button type="button" class="un-card" data-open-oman-un="${idx}">
                  <div class="un-card-top">
                    <span class="un-days">${escapeHtml(dur.durationText)}</span>
                    <span class="un-price">${escapeHtml(formatPrice(dur.priceBaisa))}</span>
                  </div>
                  <span class="un-sub">إنترنت لامحدود · ${OMAN_COVERAGE_LABEL}</span>
                </button>
              `,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  if (results.subscriptions.length) {
    html += `
      <div class="search-group">
        <div class="search-group-title">الاشتراكات الرقمية (${results.subscriptions.length})</div>
        <div class="cards-grid">
          ${results.subscriptions
            .map(
              sub => `
                <button type="button" class="sub-card" data-open-sub="${escapeHtml(sub.productId)}">
                  <div class="sub-banner" style="background:${escapeHtml(sub.color)}">${escapeHtml(sub.big)}</div>
                  <div class="sub-body">
                    <div>
                      <div class="pkg-title">${escapeHtml(sub.title)}</div>
                      <div class="pkg-meta">${sub.durations.length} خيارات متاحة</div>
                    </div>
                    <div class="pkg-bottom">
                      <div class="pkg-price"><small>تبدأ من</small><strong>${escapeHtml(formatPrice(sub.minPriceBaisa))}</strong></div>
                      <span class="pkg-cta">عرض المدد ←</span>
                    </div>
                  </div>
                </button>
              `,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  return html;
}

function renderStore() {
  renderBreadcrumbs();
  const stage = $('store-stage');
  if (!stage) return;

  if (state.view === 'search') {
    stage.innerHTML = renderSearchView();
  } else if (state.view === 'oman') {
    stage.innerHTML = renderOmanView();
  } else if (state.view === 'countries') {
    stage.innerHTML = renderCountriesView();
    const cf = $('country-filter');
    if (cf) {
      cf.addEventListener('input', e => {
        state.countryQuery = e.target.value;
        renderStore();
        const nextCf = $('country-filter');
        if (nextCf) {
          nextCf.focus();
          nextCf.setSelectionRange(nextCf.value.length, nextCf.value.length);
        }
      });
    }
  } else if (state.view === 'country') {
    stage.innerHTML = renderSingleCountryView();
  } else if (state.view === 'subscriptions') {
    stage.innerHTML = renderSubscriptionsView();
  } else {
    stage.innerHTML = renderHomeView();
  }
}

/* ==================== MODAL (ALL DURATIONS FOR SELECTED SIZE) ==================== */
function openPackageModal({ title, subtitle, productId, isSub, durations, selectedIndex = 0 }) {
  if (!durations || !durations.length) return;
  lastFocusedElement = document.activeElement;
  activeModal = {
    title,
    subtitle,
    productId,
    isSub,
    durations,
    selectedIndex: Math.max(0, Math.min(selectedIndex, durations.length - 1)),
  };
  requestKey = null;
  const oldStatus = $('checkout-status-slot');
  if (oldStatus) oldStatus.innerHTML = '';

  renderModal();
  $('pkg-modal').hidden = false;
  $('pkg-backdrop').hidden = false;
  document.documentElement.style.overflow = 'hidden';
  setTimeout(() => $('pkg-modal-close')?.focus(), 20);
}

function closePackageModal() {
  $('pkg-modal').hidden = true;
  $('pkg-backdrop').hidden = true;
  document.documentElement.style.overflow = '';
  activeModal = null;
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    lastFocusedElement.focus();
  }
}

function renderModal() {
  if (!activeModal) return;
  const { title, subtitle, productId, isSub, durations, selectedIndex } = activeModal;
  const selected = durations[selectedIndex] || durations[0];

  $('modal-kicker').textContent = subtitle;
  $('modal-title').textContent = title;

  const listEl = $('modal-durations');
  listEl.innerHTML = durations
    .map((dur, idx) => {
      const orderable = isOrderable(dur.productId || productId, dur.variantIndex, isSub);
      const isSelected = idx === selectedIndex;
      const statusText = orderable
        ? 'متاح للطلب'
        : availabilityLoading
          ? 'جارٍ التحقق...'
          : 'معاينة السعر';
      return `
        <button type="button" class="dur-option ${isSelected ? 'selected' : ''}" data-dur-idx="${idx}">
          <span class="dur-option-name">${escapeHtml(dur.fullLabel)}</span>
          <span class="dur-option-price">${escapeHtml(formatPrice(dur.priceBaisa))}</span>
          <span class="dur-option-status">${escapeHtml(statusText)}</span>
        </button>
      `;
    })
    .join('');

  const available = isOrderable(selected.productId || productId, selected.variantIndex, isSub);
  const testMode = !isSub && available && availability.mode === 'test';

  $('checkout-selected-label').textContent = selected.fullLabel;
  $('checkout-price').textContent = testMode ? 'مجاني للاختبار' : formatPrice(selected.priceBaisa);

  const payBox = $('checkout-pay');
  if (PAY_INFO.number && available && !testMode) {
    payBox.textContent =
      'حوّل المبلغ إلى ' +
      (PAY_INFO.bank ? `${PAY_INFO.bank} · حساب رقم ` : 'رقم التحويل ') +
      PAY_INFO.number +
      (PAY_INFO.holder ? ` باسم ${PAY_INFO.holder}` : '');
    payBox.hidden = false;
  } else {
    payBox.hidden = true;
  }

  $('field-sub-wa').hidden = !isSub;
  $('input-sub-wa').required = isSub;
  $('field-transfer-wa').hidden = isSub;
  $('input-transfer-wa').required = !isSub;

  $('input-receipt').required = !isSub && available;
  $('label-receipt').textContent = testMode
    ? 'صورة إيصال تجريبية'
    : !isSub
      ? 'صورة إيصال التحويل'
      : 'صورة إيصال التحويل (اختياري)';

  const note = $('checkout-note');
  if (testMode) {
    note.textContent = 'وضع الاختبار مفعّل: ارفع صورة إيصال تجريبية (لا يوجد تحويل مالي حقيقي).';
  } else if (!available) {
    note.textContent = availabilityLoading
      ? 'جارٍ التحقق من توفر الباقة عبر المزوّد...'
      : 'الباقة جاهزة للمعاينة؛ تواصل معنا عبر واتساب أو فعّل الربط من إعدادات المتجر للطلب المباشر.';
  } else if (isSub) {
    note.textContent = 'بعد مراجعة التحويل نرسل لك بيانات الاشتراك مباشرة على رقم الواتساب.';
  } else {
    note.textContent =
      (productId === 'mb500' ? 'بعد استهلاك 500 ميجابايت تنخفض السرعة إلى 128 كيلوبت/ثانية. ' : '') +
      'حوّل المبلغ وارفع الإيصال، ثم احتفظ برابط متابعة الطلب لاستلام رمز QR.';
  }

  const submitBtn = $('checkout-submit');
  const waFallback = $('checkout-wa-fallback');
  const directEnabled = available && selected.priceBaisa != null;
  submitBtn.hidden = !directEnabled;
  submitBtn.disabled = submitting || !directEnabled;
  submitBtn.textContent = submitting ? 'جارٍ إرسال الطلب...' : 'تأكيد وإرسال الطلب';
  if (waFallback) {
    waFallback.hidden = directEnabled || availabilityLoading;
    waFallback.href = waLink(
      `مرحبا، أريد طلب باقة: ${title} (${selected.fullLabel}) بسعر ${formatPrice(selected.priceBaisa)}`,
    );
  }
}

/* ==================== EVENT WIRING ==================== */
function wireEvents() {
  // Storefront click delegation
  $('store-breadcrumbs')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-nav]');
    if (!btn) return;
    const target = btn.getAttribute('data-nav');
    if (target === 'home') {
      state.view = 'home';
      state.query = '';
      if ($('store-search')) $('store-search').value = '';
    } else if (target === 'oman') {
      state.view = 'oman';
    } else if (target === 'countries') {
      state.view = 'countries';
    } else if (target === 'country') {
      state.view = 'country';
    }
    renderStore();
  });

  $('store-stage')?.addEventListener('click', e => {
    const deptBtn = e.target.closest('[data-dept]');
    if (deptBtn) {
      const dept = deptBtn.getAttribute('data-dept');
      if (dept === 'oman') {
        state.view = 'oman';
        state.omanTab = 'gb';
      } else if (dept === 'countries') {
        state.view = 'countries';
      } else if (dept === 'subscriptions') {
        state.view = 'subscriptions';
        state.subGroup = '';
      }
      renderStore();
      return;
    }

    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      state.view = navBtn.getAttribute('data-nav');
      state.query = '';
      if ($('store-search')) $('store-search').value = '';
      renderStore();
      return;
    }

    const omanTab = e.target.closest('[data-oman-tab]');
    if (omanTab) {
      state.omanTab = omanTab.getAttribute('data-oman-tab');
      renderStore();
      return;
    }

    const countryTab = e.target.closest('[data-country-tab]');
    if (countryTab) {
      state.countryTab = countryTab.getAttribute('data-country-tab');
      renderStore();
      return;
    }

    const subTab = e.target.closest('[data-sub-group]');
    if (subTab) {
      state.subGroup = subTab.getAttribute('data-sub-group');
      renderStore();
      return;
    }

    const countryCard = e.target.closest('[data-open-country]');
    if (countryCard) {
      state.countryId = countryCard.getAttribute('data-open-country');
      state.countryTab = 'gb';
      state.view = 'country';
      renderStore();
      return;
    }

    const omanGbBtn = e.target.closest('[data-open-oman-gb]');
    if (omanGbBtn) {
      const id = omanGbBtn.getAttribute('data-open-oman-gb');
      const pkg = omanData.gbPackages.find(p => p.productId === id);
      if (pkg) {
        openPackageModal({
          title: pkg.title,
          subtitle: `باقات الجيجا · ${OMAN_COVERAGE_LABEL}`,
          productId: pkg.productId,
          isSub: false,
          durations: pkg.durations,
        });
      }
      return;
    }

    const omanUnBtn = e.target.closest('[data-open-oman-un]');
    if (omanUnBtn) {
      const idx = Number(omanUnBtn.getAttribute('data-open-oman-un')) || 0;
      openPackageModal({
        title: `باقات اللامحدود`,
        subtitle: `إنترنت لامحدود · ${OMAN_COVERAGE_LABEL}`,
        productId: omanData.unlimitedProduct?.id || 'un',
        isSub: false,
        durations: omanData.unlimitedDurations,
        selectedIndex: idx,
      });
      return;
    }

    const countryGbBtn = e.target.closest('[data-open-country-gb]');
    if (countryGbBtn) {
      const [cid, key] = countryGbBtn.getAttribute('data-open-country-gb').split('|');
      const country = countriesData.find(c => c.id === cid);
      const pkg = country?.gbPackages.find(p => p.key === key);
      if (country && pkg) {
        openPackageModal({
          title: `${pkg.title} · ${country.name}`,
          subtitle: `باقات الجيجا · شريحة eSIM ${country.name}`,
          productId: country.id,
          isSub: false,
          durations: pkg.durations,
        });
      }
      return;
    }

    const countryUnBtn = e.target.closest('[data-open-country-un]');
    if (countryUnBtn) {
      const [cid, idxStr] = countryUnBtn.getAttribute('data-open-country-un').split('|');
      const country = countriesData.find(c => c.id === cid);
      if (country && country.unlimitedDurations.length) {
        openPackageModal({
          title: `باقات اللامحدود · ${country.name}`,
          subtitle: `إنترنت لامحدود · شريحة eSIM ${country.name}`,
          productId: country.id,
          isSub: false,
          durations: country.unlimitedDurations,
          selectedIndex: Number(idxStr) || 0,
        });
      }
      return;
    }

    const subBtn = e.target.closest('[data-open-sub]');
    if (subBtn) {
      const id = subBtn.getAttribute('data-open-sub');
      const sub = subsData.find(s => s.productId === id);
      if (sub) {
        openPackageModal({
          title: sub.title,
          subtitle: 'الاشتراكات الرقمية · اختر المدة المناسبة',
          productId: sub.productId,
          isSub: true,
          durations: sub.durations,
        });
      }
    }
  });

  // Store global search input
  $('store-search')?.addEventListener('input', e => {
    const val = e.target.value.trim();
    state.query = val;
    if (val) {
      state.view = 'search';
    } else if (state.view === 'search') {
      state.view = 'home';
    }
    renderStore();
  });

  // Hero search form -> sync into store search & scroll to storefront
  $('hero-search-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const val = $('hero-search-input')?.value.trim() || '';
    const storeInput = $('store-search');
    if (storeInput) {
      storeInput.value = val;
      state.query = val;
      state.view = val ? 'search' : 'home';
      renderStore();
    }
    $('packages')?.scrollIntoView({ behavior: 'smooth' });
  });

  // Modal duration selection
  $('modal-durations')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-dur-idx]');
    if (!btn || !activeModal) return;
    activeModal.selectedIndex = Number(btn.getAttribute('data-dur-idx')) || 0;
    renderModal();
  });

  $('pkg-modal-close')?.addEventListener('click', closePackageModal);
  $('pkg-backdrop')?.addEventListener('click', closePackageModal);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('pkg-modal').hidden) closePackageModal();
  });

  // Order form submission
  $('checkout-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!activeModal || submitting || $('checkout-submit').disabled) return;
    const selected = activeModal.durations[activeModal.selectedIndex];
    const productId = selected.productId || activeModal.productId;
    const variantIndex = selected.variantIndex;
    const file = $('input-receipt').files[0];

    const showStatus = (msg, isError = false) => {
      const slot = $('checkout-status-slot');
      slot.innerHTML = `<div class="checkout-status ${isError ? 'is-error' : ''}" role="status">${escapeHtml(msg)}</div>`;
    };

    if (file && file.size > 5 * 1024 * 1024) {
      showStatus('حجم الإيصال أكبر من 5 ميجابايت، اختر صورة أصغر.', true);
      return;
    }

    const fd = new FormData();
    fd.append('name', $('input-name').value.trim());
    fd.append('product_id', productId);
    fd.append('catalog_version', CATALOG_VERSION);
    fd.append('variant', String(variantIndex));
    fd.append('website', $('input-website').value);
    if (activeModal.isSub) {
      fd.append('whatsapp', $('input-sub-wa').value.trim());
    } else {
      fd.append('transfer_whatsapp', $('input-transfer-wa').value.trim());
    }
    if (!requestKey || requestKey.variant !== `${productId}:${variantIndex}`) {
      requestKey = { variant: `${productId}:${variantIndex}`, key: crypto.randomUUID() };
    }
    fd.append('request_key', requestKey.key);
    if (file) fd.append('receipt', file);

    submitting = true;
    renderModal();

    try {
      const response = await fetch('/api/order', { method: 'POST', body: fd });
      const data = await response.json();
      if (!data.ok) {
        const messages = {
          invalid_whatsapp: 'أدخل رقم واتساب صحيحًا.',
          transfer_whatsapp_required: 'أدخل رقم واتساب الشخص الذي حوّل المبلغ.',
          catalog_version: 'حدّث الصفحة قبل إرسال الطلب.',
          receipt_type: 'ارفع صورة صالحة للإيصال أو ملف PDF.',
          receipt_required: 'ارفع صورة إيصال التحويل لإرسال الطلب.',
          sending: 'الطلب قيد الإرسال حاليًا. انتظر لحظات.',
        };
        submitting = false;
        renderModal();
        showStatus(messages[data.error] || 'تعذر إرسال الطلب الآن، حاول مرة أخرى بعد قليل.', true);
        return;
      }
      if (data.tracking_url) {
        requestKey = null;
        location.assign(data.tracking_url);
        return;
      }
      if (activeModal.isSub) {
        requestKey = null;
        $('checkout-form').reset();
        submitting = false;
        renderModal();
        showStatus('وصل طلبك بنجاح. سنراجع التحويل ونتواصل معك عبر واتساب لتسليم الاشتراك.');
        return;
      }
      submitting = false;
      renderModal();
      showStatus('تعذر إتمام الطلب حاليًا، تواصل معنا عبر واتساب.', true);
    } catch {
      submitting = false;
      renderModal();
      showStatus('تعذر الاتصال بالخادم، حاول مرة أخرى بعد قليل.', true);
    }
  });

  // Mobile menu
  const burger = $('burger');
  const mobileMenu = $('mobile-menu');
  if (burger && mobileMenu) {
    const setMenu = open => {
      mobileMenu.hidden = !open;
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    burger.addEventListener('click', e => {
      e.stopPropagation();
      setMenu(mobileMenu.hidden);
    });
    mobileMenu.addEventListener('click', e => {
      const target = e.target.closest('a, button');
      if (!target) return;
      const go = target.getAttribute('data-go');
      if (go) {
        state.view = go;
        state.query = '';
        if ($('store-search')) $('store-search').value = '';
        renderStore();
        $('packages')?.scrollIntoView({ behavior: 'smooth' });
      }
      setMenu(false);
    });
    document.addEventListener('click', e => {
      if (!mobileMenu.hidden && !mobileMenu.contains(e.target) && !burger.contains(e.target)) {
        setMenu(false);
      }
    });
  }

  // Data calculator
  const calcBtn = $('calc-toggle');
  const calcPanel = $('calc-panel');
  const updateCalc = () => {
    const rec = recommendGbPlan(
      CATALOG,
      {
        days: $('c-days')?.value,
        videoHours: $('c-vid')?.value,
        mapsHours: $('c-map')?.value,
        socialHours: $('c-soc')?.value,
      },
      (pid, idx) => (availability.variants.length ? isOrderable(pid, idx, false) : true),
    );
    const out = $('calc-result');
    if (!out) return;
    const estText = String(rec.estimate.totalGb).replace('.', '٫');
    if (rec.best) {
      out.innerHTML = `
        <div>
          <p>استهلاكك التقديري: ${escapeHtml(estText)} جيجا خلال ${rec.estimate.days} يوم · الأنسب لك: ${escapeHtml(rec.best.pkg.title)} (${escapeHtml(rec.best.duration.durationText)}) بسعر ${escapeHtml(formatPrice(rec.best.priceBaisa))}</p>
          <small>تقدير تقريبي يختلف حسب جودة الفيديو واستخدام التطبيقات.</small>
        </div>
        <button type="button" class="btn btn-primary" id="calc-open-best">عرض الباقة</button>
      `;
      $('calc-open-best')?.addEventListener('click', () => {
        openPackageModal({
          title: rec.best.pkg.title,
          subtitle: `باقات الجيجا · ${OMAN_COVERAGE_LABEL}`,
          productId: rec.best.pkg.productId,
          isSub: false,
          durations: rec.best.pkg.durations,
          selectedIndex: rec.best.pkg.durations.findIndex(d => d.variantIndex === rec.best.duration.variantIndex),
        });
      });
    } else {
      out.innerHTML = `
        <div>
          <p>استهلاكك التقديري حوالي ${escapeHtml(estText)} جيجا خلال ${rec.estimate.days} يوم — نرشّح لك باقات اللامحدود.</p>
          <small>تصفح قسم باقات اللامحدود أو تواصل معنا عبر واتساب.</small>
        </div>
        <button type="button" class="btn btn-primary" id="calc-open-un">عرض اللامحدود</button>
      `;
      $('calc-open-un')?.addEventListener('click', () => {
        state.view = 'oman';
        state.omanTab = 'un';
        renderStore();
        $('packages')?.scrollIntoView({ behavior: 'smooth' });
      });
    }
  };

  if (calcBtn && calcPanel) {
    calcBtn.addEventListener('click', () => {
      const opening = calcPanel.hidden;
      calcPanel.hidden = !opening;
      calcBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
      if (opening) updateCalc();
    });
    ['c-days', 'c-vid', 'c-map', 'c-soc'].forEach(id => {
      $(id)?.addEventListener('input', updateCalc);
    });
  }

  // Legal links open the matching <details>
  const openLegalHash = () => {
    const hash = location.hash.slice(1);
    const el = hash && document.getElementById(hash);
    if (el && el.tagName === 'DETAILS') {
      el.open = true;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };
  document.querySelectorAll('[data-legal]').forEach(link => {
    link.addEventListener('click', () => setTimeout(openLegalHash, 0));
  });
  window.addEventListener('hashchange', openLegalHash);

  // Wire WhatsApp links
  document.querySelectorAll('[data-wa]').forEach(el => {
    el.href = waLink(el.getAttribute('data-wa'));
  });
}

// Fetch live eSIM availability from Worker (/api/esim-availability)
fetch('/api/esim-availability')
  .then(r => (r.ok ? r.json() : null))
  .then(data => {
    if (data && Array.isArray(data.variants)) {
      availability = data;
    }
  })
  .catch(() => {})
  .finally(() => {
    availabilityLoading = false;
    renderStore();
    if (activeModal) renderModal();
  });

wireEvents();
renderStore();
