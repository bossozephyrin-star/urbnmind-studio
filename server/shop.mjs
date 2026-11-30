import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { stripeClient } from './stripe.mjs';

const sizes = ['XS', 'S', 'M', 'L', 'XL'];
const categories = ['Femme', 'Homme', 'Unisexe'];
const idPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const orderPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export class ShopError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function readShopConfig(file) {
  const config = JSON.parse(readFileSync(file, 'utf8'));
  const origin = new URL(config.origin);
  if (origin.origin !== config.origin || (origin.protocol !== 'https:' && origin.hostname !== '127.0.0.1')) {
    throw new Error('Configurer une origine HTTPS, sans chemin. En local, utiliser 127.0.0.1.');
  }
  const shipping = config.shipping;
  if (!shipping || !Number.isSafeInteger(shipping.price) || shipping.price < 0 || shipping.price > 50000 ||
      !Array.isArray(shipping.countries) || !shipping.countries.length || shipping.countries.some(code => !/^[A-Z]{2}$/.test(code))) {
    throw new Error('Configurer un tarif de livraison en centimes et une liste de pays.');
  }
  const seller = config.seller;
  const supportedLink = value => typeof value === 'string' && /^https:\/\/[^\s]+$/.test(value);
  if (!seller?.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(seller.email) ||
      !['terms', 'returns', 'privacy', 'legal'].every(key => supportedLink(seller[key]))) {
    throw new Error('Configurer l’identité, le contact et les liens du vendeur.');
  }
  if (!Array.isArray(config.products) || !config.products.length) throw new Error('Le catalogue est vide.');
  const ids = new Set();
  for (const product of config.products) {
    if (typeof product?.id !== 'string' || !idPattern.test(product.id) || ids.has(product.id) || !categories.includes(product.category) ||
        !Number.isSafeInteger(product.price) || product.price < 50 || product.price > 999999 ||
        !['name', 'description', 'color'].every(key => typeof product[key] === 'string' && product[key].trim().length > 0 && product[key].length <= 500) ||
        !/^[a-zA-Z0-9][\w-]*\.(jpg|jpeg|png|webp|avif)$/.test(product.image ?? '') ||
        !product.stock || !Object.keys(product.stock).length || Object.entries(product.stock).some(([size, quantity]) =>
          !sizes.includes(size) || !Number.isSafeInteger(quantity) || quantity < 0)) {
      throw new Error('Une référence du catalogue est invalide.');
    }
    ids.add(product.id);
  }
  return config;
}

