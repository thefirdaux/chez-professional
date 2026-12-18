/*
 * Product page (/shop/keratin-spray): gallery, price, options sheet, details, reviews, "Anda mungkin suka",
 * and the bottom bar (add to cart / buy now). Data from products.js and shop-data.js.
 */
(function () {
  var CHEZ = window.CHEZ;
  var products = CHEZ.products;
  // Peninsular postage as short text, e.g. "RM6" (from the admin Shipping page)
  function westPost() {
    var sen = CHEZ.shipping.flat.west;
    return sen === 0 ? 'percuma' : 'RM' + (sen % 100 ? (sen / 100).toFixed(2) : sen / 100);
  }
  var cart = CHEZ.cart;
  var SHOP = window.CHEZ_SHOP;

  var slug = decodeURIComponent((location.pathname.match(/^\/shop\/([^\/]+)/) || [])[1] || '');
  var item = SHOP.bySlug(slug);
  if (!item) { location.replace('/shop'); return; }
  document.querySelectorAll('[data-shop-count]').forEach(function (n) { n.textContent = SHOP.items.length; });

  // Meta Pixel: the product looked at, with the same ids as the Meta catalogue (/meta-catalog.csv)
  if (window.chezPixel) {
    var viewed = CHEZ.products[item.variants[0]];
    window.chezPixel('ViewContent', { content_ids: item.variants, content_name: item.name, content_type: 'product', value: viewed.price / 100, currency: 'MYR' });
  }

  var state = { id: item.variants[0], qty: 1 };
  // what the open sheet shows; the page behind keeps `state` until the buyer adds or buys
  var pend = { id: state.id, qty: 1 };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function rm(sen) { return 'RM' + (sen / 100).toFixed(2); }
  function priceNode(sen) {
    var span = el('span', 'kd-price');
    span.appendChild(el('small', '', 'RM'));
    span.appendChild(document.createTextNode((sen / 100).toFixed(2)));
    return span;
  }
  function offPct(p) { return p.was ? Math.round((1 - p.price / p.was) * 100) : 0; }
  function cleanName(name) { return name.replace(/^\[[^\]]+\]\s*/, ''); }
  // "135ml x 2 botol" -> "2 botol"; sets keep their full size line
  function optLabel(id) {
    var size = products[id].size;
    var m = size.match(/x\s*(\d+\s*botol)$/) || size.match(/^(\d+\s*unit)$/);
    return m ? m[1] : size;
  }

  var base = products[item.id];
  var title = cleanName(item.name);
  document.title = title + ' | Kedai Rasmi Chez Professional';
  var desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', base.description);

  // ---------- Gallery ----------
  var reviews = SHOP.reviews.filter(function (r) { return item.reviews.indexOf(r.cat) !== -1; });
  var gallery = $('[data-gallery]');
  var shots = [{ src: item.image || '/assets/shop/' + item.img + '.jpg?v=1', alt: title }];
  if (item.images) {
    // a product added on the admin Products page: its main photo, then the extra photos uploaded there
    item.images.forEach(function (src) { shots.push({ src: src, alt: title }); });
  } else if (item.variants.length > 1) {
    item.variants.slice(1).forEach(function (id) { shots.push({ src: SHOP.variantImg(item, id), alt: title + ', ' + optLabel(id) }); });
  }
  // the lifestyle photo (square) joins the gallery; wide or tall pictures stay in the description
  (item.pics || []).filter(function (src) { return /card-/.test(src); }).slice(0, 1).forEach(function (src) { shots.push({ src: src, alt: title }); });
  shots.forEach(function (s, i) {
    var fig = el('figure', 'pd-shot');
    var img = el('img');
    img.src = s.src;
    img.alt = s.alt;
    img.width = 600; img.height = 600;
    if (i > 0) img.loading = 'lazy';
    fig.appendChild(img);
    gallery.appendChild(fig);
  });
  var count = $('[data-gal-count]');
  // Small pictures under the big one, shown on tablets and computers only (produk-wide.css): click to show that picture
  var thumbs = [];
  if (shots.length > 1) {
    var strip = el('div', 'pd-thumbs');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', 'Pilih gambar');
    shots.forEach(function (s, i) {
      var b = el('button', 'pd-thumb');
      b.type = 'button';
      b.setAttribute('aria-label', 'Gambar ' + (i + 1));
      var im = el('img');
      im.src = s.src; im.alt = ''; im.width = 72; im.height = 72; im.loading = 'lazy';
      b.appendChild(im);
      b.addEventListener('click', function () { gallery.scrollTo({ left: i * gallery.clientWidth, behavior: 'smooth' }); });
      strip.appendChild(b);
      thumbs.push(b);
    });
    gallery.parentNode.appendChild(strip);
  }
  function galUpdate() {
    var at = Math.round(gallery.scrollLeft / gallery.clientWidth);
    count.textContent = (at + 1) + '/' + shots.length;
    thumbs.forEach(function (b, i) { b.setAttribute('aria-current', i === at ? 'true' : 'false'); });
  }
  gallery.addEventListener('scroll', function () { window.requestAnimationFrame(galUpdate); }, { passive: true });
  galUpdate();

  // ---------- Name, rating, promo ----------
  $('[data-name]').textContent = title;
  var meta = $('[data-meta]');
  var bits = [];
  if (item.rating) bits.push('<b>' + item.rating + '</b> <span class="pd-star">★</span>');
  if (reviews.length) bits.push('<a href="#ulasan">' + reviews.length + ' ulasan</a>');
  if (base.sold) bits.push(base.sold + ' terjual');
  meta.innerHTML = bits.join('<i class="pd-sep"></i>');

  var promo = $('[data-promo]');
  if (item.variants.length > 1) {
    var one = products[item.variants[0]].price;
    var last = item.variants[item.variants.length - 1];
    var save = one * item.variants.length - products[last].price;
    if (save > 0) {
      promo.innerHTML = '🎁 Beli <b>' + optLabel(last) + '</b> (' + rm(products[last].price) + '), <b>jimat ' + rm(save) + '</b> berbanding beli satu-satu';
      promo.hidden = false;
    }
  } else if (base.was) {
    promo.innerHTML = '🎁 Harga set <b>' + rm(base.price) + '</b>, <b>jimat ' + rm(base.was - base.price) + '</b> daripada harga asal';
    promo.hidden = false;
  }

  // ---------- Details ----------
  var spec = $('[data-spec]');
  function specRow(label, value) {
    var row = el('div');
    row.appendChild(el('dt', '', label));
    var dd = el('dd');
    if (Array.isArray(value)) {
      var ul = el('ul');
      value.forEach(function (v) { ul.appendChild(el('li', '', v)); });
      dd.appendChild(ul);
    } else dd.textContent = value;
    row.appendChild(dd);
    spec.appendChild(row);
    return dd;
  }
  if (item.ml) specRow('Isi padu', item.ml + 'ml');
  var sizeCell = specRow('Saiz', products[state.id].size);
  if (item.step) specRow('Fungsi', item.step);
  if (base.highlights && base.highlights.length) specRow('Ciri utama', base.highlights);
  $('[data-desc]').textContent = base.description;
  $('[data-how]').textContent = item.how || 'Ikut cara penggunaan pada label produk.';

  var info = $('[data-info]');
  var infoMore = $('[data-info-more]');
  infoMore.addEventListener('click', function () {
    var open = !info.classList.contains('is-open');
    info.classList.toggle('is-open', open);
    infoMore.setAttribute('aria-expanded', String(open));
    infoMore.firstChild.textContent = open ? 'Tutup ' : 'Lihat lagi ';
  });

  // ---------- Reviews ----------
  var CAT_NAME = { spray: 'Leave In Keratin Spray', shampoo: 'Keratin Treatment Shampoo', mask: 'Keratin Treatment Mask', tonic: 'Root Booster Hair Tonic' };
  if (reviews.length) {
    $('[data-reviews]').hidden = false;
    $('[data-score]').innerHTML = (item.rating ? '<b>' + item.rating + '</b> <span class="pd-star">★</span> · ' : '') + reviews.length + ' ulasan bergambar';
    var picRow = $('[data-rev-pics]');
    var list = $('[data-rev-list]');
    reviews.forEach(function (r, i) {
      var pic = el('li');
      var pb = el('button', 'pd-rev-pic');
      pb.type = 'button';
      pb.setAttribute('aria-label', 'Lihat ulasan ' + r.name);
      var pimg = el('img');
      pimg.src = r.src; pimg.alt = ''; pimg.width = 88; pimg.height = 88; pimg.loading = 'lazy';
      pb.appendChild(pimg);
      pic.appendChild(pb);
      picRow.appendChild(pic);

      var li = el('li', 'pd-rev');
      if (i >= 3) li.hidden = true;
      var head = el('div', 'pd-rev__head');
      head.appendChild(el('span', 'pd-rev__avatar', Array.from(r.name)[0]));
      var who = el('p', 'pd-rev__who');
      who.appendChild(el('b', '', r.name));
      who.appendChild(document.createTextNode(' · Pembelian disahkan'));
      head.appendChild(who);
      li.appendChild(head);
      li.appendChild(el('p', 'pd-rev__stars', '★★★★★'));
      var body = el('div', 'pd-rev__body');
      var txt = el('div');
      txt.appendChild(el('p', 'pd-rev__text', r.text));
      if (item.cat === 'set') txt.appendChild(el('p', 'pd-rev__item', 'Item: ' + CAT_NAME[r.cat]));
      txt.appendChild(el('p', 'pd-rev__item', 'TikTok Shop · MY'));
      body.appendChild(txt);
      var img = el('img', 'pd-rev__img');
      img.src = r.src; img.alt = 'Gambar daripada ' + r.name; img.width = 72; img.height = 72; img.loading = 'lazy';
      body.appendChild(img);
      li.appendChild(body);
      list.appendChild(li);

      pb.addEventListener('click', function () {
        li.hidden = false;
        li.scrollIntoView({ behavior: 'smooth', block: 'center' });
        li.classList.add('is-flash');
        setTimeout(function () { li.classList.remove('is-flash'); }, 1200);
      });
    });
    var revMore = $('[data-rev-more]');
    if (reviews.length > 3) {
      revMore.hidden = false;
      revMore.setAttribute('aria-expanded', 'false');
      // "Lihat lagi" shows every review; "Tutup" goes back to the first three
      revMore.addEventListener('click', function () {
        var open = revMore.getAttribute('aria-expanded') !== 'true';
        $$('.pd-rev', list).forEach(function (li, i) { li.hidden = !open && i >= 3; });
        revMore.setAttribute('aria-expanded', String(open));
        revMore.firstChild.textContent = open ? 'Tutup ' : 'Lihat lagi ';
        if (!open) {
          var sec = $('[data-reviews]');
          var y = sec.getBoundingClientRect().top + window.scrollY - $('[data-top]').offsetHeight;
          if (sec.getBoundingClientRect().top < 0) window.scrollTo({ top: y, behavior: 'smooth' });
        }
      });
    }
  }

  // Description pictures, stacked like a TikTok Shop description
  var descPics = $('[data-desc-pics]');
  (item.pics || []).forEach(function (src) {
    var img = el('img');
    img.src = src; img.alt = ''; img.loading = 'lazy';
    descPics.appendChild(img);
  });

  // ---------- Lagi dari Chez Professional (same cards as the Kedai page) ----------
  var CART_SVG = '<svg viewBox="0 0 17 17" width="17" height="17" aria-hidden="true"><path d="M1.56 2.55h1.91l1.7 8h7.93l1.42-5.38" fill="none" stroke="currentColor" stroke-width="1.42" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.92 3.19v4.25M7.79 5.31h4.25" fill="none" stroke="currentColor" stroke-width="1.42" stroke-linecap="round"/><circle cx="6.38" cy="13.88" r="1.2" fill="currentColor"/><circle cx="12.04" cy="13.88" r="1.2" fill="currentColor"/></svg>';
  var like = $('[data-like]');
  SHOP.items.filter(function (i) { return i !== item; }).forEach(function (i) {
    var p = products[i.id];
    var li = el('li', 'kd-item');
    var link = el('a', 'kd-item__link');
    link.href = SHOP.url(i);
    var img = el('img', 'kd-item__img');
    img.src = i.image || '/assets/shop/' + i.img + '.jpg?v=1'; img.alt = i.name; img.width = 189; img.height = 189; img.loading = 'lazy';
    link.appendChild(img);
    li.appendChild(link);
    var body = el('div', 'kd-item__body');
    var name = el('a', 'kd-item__name', i.name);
    name.href = SHOP.url(i);
    name.style.textDecoration = 'none';
    body.appendChild(name);
    var tags = el('div', 'kd-tags');
    if (p.was) tags.appendChild(el('span', 'kd-tag kd-tag--off', '-' + offPct(p) + '%'));
    if (i.isNew) tags.appendChild(el('span', 'kd-tag kd-tag--new', 'Baru'));
    tags.appendChild(el('span', 'kd-tag kd-tag--post', 'Pos ' + westPost()));
    body.appendChild(tags);
    if (i.rating || p.sold) {
      var bits2 = [];
      if (i.rating) bits2.push('★ ' + i.rating);
      if (p.sold) bits2.push(p.sold + ' terjual');
      body.appendChild(el('p', 'kd-rate', bits2.join(' · ')));
    }
    var foot = el('div', 'kd-item__foot');
    var price = el('p', 'kd-item__price');
    price.appendChild(priceNode(p.price));
    if (p.was) price.appendChild(el('s', '', rm(p.was)));
    foot.appendChild(price);
    var addBtn = el('button', 'kd-add');
    addBtn.type = 'button';
    addBtn.setAttribute('aria-label', 'Pilih pilihan ' + i.name);
    addBtn.innerHTML = CART_SVG;
    // like the Kedai page: open that product with its add-to-cart sheet already up
    addBtn.addEventListener('click', function () { window.location.href = SHOP.url(i) + '#troli'; });
    foot.appendChild(addBtn);
    body.appendChild(foot);
    li.appendChild(body);
    like.appendChild(li);
  });

  // ---------- Options sheet ----------
  var sheet = $('[data-sheet]');
  var sheetBack = $('[data-sheet-back]');
  var choices = $('[data-choices]');
  var lastFocus = null;

  // Option cards: picture (with an expand icon), then "135 ml / 1 botol"
  function cardLines(id) {
    var size = products[id].size;
    var m = size.match(/^(\d+)\s*ml\s*x\s*(\d+\s*botol)$/);
    if (m) return [m[1] + ' ml', m[2]];
    if (item.variants.length === 1) return ['1 set'];
    return [size];
  }
  var zoom = $('[data-zoom]');
  item.variants.forEach(function (id) {
    var b = el('div', 'pd-choice');
    b.setAttribute('role', 'radio');
    b.setAttribute('tabindex', '0');
    b.setAttribute('data-choice', id);
    b.setAttribute('aria-label', cardLines(id).join(' '));
    var img = el('img');
    img.src = SHOP.variantImg(item, id); img.alt = ''; img.width = 111; img.height = 111; img.loading = 'lazy';
    b.appendChild(img);
    var ex = el('button', 'pd-choice__zoom');
    ex.type = 'button';
    ex.setAttribute('aria-label', 'Besarkan gambar');
    ex.innerHTML = '<img src="/assets/shop/expand.svg?v=1" alt="" width="20" height="20">';
    ex.addEventListener('click', function (e) {
      e.stopPropagation();
      $('[data-zoom-img]').src = SHOP.variantImg(item, id);
      zoom.hidden = false;
    });
    b.appendChild(ex);
    var label = el('span', 'pd-choice__label');
    cardLines(id).forEach(function (t) { label.appendChild(el('span', '', t)); });
    b.appendChild(label);
    function pick() { pend.id = id; drawSheet(); }
    b.addEventListener('click', pick);
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    choices.appendChild(b);
  });
  zoom.addEventListener('click', function () { zoom.hidden = true; });

  // Option pictures in the "N pilihan" row
  var pics = $('[data-opt-pics]');
  item.variants.forEach(function (id) {
    var img = el('img');
    img.src = SHOP.variantImg(item, id); img.alt = ''; img.width = 32; img.height = 32;
    pics.appendChild(img);
  });
  $('[data-opt-count]').textContent = item.variants.length > 1 ? 'Pilih pilihan' : 'Kuantiti';

  function draw() {
    var p = products[state.id];
    var off = offPct(p);
    // buy box
    var price = $('[data-price]');
    price.textContent = '';
    price.appendChild(priceNode(p.price));
    $('[data-was]').textContent = p.was ? rm(p.was) : '';
    $('[data-off]').textContent = off ? '-' + off + '%' : '';
    sizeCell.textContent = p.size;
    $('[data-opt-current]').textContent = (item.variants.length > 1 ? optLabel(state.id) : 'x1') + (state.qty > 1 ? ' · x' + state.qty : '');
    var total = rm(p.price * state.qty);
    $('[data-bar-price]').textContent = total + ' · Pos ' + westPost();
    // compact header
  }

  function drawSheet() {
    var p = products[pend.id];
    var off = offPct(p);
    // sheet: "RM 42.00" with a bigger ringgit figure, as in the design
    $('[data-sheet-img]').src = SHOP.variantImg(item, pend.id);
    var sp = $('[data-sheet-price]');
    sp.textContent = '';
    sp.appendChild(el('small', '', 'RM '));
    var parts = (p.price / 100).toFixed(2).split('.');
    sp.appendChild(el('b', '', parts[0]));
    sp.appendChild(el('small', '', '.' + parts[1]));
    $('[data-sheet-was]').textContent = p.was ? rm(p.was) : '';
    $('[data-sheet-off]').textContent = off ? '-' + off + '%' : '';
    $('[data-sheet-name]').textContent = p.name + ' · ' + p.size.replace(/\s*x\s*\d+\s*botol$/, '');
    $$('[data-choice]').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-choice') === pend.id)); });
    $('[data-qty-out]').textContent = pend.qty;
    $('[data-qty-minus]').disabled = pend.qty <= 1;
    $('[data-qty-plus]').disabled = pend.qty >= 10;
    // the buttons show what the buyer will pay: option price x quantity
    var sum = rm(p.price * pend.qty);
    $('.pd-sheet__cart', sheet).textContent = 'Tambah ke troli · ' + sum;
    $('.pd-sheet__buy', sheet).textContent = 'Beli sekarang · ' + sum;
  }

  function openSheet(mode) {
    lastFocus = document.activeElement;
    sheet.classList.toggle('is-cart', mode === 'cart');
    sheet.classList.toggle('is-buy', mode === 'buy');
    pend.id = state.id;
    pend.qty = state.qty;
    drawSheet();
    sheet.hidden = sheetBack.hidden = false;
    document.documentElement.classList.add('pd-locked');
    requestAnimationFrame(function () { sheet.classList.add('is-open'); sheetBack.classList.add('is-open'); });
    var current = $('[data-choice][aria-checked="true"]', sheet) || $('[data-sheet-close]', sheet);
    current.focus({ preventScroll: true });
  }
  function closeSheet() {
    sheet.classList.remove('is-open');
    sheetBack.classList.remove('is-open');
    document.documentElement.classList.remove('pd-locked');
    setTimeout(function () { if (!sheet.classList.contains('is-open')) sheet.hidden = sheetBack.hidden = true; }, 250);
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  $('[data-open-sheet]').addEventListener('click', function () { openSheet('pick'); });
  $('[data-open-cart]').addEventListener('click', function () { openSheet('cart'); });
  // the bar's Beli sekarang also asks for option and quantity first, then the sheet's button goes to checkout
  $('[data-open-buy]').addEventListener('click', function () { openSheet('buy'); });
  // Buy buttons beside the pictures (tablets and computers): same as the bottom bar's; the bar hides while they are on screen
  $$('[data-inline]').forEach(function (b) {
    b.addEventListener('click', function () { openSheet(b.getAttribute('data-inline')); });
  });
  var inlineBuy = $('[data-inline-buy]');
  if (inlineBuy && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      document.body.classList.toggle('pd-inline-on', entries[0].isIntersecting && inlineBuy.offsetParent !== null);
    }).observe(inlineBuy);
  }
  $('[data-sheet-close]').addEventListener('click', closeSheet);
  sheetBack.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!zoom.hidden) zoom.hidden = true;
    else if (!sheet.hidden) closeSheet();
  });
  $('[data-qty-minus]').addEventListener('click', function () { pend.qty = Math.max(1, pend.qty - 1); drawSheet(); });
  $('[data-qty-plus]').addEventListener('click', function () { pend.qty = Math.min(10, pend.qty + 1); drawSheet(); });

  // ---------- Cart ----------
  var toast = $('[data-toast]');
  var toastTimer;
  function showToast(text, withLink) {
    toast.textContent = '';
    toast.appendChild(el('span', '', text));
    if (withLink) {
      var go = el('a', '', 'Checkout');
      go.href = '/checkout';
      toast.appendChild(go);
    }
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 3500);
  }
  function pixel(event, sel) {
    var p = products[sel.id];
    if (window.chezPixel) window.chezPixel(event, { content_ids: [sel.id], content_name: p.name + ' (' + p.size + ')', content_type: 'product', contents: [{ id: sel.id, quantity: sel.qty }], value: p.price * sel.qty / 100, currency: 'MYR' });
  }
  function add() {
    var sel = sheet.hidden ? { id: state.id, qty: 1 } : pend;
    cart.add(sel.id, sel.qty);
    pixel('AddToCart', sel);
    if (!sheet.hidden) { state.id = pend.id; state.qty = pend.qty; draw(); }  // the bar then shows the chosen option x quantity
  }
  // TikTok-style: a round picture of the chosen option flies in an arc from the sheet to the cart at the top, then the cart bumps
  var topCart = $('.pd-top a[href="/cart"]');
  function bumpCart() {
    if (topCart.animate) topCart.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 350, easing: 'ease-out' });
  }
  function flyToCart(fromEl, src, done) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !fromEl || !document.body.animate) { done(); bumpCart(); return; }
    var a = fromEl.getBoundingClientRect();
    var t = topCart.getBoundingClientRect();
    var size = 56;
    var dot = el('img', 'pd-fly');
    dot.src = src; dot.alt = '';
    var x0 = a.left + a.width / 2 - size / 2, y0 = a.top + a.height / 2 - size / 2;
    var x1 = t.left + t.width / 2 - size / 2, y1 = t.top + t.height / 2 - size / 2;
    var ym = Math.max(Math.min(y0, y1) - 40, 0);  // arc peak, kept on screen
    document.body.appendChild(dot);
    var anim = dot.animate([
      { transform: 'translate(' + x0 + 'px,' + y0 + 'px) scale(1)', opacity: 1 },
      { transform: 'translate(' + (x0 + (x1 - x0) * 0.5) + 'px,' + (y0 + (ym - y0) * 0.85) + 'px) scale(0.85)', opacity: 1, offset: 0.35 },
      { transform: 'translate(' + (x0 + (x1 - x0) * 0.8) + 'px,' + ym + 'px) scale(0.55)', opacity: 1, offset: 0.7 },
      { transform: 'translate(' + x1 + 'px,' + y1 + 'px) scale(0.2)', opacity: 0.6 }
    ], { duration: 750, easing: 'cubic-bezier(.5,0,.6,1)' });
    anim.onfinish = function () { dot.parentNode.removeChild(dot); done(); bumpCart(); };
  }

  $$('[data-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      var fromSheet = !sheet.hidden;
      var flySrc = SHOP.variantImg(item, fromSheet ? pend.id : state.id);
      var flyFrom = fromSheet ? $('[data-sheet-img]') : b;
      // the cart count goes up only when the picture reaches the cart
      var badges = $$('[data-cart-count]').map(function (bd) { return { el: bd, text: bd.textContent, hidden: bd.hidden }; });
      add();
      var after = badges.map(function (o) { return { text: o.el.textContent, hidden: o.el.hidden }; });
      badges.forEach(function (o) { o.el.textContent = o.text; o.el.hidden = o.hidden; });
      if (!sheet.hidden) closeSheet();
      flyToCart(flyFrom, flySrc, function () {
        badges.forEach(function (o, i) { o.el.textContent = after[i].text; o.el.hidden = after[i].hidden; });
      });
      var flash = $('[data-open-cart]');
      flash.classList.add('is-added');
      setTimeout(function () { flash.classList.remove('is-added'); }, 900);
      showToast(title + ' ditambah ke troli', true);
    });
  });
  $$('[data-buy-now]').forEach(function (b) {
    b.addEventListener('click', function () {
      add();
      window.location.href = '/checkout';
    });
  });

  // ---------- Header: back, compact bar after the buy box, share, menu ----------
  var back = $('[data-back]');
  back.addEventListener('click', function (e) {
    if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });

  var top = $('[data-top]');
  var tabs = $('[data-tabs]');
  var gal = $('.pd-gallery');
  var tabBtns = $$('[data-tab]', tabs).filter(function (b) {
    var sec = document.getElementById(b.getAttribute('data-tab'));
    if (!sec || sec.hidden) { b.remove(); return false; }
    return true;
  });
  var scrolling = false;
  function setTab(id) {
    tabBtns.forEach(function (b) {
      if (b.getAttribute('data-tab') === id) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
  }
  function onScroll() {
    tabs.hidden = gal.getBoundingClientRect().bottom > top.offsetHeight + 1;
    top.classList.toggle('is-stuck', window.scrollY > 8);
    if (tabs.hidden || scrolling) return;
    var line = top.getBoundingClientRect().bottom + 8;
    var current = tabBtns[0].getAttribute('data-tab');
    tabBtns.forEach(function (b) {
      var sec = document.getElementById(b.getAttribute('data-tab'));
      if (sec.getBoundingClientRect().top <= line) current = b.getAttribute('data-tab');
    });
    // at the very bottom, the last section is the one being read
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = tabBtns[tabBtns.length - 1].getAttribute('data-tab');
    setTab(current);
  }
  tabBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      var id = b.getAttribute('data-tab');
      setTab(id);
      var y = id === 'ringkasan' ? 0 : document.getElementById(id).getBoundingClientRect().top + window.scrollY - (top.offsetHeight + (tabs.hidden ? 42 : 0)) + 1;
      scrolling = true;
      window.scrollTo({ top: y, behavior: 'smooth' });
      clearTimeout(b._t);
      b._t = setTimeout(function () { scrolling = false; onScroll(); }, 700);
    });
  });
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  $('[data-share]').addEventListener('click', function () {
    var data = { title: title + ' | Chez Professional', url: location.origin + SHOP.url(item) };
    data.text = title + ' | Chez Professional';
    if (window.chezShare) window.chezShare(data); // share.js: the Kongsi sheet
    else if (navigator.share) navigator.share(data).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(function () { showToast('Pautan produk disalin', false); });
  });

  // Simpan: bookmarks this product on this device (localStorage 'chez-saved', a list of product slugs)
  var SAVED_KEY = 'chez-saved';
  var saveBtn = $('[data-save]');
  var TIP_KEY = 'chez-saved-tip';
  var tip = document.querySelector('[data-save-tip]');
  if (tip) {
    tip.querySelector('[data-save-tip-ok]').addEventListener('click', function () { tip.close(); });
    tip.addEventListener('click', function (e) { if (e.target === tip) tip.close(); }); // tap outside the box
  }
  function savedList() {
    try { var v = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function drawSave() {
    var on = savedList().indexOf(slug) >= 0;
    saveBtn.setAttribute('aria-pressed', String(on));
    saveBtn.setAttribute('aria-label', on ? 'Buang daripada simpanan' : 'Simpan produk');
  }
  saveBtn.addEventListener('click', function () {
    var list = savedList();
    var at = list.indexOf(slug);
    if (at >= 0) list.splice(at, 1); else list.unshift(slug);
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch (e) { showToast('Tidak dapat menyimpan di peranti ini', false); return; }
    drawSave();
    saveBtn.classList.remove('is-pop'); void saveBtn.offsetWidth; saveBtn.classList.add('is-pop');
    // On save: a popup showing where saved products are found, at most once every 24 hours on this device
    // (TIP_KEY holds the time it was last shown); other saves get the toast
    var tipDue = false;
    try {
      var last = parseInt(localStorage.getItem(TIP_KEY), 10);
      tipDue = !(last > 1e12) || Date.now() - last >= 24 * 60 * 60 * 1000; // '1' from the old once-only version counts as never
    } catch (e) {}
    if (at < 0 && tipDue && tip && typeof tip.showModal === 'function') {
      try { localStorage.setItem(TIP_KEY, String(Date.now())); } catch (e) {}
      tip.showModal();
      tip.querySelector('[data-save-tip-ok]').focus();
      return;
    }
    showToast(at >= 0 ? 'Dibuang daripada simpanan' : 'Disimpan dalam peranti ini', false);
  });
  window.addEventListener('storage', function (e) { if (e.key === SAVED_KEY) drawSave(); });
  drawSave();

  var chat = $('[data-chat]');
  chat.href = 'https://wa.me/601159500464?text=' + encodeURIComponent('Hai, saya nak tanya tentang ' + title);

  var moreBtn = $('[data-more]');
  var menu = document.getElementById('kd-menu');
  function setMenu(open) { menu.hidden = !open; moreBtn.setAttribute('aria-expanded', String(open)); }
  moreBtn.addEventListener('click', function (e) { e.stopPropagation(); setMenu(menu.hidden); });
  document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); moreBtn.focus(); } });

  draw();
  pixel('ViewContent', state);

  // Arrived from a card's cart button (/shop/<name>#troli): open the add-to-cart sheet straight away
  // ...or from a "Beli Sekarang" button (#beli): open the sheet with only Beli sekarang
  if (location.hash === '#troli' || location.hash === '#beli') {
    var mode = location.hash === '#beli' ? 'buy' : 'cart';
    history.replaceState(null, '', location.pathname + location.search);
    openSheet(mode);
  }
})();
