async function request(path, body) {
  const options = { signal: AbortSignal.timeout(15000) };
  if (body !== undefined) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "Service temporairement indisponible.");
  return result;
}

export async function getStorefront() {
  try {
    const store = await request("./api/storefront");
    if (["test", "live"].includes(store.mode) && Array.isArray(store.products))
      return store;
  } catch {
    // The static public preview has no commerce API.
  }
  return null;
}

export async function startCheckout(items, subtotal) {
  const order = await request("./api/checkout", { items, subtotal });
  const paymentUrl = new URL(order.url);
  if (paymentUrl.origin !== "https://checkout.stripe.com")
    throw new Error("Lien de paiement indisponible.");
  return order;
}

export function getOrderStatus(id) {
  return request(`./api/orders/${encodeURIComponent(id)}`);
}

export function cancelCheckout(id) {
  return request("./api/checkout/cancel", { id });
}
