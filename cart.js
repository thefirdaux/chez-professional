/*
 * Shopping cart kept in the buyer's browser (localStorage), shared by every page.
 * Only product ids and quantities are stored; prices always come from products.js.
 */
(function () {
  var KEY = 'chez-cart';
  // Items the buyer unticked on the cart page (/cart): they stay in the cart but are not paid for at checkout
  var SKIP_KEY = 'chez-cart-skip';
  var MAX_QTY = 20;
  var products = window.CHEZ.products;

  function read() {
    try {
      var items = JSON.parse(localStorage.getItem(KEY)) || [];
      return items.filter(function (item) {
        // products put in draft on the admin page are no longer sold, so they leave the cart
        return products[item.id] && !products[item.id].draft && item.qty >= 1;
      });
    } catch (e) {
      return [];
    }
  }

  function write(items) {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch (e) { /* storage blocked (private mode): cart lasts for this page only */ }
    memory = items;
    document.dispatchEvent(new CustomEvent('cart:change', { detail: { items: items } }));
  }

  var memory = read();

  function readSkip() {
    try { return JSON.parse(localStorage.getItem(SKIP_KEY)) || []; } catch (e) { return []; }
  }
  var skip = readSkip();
  function writeSkip(list) {
    skip = list;
    try { localStorage.setItem(SKIP_KEY, JSON.stringify(list)); } catch (e) { /* storage blocked */ }
  }
  function isPicked(id) { return skip.indexOf(id) === -1; }
  // tick or untick one item (or every item with id '*')
  function setPicked(id, on) {
    var ids = id === '*' ? memory.map(function (item) { return item.id; }) : [id];
    var list = skip.filter(function (s) { return ids.indexOf(s) === -1; });
    if (!on) list = list.concat(ids);
    writeSkip(list);
    document.dispatchEvent(new CustomEvent('cart:change', { detail: { items: items() } }));
  }
  function picked() {
    return memory.filter(function (item) { return isPicked(item.id); });
  }
  function pickedSubtotal() {
    return picked().reduce(function (sum, item) { return sum + products[item.id].price * item.qty; }, 0);
  }
  // after paying: drop what was bought, keep the unticked items
  function clearPicked() {
    var rest = memory.filter(function (item) { return !isPicked(item.id); });
    writeSkip([]);
    write(rest);
  }

  function items() {
    return memory.slice();
  }

  function clampQty(qty) {
    return Math.max(1, Math.min(MAX_QTY, Math.floor(qty) || 1));
  }

  // Set once the buyer has added something themselves (see the one-off clean-up in script.js)
  var CHOSEN_KEY = 'chez-cart-chosen';
  function chosen() {
    try { return localStorage.getItem(CHOSEN_KEY) === '1'; } catch (e) { return true; }
  }
  function markChosen() {
    try { localStorage.setItem(CHOSEN_KEY, '1'); } catch (e) { /* storage blocked */ }
  }

  function add(id, qty) {
    if (!products[id] || products[id].draft) return;
    markChosen();
    if (!isPicked(id)) writeSkip(skip.filter(function (s) { return s !== id; }));
    var list = items();
    var existing = list.filter(function (item) { return item.id === id; })[0];
    if (existing) existing.qty = clampQty(existing.qty + (qty || 1));
    else list.push({ id: id, qty: clampQty(qty || 1) });
    write(list);
  }

  function setQty(id, qty) {
    write(items().map(function (item) {
      return item.id === id ? { id: id, qty: clampQty(qty) } : item;
    }));
  }

  function remove(id) {
    write(items().filter(function (item) { return item.id !== id; }));
  }

  function clear() {
    write([]);
  }

  function count() {
    return memory.reduce(function (sum, item) { return sum + item.qty; }, 0);
  }

  function subtotal() {
    return memory.reduce(function (sum, item) { return sum + products[item.id].price * item.qty; }, 0);
  }

  // Keep tabs in sync when the cart changes in another tab
  window.addEventListener('storage', function (event) {
    if (event.key !== KEY && event.key !== SKIP_KEY) return;
    memory = read();
    skip = readSkip();
    document.dispatchEvent(new CustomEvent('cart:change', { detail: { items: items() } }));
  });

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // Cart rows with quantity controls, used by the cart sheet and the checkout page
  function renderList(list, onlyPicked) {
    var formatRM = window.CHEZ.formatRM;
    list.textContent = '';
    (onlyPicked ? picked() : items()).forEach(function (item) {
      var product = products[item.id];
      var row = el('li', 'cart-item');
      var img = el('img', 'cart-item__image');
      img.src = '/assets/products/' + item.id + '.png';
      img.alt = '';

      var info = el('div', 'cart-item__info');
      info.appendChild(el('p', 'cart-item__name', product.name));
      info.appendChild(el('p', 'cart-item__size', product.size));
      info.appendChild(el('p', 'cart-item__price', formatRM(product.price)));

      var qty = el('div', 'qty');
      var minus = el('button', 'qty__btn', '\u2212');
      minus.type = 'button';
      minus.setAttribute('aria-label', 'Kurangkan kuantiti ' + product.name);
      minus.disabled = item.qty <= 1;
      minus.addEventListener('click', function () { setQty(item.id, item.qty - 1); });
      var value = el('span', 'qty__value', String(item.qty));
      value.setAttribute('aria-label', 'Kuantiti ' + item.qty);
      var plus = el('button', 'qty__btn', '+');
      plus.type = 'button';
      plus.setAttribute('aria-label', 'Tambah kuantiti ' + product.name);
      plus.disabled = item.qty >= MAX_QTY;
      plus.addEventListener('click', function () { setQty(item.id, item.qty + 1); });
      qty.appendChild(minus);
      qty.appendChild(value);
      qty.appendChild(plus);

      var removeBtn = el('button', 'cart-item__remove', 'Buang');
      removeBtn.type = 'button';
      removeBtn.addEventListener('click', function () { remove(item.id); });

      var controls = el('div', 'cart-item__controls');
      controls.appendChild(qty);
      controls.appendChild(removeBtn);
      info.appendChild(controls);

      row.appendChild(img);
      row.appendChild(info);
      list.appendChild(row);
    });
  }

  function updateBadges() {
    var n = count();
    document.querySelectorAll('[data-cart-count]').forEach(function (badge) {
      badge.textContent = n > 99 ? '99+' : String(n);
      badge.hidden = n === 0;
    });
    document.querySelectorAll('.site-header__cart').forEach(function (link) {
      link.setAttribute('aria-label', 'Troli, ' + n + ' item');
    });
  }

  document.addEventListener('cart:change', updateBadges);
  document.addEventListener('DOMContentLoaded', updateBadges);
  if (document.readyState !== 'loading') updateBadges();

  // A page kept in memory (Safari behind other apps, or the Back button) misses changes made elsewhere, so it
  // reads the saved cart again when it is shown; otherwise the popup could offer products checkout doesn't have.
  function sync() {
    // nothing saved at all (storage blocked or wiped): keep what this page has
    try { if (localStorage.getItem(KEY) === null) return; } catch (e) { return; }
    var before = JSON.stringify([memory, skip]);
    memory = read();
    skip = readSkip();
    if (JSON.stringify([memory, skip]) !== before) document.dispatchEvent(new CustomEvent('cart:change', { detail: { items: items() } }));
  }

  // The popup's button also carries its products (/checkout?troli=spray-1.2,mask-1.1), for a browser that
  // didn't keep the cart. Used only if there is nothing to check out, then taken off the address so a
  // reload after paying doesn't put them back.
  function link() {
    return '/checkout?troli=' + picked().map(function (item) { return item.id + '.' + item.qty; }).join(',');
  }
  (function () {
    var carried = new URLSearchParams(location.search).get('troli');
    if (carried === null) return;
    if (!picked().length) {
      carried.split(',').slice(0, 30).forEach(function (part) {
        var m = /^([a-z0-9-]+)\.(\d{1,2})$/i.exec(part);
        if (m && Object.prototype.hasOwnProperty.call(products, m[1])) add(m[1], Number(m[2]));
      });
    }
    var url = new URL(location.href);
    url.searchParams.delete('troli');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  })();

  // Has the visitor left the site and come back with a cart? (the popup in assets/resume.js)
  // SEEN_KEY is when a page of the shop was last on screen. A page load is a return if the visitor came from
  // outside the shop (address typed, bookmark, a link elsewhere, a new tab), or if nothing of ours was on screen
  // for a while: 5 seconds, or 30 when following a link of ours, which can be slow to load. A page still open
  // behind other apps is a return after 2 seconds. DUE_KEY keeps the return until the popup has been shown,
  // because the visitor may come back to a page without it (checkout, cart) and go to the home page from there.
  var SEEN_KEY = 'chez-cart-seen';
  var VISIT_KEY = 'chez-visit';
  var DUE_KEY = 'chez-return';
  var AWAY = 5000;
  var AWAY_HIDDEN = 2000;
  var AWAY_LINK = 30000;
  function returnDue() {
    try { return sessionStorage.getItem(DUE_KEY) === '1'; } catch (e) { return false; }
  }
  function setReturnDue(on) {
    try {
      if (on) sessionStorage.setItem(DUE_KEY, '1');
      else sessionStorage.removeItem(DUE_KEY);
    } catch (e) { /* storage blocked */ }
  }
  function awayFor() {
    try { return Date.now() - Number(localStorage.getItem(SEEN_KEY) || Date.now()); } catch (e) { return 0; }
  }
  function seen() {
    try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch (e) { /* storage blocked */ }
  }
  function isReturn() {
    var sameTab = true;
    try { sameTab = sessionStorage.getItem(VISIT_KEY) === '1'; sessionStorage.setItem(VISIT_KEY, '1'); } catch (e) { return false; }
    var fromShop = document.referrer.indexOf(location.origin + '/') === 0; // a link of ours opened in a new tab
    var entry = window.performance && performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    var opened = !entry || entry.type === 'navigate'; // not a reload or the Back button
    return memory.length > 0 && chosen() && (awayFor() > (opened && fromShop ? AWAY_LINK : AWAY) || (!fromShop && (opened || !sameTab)));
  }
  if (isReturn()) setReturnDue(true);
  if (document.visibilityState === 'visible') seen(); // not while Safari loads it ahead, before it is on screen
  // the page is on screen again: from behind other apps, or brought back by the Back button
  var wasHidden = false;
  function shown() {
    sync();
    if (awayFor() > (wasHidden ? AWAY_HIDDEN : AWAY) && memory.length && chosen()) setReturnDue(true);
    wasHidden = false;
    seen();
    if (returnDue()) document.dispatchEvent(new CustomEvent('cart:return'));
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') shown();
    else wasHidden = true;
  });
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) shown();
  });
  // SEEN_KEY is kept up to date while the page is on screen, not when it is hidden: a phone may freeze the page
  // first and only tell it so when the visitor is back, which would look like no time away at all.
  setInterval(function () {
    if (document.visibilityState !== 'visible') { wasHidden = true; return; }
    // back on screen, or was frozen: this can run before visibilitychange does, so it must look before it writes
    if (wasHidden || awayFor() > AWAY) shown();
    else seen();
  }, 1000);

  // The order the buyer was sent to pay for (checkout.js), kept until it is known to be paid:
  // { id, voucher }. The thank-you page removes it; a buyer who paid but never came back to that page
  // is found out here, so the popup doesn't ask them to pay again.
  var ORDER_KEY = 'chez-pending-order';
  function pendingOrder() {
    try { return JSON.parse(localStorage.getItem(ORDER_KEY)) || null; } catch (e) { return null; }
  }
  function setPendingOrder(order) {
    try {
      if (order) { setReturnDue(true); localStorage.setItem(ORDER_KEY, JSON.stringify(order)); }
      else localStorage.removeItem(ORDER_KEY);
    } catch (e) { /* storage blocked */ }
  }
  // Resolves to 'none' (no such order), 'open' (not paid), 'paid' (its products have left the cart) or
  // 'unknown' (the order server didn't answer)
  function settleOrder() {
    var order = pendingOrder();
    if (!order || !order.id) return Promise.resolve('none');
    return fetch('/api/order-status?order=' + encodeURIComponent(order.id), { cache: 'no-store' }).then(function (res) {
      if (res.status === 404) { setPendingOrder(null); return 'none'; }
      if (!res.ok) return 'unknown';
      return res.json().then(function (result) {
        if (result.status !== 'paid') return result.status ? 'open' : 'unknown';
        var bought = {};
        (result.items || []).forEach(function (item) { bought[item.id] = (bought[item.id] || 0) + item.quantity; });
        write(items().map(function (item) { return { id: item.id, qty: item.qty - (bought[item.id] || 0) }; })
          .filter(function (item) { return item.qty > 0; }));
        setPendingOrder(null);
        return 'paid';
      });
    }).catch(function () { return 'unknown'; });
  }

  window.CHEZ.cart = { link: link, pendingOrder: pendingOrder, setPendingOrder: setPendingOrder, settleOrder: settleOrder, returnDue: returnDue, setReturnDue: setReturnDue, chosen: chosen, markChosen: markChosen, items: items, add: add, setQty: setQty, remove: remove, clear: clear, count: count, subtotal: subtotal, renderList: renderList, MAX_QTY: MAX_QTY,
    isPicked: isPicked, setPicked: setPicked, picked: picked, pickedSubtotal: pickedSubtotal, clearPicked: clearPicked };
})();
