/*
 * Product page (/produk?p=spray): gallery, price, options sheet, details, reviews, "Anda mungkin suka",
 * and the bottom bar (add to cart / buy now). Data from products.js and shop-data.js.
 */
(function () {
  var CHEZ = window.CHEZ;
  var products = CHEZ.products;
  var cart = CHEZ.cart;
  var SHOP = window.CHEZ_SHOP;

  var slug = new URLSearchParams(location.search).get('p');
  var item = SHOP.bySlug(slug);
  if (!item) { location.replace('/kedai'); return; }

  var state = { id: item.variants[0], qty: 1 };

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
  var shots = [{ src: 'assets/shop/' + item.img + '.jpg?v=1', alt: title }];
  if (item.variants.length > 1) {
    item.variants.slice(1).forEach(function (id) { shots.push({ src: SHOP.variantImg(item, id), alt: title + ', ' + optLabel(id) }); });
  }
  var productCount = shots.length;
  reviews.forEach(function (r) { shots.push({ src: r.src, alt: 'Foto pembeli ' + r.name, buyer: true }); });
  shots.forEach(function (s, i) {
    var fig = el('figure', 'pd-shot' + (s.buyer ? ' pd-shot--buyer' : ''));
    var img = el('img');
    img.src = s.src;
    img.alt = s.alt;
    img.width = 600; img.height = 600;
    if (i > 0) img.loading = 'lazy';
    fig.appendChild(img);
    if (s.buyer) fig.appendChild(el('figcaption', '', 'Foto pembeli'));
    gallery.appendChild(fig);
  });
  var count = $('[data-gal-count]');
  var buyerBtn = $('[data-gal-buyer-btn]');
  if (reviews.length) buyerBtn.textContent = 'Foto pembeli (' + reviews.length + ')';
  else buyerBtn.parentNode.hidden = true;

  function galIndex() { return Math.round(gallery.scrollLeft / gallery.clientWidth); }
  function galUpdate() {
    var i = galIndex();
    count.textContent = (i + 1) + '/' + shots.length;
    $$('[data-gal-jump]').forEach(function (b) {
      var onBuyer = i >= productCount;
      b.setAttribute('aria-pressed', String((b.getAttribute('data-gal-jump') === 'buyer') === onBuyer));
    });
  }
  gallery.addEventListener('scroll', function () { window.requestAnimationFrame(galUpdate); }, { passive: true });
  $$('[data-gal-jump]').forEach(function (b) {
    b.addEventListener('click', function () {
      var to = b.getAttribute('data-gal-jump') === 'buyer' ? productCount : 0;
      gallery.scrollTo({ left: to * gallery.clientWidth, behavior: 'smooth' });
    });
  });
  galUpdate();

  // ---------- Name, rating, promo ----------
  $('[data-name]').textContent = title;
  var meta = $('[data-meta]');
  var bits = [];
  if (item.rating) bits.push('<span class="pd-star">★</span> ' + item.rating);
  if (base.sold) bits.push(base.sold + ' terjual');
  if (reviews.length) bits.push('<a href="#pd-rev-title">' + reviews.length + ' ulasan</a>');
  meta.innerHTML = 'Kedai rasmi' + (bits.length ? ' · ' + bits.join(' · ') : '');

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
  var sizeCell = specRow('Saiz', products[state.id].size);
  specRow('Fungsi', item.step);
  specRow('Ciri utama', base.highlights);
  $('[data-desc]').textContent = base.description;
  $('[data-how]').textContent = item.how;

  var info = $('[data-info]');
  var infoMore = $('[data-info-more]');
  infoMore.addEventListener('click', function () {
    var open = !info.classList.contains('is-open');
    info.classList.toggle('is-open', open);
    infoMore.setAttribute('aria-expanded', String(open));
    infoMore.firstChild.textContent = open ? 'Tutup ' : 'Lihat lagi ';
  });

  // ---------- Reviews ----------
  if (reviews.length) {
    $('[data-reviews]').hidden = false;
    $('[data-rev-title]').textContent = 'Ulasan pembeli (' + reviews.length + ')';
    var list = $('[data-rev-list]');
    reviews.forEach(function (r) {
      var li = el('li', 'pd-rev');
      var head = el('p', 'pd-rev__who');
      head.appendChild(el('b', '', r.name));
      head.appendChild(document.createTextNode(' · Disahkan · TikTok Shop'));
      li.appendChild(head);
      li.appendChild(el('p', 'pd-rev__stars', '★★★★★'));
      li.appendChild(el('p', 'pd-rev__text', r.text));
      var img = el('img', 'pd-rev__img');
      img.src = r.src; img.alt = 'Gambar daripada ' + r.name; img.width = 120; img.height = 160; img.loading = 'lazy';
      li.appendChild(img);
      list.appendChild(li);
    });
  }

  // ---------- Anda mungkin suka ----------
  var like = $('[data-like]');
  SHOP.items.filter(function (i) { return i !== item; }).forEach(function (i) {
    var p = products[i.id];
    var li = el('li', 'pd-like-item');
    var a = el('a');
    a.href = SHOP.url(i);
    var pic = el('div', 'pd-like__pic');
    var img = el('img');
    img.src = 'assets/shop/' + i.img + '.jpg?v=1'; img.alt = ''; img.width = 150; img.height = 150; img.loading = 'lazy';
    pic.appendChild(img);
    if (p.was) pic.appendChild(el('span', 'kd-set__off', '-' + offPct(p) + '%'));
    a.appendChild(pic);
    a.appendChild(el('p', 'kd-set__name', i.name));
    var price = el('p', 'kd-set__price');
    price.appendChild(priceNode(p.price));
    a.appendChild(price);
    li.appendChild(a);
    like.appendChild(li);
  });

  // ---------- Options sheet ----------
  var sheet = $('[data-sheet]');
  var sheetBack = $('[data-sheet-back]');
  var choices = $('[data-choices]');
  var qtyOut = $('[data-qty-out]');
  var lastFocus = null;

  item.variants.forEach(function (id) {
    var b = el('button', 'pd-choice');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('data-choice', id);
    var img = el('img');
    img.src = SHOP.variantImg(item, id); img.alt = ''; img.width = 100; img.height = 100; img.loading = 'lazy';
    b.appendChild(img);
    b.appendChild(el('span', '', item.variants.length > 1 ? optLabel(id) : products[id].size));
    b.addEventListener('click', function () { state.id = id; draw(); });
    choices.appendChild(b);
  });

  // Option pictures in the "N pilihan" row
  var pics = $('[data-opt-pics]');
  item.variants.forEach(function (id) {
    var img = el('img');
    img.src = SHOP.variantImg(item, id); img.alt = ''; img.width = 32; img.height = 32;
    pics.appendChild(img);
  });
  $('[data-opt-count]').textContent = item.variants.length > 1 ? item.variants.length + ' pilihan' : 'Kuantiti';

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
    $('[data-opt-current]').textContent = (item.variants.length > 1 ? optLabel(state.id) : p.size) + (state.qty > 1 ? ' · x' + state.qty : '');
    // sheet
    $('[data-sheet-img]').src = SHOP.variantImg(item, state.id);
    var sp = $('[data-sheet-price]');
    sp.textContent = '';
    sp.appendChild(priceNode(p.price));
    $('[data-sheet-was]').textContent = p.was ? rm(p.was) : '';
    $('[data-sheet-off]').textContent = off ? '-' + off + '%' : '';
    $('[data-sheet-name]').textContent = p.name + ' (' + p.size + ')';
    $$('[data-choice]').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-choice') === state.id)); });
    qtyOut.textContent = state.qty;
    var total = rm(p.price * state.qty);
    $('[data-sheet-total]').textContent = total;
    $('[data-bar-price]').textContent = total + ' · Pos RM6';
    // compact header
    $('[data-mini-img]').src = SHOP.variantImg(item, state.id);
    $('[data-mini-name]').textContent = title;
    $('[data-mini-price]').textContent = rm(p.price);
  }

  function openSheet() {
    lastFocus = document.activeElement;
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
  $('[data-open-sheet]').addEventListener('click', openSheet);
  $('[data-sheet-close]').addEventListener('click', closeSheet);
  sheetBack.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
  $$('[data-qty]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.qty = Math.min(10, Math.max(1, state.qty + Number(b.getAttribute('data-qty'))));
      draw();
    });
  });

  // ---------- Cart ----------
  var toast = $('[data-toast]');
  var toastTimer;
  function showToast(text, withLink) {
    toast.textContent = '';
    toast.appendChild(el('span', '', text));
    if (withLink) {
      var go = el('a', '', 'Checkout');
      go.href = 'checkout.html';
      toast.appendChild(go);
    }
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 3500);
  }
  function pixel(event) {
    var p = products[state.id];
    if (window.chezPixel) window.chezPixel(event, { content_ids: [state.id], content_name: p.name + ' (' + p.size + ')', content_type: 'product', contents: [{ id: state.id, quantity: state.qty }], value: p.price * state.qty / 100, currency: 'MYR' });
  }
  function add() {
    cart.add(state.id, state.qty);
    pixel('AddToCart');
  }
  $$('[data-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      add();
      if (!sheet.hidden) closeSheet();
      showToast(title + ' ditambah ke troli', true);
    });
  });
  $$('[data-buy-now]').forEach(function (b) {
    b.addEventListener('click', function () {
      add();
      window.location.href = 'checkout.html';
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
  var mini = $('[data-mini]');
  var buybox = $('[data-buybox]');
  function onScroll() {
    var past = buybox.getBoundingClientRect().bottom < top.offsetHeight;
    mini.hidden = !past;
    top.classList.toggle('is-mini', past);
    top.classList.toggle('is-stuck', window.scrollY > 8);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  $('[data-share]').addEventListener('click', function () {
    var data = { title: title + ' | Chez Professional', url: location.origin + '/produk?p=' + item.slug };
    if (navigator.share) navigator.share(data).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(function () { showToast('Pautan produk disalin', false); });
  });

  var chat = $('[data-chat]');
  chat.href = 'https://wa.me/601159500464?text=' + encodeURIComponent('Hai, saya nak tanya tentang ' + title);

  var moreBtn = $('[data-more]');
  var menu = document.getElementById('kd-menu');
  function setMenu(open) { menu.hidden = !open; moreBtn.setAttribute('aria-expanded', String(open)); }
  moreBtn.addEventListener('click', function (e) { e.stopPropagation(); setMenu(menu.hidden); });
  document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); moreBtn.focus(); } });

  draw();
  pixel('ViewContent');
})();
