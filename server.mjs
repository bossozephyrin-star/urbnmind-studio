import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openConfiguredShop, ShopError } from './server/shop.mjs';
import { verifyStripeSignature } from './server/stripe.mjs';

const root = fileURLToPath(new URL('./dist', import.meta.url));
const port = Number(process.env.PORT || 4173);
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml' };

function respond(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req, limit) {
  if (Number(req.headers['content-length']) > limit) throw new ShopError(413, 'Requête trop volumineuse.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new ShopError(413, 'Requête trop volumineuse.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseJSON(raw) {
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw new ShopError(400, 'Données invalides.');
  }
}

export function makeServer(shop) {
  let period = 0;
  let checkouts = 0;
  const reconciliation = shop ? setInterval(() => {
    shop.reconcileExpired().catch(() => console.error('Réconciliation Stripe indisponible.'));
  }, 60000).unref() : null;

  async function api(req, res, pathname) {
    if (req.method === 'GET' && pathname === '/api/storefront') {
      return respond(res, 200, shop?.storefront() ?? { mode: 'demo' });
    }
    if (!shop) throw new ShopError(503, 'La boutique de démonstration ne prend pas de paiement.');
    if (req.method === 'POST' && pathname === '/api/stripe/webhook') {
      const raw = await readBody(req, 128_000);
      if (!verifyStripeSignature(raw, req.headers['stripe-signature'], shop.webhookSecret)) {
        throw new ShopError(400, 'Signature Stripe invalide.');
      }
      shop.handleEvent(parseJSON(raw));
      return respond(res, 200, { received: true });
    }
    if (req.method === 'GET' && pathname.startsWith('/api/orders/')) {
      return respond(res, 200, shop.orderStatus(pathname.slice('/api/orders/'.length)));
    }
    if (req.method === 'POST' && (pathname === '/api/checkout' || pathname === '/api/checkout/cancel')) {
      if (req.headers.origin !== shop.origin) throw new ShopError(403, 'Origine non autorisée.');
      const data = parseJSON(await readBody(req, 8192));
      if (pathname.endsWith('/cancel')) return respond(res, 200, await shop.cancel(data?.id ?? ''));
      const minute = Math.floor(Date.now() / 60000);
      if (minute !== period) {
        period = minute;
        checkouts = 0;
      }
      if (++checkouts > 60) throw new ShopError(429, 'Trop de tentatives. Réessaie dans un instant.');
      return respond(res, 201, await shop.checkout(data?.items, data?.subtotal));
    }
    throw new ShopError(404, 'Page introuvable.');
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname.startsWith('/api/')) return await api(req, res, pathname);
      if (!['GET', 'HEAD'].includes(req.method)) throw new ShopError(405, 'Méthode non autorisée.');
      let file;
      try {
        file = path.resolve(root, pathname === '/' ? 'index.html' : `.${decodeURIComponent(pathname)}`);
      } catch {
        throw new ShopError(400, 'Adresse invalide.');
      }
      if (!file.startsWith(root + path.sep) || !mime[path.extname(file)]) throw new ShopError(404, 'Page introuvable.');
      const data = await readFile(file).catch(() => { throw new ShopError(404, 'Page introuvable.'); });
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (error instanceof ShopError) return respond(res, error.status, { error: error.message });
      console.error('Erreur de la boutique :', error.name);
      respond(res, 502, { error: 'Service temporairement indisponible. Réessaie dans un instant.' });
    }
  });

  server.once('close', () => {
    clearInterval(reconciliation);
    shop?.close();
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = makeServer(openConfiguredShop());
  // A reverse proxy can terminate HTTPS in front of this local listener.
  const host = process.env.SHOP_HOST || '127.0.0.1';
  server.listen(port, host, () => console.log(`Serveur URBNMIND : http://${host}:${port}`));
}
