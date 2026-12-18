/*
 * "Sambung pembayaran" popup on the home, shop and product pages: a visitor who left with products in the cart
 * and comes back sees the total, the products, and a button to carry on to checkout.
 * cart.js says when a visit is a return (CHEZ.cart.returnDue); it shows once per return.
 * A buyer who pressed Buat Pesanan but didn't pay gets it too; the order server is asked first, so one who
 * did pay (and only never came back to the thank-you page) is not asked to pay again.
 */
(function () {
  var CHEZ = window.CHEZ;
  if (!CHEZ || !CHEZ.cart) return;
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

  // The voucher in use, or the one on the order they didn't pay for
  function voucherCode() {
    var order = cart.pendingOrder();
    return stored('sessionStorage', 'chez-voucher') || (order && order.voucher) || '';
  }

  // The same total the checkout opens with: ticked products, the voucher in use, postage for the buyer's area
  function totals() {
    var subtotal = cart.pickedSubtotal();
    var code = voucherCode();
    var voucher = code ? CHEZ.voucherFor(code) : null;
    var state = stored('localStorage', 'chez-ship-zone') === 'east' ? 'Sabah' : 'Selangor';
    try {
      var saved = JSON.parse(stored('localStorage', 'chez-customer') || 'null');
      if (saved && saved.state && (!saved.country || saved.country === 'MY')) state = saved.state;
    } catch (e) { /* unreadable: use the area */ }
    var post = voucher && voucher.type === 'ship' ? 0 : CHEZ.postageFee(state, subtotal);
    var off = CHEZ.voucherDiscount(code, subtotal);
    return { post: post, off: off, total: subtotal - off + post };
  }

  var dialog;
  // iPhones before iOS 15.4 have no <dialog>: the same box is shown with styles alone (.resume--plain)
  function openPopup() {
    if (dialog.showModal) dialog.showModal();
    else { dialog.classList.add('resume--plain'); dialog.setAttribute('open', ''); }
  }
  function closePopup() {
    if (dialog.close) dialog.close();
    else dialog.removeAttribute('open');
    closed();
  }
  function closed() {
    document.documentElement.classList.remove('is-resume-open');
    cart.setReturnDue(false); // leaving and coming back while it was open doesn't bring it up a second time
  }
  function build(items, unpaid) {
    if (dialog) dialog.remove();
    dialog = el('dialog', 'resume');
    dialog.setAttribute('aria-labelledby', 'resume-title');
    var panel = el('div', 'resume__panel');
    panel.tabIndex = -1;
    panel.autofocus = true;

    var x = el('button', 'resume__x', '\u00d7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Tutup');
    x.addEventListener('click', closePopup);
    panel.appendChild(x);

    var sum = totals();
    var title = el('h2', 'resume__title', 'Sambung pembayaran?');
    title.id = 'resume-title';
    panel.appendChild(title);
    var lead = el('p', 'resume__lead', unpaid ? 'Pembayaran anda belum selesai. Checkout terdahulu sebanyak ' : 'Anda ada checkout terdahulu sebanyak ');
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
    if (sum.off) label.appendChild(el('small', '', 'Baucar \u2212' + rm(sum.off)));
    total.appendChild(label);
    total.appendChild(el('b', '', rm(sum.total)));
    panel.appendChild(total);

    var go = el('a', 'resume__go', 'Teruskan pembayaran');
    go.href = cart.link();
    go.addEventListener('click', function () {
      var code = voucherCode();
      try { if (code) sessionStorage.setItem('chez-voucher', code); } catch (e) { /* storage blocked */ }
    });
    panel.appendChild(go);
    var later = el('button', 'resume__later', 'Nanti dahulu');
    later.type = 'button';
    later.addEventListener('click', closePopup);
    panel.appendChild(later);

    dialog.appendChild(panel);
    dialog.addEventListener('click', function (event) { if (event.target === dialog) closePopup(); });
    dialog.addEventListener('close', closed); // Escape
    document.body.appendChild(dialog);
  }

  function offer() {
    if (cart.picked().length) cart.settleOrder().then(show);
    else cart.setReturnDue(false);
  }
  function show(order) {
    if (document.visibilityState !== 'visible') return; // loaded ahead: cart.js asks again once it is on screen
    var items = cart.picked();
    // already paid, or can't tell: never risk asking for the same money twice
    if (order === 'paid') cart.setReturnDue(false);
    if (order === 'paid' || order === 'unknown') return;
    // nothing to pay for, or the visitor is already busy in another popup
    if (!items.length || document.querySelector('dialog[open]')) return;
    build(items, order === 'open');
    document.documentElement.classList.add('is-resume-open');
    openPopup();
    cart.setReturnDue(false);
  }

  if (cart.returnDue()) setTimeout(offer, 600);
  document.addEventListener('cart:return', offer);
  // the checkout page kept in memory by the Back button must not leave the popup open here
  window.addEventListener('pagehide', function () { if (dialog && dialog.hasAttribute('open')) closePopup(); });
})();
