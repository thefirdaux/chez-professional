/*
 * "Sambung pembayaran" popup on the home and shop pages: a visitor who left with products in the cart
 * and comes back sees the total, the products, and a button to carry on to checkout.
 * cart.js says when a visit is a return (CHEZ.cart.returning); it shows once per return.
 */
(function () {
  var CHEZ = window.CHEZ;
  if (!CHEZ || !CHEZ.cart || typeof HTMLDialogElement !== 'function') return;
  var cart = CHEZ.cart;
  var products = CHEZ.products;
  var MAX_ROWS = 3;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function rm(sen) { return 'RM' + (sen / 100).toFixed(2); }
  function stored(store, key) { try { return window[store].getItem(key) || ''; } catch (e) { return ''; } }

  var SETS = { 'keratin-set': 'set-keratin', 'scalp-set': 'set-scalp', 'full-set': 'set-full' };
  function picture(id) {
    return products[id].image || '/assets/shop/' + (SETS[id] || id.replace(/-\d+$/, '')) + '.jpg?v=1';
  }

  // The same total the checkout opens with: ticked products, the voucher in use, postage for the buyer's area
  function totals() {
    var subtotal = cart.pickedSubtotal();
    var code = stored('sessionStorage', 'chez-voucher');
    var voucher = code ? CHEZ.voucherFor(code) : null;
    var state = stored('localStorage', 'chez-ship-zone') === 'east' ? 'Sabah' : 'Selangor';
    try {
      var saved = JSON.parse(stored('localStorage', 'chez-customer') || 'null');
      if (saved && saved.state && (!saved.country || saved.country === 'MY')) state = saved.state;
    } catch (e) { /* unreadable: use the area */ }
    var post = voucher && voucher.type === 'ship' ? 0 : CHEZ.postageFee(state, subtotal);
    return { post: post, total: subtotal - CHEZ.voucherDiscount(code, subtotal) + post };
  }

  var dialog;
  function build(items) {
    if (dialog) dialog.remove();
    dialog = el('dialog', 'resume');
    dialog.setAttribute('aria-labelledby', 'resume-title');
    var panel = el('div', 'resume__panel');
    panel.tabIndex = -1;
    panel.autofocus = true;

    var x = el('button', 'resume__x', '\u00d7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Tutup');
    x.addEventListener('click', function () { dialog.close(); });
    panel.appendChild(x);

    var sum = totals();
    var title = el('h2', 'resume__title', 'Sambung pembayaran?');
    title.id = 'resume-title';
    panel.appendChild(title);
    var lead = el('p', 'resume__lead', 'Anda ada checkout terdahulu sebanyak ');
    lead.appendChild(el('b', '', rm(sum.total)));
    panel.appendChild(lead);

    var list = el('ul', 'resume__list');
    items.slice(0, MAX_ROWS).forEach(function (item) {
      var p = products[item.id];
      var li = el('li', 'resume__item');
      var img = el('img', 'resume__img');
      img.src = picture(item.id);
      img.alt = '';
      img.width = 56;
      img.height = 56;
      li.appendChild(img);
      var info = el('div', 'resume__info');
      info.appendChild(el('p', 'resume__name', p.name));
      info.appendChild(el('p', 'resume__meta', p.size + ' \u00b7 Kuantiti ' + item.qty));
      li.appendChild(info);
      li.appendChild(el('p', 'resume__price', rm(p.price * item.qty)));
      list.appendChild(li);
    });
    panel.appendChild(list);
    if (items.length > MAX_ROWS) panel.appendChild(el('p', 'resume__more', '+ ' + (items.length - MAX_ROWS) + ' produk lagi'));

    var total = el('p', 'resume__total');
    var label = el('span', '', 'Jumlah');
    label.appendChild(el('small', '', sum.post === 0 ? 'Pos percuma' : 'Termasuk pos ' + rm(sum.post)));
    total.appendChild(label);
    total.appendChild(el('b', '', rm(sum.total)));
    panel.appendChild(total);

    var go = el('a', 'resume__go', 'Teruskan pembayaran');
    go.href = '/checkout';
    panel.appendChild(go);
    var later = el('button', 'resume__later', 'Nanti dahulu');
    later.type = 'button';
    later.addEventListener('click', function () { dialog.close(); });
    panel.appendChild(later);

    dialog.appendChild(panel);
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function () { document.documentElement.classList.remove('is-resume-open'); });
    document.body.appendChild(dialog);
  }

  function offer() {
    var items = cart.picked();
    // nothing to pay for, or the visitor is already busy in another popup
    if (!items.length || document.querySelector('dialog[open]')) return;
    build(items);
    document.documentElement.classList.add('is-resume-open');
    dialog.showModal();
  }

  if (cart.returning) setTimeout(offer, 600);
  document.addEventListener('cart:return', offer);
  // the checkout page kept in memory by the Back button must not leave the popup open here
  window.addEventListener('pagehide', function () { if (dialog && dialog.open) dialog.close(); });
})();
