import {
  products,
  money,
  sanitizeCart,
  total,
  filterProducts,
  setStoreProducts,
} from "./catalog.js";
import {
  getStorefront,
  startCheckout,
  getOrderStatus,
  cancelCheckout,
} from "./checkout.js";

const store = await getStorefront();
if (store) setStoreProducts(store.products);
const storagePrefix = store ? "urbnmind-" + store.mode : "urbnmind";
const $ = (selector) => document.querySelector(selector);
const icons = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  heart:
    '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  bag: '<path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  spark: '<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || ""}</svg>`;
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
const escapeHTML = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
let cart = sanitizeCart(read(storagePrefix + "-cart", []));
let rawFavorites = read(storagePrefix + "-favorites", []);
let favorites = Array.isArray(rawFavorites)
  ? [...new Set(rawFavorites.filter((id) => products.some((p) => p.id === id)))]
  : [];
let filters = {
  category: "Tout",
  query: "",
  favoritesOnly: false,
  sort: "selection",
};
let storageWarning = false;
function persist() {
  try {
    localStorage.setItem(storagePrefix + "-cart", JSON.stringify(cart));
    localStorage.setItem(
      storagePrefix + "-favorites",
      JSON.stringify(favorites),
    );
  } catch {
    if (!storageWarning) {
      storageWarning = true;
      toast(
        "Stockage indisponible : ta sélection reste disponible pendant cette visite.",
      );
    }
  }
  updateCounts();
}
function updateCounts() {
  const count = cart.reduce((n, l) => n + l.quantity, 0);
  $("#cart-count").textContent = count;
  $("#cart-toggle").setAttribute(
    "aria-label",
    `Ouvrir le panier, ${count} article${count > 1 ? "s" : ""}`,
  );
  $("#fav-count").textContent = favorites.length;
  $("#fav-count").hidden = !favorites.length;
  $("#favorites-toggle").setAttribute(
    "aria-label",
    `Voir les favoris, ${favorites.length} pièce${favorites.length > 1 ? "s" : ""}`,
  );
  $("#favorites-toggle").setAttribute(
    "aria-pressed",
    String(filters.favoritesOnly),
  );
}
let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").classList.add("visible");
  toastTimer = setTimeout(() => $("#toast").classList.remove("visible"), 3300);
}
function renderProducts() {
  const list = filterProducts({ ...filters, favorites });
  $("#products").innerHTML = list
    .map(
      (p) =>
        `<article class="product-card"><div class="product-visual"><button class="product-open" data-product="${p.id}" aria-label="Découvrir ${escapeHTML(p.name)}"><img src="assets/${p.image}" alt="${escapeHTML(p.name)}, visuel d’inspiration" loading="lazy" width="600" height="800"></button><span class="product-badge">${escapeHTML(p.badge || (p.availableSizes?.length === 0 ? "ÉPUISÉ" : p.category))}</span><button class="icon-button favorite" data-favorite="${p.id}" aria-label="${favorites.includes(p.id) ? "Retirer des" : "Ajouter aux"} favoris : ${escapeHTML(p.name)}" aria-pressed="${favorites.includes(p.id)}">${icon("heart")}</button><button class="quick-add" data-product="${p.id}">Choisir ma taille</button></div><div class="product-meta"><h3><button data-product="${p.id}">${escapeHTML(p.name)}</button></h3><strong>${money(p.price)}</strong></div><p class="product-sub">${escapeHTML(p.category)} · ${escapeHTML(p.color)}</p><div class="swatches" aria-hidden="true">${(p.colors || []).map((c) => `<span class="swatch" style="background:${c}"></span>`).join("")}</div></article>`,
    )
    .join("");
  $("#result-count").textContent =
    `${list.length} pièce${list.length > 1 ? "s" : ""}${filters.favoritesOnly ? " favorite" + (list.length > 1 ? "s" : "") : ""}`;
  $("#empty-products").hidden = !!list.length;
  document.querySelectorAll("[data-filter]").forEach((el) => {
    const active = el.dataset.filter === filters.category;
    el.classList.toggle("active", active);
    el.setAttribute("aria-pressed", String(active));
  });
  updateCounts();
}
function closeMenu() {
  $("#mobile-nav").hidden = true;
  $("#menu-toggle").setAttribute("aria-expanded", "false");
  $("#menu-toggle").setAttribute("aria-label", "Ouvrir le menu");
}
function jumpToCollection() {
  closeMenu();
  $("#collection").scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });
}
function resetFilters() {
  filters = {
    category: "Tout",
    query: "",
    favoritesOnly: false,
    sort: "selection",
  };
  $("#search").value = "";
  $("#sort").value = "selection";
  renderProducts();
}
let currentProduct = null;
let currentSize = null;
function openProduct(id) {
  const p = products.find((p) => p.id === id);
  if (!p) return;
  currentProduct = p;
  currentSize = null;
  $("#product-detail").innerHTML =
    `<div class="detail-image"><img src="assets/${p.image}" alt="${escapeHTML(p.name)}, visuel d’inspiration"></div><div class="detail-copy"><p class="eyebrow">${escapeHTML(p.category)} / COLLECTION STUDIO</p><h2 id="product-title">${escapeHTML(p.name)}</h2><p class="detail-price">${money(p.price)}</p><p class="detail-description">${escapeHTML(p.description)}</p><p class="detail-label">Coloris illustré : <strong>${escapeHTML(p.color)}</strong></p><p class="detail-label" id="size-label">Choisir une taille</p><div class="size-options" role="group" aria-labelledby="size-label">${["XS", "S", "M", "L", "XL"].map((size) => `<button data-size="${size}" aria-pressed="false" ${(p.availableSizes ?? p.sizes).includes(size) ? "" : "disabled"}>${size}</button>`).join("")}</div><p class="size-error" id="size-error" role="alert"></p><button class="text-link" data-info="sizes">Consulter le guide des tailles</button><button class="button dark" id="add-to-cart" ${(p.availableSizes ?? p.sizes).length ? "" : "disabled"}>${(p.availableSizes ?? p.sizes).length ? "Ajouter au panier" : "Stock épuisé"}</button><p class="detail-note">${store ? "Le stock est confirmé avant le paiement." : "Produit de démonstration. Photo, caractéristiques et prix illustratifs."}</p></div>`;
  $("#product-dialog").showModal();
}
function renderCart() {
  if (!cart.length) {
    $("#cart-content").innerHTML =
      `<div class="empty-state"><span class="asterisk" aria-hidden="true">✳</span><h3>Tout commence par une pièce.</h3><p>Ton panier attend tes prochains essentiels.</p><button class="button dark" data-shop>Explorer la collection</button></div>`;
    return;
  }
  $("#cart-content").innerHTML =
    cart
      .map((line, index) => {
        const p = products.find((p) => p.id === line.id);
        return `<div class="cart-line"><img src="assets/${p.image}" alt="${escapeHTML(p.name)}" width="75" height="100"><div><h3>${escapeHTML(p.name)}</h3><p>Taille ${line.size} · ${money(p.price)}</p><div class="quantity"><button data-quantity="${index}" data-delta="-1" aria-label="Diminuer la quantité de ${escapeHTML(p.name)}, taille ${line.size}" ${line.quantity === 1 ? "disabled" : ""}>−</button><span aria-label="Quantité">${line.quantity}</span><button data-quantity="${index}" data-delta="1" aria-label="Augmenter la quantité de ${escapeHTML(p.name)}, taille ${line.size}" ${line.quantity === 10 ? "disabled" : ""}>+</button></div><button class="remove" data-remove="${index}" aria-label="Retirer ${escapeHTML(p.name)}, taille ${line.size}">Retirer</button></div><strong>${money(p.price * line.quantity)}</strong></div>`;
      })
      .join("") +
    `${store ? '<p class="checkout-shipping">Livraison standard : ' + money(store.shipping.price) + "</p>" : ""}<div class="cart-total"><span>${store ? "Total" : "Total démo"}</span><strong>${money(total(cart) + (store?.shipping.price ?? 0))}</strong></div><p class="cart-note">${store ? "Vérifie ton panier avant de passer au paiement Stripe." : "Commande de démonstration. Jusqu’à 10 unités par taille et par pièce."}</p><p class="size-error" id="checkout-error" role="alert" hidden></p><button class="button dark cart-checkout" id="checkout">${store ? "Passer au paiement" : "Simuler ma commande"}</button><button class="text-link cart-keep" data-close>Continuer ma sélection</button>`;
}
const info = {
  sizes: `<h2 id="info-title">Le guide des tailles<span class="serif">.</span></h2><p>Repères généraux, à titre d’exemple. Les mesures sont des tours du corps en centimètres, pas celles du vêtement.</p><table><caption>Guide indicatif — adultes</caption><thead><tr><th>Taille</th><th>Poitrine</th><th>Taille</th><th>Hanches</th></tr></thead><tbody><tr><th>XS</th><td>80–86</td><td>62–68</td><td>86–92</td></tr><tr><th>S</th><td>86–92</td><td>68–74</td><td>92–98</td></tr><tr><th>M</th><td>92–98</td><td>74–80</td><td>98–104</td></tr><tr><th>L</th><td>98–104</td><td>80–86</td><td>104–110</td></tr><tr><th>XL</th><td>104–110</td><td>86–92</td><td>110–116</td></tr></tbody></table><p>Avant une ouverture commerciale, chaque pièce devra disposer de ses propres mesures et informations de coupe.</p>`,
  demo: `<h2 id="info-title">Une boutique à explorer<span class="serif">.</span></h2><p>URBNMIND est ici un concept de démonstration inspiré de la vidéo fournie. Le catalogue, les prix, les coloris et les tailles illustrent le fonctionnement d’une boutique.</p><p>La recherche, les filtres, les favoris et le panier fonctionnent. La commande est une simulation locale : aucune donnée bancaire n’est demandée, aucun achat ni envoi n’est effectué.</p><p>Les informations du vendeur, le catalogue réel, les conditions commerciales et un prestataire de paiement devront être configurés avant une mise en vente.</p>`,
  privacy: `<h2 id="info-title">Tes données restent simples<span class="serif">.</span></h2><p>Le panier et les favoris sont enregistrés dans le stockage local de ce navigateur. La démo ne demande ni nom, ni adresse, ni moyen de paiement. Elle n’utilise pas d’outil de suivi publicitaire ou de mesure d’audience.</p><p>Les photos sont servies avec le site. Les polices sont chargées depuis Google Fonts : ce service reçoit les données techniques nécessaires à leur téléchargement. L’hébergeur peut également traiter des journaux techniques de connexion.</p><button class="button dark" id="clear-data">Effacer mon panier et mes favoris</button>`,
  credits: `<h2 id="info-title">Crédits photographiques<span class="serif">.</span></h2><p>Photographies d’inspiration provenant d’Unsplash, téléchargées pour cette démonstration. Elles ne représentent pas un catalogue marchand réel.</p><ul><li><a href="https://images.unsplash.com/photo-1539109136881-3be0616acf4b" target="_blank" rel="noopener noreferrer">Mode féminine — référence photo</a></li><li><a href="https://images.unsplash.com/photo-1488161628813-04466f872be2" target="_blank" rel="noopener noreferrer">Mode masculine — photographie</a></li><li><a href="https://images.unsplash.com/photo-1483985988355-763728e1935b" target="_blank" rel="noopener noreferrer">Mode urbaine — photographie</a></li></ul><p>La marque et la composition s’inspirent de la référence fournie. Le code et l’interface ont été recréés pour ce projet.</p>`,
};
function openInfo(key) {
  if (!info[key]) return;
  $("#info-content").innerHTML = info[key];
  $("#info-dialog").showModal();
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  if (button.matches("[data-close]")) {
    button.closest("dialog")?.close();
    return;
  }
  if (button.dataset.product) {
    openProduct(button.dataset.product);
    return;
  }
  if (button.dataset.favorite) {
    const id = button.dataset.favorite;
    const index = favorites.indexOf(id);
    if (index === -1) favorites.push(id);
    else favorites.splice(index, 1);
    persist();
    renderProducts();
    document
      .querySelector(`[data-favorite="${id}"]`)
      ?.focus({ preventScroll: true });
    toast(
      index === -1
        ? "Pièce ajoutée à tes favoris."
        : "Pièce retirée des favoris.",
    );
    return;
  }
  if (button.dataset.filter) {
    filters.category = button.dataset.filter;
    renderProducts();
    return;
  }
  if (button.dataset.category) {
    resetFilters();
    filters.category = button.dataset.category;
    renderProducts();
    jumpToCollection();
    return;
  }
  if (button.dataset.info) {
    openInfo(button.dataset.info);
    return;
  }
  if (button.dataset.size) {
    currentSize = button.dataset.size;
    document
      .querySelectorAll("[data-size]")
      .forEach((el) =>
        el.setAttribute(
          "aria-pressed",
          String(el.dataset.size === currentSize),
        ),
      );
    $("#size-error").textContent = "";
    return;
  }
  if (button.id === "add-to-cart") {
    if (!currentSize) {
      $("#size-error").textContent = "Choisis une taille pour continuer.";
      document.querySelector("[data-size]:not(:disabled)").focus();
      return;
    }
    const existing = cart.find(
      (l) => l.id === currentProduct.id && l.size === currentSize,
    );
    if (existing?.quantity >= 10) {
      toast("La limite est de 10 pièces par taille.");
      return;
    }
    if (existing) existing.quantity++;
    else cart.push({ id: currentProduct.id, size: currentSize, quantity: 1 });
    persist();
    $("#product-dialog").close();
    renderCart();
    $("#cart-dialog").showModal();
    return;
  }
  if (button.hasAttribute("data-quantity")) {
    const index = Number(button.dataset.quantity);
    const delta = Number(button.dataset.delta);
    if (!cart[index]) return;
    cart[index].quantity = Math.max(
      1,
      Math.min(10, cart[index].quantity + delta),
    );
    persist();
    renderCart();
    const next = $(`[data-quantity="${index}"][data-delta="${delta}"]`);
    if (next && !next.disabled) next.focus({ preventScroll: true });
    else
      $(`[data-quantity="${index}"][data-delta="${-delta}"]`)?.focus({
        preventScroll: true,
      });
    return;
  }
  if (button.hasAttribute("data-remove")) {
    cart.splice(Number(button.dataset.remove), 1);
    persist();
    renderCart();
    $("#cart-dialog [data-close]").focus();
    toast("Pièce retirée du panier.");
    return;
  }
  if (button.hasAttribute("data-shop")) {
    $("#cart-dialog").close();
    resetFilters();
    jumpToCollection();
    return;
  }
  if (button.id === "checkout") {
    if (!cart.length) return;
    if (store) {
      void redirectToCheckout(button);
      return;
    }
    const summary = cart
      .map((l) => {
        const p = products.find((p) => p.id === l.id);
        return `<li><span>${escapeHTML(p.name)} · ${l.size} × ${l.quantity}</span><strong>${money(p.price * l.quantity)}</strong></li>`;
      })
      .join("");
    $("#cart-dialog").close();
    $("#info-content").innerHTML =
      `<span class="success-mark" aria-hidden="true">✓</span><h2 id="info-title">Voilà ton look<span class="serif">.</span></h2><p>Simulation terminée. Aucune commande réelle n’a été passée et aucun montant n’a été débité.</p><ul class="order-lines">${summary}</ul><div class="cart-total"><span>Total simulé</span><strong>${money(total(cart))}</strong></div><p>Ton panier est conservé pour que tu puisses continuer à explorer.</p><button class="button dark" data-close>Continuer la découverte</button>`;
    $("#info-dialog").showModal();
    return;
  }
  if (button.id === "clear-data") {
    cart = [];
    favorites = [];
    persist();
    renderProducts();
    renderCart();
    $("#info-dialog").close();
    toast("Ton panier et tes favoris ont été effacés.");
  }
});
$("#search-toggle").addEventListener("click", () => {
  $("#search-row").hidden = false;
  jumpToCollection();
  $("#search").focus({ preventScroll: true });
});
$("#favorites-toggle").addEventListener("click", () => {
  const active = !filters.favoritesOnly;
  resetFilters();
  filters.favoritesOnly = active;
  renderProducts();
  jumpToCollection();
});
$("#cart-toggle").addEventListener("click", () => {
  renderCart();
  $("#cart-dialog").showModal();
});
$("#menu-toggle").addEventListener("click", () => {
  const open = $("#mobile-nav").hidden;
  $("#mobile-nav").hidden = !open;
  $("#menu-toggle").setAttribute("aria-expanded", String(open));
  $("#menu-toggle").setAttribute(
    "aria-label",
    open ? "Fermer le menu" : "Ouvrir le menu",
  );
});
$("#mobile-nav").addEventListener("click", (e) => {
  if (e.target.closest("a")) closeMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu();
});
$("#search").addEventListener("input", (e) => {
  filters.query = e.target.value;
  renderProducts();
});
$("#sort").addEventListener("change", (e) => {
  filters.sort = e.target.value;
  renderProducts();
});
$("#reset-search").addEventListener("click", resetFilters);
$("#clear-filters").addEventListener("click", resetFilters);
document.querySelectorAll("dialog").forEach((dialog) =>
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      dialog.close();
  }),
);
window.addEventListener("storage", (e) => {
  if (e.key === storagePrefix + "-cart")
    cart = sanitizeCart(read(storagePrefix + "-cart", []));
  if (e.key === storagePrefix + "-favorites") {
    const value = read(storagePrefix + "-favorites", []);
    favorites = Array.isArray(value)
      ? [...new Set(value.filter((id) => products.some((p) => p.id === id)))]
      : [];
  }
  renderProducts();
  if ($("#cart-dialog").open) renderCart();
});
async function redirectToCheckout(button) {
  const items = cart.map((line) => ({ ...line }));
  button.disabled = true;
  button.textContent = "Ouverture du paiement…";
  const error = $("#checkout-error");
  error.hidden = true;
  try {
    const order = await startCheckout(items, total(items));
    try {
      localStorage.setItem(
        storagePrefix + "-pending",
        JSON.stringify({ id: order.id, items }),
      );
    } catch {}
    location.assign(order.url);
  } catch (cause) {
    error.textContent =
      cause.message || "Paiement temporairement indisponible.";
    error.hidden = false;
    button.disabled = false;
    button.textContent = "Passer au paiement";
  }
}