export function createShop({ config, dbPath, stripe, mode }) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS stock (
      product TEXT NOT NULL,
      size TEXT NOT NULL,
      remaining INTEGER NOT NULL CHECK (remaining >= 0),
      PRIMARY KEY (product, size)
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      stripe_session TEXT UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'expired')),
      amount INTEGER NOT NULL,
      shipping INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_lines (
      order_id TEXT NOT NULL REFERENCES orders(id),
      product TEXT NOT NULL,
      size TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_amount INTEGER NOT NULL,
      PRIMARY KEY (order_id, product, size)
    );
    CREATE INDEX IF NOT EXISTS pending_order_expiry ON orders(status, expires_at);
  `);
  const products = new Map(config.products.map(product => [product.id, product]));

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  transaction(() => {
    const seed = db.prepare('INSERT OR IGNORE INTO stock (product, size, remaining) VALUES (?, ?, ?)');
    for (const product of products.values()) {
      for (const [size, count] of Object.entries(product.stock)) seed.run(product.id, size, count);
    }
  });

  function storefront() {
    // Query stock at request time so the catalogue reflects pending reservations as well as sales.
    const selectStock = db.prepare('SELECT size FROM stock WHERE product = ? AND remaining > 0');
    return {
      mode,
      seller: Object.fromEntries(['name', 'email', 'terms', 'returns', 'privacy', 'legal'].map(key => [key, config.seller[key]])),
      shipping: { price: config.shipping.price, countries: config.shipping.countries },
      products: [...products.values()].map(({ id, name, description, image, category, price, color, stock }) => {
        const inStock = new Set(selectStock.all(id).map(row => row.size));
        const offered = sizes.filter(size => Object.hasOwn(stock, size));
        return { id, name, description, image, category, price, color, sizes: offered, availableSizes: offered.filter(size => inStock.has(size)) };
      })
    };
  }

  function parseItems(items) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 25) throw new ShopError(400, 'Vérifie le contenu de ton panier.');
    const seen = new Set();
    return items.map(item => {
      const product = products.get(item?.id);
      const size = item?.size;
      const quantity = item?.quantity;
      const key = `${item?.id}:${size}`;
      if (!product || !sizes.includes(size) || !Object.hasOwn(product.stock, size) || seen.has(key) ||
          !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new ShopError(400, 'Une taille ou une quantité du panier est invalide.');
      }
      seen.add(key);
      return { product, size, quantity };
    });
  }

  function expire(orderId) {
    transaction(() => {
      const result = db.prepare("UPDATE orders SET status = 'expired' WHERE id = ? AND status = 'pending'").run(orderId);
      if (!result.changes) return;
      const restore = db.prepare('UPDATE stock SET remaining = remaining + ? WHERE product = ? AND size = ?');
      const lines = db.prepare('SELECT product, size, quantity FROM order_lines WHERE order_id = ?').all(orderId);
      for (const line of lines) restore.run(line.quantity, line.product, line.size);
    });
  }

  async function checkout(items, displayedSubtotal) {
    const lines = parseItems(items);
    const subtotal = lines.reduce((sum, { product, quantity }) => sum + product.price * quantity, 0);
    if (displayedSubtotal !== subtotal) throw new ShopError(409, 'Les prix ont changé. Actualise le catalogue avant de continuer.');
    const id = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const expiry = now + 31 * 60;
    transaction(() => {
      db.prepare("INSERT INTO orders VALUES (?, NULL, 'pending', ?, ?, ?, ?)").run(id, subtotal, config.shipping.price, now, expiry);
      const reserve = db.prepare('UPDATE stock SET remaining = remaining - ? WHERE product = ? AND size = ? AND remaining >= ?');
      const addLine = db.prepare('INSERT INTO order_lines VALUES (?, ?, ?, ?, ?)');
      for (const { product, size, quantity } of lines) {
        if (!reserve.run(quantity, product.id, size, quantity).changes) {
          throw new ShopError(409, `${product.name} en taille ${size} n’est plus disponible dans cette quantité.`);
        }
        addLine.run(id, product.id, size, quantity, product.price);
      }
    });

    let session;
    try {
      session = await stripe.createSession({ id, expiry, lines, config });
      if (!session?.id || !/^https:\/\/checkout\.stripe\.com\//.test(session.url ?? '')) throw new Error('Stripe Checkout URL missing');
      db.prepare('UPDATE orders SET stripe_session = ? WHERE id = ?').run(session.id, id);
      return { id, url: session.url };
    } catch (error) {
      // The Checkout URL has not been returned to a customer, so this reservation can be released.
      expire(id);
      if (session?.id) await stripe.expireSession(session.id).catch(() => {});
      throw error;
    }
  }

  function handleEvent(event) {
    const session = event.data?.object;
    const id = session?.metadata?.order_id;
    if (!orderPattern.test(id ?? '') || event.livemode !== (mode === 'live')) return;
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order || order.stripe_session !== session.id) return;
    if (event.type === 'checkout.session.expired') expire(id);
    if (event.type === 'checkout.session.completed' && session.payment_status === 'paid') {
      if (session.currency !== 'eur' || session.amount_subtotal !== order.amount || session.amount_total !== order.amount + order.shipping) {
        throw new Error('Le montant Stripe diffère du montant enregistré.');
      }
      db.prepare("UPDATE orders SET status = 'paid' WHERE id = ? AND status = 'pending'").run(id);
    }
  }

  async function reconcileExpired() {
    const now = Math.floor(Date.now() / 1000);
    const expired = db.prepare("SELECT id, stripe_session FROM orders WHERE status = 'pending' AND expires_at < ? ORDER BY expires_at LIMIT 20").all(now);
    for (const order of expired) {
      if (!order.stripe_session) {
        expire(order.id);
        continue;
      }
      const session = await stripe.getSession(order.stripe_session);
      const eventTypes = { expired: 'checkout.session.expired', complete: 'checkout.session.completed' };
      const type = eventTypes[session.status];
      if (type) handleEvent({ type, livemode: session.livemode, data: { object: session } });
    }
  }

  function orderStatus(id) {
    if (!orderPattern.test(id)) throw new ShopError(404, 'Commande introuvable.');
    const order = db.prepare('SELECT status FROM orders WHERE id = ?').get(id);
    if (!order) throw new ShopError(404, 'Commande introuvable.');
    return order;
  }

  async function cancel(id) {
    if (orderStatus(id).status !== 'pending') return orderStatus(id);
    const order = db.prepare('SELECT stripe_session FROM orders WHERE id = ?').get(id);
    if (!order.stripe_session) return orderStatus(id);
    try {
      const session = await stripe.expireSession(order.stripe_session);
      if (session.status === 'expired') expire(id);
    } catch {
      // A session may complete between the status check and cancellation.
      const session = await stripe.getSession(order.stripe_session);
      if (session.status === 'expired') expire(id);
      if (session.status === 'complete') handleEvent({type: 'checkout.session.completed', livemode: session.livemode, data: {object: session}});
    }
    return orderStatus(id);
  }

  return { storefront, checkout, handleEvent, reconcileExpired, orderStatus, cancel, close: () => db.close() };
}

export function openConfiguredShop(env = process.env) {
  if (!env.SHOP_MODE || env.SHOP_MODE === 'demo') return null;
  if (!['test', 'live'].includes(env.SHOP_MODE)) throw new Error('SHOP_MODE doit être demo, test ou live.');
  const key = env.STRIPE_SECRET_KEY;
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;
  if (!key?.match(new RegExp(`^(sk|rk)_${env.SHOP_MODE}_[a-zA-Z0-9]+$`)) || !webhookSecret?.startsWith('whsec_')) {
    throw new Error('Configurer les clés Stripe correspondant au mode et le secret du webhook.');
  }
  const config = readShopConfig(env.SHOP_CONFIG_FILE || 'shop.config.json');
  if (env.SHOP_MODE === 'live') {
    if (!config.origin.startsWith('https://')) throw new Error('HTTPS requis pour les ventes réelles.');
    if (config.seller.email.endsWith('@example.com') || ['terms', 'returns', 'privacy', 'legal'].some(key => new URL(config.seller[key]).hostname === 'example.com')) {
      throw new Error('Remplacer les coordonnées et les liens d’exemple par ceux du vendeur.');
    }
  }
  for (const product of config.products) {
    if (!existsSync(new URL(`../dist/assets/${product.image}`, import.meta.url))) throw new Error(`Image introuvable pour ${product.id}.`);
  }
  const dbPath = env.SHOP_DB_FILE || `data/orders-${env.SHOP_MODE}.sqlite`;
  return { ...createShop({ config, dbPath, mode: env.SHOP_MODE, stripe: stripeClient(key, env.SHOP_MODE) }), origin: config.origin, webhookSecret };
}
