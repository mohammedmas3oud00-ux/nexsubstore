/**
 * eSIM Distribute Tenant API Client
 * Based on eSIM Distribute Tenant API Integration Guide (Base URL: https://esimdistribute.com)
 *
 * Security:
 * - Tenant credentials and Bearer JWT tokens remain strictly on the server/worker side.
 * - Automatic retry on transient network/5xx errors and automatic re-login on 401/403.
 */

export const DEFAULT_BASE_URL = 'https://esimdistribute.com';

export const ORDER_STATUS = Object.freeze({
  CREATED: 0,
  PROCESSING: 1,
  DELIVERED: 5,
});

function sanitizeBaseUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return DEFAULT_BASE_URL;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return DEFAULT_BASE_URL;
    return parsed.origin;
  } catch {
    return DEFAULT_BASE_URL;
  }
}

export function httpsUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

function isRetryableStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function safeErrorCode(message, fallback = 'PROVIDER_ERROR') {
  if (typeof message !== 'string') return fallback;
  const cleaned = message
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

/**
 * Parse a JSON plan map of { "productId:variantIndex": "plan_uuid" }.
 */
export function parsePlanMap(raw) {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([key, value]) =>
          /^[a-z0-9-]+:\d+$/.test(key) &&
          typeof value === 'string' &&
          value.trim().length > 0,
      ).map(([key, value]) => [key, value.trim()]),
    );
  } catch {
    return {};
  }
}

/**
 * Normalize an eSIM Distribute order detail response into delivery + status info.
 * Status guidance:
 *   0 = Order created, waiting for provider processing
 *   1 = Provider accepted the order or fulfillment is in progress
 *   5 = Order delivered and QR code information is available
 */
export function parseOrderDelivery(detail) {
  const payload = detail?.order || detail || {};
  const numericStatus = Number(payload.status);
  const status = Number.isFinite(numericStatus) ? numericStatus : -1;

  const esimList = Array.isArray(payload.esims)
    ? payload.esims
    : Array.isArray(payload.items)
      ? payload.items
      : Array.isArray(payload.profiles)
        ? payload.profiles
        : [payload];

  const primary = esimList[0] || payload;
  const qrCandidate =
    primary.qrCodeUrl ||
    primary.qrcodeUrl ||
    primary.qr_code_url ||
    primary.qrCode ||
    primary.qrcode ||
    payload.qrCodeUrl ||
    payload.qrCode ||
    (Array.isArray(payload.qrcode) ? payload.qrcode[0] : '');

  const smdp = primary.smdpAddress || primary.smdp || primary.smdp_address || payload.smdpAddress || '';
  const matchingId = primary.matchingId || primary.matching_id || primary.activationCode || payload.matchingId || '';
  const rawLpa =
    primary.lpa ||
    primary.lpaCode ||
    primary.lpa_str ||
    primary.activationCode ||
    payload.lpa ||
    payload.lpaCode ||
    (Array.isArray(payload.lpa_str) ? payload.lpa_str[0] : '');

  let lpa = '';
  if (typeof rawLpa === 'string' && /^LPA:1\$/i.test(rawLpa.trim())) {
    lpa = rawLpa.trim();
  } else if (typeof qrCandidate === 'string' && /^LPA:1\$/i.test(qrCandidate.trim())) {
    lpa = qrCandidate.trim();
  } else if (smdp && matchingId) {
    lpa = `LPA:1$${String(smdp).trim()}$${String(matchingId).trim()}`;
  }

  const qr = httpsUrl(qrCandidate);
  const ios = httpsUrl(
    primary.iosInstallUrl ||
      primary.ios_esim_install_link ||
      primary.appleInstallUrl ||
      payload.iosInstallUrl ||
      (lpa ? `https://esimsetup.apple.com/esim_qrcode_provisioning?carddata=${encodeURIComponent(lpa)}` : ''),
  );
  const android = httpsUrl(
    primary.androidInstallUrl ||
      primary.android_esim_install_link ||
      payload.androidInstallUrl ||
      '',
  );

  const iccid = String(primary.iccid || payload.iccid || '').trim();
  const hasDelivery = Boolean(qr || lpa || ios || android);
  const isDelivered = status === ORDER_STATUS.DELIVERED && hasDelivery;

  return {
    status,
    isDelivered,
    orderId: String(payload.id || payload.orderId || ''),
    orderTid: String(payload.orderTid || ''),
    iccid,
    delivery: hasDelivery ? { qr, ios, android, lpa, iccid } : null,
    usage: extractUsageFromOrderDetail(payload, esimList),
  };
}

function formatDataMb(mb) {
  const value = Number(mb);
  if (!Number.isFinite(value) || value < 0) return null;
  if (value >= 1024) return Math.round((value / 1024) * 100) / 100 + ' GB';
  return Math.round(value) + ' MB';
}

