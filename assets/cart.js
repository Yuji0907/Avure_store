/* quantity chosen in the same product panel (the product page stepper); 1 elsewhere (product cards) */
function avureQuantityFor(btn) {
  const panel = btn.closest('.product-info_wrapper, [data-product]');
  const input = panel && panel.querySelector('.quantity-selector [data-quantity-input]');
  const value = input ? parseInt(input.value, 10) : 1;
  return Number.isFinite(value) && value > 0 ? value : 1;
}

(() => {
  const root = window.Shopify.routes.root;
  const DRAWER_SECTION = "cart-drawer";

  const $panel = () => document.querySelector(".cart-drawer__panel");

  /* ---------- drawer ---------- */
  async function refreshCartDrawer() {
    const res = await fetch(`${root}?section_id=${DRAWER_SECTION}`, {
      cache: "no-store",
    });
    const html = await res.text();
    const fresh = new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector(".cart-drawer__panel");
    const current = $panel();
    if (fresh && current) current.innerHTML = fresh.innerHTML; // panel keeps its open class
  }

  async function openCartDrawer({ refresh = true } = {}) {
    if (refresh) await refreshCartDrawer();
    $panel()?.classList.add("cart-drawer-open");
    document.documentElement.classList.add("no-scroll");
  }

  function closeCartDrawer() {
    $panel()?.classList.remove("cart-drawer-open");
    document.documentElement.classList.remove("no-scroll");
  }

  /* ---------- cart helpers ---------- */
  /* /cart.js can come back empty (seen with the local dev server): retry once, then give up quietly
     (null) instead of throwing, and leave the current cart state as it is */
  async function getCart() {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`${root}cart.js`, { cache: "no-store" });
        const text = await res.text();
        if (res.ok && text) return JSON.parse(text);
      } catch (e) {}
    }
    return null;
  }

  function syncCartState(cart) {
    if (!cart || !Array.isArray(cart.items)) return;
    const ids = new Set(cart.items.map((item) => item.variant_id));

    document.querySelectorAll("[data-add-to-cart]").forEach((btn) => {
      const inCart = ids.has(Number(btn.dataset.variantId));
      btn.classList.toggle("is-in-cart", inCart);
      btn.setAttribute(
        "aria-label",
        inCart ? "In cart, open cart" : `Add ${btn.dataset.title} to cart`,
      );
    });

    document
      .querySelectorAll(".cart-count")
      .forEach((el) => (el.textContent = cart.item_count));
  }

  async function changeCart(key, quantity) {
    const res = await fetch(`${root}cart/change.js`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: key, quantity }),
    });
    return res.json(); // updated cart
  }

  /* ---------- events ---------- */
  document.addEventListener("click", async (e) => {
    // open / close drawer
    if (e.target.closest("[data-cart-open]")) {
      e.preventDefault();
      return openCartDrawer();
    }
    if (e.target.closest("[data-cart-close]")) return closeCartDrawer();

    // remove item
    const remove = e.target.closest("[data-cart-remove]");
    if (remove) {
      e.preventDefault();
      const cart = await changeCart(remove.dataset.key, 0);
      document.dispatchEvent(new CustomEvent("cart:updated", { detail: cart }));
      return;
    }

    // switch a line to another variant (cart drawer size pills)
    const swap = e.target.closest("[data-cart-swap]");
    if (swap && !swap.disabled) {
      e.preventDefault();
      swap.disabled = true;
      try {
        await changeCart(swap.dataset.key, 0);
        const res = await fetch(`${root}cart/add.js`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: [{ id: Number(swap.dataset.variantId), quantity: Number(swap.dataset.quantity) || 1 }],
          }),
        });
        if (!res.ok) throw new Error((await res.json()).description);
      } catch (err) {
        console.error(err);
      }
      const cart = await getCart();
      document.dispatchEvent(new CustomEvent("cart:updated", { detail: cart }));
      return;
    }

    // quantity +/-
    const qty = e.target.closest("[data-cart-qty]");
    if (qty) {
      e.preventDefault();
      const cart = await changeCart(qty.dataset.key, Number(qty.dataset.qty));
      document.dispatchEvent(new CustomEvent("cart:updated", { detail: cart }));
      return;
    }

    // add to cart (product card)
    const btn = e.target.closest("[data-add-to-cart]");
    if (!btn || btn.disabled) return;

    // already in the cart: just open the drawer
    // if (btn.classList.contains("is-in-cart")) return openCartDrawer();

    // btn.disabled = true;
    btn.classList.add("is-loading");

    try {
      const res = await fetch(`${root}cart/add.js`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ id: Number(btn.dataset.variantId), quantity: avureQuantityFor(btn) }],
        }),
      });
      if (!res.ok) throw new Error((await res.json()).description);

      const cart = await getCart();
      document.dispatchEvent(new CustomEvent("cart:updated", { detail: cart }));
      openCartDrawer({ refresh: false }); // cart:updated already refreshes it
    } catch (err) {
      console.error(err);
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeCartDrawer();
  });

  document.addEventListener("cart:updated", (e) => {
    syncCartState(e.detail);
    refreshCartDrawer();
  });

  // first load + back/forward cache restore
  getCart().then(syncCartState);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) getCart().then(syncCartState);
  });

  /* open the drawer on arrival when asked: /?cart=open (the /cart redirect, the checkout back arrow)
     or a flag set before history.back() */
  function openIfRequested() {
    const url = new URL(window.location.href);
    let flag = false;
    try {
      flag = sessionStorage.getItem("avure:open-cart") === "1";
      sessionStorage.removeItem("avure:open-cart");
    } catch (e) {}
    if (url.searchParams.get("cart") === "open") {
      url.searchParams.delete("cart");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
      flag = true;
    }
    if (flag) openCartDrawer();
  }
  openIfRequested();
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) openIfRequested();
  });

  window.openCartDrawer = openCartDrawer;
  window.closeCartDrawer = closeCartDrawer;
})();
document.addEventListener("click", async (e) => {
  // buy now (direct purchase)
  const buyBtn = e.target.closest("[data-buy]");
  if (buyBtn && !buyBtn.disabled) {
    // use the product wrapper's variant id if there is one, otherwise the button's own
    const root = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || "/";
    const product = buyBtn.closest("[data-product]");
    const variantId = Number(
      product?.dataset.variantId || buyBtn.dataset.variantId,
    );

    buyBtn.disabled = true;
    buyBtn.classList.add("is-loading");

    try {
      // optional: buy ONLY this item, not what is already in the bag
      // await fetch(`${root}cart/clear.js`, { method: "POST" });

      const res = await fetch(`${root}cart/add.js`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ id: variantId, quantity: avureQuantityFor(buyBtn) }] }),
      });
      if (!res.ok) throw new Error((await res.json()).description);

      // go straight to the purchase step (no drawer, no cart:updated)
      window.location.href = `${root}pages/checkout`;
    } catch (err) {
      console.error(err);
      alert(err.message);
      buyBtn.disabled = false;
      buyBtn.classList.remove("is-loading");
    }
    return;
  }
});
