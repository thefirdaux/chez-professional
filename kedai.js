/*
 * Kedai Rasmi page: fills prices from products.js, builds the set row and the product grid,
 * and handles search, category chips, sorting, add to cart and the share / more buttons.
 */
(function () {
  var CHEZ = window.CHEZ;
  var products = CHEZ.products;
  var cart = CHEZ.cart;

  // Shop items, in "Popular" order. `link` is the product's section on the home page.
  // `added` orders "Terbaru" (newest first); `sold` is the TikTok Shop count, as a number for "Terlaris".
  var ITEMS = [
    { id: 'spray-1', cat: 'spray', name: 'Leave In Keratin Spray 135ml', img: 'spray', link: '/keratin-spray', rating: '4.9', added: 3 },
    { id: 'shampoo-1', cat: 'shampoo', name: 'Keratin Treatment Shampoo 280ml', img: 'shampoo', link: '/keratin-shampoo-mask', rating: '4.9', added: 1 },
    { id: 'mask-1', cat: 'mask', name: 'Keratin Treatment Mask 280ml', img: 'mask', link: '/keratin-shampoo-mask', rating: '4.9', added: 2 },
    { id: 'tonic-1', cat: 'tonic', name: 'Root Booster Hair Tonic 135ml', img: 'tonic', link: '/hair-tonic', rating: '4.9', added: 4 },
    { id: 'aqua-1', cat: 'aqua', name: 'Aqua Base Styling Hydration', img: 'aqua', link: '/aqua-base', added: 5, isNew: true },
    { id: 'keratin-set', cat: 'set', name: '[Combo 1] Keratin Treatment Set', img: 'set-keratin', link: '/combos', added: 6 },
    { id: 'scalp-set', cat: 'set', name: '[Combo 2] Scalp Treatment Set', img: 'set-scalp', link: '/combos', added: 7 },
    { id: 'full-set', cat: 'set', name: '[Combo 3] 4 Routine Treatment Set', img: 'set-full', link: '/combos', added: 8 }
  ];
  var IMG_V = '?v=1';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // "RM39.00" with the RM smaller, as in the design
  function priceNode(sen) {
    var span = el('span', 'kd-price');
    span.appendChild(el('small', '', 'RM'));
    span.appendChild(document.createTextNode((sen / 100).toFixed(2)));
    return span;
  }
  function wasText(sen) { return 'RM' + (sen / 100).toFixed(2); }
  function offPct(p) { return p.was ? Math.round((1 - p.price / p.was) * 100) : 0; }
  function soldNum(sold) { return sold ? parseFloat(sold) * (/k$/i.test(sold) ? 1000 : 1) : 0; }

  // ---------- Prices in the static parts of the page ----------
  document.querySelectorAll('[data-price]').forEach(function (node) {
    var p = products[node.getAttribute('data-price')];
    if (p) node.replaceWith(priceNode(p.price));
  });
  document.querySelectorAll('[data-was]').forEach(function (node) {
    var p = products[node.getAttribute('data-was')];
    if (p && p.was) node.textContent = wasText(p.was); else node.remove();
  });
  document.querySelectorAll('[data-off]').forEach(function (node) {
    var p = products[node.getAttribute('data-off')];
    node.textContent = p && p.was ? '-' + offPct(p) + '%' : '';
  });
  document.querySelectorAll('[data-price-plain]').forEach(function (node) {
    var p = products[node.getAttribute('data-price-plain')];
    if (p) node.textContent = 'RM' + Math.round(p.price / 100);
  });

  // ---------- Toast after adding to the cart ----------
  var toast = document.querySelector('[data-toast]');
  var toastTimer;
  function showToast(name) {
    if (!toast) return;
    toast.textContent = '';
    toast.appendChild(el('span', '', name + ' ditambah ke troli'));
    var go = el('a', '', 'Checkout');
    go.href = 'checkout.html';
    toast.appendChild(go);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 3500);
  }

  function pixelAdd(id) {
    var p = products[id];
    if (window.chezPixel) window.chezPixel('AddToCart', { content_ids: [id], content_name: p.name + ' (' + p.size + ')', content_type: 'product', contents: [{ id: id, quantity: 1 }], value: p.price / 100, currency: 'MYR' });
  }

  function addToCart(id, button) {
    cart.add(id, 1);
    pixelAdd(id);
    var item = ITEMS.filter(function (i) { return i.id === id; })[0];
    showToast(item ? item.name.replace(/^\[[^\]]+\]\s*/, '') : products[id].name);
    if (button) {
      button.classList.add('is-added');
      setTimeout(function () { button.classList.remove('is-added'); }, 900);
    }
  }

  // "Beli Sekarang" buttons: add the product, then go straight to checkout
  document.querySelectorAll('[data-buy]').forEach(function (button) {
    button.addEventListener('click', function () {
      var id = button.getAttribute('data-buy');
      if (!products[id]) return;
      cart.add(id, 1);
      pixelAdd(id);
      window.location.href = 'checkout.html';
    });
  });

  // ---------- Set Jimat row ----------
  var setsRow = document.querySelector('[data-sets]');
  ITEMS.filter(function (i) { return i.cat === 'set'; }).forEach(function (item) {
    var p = products[item.id];
    var li = el('li', 'kd-set');
    var a = el('a');
    a.href = item.link;
    var pic = el('div', 'kd-set__pic');
    var img = el('img');
    img.src = 'assets/shop/' + item.img + '.jpg' + IMG_V;
    img.alt = '';
    img.width = 150; img.height = 150; img.loading = 'lazy';
    pic.appendChild(img);
    if (p.was) pic.appendChild(el('span', 'kd-set__off', '-' + offPct(p) + '%'));
    a.appendChild(pic);
    a.appendChild(el('p', 'kd-set__name', item.name));
    var price = el('p', 'kd-set__price');
    price.appendChild(priceNode(p.price));
    if (p.was) price.appendChild(el('s', '', wasText(p.was)));
    a.appendChild(price);
    li.appendChild(a);
    setsRow.appendChild(li);
  });

  // ---------- Product grid ----------
  var grid = document.querySelector('[data-grid]');
  var empty = document.querySelector('[data-empty]');
  var state = { cat: 'all', sort: 'popular' };

  var CART_SVG = '<svg viewBox="0 0 17 17" width="17" height="17" aria-hidden="true"><path d="M1.56 2.55h1.91l1.7 8h7.93l1.42-5.38" fill="none" stroke="currentColor" stroke-width="1.42" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.92 3.19v4.25M7.79 5.31h4.25" fill="none" stroke="currentColor" stroke-width="1.42" stroke-linecap="round"/><circle cx="6.38" cy="13.88" r="1.2" fill="currentColor"/><circle cx="12.04" cy="13.88" r="1.2" fill="currentColor"/></svg>';
  var STAR_SVG = '<svg viewBox="0 0 12 11" width="12" height="12" aria-hidden="true"><path d="M5.7 0l1.35 4.15h4.36L7.89 6.7l1.34 4.15L5.7 8.3l-3.52 2.55L3.53 6.7 0 4.15h4.36z" fill="#ffb800"/></svg>';

  function card(item) {
    var p = products[item.id];
    var li = el('li', 'kd-item');
    var link = el('a', 'kd-item__link');
    link.href = item.link;
    var img = el('img', 'kd-item__img');
    img.src = 'assets/shop/' + item.img + '.jpg' + IMG_V;
    img.alt = item.name;
    img.width = 189; img.height = 189; img.loading = 'lazy';
    link.appendChild(img);
    li.appendChild(link);

    var body = el('div', 'kd-item__body');
    var name = el('a', 'kd-item__name', item.name);
    name.href = item.link;
    name.style.textDecoration = 'none';
    body.appendChild(name);

    var tags = el('div', 'kd-tags');
    if (p.was) tags.appendChild(el('span', 'kd-tag kd-tag--off', '-' + offPct(p) + '%'));
    if (item.isNew) tags.appendChild(el('span', 'kd-tag kd-tag--new', 'Baru'));
    tags.appendChild(el('span', 'kd-tag kd-tag--post', 'Pos RM6'));
    body.appendChild(tags);

    if (item.rating || p.sold) {
      var rate = el('p', 'kd-rate');
      rate.innerHTML = STAR_SVG;
      var bits = [];
      if (item.rating) bits.push(item.rating);
      if (p.sold) bits.push(p.sold + ' terjual');
      rate.appendChild(document.createTextNode(bits.join(' · ')));
      body.appendChild(rate);
    }

    var foot = el('div', 'kd-item__foot');
    var price = el('p', 'kd-item__price');
    price.appendChild(priceNode(p.price));
    if (p.was) price.appendChild(el('s', '', wasText(p.was)));
    foot.appendChild(price);
    var add = el('button', 'kd-add');
    add.type = 'button';
    add.setAttribute('aria-label', 'Tambah ' + item.name + ' ke troli');
    add.innerHTML = CART_SVG;
    add.addEventListener('click', function () { addToCart(item.id, add); });
    foot.appendChild(add);
    body.appendChild(foot);
    li.appendChild(body);
    return li;
  }

  var SORTS = {
    popular: function (a, b) { return ITEMS.indexOf(a) - ITEMS.indexOf(b); },
    best: function (a, b) { return soldNum(products[b.id].sold) - soldNum(products[a.id].sold); },
    'new': function (a, b) { return b.added - a.added; },
    up: function (a, b) { return products[a.id].price - products[b.id].price; },
    down: function (a, b) { return products[b.id].price - products[a.id].price; }
  };

  function sorted(list, sort) { return list.slice().sort(SORTS[sort]); }

  function fill(target, list) {
    target.textContent = '';
    list.forEach(function (item) { target.appendChild(card(item)); });
  }

  function render() {
    var list = ITEMS.filter(function (item) {
      if (state.cat === 'all') return item.cat !== 'set';
      return item.cat === state.cat;
    });
    list = sorted(list, state.sort);
    fill(grid, list);
    empty.hidden = list.length > 0;
  }

  function press(group, attr, value) {
    group.querySelectorAll('[' + attr + ']').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute(attr) === value));
    });
  }

  var chips = document.querySelector('[data-chips]');
  chips.addEventListener('click', function (event) {
    var b = event.target.closest('[data-cat]');
    if (!b) return;
    state.cat = b.getAttribute('data-cat');
    press(chips, 'data-cat', state.cat);
    render();
  });

  var sortBar = document.querySelector('[data-sort]');
  sortBar.addEventListener('click', function (event) {
    var b = event.target.closest('[data-sort-by]');
    if (!b) return;
    state.sort = b.getAttribute('data-sort-by');
    press(sortBar, 'data-sort-by', state.sort);
    render();
  });

  // ---------- Search screen ----------
  // Tapping the header search box opens a full search screen (back button, search field,
  // popular or recent searches, sort tabs and results that update as the visitor types).
  var POPULAR = ['Keratin Spray', 'Hair Tonic', 'Shampoo', 'Mask', 'Set', 'Aqua Base'];
  var RECENT_KEY = 'chez-kedai-recent';
  var find = document.querySelector('[data-find]');
  var findForm = find.querySelector('[data-find-form]');
  var findInput = findForm.querySelector('input');
  var findClear = find.querySelector('[data-find-clear]');
  var findTips = find.querySelector('[data-find-tips]');
  var findLabel = find.querySelector('[data-find-label]');
  var findSort = find.querySelector('[data-find-sort]');
  var findGrid = find.querySelector('[data-find-grid]');
  var findEmpty = find.querySelector('[data-find-empty]');
  var findCount = find.querySelector('[data-find-count]');
  var findSortBy = 'popular';
  var savedScroll = 0;

  function getRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch (e) { return []; }
  }
  function saveRecent(q) {
    q = q.trim();
    if (q.length < 2) return;
    var list = getRecent().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    list.unshift(q);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 3))); } catch (e) {}
  }

  function drawTips() {
    var recent = getRecent();
    var tips = recent.length ? recent : POPULAR;
    findLabel.textContent = recent.length ? 'Carian terkini' : 'Carian popular';
    findTips.textContent = '';
    tips.forEach(function (text) {
      var b = el('button', 'kd-find__tip', text);
      b.type = 'button';
      b.addEventListener('click', function () {
        findInput.value = text;
        saveRecent(text);
        drawFind();
        findInput.blur();
      });
      findTips.appendChild(b);
    });
  }

  function matches(item, words) {
    var hay = (item.name + ' ' + products[item.id].name + ' ' + item.cat + (item.cat === 'set' ? ' combo jimat' : '')).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function drawFind() {
    var q = findInput.value.trim().toLowerCase();
    var words = q.split(/\s+/).filter(Boolean);
    findClear.hidden = !findInput.value;
    var list = sorted(ITEMS.filter(function (item) { return matches(item, words); }), findSortBy);
    fill(findGrid, list);
    findEmpty.hidden = list.length > 0;
    findCount.textContent = q && list.length ? list.length + ' produk dijumpai' : '';
  }

  function openFind(fromHistory) {
    if (!find.hidden) return;
    savedScroll = window.scrollY;
    document.body.classList.add('is-finding');
    find.hidden = false;
    window.scrollTo(0, 0);
    drawTips();
    drawFind();
    findInput.focus();
    if (!fromHistory) history.pushState({ kdFind: true }, '', '#cari');
  }

  function closeFind(fromHistory) {
    if (find.hidden) return;
    if (!fromHistory && history.state && history.state.kdFind) { history.back(); return; }
    find.hidden = true;
    document.body.classList.remove('is-finding');
    findInput.blur();
    window.scrollTo(0, savedScroll);
    if (location.hash === '#cari') history.replaceState(null, '', location.pathname + location.search);
  }

  // The header box only opens the search screen; the typing happens there
  var searchForm = document.querySelector('[data-search]');
  var searchInput = searchForm.querySelector('input');
  searchInput.readOnly = true;
  searchForm.addEventListener('click', function () { openFind(false); });
  searchInput.addEventListener('focus', function () { openFind(false); });
  searchForm.addEventListener('submit', function (event) { event.preventDefault(); });

  findInput.addEventListener('input', drawFind);
  findForm.addEventListener('submit', function (event) {
    event.preventDefault();
    saveRecent(findInput.value);
    findInput.blur();
  });
  findClear.addEventListener('click', function () {
    findInput.value = '';
    drawFind();
    findInput.focus();
  });
  findSort.addEventListener('click', function (event) {
    var b = event.target.closest('[data-sort-by]');
    if (!b) return;
    findSortBy = b.getAttribute('data-sort-by');
    press(findSort, 'data-sort-by', findSortBy);
    drawFind();
  });
  find.querySelector('[data-find-close]').addEventListener('click', function () { closeFind(false); });
  window.addEventListener('popstate', function () {
    if (history.state && history.state.kdFind) openFind(true); else closeFind(true);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !find.hidden) closeFind(false);
  });
  // Opened straight from a link such as /kedai#cari
  if (location.hash === '#cari') {
    history.replaceState({ kdFind: true }, '', '#cari');
    openFind(true);
  }

  render();

  // ---------- Sticky header: a shadow once the title has scrolled away ----------
  var top = document.querySelector('.kd-top');
  function stuck() { top.classList.toggle('is-stuck', window.scrollY > 60); }
  window.addEventListener('scroll', stuck, { passive: true });
  stuck();

  // ---------- Share and the "more" menu ----------
  var share = document.querySelector('[data-share]');
  share.addEventListener('click', function () {
    var data = { title: 'Kedai Rasmi Chez Professional', url: window.location.href.split('#')[0] };
    if (navigator.share) {
      navigator.share(data).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(data.url).then(function () {
        if (!toast) return;
        toast.textContent = '';
        toast.appendChild(el('span', '', 'Pautan kedai disalin'));
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toast.hidden = true; }, 2500);
      });
    }
  });

  var moreBtn = document.querySelector('[data-more]');
  var menu = document.getElementById('kd-menu');
  function setMenu(open) {
    menu.hidden = !open;
    moreBtn.setAttribute('aria-expanded', String(open));
  }
  moreBtn.addEventListener('click', function (event) {
    event.stopPropagation();
    setMenu(menu.hidden);
  });
  document.addEventListener('click', function (event) {
    if (!menu.hidden && !menu.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !menu.hidden) { setMenu(false); moreBtn.focus(); }
  });
})();