export function extractUsageFromOrderDetail(payload, esimList = []) {
  const devices = [];
  const items = esimList.length ? esimList : [payload];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const usedMb = item.usedDataMb ?? item.dataUsageMb ?? item.used_mb ?? item.data_usage;
    const totalMb = item.totalDataMb ?? item.dataTotalMb ?? item.total_mb ?? item.total_data;
    const remainingMb = item.remainingDataMb ?? item.remaining_mb ?? (
      Number.isFinite(Number(totalMb)) && Number.isFinite(Number(usedMb))
        ? Math.max(0, Number(totalMb) - Number(usedMb))
        : null
    );
    const usedFormatted = formatDataMb(usedMb);
    const remainingFormatted = formatDataMb(remainingMb);
    const dailyFormatted = formatDataMb(item.dailyUsageMb ?? item.daily_usage);
    const entries = Array.isArray(item.dailyEntries || item.daily_entries)
      ? (item.dailyEntries || item.daily_entries).map(entry => ({
          date: String(entry.date || ''),
          amount: formatDataMb(entry.usage ?? entry.amount) || String(entry.amount ?? ''),
        }))
      : [];

    if (usedFormatted || remainingFormatted || dailyFormatted || entries.length || item.iccid) {
      devices.push({
        iccid: item.iccid ? String(item.iccid) : null,
        status: item.esimStatus || item.statusText || null,
        usage: usedFormatted ? { formatted: usedFormatted } : null,
        remaining: remainingFormatted ? { formatted: remainingFormatted } : null,
        daily: dailyFormatted ? { formatted: dailyFormatted } : null,
        daily_entries: entries,
        daily_reset_time: item.dailyResetTime ?? item.daily_reset_time ?? null,
      });
    }
  }
  return devices;
}

/**
 * Extract numeric credit balance from GET /api/tenant/balance response data.
 */
export function extractCreditBalance(data) {
  if (typeof data === 'number' && Number.isFinite(data)) return data;
  if (!data || typeof data !== 'object') return null;
  const candidates = [
    data.creditBalance,
    data.balance,
    data.availableBalance,
    data.credit,
    data.wallet?.balance,
  ];
  for (const value of candidates) {
    const n = Number(value);
    if (value !== null && value !== undefined && value !== '' && Number.isFinite(n)) {
      return n;
    }
  }
  return null;
}

/**
 * Normalize an available plan object from GET /api/tenant/available-plans.
 */
export function normalizeAvailablePlan(plan) {
  if (!plan || typeof plan !== 'object') return null;
  const planId = String(plan.planId || plan.id || '').trim();
  if (!planId) return null;
  return {
    planId,
    name: String(plan.name || plan.title || plan.planName || planId).trim(),
    country: String(plan.country || plan.countryName || plan.region || '').trim(),
    countryCode: String(plan.countryCode || plan.iso2 || '').trim().toUpperCase(),
    dataAmount: plan.dataAmount ?? plan.data ?? plan.volume ?? null,
    dataUnit: String(plan.dataUnit || plan.unit || '').trim().toUpperCase(),
    unlimited: Boolean(
      plan.unlimited ||
        plan.isUnlimited ||
        /unlimited|لامحدود/i.test(String(plan.name || plan.title || plan.type || '')),
    ),
    days: Number(plan.days ?? plan.validityDays ?? plan.duration ?? 0) || 0,
    price: Number(plan.price ?? plan.resellerPrice ?? plan.amount ?? 0),
    currency: String(plan.currency || 'USD').trim().toUpperCase(),
  };
}

/**
 * Encode and decode eSIM Distribute order references in the D1 `topup_id` column
 * without breaking existing schema compatibility.
 */
export function encodeProviderOrderRef(orderId, orderTid = '') {
  return `ed:${orderId}${orderTid ? ':' + orderTid : ''}`;
}

export function decodeProviderOrderRef(ref) {
  if (typeof ref !== 'string' || !ref.startsWith('ed:')) return null;
  const parts = ref.slice(3).split(':');
  const orderId = parts[0] || '';
  if (!orderId) return null;
  return { orderId, orderTid: parts[1] || '' };
}

/**
 * Create a tenant API client with in-memory JWT caching and automatic retry.
 */
