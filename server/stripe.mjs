import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyStripeSignature(body, header, secret, now = Math.floor(Date.now() / 1000)) {
  if (typeof header !== 'string') return false;
  const fields = header.split(',').map(field => field.trim().split('=', 2));
  const timestamp = fields.find(([key]) => key === 't')?.[1];
  if (!/^\d+$/.test(timestamp ?? '') || Math.abs(now - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest();
  return fields.some(([key, value]) => key === 'v1' && /^[a-f0-9]{64}$/i.test(value ?? '') &&
    timingSafeEqual(expected, Buffer.from(value, 'hex')));
}

export function stripeClient(secretKey, mode) {
  async function request(path, { body, idempotencyKey, method = body ? 'POST' : 'GET' } = {}) {
    const headers = { Authorization: `Bearer ${secretKey}` };
    if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const response = await fetch(`https://api.stripe.com/v1/checkout/sessions${path}`, {
      method, headers, body, signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error(`Stripe API HTTP ${response.status}`);
    return response.json();
  }

  function createSession({ id, expiry, lines, config }) {
    const body = new URLSearchParams({
      mode: 'payment',
      locale: 'fr',
      'payment_method_types[0]': 'card',
      'adaptive_pricing[enabled]': 'false',
      client_reference_id: id,
      'metadata[order_id]': id,
      expires_at: String(expiry),
      success_url: `${config.origin}/?commande=${id}`,
      cancel_url: `${config.origin}/?annulation=${id}`,
      'shipping_options[0][shipping_rate_data][type]': 'fixed_amount',
      'shipping_options[0][shipping_rate_data][display_name]': 'Livraison standard',
      'shipping_options[0][shipping_rate_data][fixed_amount][currency]': 'eur',
      'shipping_options[0][shipping_rate_data][fixed_amount][amount]': String(config.shipping.price)
    });
    if (mode === 'live') body.set('consent_collection[terms_of_service]', 'required');
    config.shipping.countries.forEach((country, index) => body.set(`shipping_address_collection[allowed_countries][${index}]`, country));
    lines.forEach(({ product, size, quantity }, index) => {
      const prefix = `line_items[${index}]`;
      body.set(`${prefix}[quantity]`, quantity);
      body.set(`${prefix}[price_data][currency]`, 'eur');
      body.set(`${prefix}[price_data][unit_amount]`, product.price);
      body.set(`${prefix}[price_data][tax_behavior]`, 'inclusive');
      body.set(`${prefix}[price_data][product_data][name]`, `${product.name} · ${size}`);
      if (config.origin.startsWith('https://')) body.set(`${prefix}[price_data][product_data][images][0]`, `${config.origin}/assets/${product.image}`);
    });
    return request('', { body, idempotencyKey: id });
  }

  return {
    createSession,
    getSession: id => request(`/${encodeURIComponent(id)}`),
    expireSession: id => request(`/${encodeURIComponent(id)}/expire`, { method: 'POST' })
  };
}