async function showOrderReturn() {
  if (!store) return;
  const url = new URL(location.href);
  const cancelled = url.searchParams.get("annulation");
  const id = cancelled || url.searchParams.get("commande");
  if (!id) return;
  const dialog = $("#info-dialog");
  const content = $("#info-content");
  content.innerHTML =
    '<h2 id="info-title">Ta commande</h2><p role="status" id="order-status">Vérification du paiement…</p>';
  dialog.showModal();
  const status = $("#order-status");
  try {
    let result = cancelled
      ? await cancelCheckout(id)
      : await getOrderStatus(id);
    for (
      let attempt = 0;
      result.status === "pending" && !cancelled && attempt < 8 && dialog.open;
      attempt++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await getOrderStatus(id);
    }
    if (result.status === "paid") {
      const pending = read(storagePrefix + "-pending", {});
      if (pending.id === id) {
        for (const item of sanitizeCart(pending.items)) {
          const line = cart.find(
            (existing) =>
              existing.id === item.id && existing.size === item.size,
          );
          if (line) line.quantity -= item.quantity;
        }
        cart = sanitizeCart(cart);
        try {
          localStorage.removeItem(storagePrefix + "-pending");
        } catch {}
        persist();
      }
      status.textContent =
        store.mode === "test"
          ? "Paiement de test confirmé."
          : "Paiement confirmé. Ta référence de commande figure ci-dessous.";
    } else if (result.status === "expired") {
      status.textContent =
        "Session de paiement terminée. Ton panier est disponible.";
    } else {
      status.textContent =
        "Le paiement est en cours de vérification. Actualise cette page dans quelques instants.";
    }
    const reference = document.createElement("p");
    reference.textContent = "Référence : " + id;
    content.append(reference);
    if (result.status !== "pending") {
      url.searchParams.delete("annulation");
      url.searchParams.delete("commande");
      history.replaceState(null, "", url);
    }
  } catch {
    status.textContent =
      "La vérification est temporairement indisponible. Actualise cette page pour réessayer.";
  }
}

if (store) {
  $("#shop-status").textContent =
    store.mode === "test"
      ? "Mode test Stripe · Aucun débit"
      : "Paiement par carte via Stripe";
  $("#catalog-status").textContent =
    store.mode === "test" ? "Catalogue de test" : "Disponibilité par taille";
  document.querySelectorAll("[data-demo-only]").forEach((element) => {
    element.hidden = true;
  });
  const links = $("#merchant-links");
  for (const [label, href] of [
    ["Contacter " + store.seller.name, "mailto:" + store.seller.email],
    ["Conditions de vente", store.seller.terms],
    ["Livraison et retours", store.seller.returns],
    ["Confidentialité", store.seller.privacy],
    ["Mentions légales", store.seller.legal],
  ]) {
    const link = document.createElement("a");
    link.textContent = label;
    link.href = href;
    links.append(link);
  }
  links.hidden = false;
}
void showOrderReturn();
$("#year").textContent = new Date().getFullYear();
renderProducts();
updateCounts();