export function createEsimDistributeClient({
  email,
  password,
  baseUrl = DEFAULT_BASE_URL,
  fetchImpl = globalThis.fetch,
  maxRetries = 2,
  retryDelayMs = 250,
  timeoutMs = 15000,
} = {}) {
  const origin = sanitizeBaseUrl(baseUrl);
  let cachedToken = null;
  let tokenObtainedAt = 0;
  const TOKEN_TTL_MS = 45 * 60 * 1000; // Refresh proactively after 45 minutes

  async function rawRequest(path, { method = 'GET', body, token, attempt = 0 } = {}) {
    const headers = {
      Accept: 'application/json',
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetchImpl(`${origin}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        redirect: 'manual',
        signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined,
      });
    } catch (error) {
      if (attempt < maxRetries) {
        if (retryDelayMs > 0) await delay(retryDelayMs * (attempt + 1));
        return rawRequest(path, { method, body, token, attempt: attempt + 1 });
      }
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new Error('PROVIDER_TIMEOUT');
      }
      throw new Error('PROVIDER_CONNECTION_FAILED');
    }

    if (response.status >= 300 && response.status < 400) {
      throw new Error('PROVIDER_REDIRECT_' + response.status);
    }

    if (isRetryableStatus(response.status) && attempt < maxRetries) {
      if (retryDelayMs > 0) await delay(retryDelayMs * (attempt + 1));
      return rawRequest(path, { method, body, token, attempt: attempt + 1 });
    }

    const payload = await response.json().catch(() => null);
    return { status: response.status, ok: response.ok, payload };
  }

  async function login(forceRefresh = false) {
    if (!email || !password) {
      throw new Error('PROVIDER_CREDENTIALS_MISSING');
    }
    if (!forceRefresh && cachedToken && Date.now() - tokenObtainedAt < TOKEN_TTL_MS) {
      return cachedToken;
    }
    const { ok, status, payload } = await rawRequest('/api/tenant/login', {
      method: 'POST',
      body: { email, password },
    });
    if (!payload) {
      throw new Error('PROVIDER_NON_JSON_' + status);
    }
    if (!ok || !payload.success || !payload.data?.token) {
      throw new Error(safeErrorCode(payload.error || payload.message, 'TENANT_LOGIN_FAILED'));
    }
    cachedToken = String(payload.data.token);
    tokenObtainedAt = Date.now();
    return cachedToken;
  }

  async function authedRequest(path, options = {}) {
    const token = await login(false);
    let result = await rawRequest(path, { ...options, token });

    // Re-authenticate once if token expired or was rejected
    if (result.status === 401 || result.status === 403) {
      const freshToken = await login(true);
      result = await rawRequest(path, { ...options, token: freshToken });
    }

    if (!result.payload) {
      throw new Error('PROVIDER_NON_JSON_' + result.status);
    }
    if (!result.ok || result.payload.success === false) {
      throw new Error(
        safeErrorCode(result.payload.error || result.payload.message, 'PROVIDER_ERROR'),
      );
    }
    return result.payload.data;
  }

  return {
    origin,

    clearToken() {
      cachedToken = null;
      tokenObtainedAt = 0;
    },

    async login(forceRefresh = false) {
      return login(forceRefresh);
    },

    /** GET /api/tenant/available-plans */
    async getAvailablePlans() {
      const data = await authedRequest('/api/tenant/available-plans', { method: 'GET' });
      const rawList = Array.isArray(data)
        ? data
        : Array.isArray(data?.plans)
          ? data.plans
          : Array.isArray(data?.items)
            ? data.items
            : [];
      return rawList.map(normalizeAvailablePlan).filter(Boolean);
    },

    /** GET /api/tenant/balance */
    async getBalance() {
      const data = await authedRequest('/api/tenant/balance', { method: 'GET' });
      return {
        raw: data,
        creditBalance: extractCreditBalance(data),
      };
    },

    /** POST /api/tenant/orders/checkout */
    async checkoutOrder({ items, email: customerEmail, customerName, phone }) {
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error('INVALID_ORDER_ITEMS');
      }
      const data = await authedRequest('/api/tenant/orders/checkout', {
        method: 'POST',
        body: {
          items: items.map(item => ({
            planId: String(item.planId),
            quantity: Number(item.quantity) || 1,
          })),
          email: String(customerEmail || email || ''),
          customerName: String(customerName || 'Customer'),
          phone: String(phone || ''),
        },
      });
      const orders = Array.isArray(data?.orders) ? data.orders : [];
      if (orders.length === 0 || !orders[0]?.id) {
        throw new Error('MISSING_ORDER_ID');
      }
      return {
        orders,
        primaryOrder: orders[0],
        summary: data?.summary || null,
      };
    },

    /** GET /api/tenant/orders */
    async getOrders() {
      const data = await authedRequest('/api/tenant/orders', { method: 'GET' });
      return Array.isArray(data) ? data : Array.isArray(data?.orders) ? data.orders : [];
    },

    /** GET /api/tenant/orders/:orderId */
    async getOrderDetail(orderId) {
      if (!orderId || typeof orderId !== 'string') {
        throw new Error('INVALID_ORDER_ID');
      }
      const safeId = encodeURIComponent(orderId.trim());
      const data = await authedRequest(`/api/tenant/orders/${safeId}`, { method: 'GET' });
      return {
        raw: data,
        parsed: parseOrderDelivery(data),
      };
    },

    /** GET /api/tenant/transactions */
    async getTransactions() {
      const data = await authedRequest('/api/tenant/transactions', { method: 'GET' });
      return Array.isArray(data)
        ? data
        : Array.isArray(data?.transactions)
          ? data.transactions
          : [];
    },
  };
}
