/*
 * Cart page (troli.html, Figma node 348:796): the cart's items with a tick each, a small quantity stepper,
 * the saving, and a bar with "Semua", the total of the ticked items and Checkout.
 * Ticks are kept by cart.js (setPicked); checkout.html then charges only the ticked items.
 */
(function () {
  var CHEZ = window.CHEZ;
  var SHOP = window.CHEZ_SHOP;
  if (!CHEZ || !CHEZ.cart || !SHOP) return;
  var cart = CHEZ.cart;
  var products = CHEZ.products;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function rm(sen) { return 'RM' + (sen / 100).toFixed(2); }
  // "RM 117.00" with a bigger ringgit figure, as in the design
  function bigPrice(node, sen) {
    var parts = (sen / 100).toFixed(2).split('.');
    node.textContent = '';
    node.appendChild(el('small', '', 'RM'));
    node.appendChild(el('b', '', parts[0] + '.'));
    node.appendChild(el('small', '', parts[1]));
  }
  // the shop item (for its picture and product page) that sells this products.js id
  function shopItem(id) {
    return SHOP.items.filter(function (i) { return i.variants.indexOf(id) !== -1; })[0] || null;
  }

  var MINUS = '<svg viewBox="0 0 48 48" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="22" width="36" height="4" rx="1"/></svg>';
  var PLUS = '<svg viewBox="0 0 48 48" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="22" width="36" height="4" rx="1"/><rect x="22" y="6" width="4" height="36" rx="1"/></svg>';
  var TICKET = '<svg viewBox="0 0 15.3 11.49" width="16" height="12" aria-hidden="true"><path d="M14.65.65v10.19H.65V7.65a1.91 1.91 0 0 0 0-3.81V.65h14Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"/><path d="M5.1 3.2h1.28M5.1 5.74h1.28M5.1 8.29h1.28" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';

  // Postage by area, shown and added to the total before checkout; checkout.js keeps the same choice
  var ZONE_KEY = 'chez-ship-zone';
  var ZONES = [{ key: 'west', name: 'Semenanjung', state: 'Selangor' }, { key: 'east', name: 'Sabah, Sarawak, Labuan', state: 'Sabah' }];
  var zone = 'west';
  try { if (localStorage.getItem(ZONE_KEY) === 'east') zone = 'east'; } catch (e) { /* storage blocked */ }
  var zoneBox = $('[data-zones]');
  function postText(sen) { return sen === 0 ? 'Percuma' : rm(sen); }
  function renderZones(subtotal) {
    var hadFocus = zoneBox.contains(document.activeElement);
    zoneBox.textContent = '';
    zoneBox.appendChild(el('span', 'tr-zone__label', 'Pos ke'));
    ZONES.forEach(function (z) {
      var opt = el('label', 'tr-zone__opt');
      var radio = el('input', 'visually-hidden');
      radio.type = 'radio';
      radio.name = 'ship-zone';
      radio.checked = z.key === zone;
      radio.addEventListener('change', function () {
        zone = z.key;
        try { localStorage.setItem(ZONE_KEY, zone); } catch (e) { /* storage blocked */ }
        render();
      });
      opt.appendChild(radio);
      opt.appendChild(el('span', '', z.name));
      opt.appendChild(el('b', '', postText(CHEZ.postageFee(z.state, subtotal))));
      zoneBox.appendChild(opt);
      if (hadFocus && radio.checked) radio.focus({ preventScroll: true });
    });
  }

  var list = $('[data-list]');
  var all = $('[data-all]');

  function row(item) {
    var p = products[item.id];
    var shop = shopItem(item.id);
    var href = shop ? SHOP.url(shop) : '/shop';
    var li = el('li', 'tr-item');

    var tick = el('input', 'tr-check');
    tick.type = 'checkbox';
    tick.checked = cart.isPicked(item.id);
    tick.setAttribute('aria-label', 'Pilih ' + p.name + ' ' + p.size);
    tick.addEventListener('change', function () { cart.setPicked(item.id, tick.checked); });
    li.appendChild(tick);

    var pic = el('a', 'tr-item__pic');
    pic.href = href;
    pic.tabIndex = -1;
    pic.setAttribute('aria-hidden', 'true');
    var img = el('img');
    img.src = shop ? SHOP.variantImg(shop, item.id) : 'assets/products/' + item.id + '.png';
    img.alt = ''; img.width = 100; img.height = 100; img.loading = 'lazy';
    pic.appendChild(img);
    li.appendChild(pic);

    var info = el('div', 'tr-item__info');
    var name = el('a', 'tr-item__name', p.name);
    name.href = href;
    info.appendChild(name);
    info.appendChild(el('p', 'tr-item__opt', p.size));

    var foot = el('div', 'tr-item__foot');
    var prices = el('div', 'tr-item__prices');
    var now = el('p', 'tr-item__price');
    var big = el('span');
    bigPrice(big, p.price);
    now.appendChild(big);
    if (p.was) now.insertAdjacentHTML('beforeend', TICKET);
    prices.appendChild(now);
    if (p.was) {
      var was = el('p', 'tr-item__was');
      was.appendChild(el('s', '', rm(p.was)));
      was.appendChild(el('span', 'tr-off', '-' + Math.round((1 - p.price / p.was) * 100) + '%'));
      prices.appendChild(was);
    }
    foot.appendChild(prices);

    // quantity: minus at 1 asks to remove the item
    var step = el('div', 'tr-step');
    step.setAttribute('role', 'group');
    step.setAttribute('aria-label', 'Kuantiti ' + p.name);
    var minus = el('button');
    minus.type = 'button';
    minus.innerHTML = MINUS;
    minus.setAttribute('aria-label', item.qty <= 1 ? 'Buang ' + p.name : 'Kurangkan kuantiti');
    minus.addEventListener('click', function () {
      if (item.qty > 1) cart.setQty(item.id, item.qty - 1);
      else if (window.confirm('Buang ' + p.name + ' (' + p.size + ') dari troli?')) cart.remove(item.id);
    });
    var out = el('output', '', String(item.qty));
    var plus = el('button');
    plus.type = 'button';
    plus.innerHTML = PLUS;
    plus.setAttribute('aria-label', 'Tambah kuantiti');
    plus.disabled = item.qty >= cart.MAX_QTY;
    plus.addEventListener('click', function () { cart.setQty(item.id, item.qty + 1); });
    step.appendChild(minus);
    step.appendChild(out);
    step.appendChild(plus);
    foot.appendChild(step);

    info.appendChild(foot);
    li.appendChild(info);
    return li;
  }

  function render() {
    var items = cart.items();
    var picked = cart.picked();
    var empty = items.length === 0;
    $('[data-empty]').hidden = !empty;
    $('[data-foot]').hidden = empty;
    $('[data-delete]').hidden = empty;
    list.hidden = empty;
    $('[data-title-count]').textContent = empty ? '' : '(' + cart.count() + ')';

    // keep keyboard focus on the same control after a redraw
    var active = document.activeElement;
    var activeRow = active && active.closest ? active.closest('.tr-item') : null;
    var rowIndex = activeRow ? Array.prototype.indexOf.call(list.children, activeRow) : -1;
    var controls = activeRow ? Array.prototype.slice.call(activeRow.querySelectorAll('input, button')) : [];
    var controlIndex = controls.indexOf(active);
    list.textContent = '';
    items.forEach(function (item) { list.appendChild(row(item)); });
    var sameRow = list.children[Math.min(rowIndex, list.children.length - 1)];
    if (rowIndex > -1 && sameRow) {
      var again = sameRow.querySelectorAll('input, button')[controlIndex];
      if (again) again.focus({ preventScroll: true });
    }
    if (empty) return;

    var n = picked.reduce(function (s, i) { return s + i.qty; }, 0);
    var total = cart.pickedSubtotal();
    var saved = picked.reduce(function (s, i) { var p = products[i.id]; return s + (p.was ? (p.was - p.price) * i.qty : 0); }, 0);
    all.checked = picked.length === items.length;
    all.indeterminate = picked.length > 0 && picked.length < items.length;
    renderZones(total);
    var post = n ? CHEZ.postageFee(ZONES.filter(function (z) { return z.key === zone; })[0].state, total) : 0;
    bigPrice($('[data-total]'), total + post);
    $('[data-ship-note]').textContent = !n ? '' : post ? 'Termasuk pos ' + rm(post) : 'Pos percuma';
    $('[data-off]').textContent = saved ? 'Jimat ' + rm(saved) : '';
    $('[data-save]').hidden = !saved;
    $('[data-save-text]').textContent = 'Tahniah! Anda jimat ' + rm(saved) + ' untuk pesanan ini';
    var go = $('[data-go]');
    go.textContent = 'Checkout (' + n + ')';
    go.classList.toggle('is-off', n === 0);
    go.setAttribute('aria-disabled', String(n === 0));
  }

  all.addEventListener('change', function () { cart.setPicked('*', all.checked); });

  // Checkout with nothing ticked: say so instead of opening an empty checkout
  var toast = $('[data-toast]');
  var toastTimer;
  function showToast(text) {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 2500);
  }
  $('[data-go]').addEventListener('click', function (e) {
    if (cart.picked().length) return;
    e.preventDefault();
    showToast('Tanda sekurang-kurangnya satu item untuk checkout');
  });

  // Delete: remove the ticked items, after asking
  $('[data-delete]').addEventListener('click', function () {
    var picked = cart.picked();
    if (!picked.length) { showToast('Tanda item yang mahu dibuang'); return; }
    var what = picked.length === 1 ? products[picked[0].id].name : picked.length + ' item';
    if (!window.confirm('Buang ' + what + ' dari troli?')) return;
    picked.forEach(function (i) { cart.remove(i.id); });
  });

  // Inside the live viewer's half-screen window (cart?in=live): links open in the whole tab, ✕ closes the window
  var back = $('[data-back]');
  if (/[?&]in=live\b/.test(location.search) && window.parent !== window) {
    document.documentElement.classList.add('tr-in-live');
    var base = document.createElement('base');
    base.target = '_top';
    document.head.appendChild(base);
    back.setAttribute('aria-label', 'Tutup troli');
    back.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    back.addEventListener('click', function (e) {
      e.preventDefault();
      window.parent.postMessage({ chez: 'cart-close' }, location.origin);
    });
  } else back.addEventListener('click', function (e) {
    var fromHere = document.referrer && document.referrer.indexOf(location.origin) === 0;
    if (fromHere && history.length > 1) { e.preventDefault(); history.back(); }
  });

  document.addEventListener('cart:change', render);
  render();
})();
