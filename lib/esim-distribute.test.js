import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEsimDistributeClient,
  decodeProviderOrderRef,
  encodeProviderOrderRef,
  ORDER_STATUS,
  parseOrderDelivery,
  parsePlanMap,
} from './esim-distribute.js';

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('logs in once, caches JWT across plans, balance, checkout, orders, and transactions', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method, auth: init.headers.Authorization, body: init.body });
    if (url.endsWith('/api/tenant/login')) {
      return jsonRes({ success: true, data: { token: 'jwt_token_1' }, message: 'OK', error: '' });
    }
    if (url.endsWith('/api/tenant/available-plans')) {
      return jsonRes({
        success: true,
        data: [{ planId: 'plan_uuid_1', name: 'Oman 10GB 10D', country: 'Oman', days: 10, price: 6.5 }],
        message: 'OK',
        error: '',
      });
    }
    if (url.endsWith('/api/tenant/balance')) {
      return jsonRes({ success: true, data: { creditBalance: 985.22 }, message: 'OK', error: '' });
    }
    if (url.endsWith('/api/tenant/orders/checkout')) {
      const parsed = JSON.parse(init.body);
      assert.equal(parsed.items[0].planId, 'plan_uuid_1');
      assert.equal(parsed.items[0].quantity, 1);
      assert.equal(parsed.customerName, 'Ahmed');
      return jsonRes({
        success: true,
        data: {
          orders: [{ id: 'order_123', orderTid: '1050120260425', status: 1, quantity: 1, amount: 6.5 }],
          summary: { totalAmount: 6.5, orderCount: 1, refundedAmount: 0, creditBalance: 978.72 },
        },
        message: 'Balance checkout completed',
        error: '',
      });
    }
    if (url.endsWith('/api/tenant/orders/order_123')) {
      return jsonRes({
        success: true,
        data: {
          id: 'order_123',
          orderTid: '1050120260425',
          status: ORDER_STATUS.DELIVERED,
          lpaCode: 'LPA:1$smdp.example.com$MATCH123',
          qrCodeUrl: 'https://cdn.example.com/qr/123.png',
          usedDataMb: 512,
          totalDataMb: 10240,
        },
        message: 'OK',
        error: '',
      });
    }
    if (url.endsWith('/api/tenant/orders')) {
      return jsonRes({ success: true, data: [{ id: 'order_123', status: 5 }], message: 'OK', error: '' });
    }
    if (url.endsWith('/api/tenant/transactions')) {
      return jsonRes({ success: true, data: [{ id: 'tx_1', amount: -6.5 }], message: 'OK', error: '' });
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const client = createEsimDistributeClient({
    email: 'ops@example.com',
    password: 'secret',
    fetchImpl: mockFetch,
    retryDelayMs: 0,
  });

  const plans = await client.getAvailablePlans();
  assert.equal(plans.length, 1);
  assert.equal(plans[0].planId, 'plan_uuid_1');

  const balance = await client.getBalance();
  assert.equal(balance.creditBalance, 985.22);

  const checkout = await client.checkoutOrder({
    items: [{ planId: 'plan_uuid_1', quantity: 1 }],
    email: 'customer@example.com',
    customerName: 'Ahmed',
    phone: '96899001122',
  });
  assert.equal(checkout.primaryOrder.id, 'order_123');
  assert.equal(checkout.primaryOrder.orderTid, '1050120260425');

  const detail = await client.getOrderDetail('order_123');
  assert.equal(detail.parsed.isDelivered, true);
  assert.equal(detail.parsed.status, 5);
  assert.equal(detail.parsed.delivery.lpa, 'LPA:1$smdp.example.com$MATCH123');
  assert.equal(detail.parsed.delivery.qr, 'https://cdn.example.com/qr/123.png');
  assert.equal(detail.parsed.usage[0].usage.formatted, '512 MB');
  assert.equal(detail.parsed.usage[0].remaining.formatted, '9.5 GB');

  const orders = await client.getOrders();
  assert.equal(orders.length, 1);
  const txs = await client.getTransactions();
  assert.equal(txs.length, 1);

  // Login was called only once despite 6 authenticated calls
  assert.equal(calls.filter(c => c.url.endsWith('/api/tenant/login')).length, 1);
  assert.equal(calls[1].auth, 'Bearer jwt_token_1');
});

test('refreshes JWT automatically on 401 and retries transient 503 errors', async () => {
  let loginCount = 0;
  let balanceCalls = 0;
  const mockFetch = async (url, init) => {
    if (url.endsWith('/api/tenant/login')) {
      loginCount++;
      return jsonRes({ success: true, data: { token: 'token_' + loginCount } });
    }
    if (url.endsWith('/api/tenant/balance')) {
      balanceCalls++;
      if (balanceCalls === 1) return jsonRes({ success: false, error: 'Token expired' }, 401);
      if (balanceCalls === 2) return jsonRes({ success: false, error: 'Temporary' }, 503);
      assert.equal(init.headers.Authorization, 'Bearer token_2');
      return jsonRes({ success: true, data: { creditBalance: 42.5 } });
    }
    throw new Error('Unexpected URL');
  };

  const client = createEsimDistributeClient({
    email: 'ops@example.com',
    password: 'secret',
    fetchImpl: mockFetch,
    retryDelayMs: 0,
  });

  const balance = await client.getBalance();
  assert.equal(balance.creditBalance, 42.5);
  assert.equal(loginCount, 2);
  assert.equal(balanceCalls, 3);
});

test('parseOrderDelivery treats status 0 and 1 as not yet delivered and builds LPA from smdp + matchingId', () => {
  const pending = parseOrderDelivery({ id: 'o1', status: 1, qrCodeUrl: 'https://cdn.example.com/q.png' });
  assert.equal(pending.isDelivered, false);
  assert.equal(pending.status, 1);

  const delivered = parseOrderDelivery({
    id: 'o2',
    status: 5,
    smdpAddress: 'smdp.esim.test',
    matchingId: 'CODE999',
  });
  assert.equal(delivered.isDelivered, true);
  assert.equal(delivered.delivery.lpa, 'LPA:1$smdp.esim.test$CODE999');
  assert.ok(delivered.delivery.ios.startsWith('https://esimsetup.apple.com/'));
});

test('encodes and decodes provider order reference and parses plan maps safely', () => {
  const ref = encodeProviderOrderRef('ord_abc', 'tid_999');
  assert.deepEqual(decodeProviderOrderRef(ref), { orderId: 'ord_abc', orderTid: 'tid_999' });
  assert.equal(decodeProviderOrderRef('legacy_topup_id'), null);

  const map = parsePlanMap('{"gb10:0":"uuid-1","bad key":"uuid-2","un:1":"  uuid-3  "}');
  assert.deepEqual(map, { 'gb10:0': 'uuid-1', 'un:1': 'uuid-3' });
});
