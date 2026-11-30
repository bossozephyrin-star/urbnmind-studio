import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { createShop, readShopConfig } from '../server/shop.mjs';
import { makeServer } from '../server.mjs';

const config = readShopConfig(new URL('../docs/shop.example.json', import.meta.url));
const webhookSecret = 'whsec_unit_test';
const item = { id: 'tee-test', size: 'S', quantity: 3 };

test('Checkout revalidates prices, atomically reserves stock and records signed payment events', async () => {
  let lastSession;
  const stripe = {
    createSession({ id }) {
      lastSession = `cs_test_${id}`;
      return { id: lastSession, url: 'https://checkout.stripe.com/c/pay/test' };
    },
    async expireSession() { return { status: 'expired' }; }
  };
  const shop = createShop({ config, dbPath: ':memory:', stripe, mode: 'test' });
  const server = makeServer({ ...shop, origin: config.origin, webhookSecret });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const get = path => fetch(url + path).then(res => res.json());
  const post = (path, body, headers = {}) => fetch(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
  });
  const checkout = (items, subtotal) => post('/api/checkout', { items, subtotal }, { origin: config.origin });
  const webhook = (type, object, valid = true) => {
    const event = { type, livemode: false, data: { object } };
    const timestamp = Math.floor(Date.now() / 1000);
    const hash = createHmac('sha256', webhookSecret).update(`${timestamp}.${JSON.stringify(event)}`).digest('hex');
    return post('/api/stripe/webhook', event, { 'stripe-signature': `t=${timestamp},v1=${valid ? hash : '0'.repeat(64)}` });
  };

  try {
    assert.equal((await post('/api/checkout', { items: [item], subtotal: 10500 })).status, 403);
    assert.equal((await checkout([item], 1)).status, 409);
    assert.equal((await checkout([item, item], 21000)).status, 400);
    const first = await checkout([item], 10500);
    assert.equal(first.status, 201);
    const { id } = await first.json();
    assert.equal((await get(`/api/orders/${id}`)).status, 'pending');
    assert.deepEqual((await get('/api/storefront')).products[0].availableSizes, ['M', 'L']);
    assert.equal((await checkout([item], 10500)).status, 409);
    const event = { id: lastSession, metadata: { order_id: id }, currency: 'eur', payment_status: 'paid', amount_subtotal: 10500, amount_total: 10990 };
    assert.equal((await webhook('checkout.session.completed', event, false)).status, 400);
    assert.equal((await get(`/api/orders/${id}`)).status, 'pending');
    assert.equal((await webhook('checkout.session.completed', event)).status, 200);
    assert.equal((await webhook('checkout.session.completed', event)).status, 200);
    assert.equal((await get(`/api/orders/${id}`)).status, 'paid');
    assert.equal((await webhook('checkout.session.expired', event)).status, 200);
    assert.deepEqual((await get('/api/storefront')).products[0].availableSizes, ['M', 'L']);

    const next = await checkout([{ ...item, size: 'M', quantity: 5 }], 17500);
    const order = await next.json();
    const cancel = await post('/api/checkout/cancel', { id: order.id }, { origin: config.origin });
    assert.equal((await cancel.json()).status, 'expired');
    assert.deepEqual((await get('/api/storefront')).products[0].availableSizes, ['M', 'L']);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('A failed Stripe session releases the reserved stock', async () => {
  const stripe = { createSession: async () => { throw new Error('Stripe indisponible'); } };
  const shop = createShop({ config, dbPath: ':memory:', stripe, mode: 'test' });
  try {
    await assert.rejects(shop.checkout([item], 10500), /Stripe indisponible/);
    assert.deepEqual(shop.storefront().products[0].availableSizes, ['S', 'M', 'L']);
  } finally {
    shop.close();
  }
});
