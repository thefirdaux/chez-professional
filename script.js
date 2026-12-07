/* ---------- Section addresses, e.g. www.chezprofessional.com/aqua-base ---------- */
// Opening one of these addresses (a copied or shared link) goes straight to that section. While the
// visitor scrolls, the address in the browser bar follows the product section on screen, and is / elsewhere.
// _redirects serves the home page at each of these addresses.
var SECTION_LINKS = ['keratin-shampoo-mask', 'keratin-spray', 'hair-tonic', 'aqua-base', 'combos'];
var linkedSection = (function () {
  var name = location.pathname.replace(/^\/+|\/+$/g, '');
  if (SECTION_LINKS.indexOf(name) === -1) return null;
  var section = document.getElementById(name);
  if (!section || location.hash) return section;

  var moved = false; // stop following the section once the visitor scrolls by themselves
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (type) {
    window.addEventListener(type, function () { moved = true; }, { once: true, passive: true });
  });

  // Jump without the page's smooth scrolling: a long smooth scroll (the combos are far down) can be
  // cut short in Safari while pictures load. The header height comes from the page's scroll padding.
  var root = document.documentElement;
  function go() {
    if (moved) return;
    var offset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    var y = Math.max(0, section.getBoundingClientRect().top + window.pageYOffset - offset);
    if (Math.abs(window.pageYOffset - y) < 2) return;
    var smooth = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, y);
    root.style.scrollBehavior = smooth;
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  go();

  // Pictures and fonts can still move the section while they load: keep it in place for a few
  // seconds, until the visitor scrolls themselves
  window.addEventListener('load', go);
  if (window.ResizeObserver) {
    var watcher = new ResizeObserver(go);
    watcher.observe(document.body);
    setTimeout(function () { watcher.disconnect(); }, 4000);
  }
  [300, 1000, 2000].forEach(function (ms) { setTimeout(go, ms); });
  return section;
})();

(function () {
  if (!window.history || !history.replaceState) return;
  var sections = Array.prototype.slice.call(document.querySelectorAll('main > section'));
  if (!sections.length) return;
  var ticking = false;

  function update() {
    ticking = false;
    // The section that covers the line a third of the way down the screen
    var line = window.innerHeight / 3;
    var current = null;
    sections.forEach(function (section) {
      if (section.getBoundingClientRect().top <= line) current = section;
    });
    var path = current && SECTION_LINKS.indexOf(current.id) !== -1 ? '/' + current.id : '/';
    if (path !== location.pathname) history.replaceState(history.state, '', path + location.search);
  }

  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();

/* ---------- Shop, product sheet and cart ---------- */
(function () {
  var CHEZ = window.CHEZ;
  if (!CHEZ || !CHEZ.cart) return;
  var products = CHEZ.products;
  var cart = CHEZ.cart;
  var rm = CHEZ.formatRM;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /** "-32%" for a product with a crossed-out price, or null. Rounded to the nearest whole percent. */
  function discountText(product) {
    if (!product.was || product.was <= product.price) return null;
    return '-' + Math.round((product.was - product.price) / product.was * 100) + '%';
  }

  /** "2.8k terjual di TikTok", with the TikTok mark */
  function soldNode(product, className) {
    var p = el('p', className);
    var icon = el('img');
    icon.src = 'assets/icon-tiktok.svg?v=2c7d9041';
    icon.alt = '';
    icon.width = 14;
    icon.height = 14;
    p.appendChild(icon);
    p.appendChild(document.createTextNode(product.sold + ' terjual di TikTok'));
    return p;
  }

  function priceNode(product, className) {
    var p = el('p', className);
    if (product.was) {
      p.classList.add(className + '--sale');
      p.appendChild(el('s', null, rm(product.was)));
      p.appendChild(document.createTextNode(' '));
      p.appendChild(el('span', null, rm(product.price)));
    } else {
      p.textContent = rm(product.price);
    }
    return p;
  }

  /* Meta Pixel product events (assets/pixel.js); prices in MYR */
  function pixel(name, id) {
    var product = products[id];
    if (!window.chezPixel || !product) return;
    window.chezPixel(name, {
      content_ids: [id],
      content_name: product.name + ' (' + product.size + ')',
      content_type: 'product',
      contents: [{ id: id, quantity: 1 }],
      value: product.price / 100,
      currency: 'MYR'
    });
  }

  /* --- TikTok sold counts in each section's highlight (beside the bottles, under the title) --- */
  document.querySelectorAll('[data-sold]').forEach(function (node) {
    var product = products[node.dataset.sold];
    if (!product || !product.sold) return;
    var line = soldNode(product, 'sold');
    while (line.firstChild) node.appendChild(line.firstChild);
    node.hidden = false;
  });

  /* --- Package cards: each set's price, its bottles' total bought one by one, and the saving --- */
  function alaCarte(set) {
    return (set.parts || []).reduce(function (sum, id) { return sum + products[id].price; }, 0);
  }
  document.querySelectorAll('[data-price-of]').forEach(function (node) {
    var product = products[node.dataset.priceOf];
    if (product) node.textContent = rm(product.price);
  });
  document.querySelectorAll('[data-alacarte-of]').forEach(function (node) {
    var set = products[node.dataset.alacarteOf];
    if (set) node.textContent = rm(alaCarte(set));
  });
  document.querySelectorAll('[data-save-of]').forEach(function (node) {
    var set = products[node.dataset.saveOf];
    var saving = set ? alaCarte(set) - set.price : 0;
    node.textContent = 'Jimat ' + rm(saving).replace(' ', '');
    node.hidden = saving <= 0;
  });

  /* --- Customer stories: the tabs show one product's reviews, or all of them --- */
  document.querySelectorAll('.lp-reviews').forEach(function (section) {
    var row = section.querySelector('.lp-row--reviews');
    var tabs = section.querySelectorAll('.lp-tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var filter = tab.dataset.filter;
        tabs.forEach(function (t) { t.setAttribute('aria-pressed', String(t === tab)); });
        row.querySelectorAll('.lp-review').forEach(function (card) {
          card.hidden = filter !== 'all' && card.dataset.tag !== filter;
        });
        row.scrollLeft = 0;
        row.dispatchEvent(new Event('scroll'));
      });
    });
  });

  /* --- Shop grids, rendered from products.js --- */
  document.querySelectorAll('[data-shop]').forEach(function (list) {
    var ids = CHEZ.shops[list.dataset.shop];
    ids.forEach(function (id, index) {
      var product = products[id];
      // A card left alone on the last row of the 2-column grid is centred, as in the design
      var alone = ids.length % 2 === 1 && index === ids.length - 1;
      var card = el('li', 'shop-card' + (alone ? ' shop-card--alone' : ''));
      var img = el('img', 'shop-card__image');
      img.src = 'assets/products/' + id + '.png';
      img.srcset = 'assets/products/' + id + '.png 400w, assets/products/large/' + id + '.png 900w';
      img.sizes = '(min-width: 768px) 286px, 45vw';
      img.alt = product.name + ', ' + product.size;
      img.loading = 'lazy';
      var media = el('div', 'shop-card__media');
      media.appendChild(img);
      if (discountText(product)) media.appendChild(el('span', 'discount-badge shop-card__badge', discountText(product)));

      var name = el('div', 'shop-card__name');
      name.appendChild(el('h4', null, product.name));
      name.appendChild(el('p', null, product.size));
      if (product.sold) name.appendChild(soldNode(product, 'shop-card__sold'));
      var details = el('div', 'shop-card__details');
      details.appendChild(name);
      details.appendChild(priceNode(product, 'shop-card__price'));

      var buy = el('button', 'shop-card__buy', 'Beli Sekarang');
      buy.type = 'button';
      buy.dataset.product = id;

      var body = el('div', 'shop-card__body');
      body.appendChild(details);
      body.appendChild(buy);
      card.appendChild(media);
      card.appendChild(body);
      list.appendChild(card);
    });
  });

  /* --- Bottom sheets (shared open/close behaviour) --- */
  function bottomSheet(dialog) {
    if (!dialog || typeof dialog.showModal !== 'function') return null;
    var trigger = null;

    function close() {
      if (!dialog.open || dialog.classList.contains('is-closing')) return;
      dialog.classList.add('is-closing');
      var done = function () {
        dialog.classList.remove('is-closing');
        dialog.close();
      };
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) done();
      else setTimeout(done, 200);
    }

    dialog.addEventListener('close', function () {
      if (!document.querySelector('dialog.sheet[open]')) document.documentElement.classList.remove('is-sheet-open');
      if (trigger && document.contains(trigger)) trigger.focus({ preventScroll: true });
    });
    dialog.addEventListener('cancel', function (event) {
      event.preventDefault();
      close();
    });
    dialog.querySelector('.sheet__close').addEventListener('click', close);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) close();
    });

    return {
      open: function (from) {
        trigger = from || null;
        dialog.querySelector('.sheet__panel').scrollTop = 0;
        document.documentElement.classList.add('is-sheet-open');
        dialog.showModal();
      },
      close: close,
      // Close without the slide-out animation, e.g. before opening another sheet
      closeNow: function () { if (dialog.open) dialog.close(); }
    };
  }

  /* --- Toast --- */
  var toast = document.querySelector('.toast');
  var toastTimer;
  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    toast.classList.remove('is-visible');
    void toast.offsetWidth; // restart the animation
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('is-visible');
      toastTimer = setTimeout(function () { toast.hidden = true; }, 250);
    }, 2000);
  }

  /* --- Product sheet --- */
  var productDialog = document.getElementById('product-sheet');
  var productSheet = bottomSheet(productDialog);
  var currentId = null;

  function fillProduct(id) {
    var product = products[id];
    var field = function (name) { return productDialog.querySelector('[data-field="' + name + '"]'); };
    var image = productDialog.querySelector('.sheet__image');
    image.src = 'assets/products/large/' + id + '.png';
    image.alt = product.name + ', ' + product.size;
    field('eyebrow').textContent = product.eyebrow;
    field('name').textContent = product.name;
    field('size').textContent = product.size;
    var sold = field('sold');
    sold.textContent = '';
    if (product.sold) sold.appendChild(soldNode(product, 'sheet__sold-line'));
    sold.hidden = !product.sold;
    field('was').textContent = product.was ? rm(product.was) : '';
    field('price').textContent = rm(product.price);
    field('price').classList.toggle('is-sale', !!product.was);
    field('discount').textContent = discountText(product) || '';
    field('description').textContent = product.description;
    var list = field('highlights');
    list.textContent = '';
    product.highlights.forEach(function (text) { list.appendChild(el('li', null, text)); });
  }

  if (productSheet) {
    document.addEventListener('click', function (event) {
      var button = event.target.closest('.shop-card__buy[data-product], .lp-package [data-product]');
      if (!button) return;
      currentId = button.dataset.product;
      fillProduct(currentId);
      productSheet.open(button);
      pixel('ViewContent', currentId);
    });

    productDialog.querySelector('.sheet__add').addEventListener('click', function () {
      cart.add(currentId, 1);
      pixel('AddToCart', currentId);
      productSheet.close();
      showToast('Ditambah ke troli');
    });

    productDialog.querySelector('.sheet__buy').addEventListener('click', function () {
      cart.add(currentId, 1);
      pixel('AddToCart', currentId);
      window.location.href = 'checkout.html';
    });
  }

  /* --- Cart sheet --- */
  var cartDialog = document.getElementById('cart-sheet');
  var cartSheet = bottomSheet(cartDialog);

  function renderCart() {
    if (!cartDialog) return;
    cartDialog.classList.toggle('is-empty', cart.count() === 0);
    cart.renderList(cartDialog.querySelector('[data-cart-items]'));
    cartDialog.querySelector('[data-cart-subtotal]').textContent = rm(cart.subtotal());
  }

  document.addEventListener('cart:change', renderCart);
  renderCart();

  var cartButton = document.querySelector('.site-header__cart');
  if (cartSheet && cartButton) {
    cartButton.addEventListener('click', function () {
      renderCart();
      cartSheet.open(cartButton);
    });
  }

  /* --- Choose by need: quantity picker, add to cart, the other products and the bag bar --- */
  var rmTight = function (sen) { return rm(sen).replace(' ', ''); };
  document.querySelectorAll('[data-pick-price]').forEach(function (node) {
    var p = products[node.dataset.pickPrice];
    if (p) node.textContent = rmTight(p.price);
  });
  document.querySelectorAll('[data-pick-saving]').forEach(function (node) {
    var p = products[node.dataset.pickSaving];
    node.hidden = !p || !p.was || p.was <= p.price;
    if (!node.hidden) node.textContent = 'Jimat ' + rmTight(p.was - p.price).replace(/^RM/, ''); // "Jimat 13.00" as in Figma 138:1029
  });
  // "3 bundle · dari RM42.00": the cheapest of the product's choices
  document.querySelectorAll('[data-from]').forEach(function (node) {
    var p = products[node.dataset.from];
    if (!p) return;
    var n = Number(node.dataset.options) || 1;
    node.textContent = n > 1 ? n + ' bundle . dari ' + rmTight(p.price) : rmTight(p.price); // as written in Figma 138:1029
  });

  // One quantity picker, used by the main card and by the popup for the other products.
  // `root` holds [data-option] tiles, [data-pick-now|was|off], [data-pick-qty], [data-step] and [data-pick-add].
  function makePicker(root, onAdd) {
    var state = { selected: null, qty: 1 };
    var addButton = root.querySelector('[data-pick-add]');
    function show() {
      // Until a bundle is chosen the price row shows the first one and "Tambah ke troli" stays grey
      // (Figma 200:597: Unselect / Selected)
      var first = root.querySelector('[data-option]');
      var p = products[state.selected || (first && first.dataset.option)];
      if (addButton) addButton.disabled = !state.selected;
      if (!p) return;
      root.querySelectorAll('[data-option]').forEach(function (o) {
        o.setAttribute('aria-checked', String(o.dataset.option === state.selected));
      });
      // "RM 39.00" with the ringgit part large, as in the Figma price row
      var parts = rm(p.price * state.qty).replace(/^RM\s*/, '').split('.');
      var now = root.querySelector('[data-pick-now]');
      now.textContent = '';
      now.appendChild(el('span', 'lp-pick__cur', 'RM'));
      now.appendChild(el('span', 'lp-pick__int', parts[0]));
      now.appendChild(el('span', 'lp-pick__sen', '.' + (parts[1] || '00')));
      now.setAttribute('aria-label', rmTight(p.price * state.qty));
      var was = root.querySelector('[data-pick-was]');
      var off = root.querySelector('[data-pick-off]');
      var hasWas = p.was && p.was > p.price;
      was.hidden = off.hidden = !hasWas;
      if (hasWas) {
        was.textContent = rmTight(p.was * state.qty);
        off.textContent = discountText(p);
      }
      root.querySelector('[data-pick-qty]').textContent = state.qty;
      root.querySelector('[data-step="-1"]').disabled = state.qty <= 1;
    }
    root.addEventListener('click', function (event) {
      var option = event.target.closest('[data-option]');
      var step = event.target.closest('[data-step]');
      if (option && root.contains(option)) { state.selected = option.dataset.option; show(); }
      else if (step && root.contains(step)) { state.qty = Math.min(10, Math.max(1, state.qty + Number(step.dataset.step))); show(); }
      else if (event.target.closest('[data-pick-add]')) {
        if (!state.selected) return;
        cart.add(state.selected, state.qty);
        pixel('AddToCart', state.selected);
        showToast('Ditambah ke troli');
        if (onAdd) onAdd();
      }
    });
    return {
      reset: function (chooseFirst) {
        var firstOption = root.querySelector('[data-option]');
        state.selected = chooseFirst && firstOption ? firstOption.dataset.option : null;
        state.qty = 1;
        show();
      }
    };
  }

  // The main card and the popup both open with 1 botol chosen, as on the Figma page
  var pick = document.querySelector('[data-pick]');
  if (pick) makePicker(pick).reset(true);

  // Home page: Keratin Spray (1 botol) is already in the cart for checkout when the page opens.
  // Once per visit, and only into an empty cart, so a buyer who removes it is not given it back
  if (pick && products['spray-1'] && cart.count() === 0) {
    var seeded = false;
    try { seeded = !!sessionStorage.getItem('chez-default-spray'); } catch (e) { /* ignore */ }
    if (!seeded) {
      cart.add('spray-1', 1);
      try { sessionStorage.setItem('chez-default-spray', '1'); } catch (e) { /* ignore */ }
    }
  }

  /* Popup for the other products: the same picker with that product's 1, 2 and 3 bottle packs */
  var PICK_GROUPS = {
    shampoo: { thumb: 'assets/home/bottle-shampoo.png' },
    mask: { thumb: 'assets/home/bottle-mask.png' },
    tonic: { thumb: 'assets/home/bottle-tonic.png' },
    aqua: { thumb: 'assets/products/aqua-1.png' }
  };
  var pickDialog = document.getElementById('pick-sheet');
  var pickSheet = bottomSheet(pickDialog);
  if (pickSheet) {
    var pickBody = pickDialog.querySelector('[data-pick-sheet]');
    var sheetPicker = makePicker(pickBody, function () { pickSheet.close(); });
    var optionsBox = pickDialog.querySelector('[data-pick-options]');
    document.addEventListener('click', function (event) {
      var button = event.target.closest('[data-pick-group]');
      if (!button || !PICK_GROUPS[button.dataset.pickGroup]) return;
      var key = button.dataset.pickGroup;
      var first = products[key + '-1'];
      if (!first) return;
      pickDialog.querySelector('[data-pick-sheet-image]').src = 'assets/home/sheet/' + key + '-1.jpg';
      pickDialog.querySelector('[data-pick-sheet-image]').alt = first.name;
      pickDialog.querySelector('[data-pick-sheet-name]').textContent = first.name;
      // "280 ml · 2.8k terjual di TikTok", as in Figma 190:300
      var size = /ml/.test(first.size) ? first.size.split(' x ')[0].replace(/(\d)ml/, '$1 ml') : '';
      var meta = [size, first.sold ? first.sold + ' terjual di TikTok' : ''].filter(Boolean).join(' · ');
      var metaNode = pickDialog.querySelector('[data-pick-sheet-meta]');
      metaNode.textContent = meta;
      metaNode.hidden = !meta;
      optionsBox.textContent = '';
      [1, 2, 3].forEach(function (n) {
        var id = key + '-' + n;
        var p = products[id];
        if (!p) return;
        var tile = el('button', 'lp-pick-option');
        tile.type = 'button';
        tile.setAttribute('role', 'radio');
        tile.dataset.option = id;
        var img = el('img');
        img.src = 'assets/home/sheet/' + id + '.jpg'; // grey studio photos, as in Figma 190:300
        img.alt = '';
        img.width = 118;
        img.height = 118;
        tile.appendChild(img);
        tile.appendChild(el('span', 'lp-pick-option__label', n + ' botol'));
        tile.appendChild(el('span', 'lp-pick-option__price', rm(p.price)));
        if (p.was && p.was > p.price) tile.appendChild(el('span', 'lp-pick-option__save', 'Jimat ' + rmTight(p.was - p.price)));
        optionsBox.appendChild(tile);
      });
      sheetPicker.reset(true); // 1 botol chosen from the start, like the main card
      pickSheet.open(button);
      pixel('ViewContent', key + '-1');
    });
  }

  var more = document.querySelector('[data-pick-more]');
  if (more) {
    more.addEventListener('click', function () {
      document.querySelectorAll('.lp-pick-row[data-more]').forEach(function (row) { row.hidden = false; });
      more.setAttribute('aria-expanded', 'true');
      more.hidden = true;
    });
  }

  // Header "Harga" pill: jumps straight to section 11 (#pilih) instead of the page's smooth scroll,
  // so the visitor doesn't watch the whole page slide past
  var priceLink = document.querySelector('.site-header__price');
  var pickSection = document.getElementById('pilih');
  if (priceLink && pickSection) {
    priceLink.addEventListener('click', function (event) {
      event.preventDefault();
      pickSection.scrollIntoView({ behavior: 'instant', block: 'start' });
      if (history.pushState) history.pushState(null, '', '#pilih');
    });
  }

  var bagbar = document.querySelector('[data-bagbar]');
  function renderBagbar() {
    if (!bagbar) return;
    var n = cart.count();
    bagbar.hidden = n === 0;
    document.querySelector('.page').classList.toggle('has-bagbar', n > 0);
    bagbar.querySelector('[data-bagbar-count]').textContent = n + ' item · Jumlah';
    bagbar.querySelector('[data-bagbar-total]').textContent = rmTight(cart.subtotal());
  }
  // Section 12 cart summary box: same numbers as the bag bar
  var summary = document.querySelector('[data-summary]');

  // The floating bag bar steps aside only while the summary box (section 12) is on screen, since
  // that box has its own Checkout button; above it (sections 1–11) and below it (sections 13, 14)
  // the bar shows. Checked on every scroll, so a fast fling or a jump to #cara-order /
  // #soalan-lazim always lands in the right state.
  if (bagbar && summary) {
    var placeBagbar = function () {
      var box = summary.getBoundingClientRect();
      bagbar.classList.toggle('is-away', box.top < window.innerHeight && box.bottom > 0);
    };
    window.addEventListener('scroll', placeBagbar, { passive: true });
    window.addEventListener('resize', placeBagbar);
    window.addEventListener('load', placeBagbar);
    placeBagbar();
  }
  function renderSummary() {
    if (!summary) return;
    var n = cart.count();
    var total = rmTight(cart.subtotal());
    summary.querySelector('[data-summary-count]').textContent = n + ' item dalam troli';
    summary.querySelector('[data-summary-total]').textContent = total;
    summary.querySelector('[data-summary-subtotal]').textContent = total;
    var go = summary.querySelector('[data-summary-checkout]');
    go.classList.toggle('is-empty', n === 0);
    go.textContent = n === 0 ? 'Pilih produk dahulu' : 'Checkout · ' + total;
    go.setAttribute('href', n === 0 ? '#pilih' : 'checkout.html');
  }
  if (summary) {
    document.addEventListener('cart:change', renderSummary);
    renderSummary();
  }

  if (bagbar) {
    document.addEventListener('cart:change', renderBagbar);
    renderBagbar();
    var openCart = bagbar.querySelector('[data-bagbar-open]');
    if (cartSheet) openCart.addEventListener('click', function () { renderCart(); cartSheet.open(openCart); });
  }
})();

/* ---------- "See more" arrow on horizontal scrollers ---------- */
(function () {
  document.querySelectorAll('.carousel, .benefits, .reviews__list, .shop').forEach(function (scroller) {
    // Wrap so the arrow can sit over the scroller's right edge
    var area = document.createElement('div');
    area.className = 'scroll-area';
    scroller.parentNode.insertBefore(area, scroller);
    area.appendChild(scroller);

    var hint = document.createElement('button');
    hint.type = 'button';
    hint.className = 'scroll-hint';
    hint.setAttribute('aria-label', 'Lihat lagi');
    hint.innerHTML = '<img src="assets/icon-see-more.svg?v=a443a171" alt="" width="32" height="32">';
    area.appendChild(hint);

    // Hidden once the row can't scroll any further (or never could)
    function update() {
      var atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
      area.classList.toggle('is-at-end', atEnd);
    }

    hint.addEventListener('click', function () {
      var item = scroller.firstElementChild;
      var step = item ? item.getBoundingClientRect().width : scroller.clientWidth * 0.8;
      scroller.scrollBy({ left: step, behavior: 'smooth' });
    });

    scroller.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    // Images can change the row's width as they load
    scroller.querySelectorAll('img').forEach(function (img) {
      if (!img.complete) img.addEventListener('load', update);
    });
    update();
  });
})();

/* ---------- Dots under the 4-step routine row (apple.com style) ---------- */
// One button per card: the current card's dot is a long pill, and tapping a dot scrolls to its card.
// While the row is on screen the steps play by themselves: the pill fills up over a few seconds, then
// the row moves to the next card (and back to the first after the last). While the visitor swipes the
// row the timer waits; once the swipe settles, it starts again from the card the swipe ended on.
// The round button next to the dots pauses and plays. Visitors who ask for less motion start paused.
(function () {
  var STEP_MS = 5000;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelectorAll('[data-dots-for]').forEach(function (row) {
    var name = row.getAttribute('data-dots-for');
    var dots = document.querySelector('[data-dots="' + name + '"]');
    if (!dots) return;
    var toggle = document.querySelector('[data-autoplay="' + name + '"]');
    var cards = Array.prototype.slice.call(row.children);
    var active = 0;

    var playing = !reduce;   // the visitor's choice (play/pause button)
    var onScreen = false;
    var holding = false;     // true while the visitor is swiping the row
    var elapsed = 0;         // ms spent on the current card
    var last = 0, frame = 0;

    // Scrolls the page makes itself, so they are not taken for the visitor swiping the row
    var autoScrolling = false, autoTimer = 0;
    function scrollToCard(i) {
      var pad = parseFloat(getComputedStyle(row).paddingLeft) || 0;
      var left = row.scrollLeft + cards[i].getBoundingClientRect().left - row.getBoundingClientRect().left - pad;
      autoScrolling = true;
      clearTimeout(autoTimer);
      autoTimer = setTimeout(function () { autoScrolling = false; }, 1200);
      row.scrollTo({ left: left, behavior: reduce ? 'auto' : 'smooth' });
    }

    var buttons = cards.map(function (card, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Langkah ' + (i + 1));
      b.addEventListener('click', function () {
        elapsed = 0;
        setActive(i);
        scrollToCard(i);
      });
      dots.appendChild(b);
      return b;
    });

    function setActive(i) {
      if (i === active && buttons[i].classList.contains('is-active')) return;
      active = i;
      buttons.forEach(function (b, n) {
        var on = n === i;
        b.classList.toggle('is-active', on);
        if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        b.style.removeProperty('--progress');
      });
    }

    // The card whose left edge is nearest the row's left padding
    function cardInView() {
      var edge = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).paddingLeft);
      var best = 0, bestGap = Infinity;
      cards.forEach(function (card, i) {
        var gap = Math.abs(card.getBoundingClientRect().left - edge);
        if (gap < bestGap) { bestGap = gap; best = i; }
      });
      if (row.scrollLeft + row.clientWidth >= row.scrollWidth - 2) best = cards.length - 1;
      return best;
    }

    function tick(now) {
      frame = 0;
      if (!playing || !onScreen) return;
      if (holding) { last = now; frame = window.requestAnimationFrame(tick); return; }
      elapsed += last ? Math.min(now - last, 100) : 0;
      last = now;
      if (elapsed >= STEP_MS) {
        elapsed = 0;
        var next = (active + 1) % cards.length;
        setActive(next);
        scrollToCard(next);
      }
      buttons[active].style.setProperty('--progress', Math.min(elapsed / STEP_MS, 1));
      frame = window.requestAnimationFrame(tick);
    }

    function render() {
      var running = playing && onScreen;
      dots.classList.toggle('is-playing', playing);
      if (toggle) {
        toggle.classList.toggle('is-paused', !playing);
        toggle.setAttribute('aria-label', playing ? 'Jeda tayangan langkah' : 'Main tayangan langkah');
      }
      if (running && !frame) { last = 0; frame = window.requestAnimationFrame(tick); }
      if (!running && frame) { window.cancelAnimationFrame(frame); frame = 0; }
    }

    if (toggle) {
      toggle.hidden = false;
      toggle.addEventListener('click', function () {
        playing = !playing;
        if (playing) { active = cardInView(); elapsed = 0; setActive(active); }
        render();
      });
    }

    // A sideways swipe of the row holds the timer while it moves. When the row comes to rest (it snaps
    // to a card), the steps carry on from that card with a fresh timer. Scrolling the page up or down
    // does not move the row sideways, so it never interrupts the steps.
    var ticking = false, settleTimer = 0, fingerDown = false;
    function settle() {
      clearTimeout(settleTimer);
      if (!holding || fingerDown) return;
      holding = false;
      elapsed = 0;
      setActive(cardInView());
      buttons[active].style.setProperty('--progress', 0);
    }
    row.addEventListener('scroll', function () {
      if (autoScrolling) return;
      holding = true;
      clearTimeout(settleTimer);
      // Safari before 18 has no scrollend: treat a short quiet spell as the end of the swipe
      settleTimer = setTimeout(settle, 180);
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () { ticking = false; setActive(cardInView()); });
    }, { passive: true });
    row.addEventListener('scrollend', function () {
      // the page's own scroll has settled; the next movement is the visitor's
      if (autoScrolling) { clearTimeout(autoTimer); autoScrolling = false; return; }
      settle();
    });
    // A finger held still mid-swipe keeps the hold until it lifts
    row.addEventListener('touchstart', function () { fingerDown = true; }, { passive: true });
    ['touchend', 'touchcancel'].forEach(function (type) {
      row.addEventListener(type, function () {
        fingerDown = false;
        if (holding) { clearTimeout(settleTimer); settleTimer = setTimeout(settle, 180); }
      }, { passive: true });
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { onScreen = e.isIntersecting; render(); });
      }, { threshold: 0.3 }).observe(row);
    } else {
      onScreen = true;
    }

    // Always start at the first step: a reload can bring back where the row was scrolled to
    autoScrolling = true;
    autoTimer = setTimeout(function () { autoScrolling = false; }, 300);
    row.scrollLeft = 0;
    active = -1;
    setActive(0);
    render();
  });
})();

/* ---------- Product video: plays muted and looping only while on screen ---------- */
// Visitors who ask for less motion see the still poster until they press play.
(function () {
  document.querySelectorAll('.lp-instant__video').forEach(function (video) {
    var toggle = video.parentNode.querySelector('.lp-video-toggle');
    var userPaused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function play() { if (!userPaused) { var p = video.play(); if (p) p.catch(function () {}); } }
    function sync() {
      if (!toggle) return;
      toggle.classList.toggle('is-paused', video.paused);
      toggle.setAttribute('aria-label', video.paused ? 'Main video' : 'Jeda video');
    }
    video.addEventListener('play', sync);
    video.addEventListener('pause', sync);
    video.addEventListener('loadeddata', function () { if (toggle) toggle.hidden = false; sync(); });
    if (toggle) toggle.addEventListener('click', function () {
      if (video.paused) { userPaused = false; play(); } else { userPaused = true; video.pause(); }
    });
    if (!('IntersectionObserver' in window)) { play(); return; }
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) play(); else video.pause(); });
    }, { threshold: 0.3 }).observe(video);
  });
})();

/* ---------- Previous / next arrows under the card rows, like apple.com galleries ---------- */
// Each press moves one card; an arrow greys out at its end. Hidden when every card already fits.
(function () {
  document.querySelectorAll('[data-paddles]').forEach(function (nav) {
    var row = document.querySelector('[data-paddles-for="' + nav.dataset.paddles + '"]');
    if (!row) return;
    var prev = nav.querySelector('[data-dir="-1"]');
    var next = nav.querySelector('[data-dir="1"]');
    function step() {
      var cards = row.children;
      if (cards.length < 2) return row.clientWidth;
      return cards[1].getBoundingClientRect().left - cards[0].getBoundingClientRect().left;
    }
    function update() {
      var max = row.scrollWidth - row.clientWidth;
      nav.hidden = max < 2;
      prev.disabled = row.scrollLeft <= 1;
      next.disabled = row.scrollLeft >= max - 1;
    }
    [prev, next].forEach(function (btn) {
      btn.addEventListener('click', function () {
        var smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        row.scrollBy({ left: step() * Number(btn.dataset.dir), behavior: smooth ? 'smooth' : 'auto' });
      });
    });
    row.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  });
})();

/* ---------- Scroll reveal, like apple.com: content fades and rises into place as it comes on screen ---------- */
// Each section's blocks come in one after another; lists and card rows bring their items in
// one by one; the big photos settle from a slight zoom. Runs once per element. Visitors who ask
// for less motion (and browsers without IntersectionObserver) get the page as it is, no hiding.
(function () {
  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var main = document.querySelector('.page--home main');
  if (!main) return;

  // Blocks whose children come in one by one rather than the block as a whole
  var GROUPS = '.lp-perks__grid, .lp-row, .lp-faq__list, .lp-notif-list, .lp-founder__tags';
  // Photos that settle from a slight zoom
  var ZOOM = '.lp-hero__image, .lp-instant__image, .lp-founder__photo';
  var MAX_STEP = 6; // later items wait no longer than the 6th

  var targets = [];
  main.querySelectorAll(':scope > section').forEach(function (section) {
    var i = 0;
    Array.prototype.forEach.call(section.children, function (child) {
      if (child.hidden || child.matches('.visually-hidden')) return;
      if (child.matches(GROUPS)) {
        child.classList.add('reveal-group');
        child.style.setProperty('--reveal-i', Math.min(i, MAX_STEP));
        Array.prototype.forEach.call(child.children, function (item, n) {
          item.style.setProperty('--reveal-n', Math.min(n, MAX_STEP));
        });
      } else {
        child.classList.add('reveal');
        if (child.matches(ZOOM)) child.classList.add('reveal--zoom');
        child.style.setProperty('--reveal-i', Math.min(i, MAX_STEP));
      }
      targets.push(child);
      i++;
    });
  });

  function reveal(el) {
    if (el.classList.contains('is-revealed')) return;
    el.classList.add('is-revealed');
    io.unobserve(el);
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) reveal(e.target); });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
  targets.forEach(function (el) { io.observe(el); });
  document.documentElement.classList.add('has-reveal');

  // Safety net: once scrolling stops, anything already scrolled past is shown, so a very fast
  // fling or a jump (the Harga pill, a #link) never leaves a block blank above the visitor
  var settle;
  window.addEventListener('scroll', function () {
    clearTimeout(settle);
    settle = setTimeout(function () {
      targets.forEach(function (el) {
        if (el.getBoundingClientRect().top < window.innerHeight) reveal(el);
      });
    }, 150);
  }, { passive: true });
})();

/* ---------- Live video: corner preview + full-screen TikTok Live style viewer ---------- */
(function () {
  var pip = document.querySelector('[data-livepip]');
  var viewer = document.getElementById('live-viewer');
  if (!pip || !viewer || typeof viewer.showModal !== 'function') return;
  var CHEZ = window.CHEZ || {};
  var PRODUCT_ID = 'spray-1';
  var pipVideo = pip.querySelector('video');
  var video = viewer.querySelector('[data-live-video]');
  var soundBtn = viewer.querySelector('[data-live-sound]');
  var buyBtn = viewer.querySelector('[data-live-buy]');
  var CLOSED_KEY = 'chez-livepip-closed';
  // Start the muted corner preview. iPhone in Low Power Mode blocks videos that start on their own,
  // so if that happens, try again on the visitor's first tap anywhere on the page.
  function playPip() {
    if (pip.hidden || pip.classList.contains('is-mini') || viewer.open) return;
    pipVideo.muted = true;
    var p = pipVideo.play();
    if (p && p.catch) p.catch(function () { waitForTap(); });
  }
  var waiting = false;
  function waitForTap() {
    if (waiting) return;
    waiting = true;
    var retry = function (e) {
      if (e && e.target && e.target.closest && e.target.closest('[data-live-open]')) return; // opening the viewer plays the big video instead
      waiting = false;
      document.removeEventListener('touchend', retry, true);
      document.removeEventListener('click', retry, true);
      playPip();
    };
    document.addEventListener('touchend', retry, true);
    document.addEventListener('click', retry, true);
  }

  // Price and crossed-out price come from the product catalogue, so they follow any price change
  var product = CHEZ.products && CHEZ.products[PRODUCT_ID];
  if (product && CHEZ.formatRM) {
    // "RM39.00" shown TikTok style: small RM, big ringgit, small sen
    var priceText = CHEZ.formatRM(product.price).replace(/\s/g, '');
    var parts = /^RM(\d[\d,]*)(\.\d\d)?$/.exec(priceText);
    var priceNode = viewer.querySelector('[data-live-price]');
    if (parts) {
      // Figma 243:191: RM 14 · ringgit 21 bold · dot 17 bold · sen 14
      priceNode.textContent = 'RM';
      var big = document.createElement('b');
      big.textContent = parts[1];
      priceNode.appendChild(big);
      var dot = document.createElement('i');
      dot.textContent = '.';
      priceNode.appendChild(dot);
      var sen = document.createElement('span');
      sen.textContent = (parts[2] || '.00').slice(1);
      priceNode.appendChild(sen);
    } else {
      priceNode.textContent = priceText;
    }
    var was = viewer.querySelector('[data-live-was]');
    if (product.was && product.was > product.price) was.textContent = CHEZ.formatRM(product.was).replace(/\s/g, '');
    else was.remove();
  }


  // ✕ on the checkout box hides it; the bag button at the bottom brings it back
  var productBox = viewer.querySelector('[data-live-product]');
  viewer.querySelector('[data-live-hide]').addEventListener('click', function () {
    productBox.classList.add('is-hidden');
  });

  // Corner preview: shows a moment after the page opens. ✕ shrinks it to a small "Live" pill
  // (remembered for this visit); tapping the pill brings the preview back.
  function remember(mini) {
    try { if (mini) sessionStorage.setItem(CLOSED_KEY, '1'); else sessionStorage.removeItem(CLOSED_KEY); } catch (e) {}
  }
  function setMini(mini) {
    pip.classList.toggle('is-mini', mini);
    if (mini) pipVideo.pause();
    else playPip();
  }
  var startMini = false;
  try { startMini = sessionStorage.getItem(CLOSED_KEY) === '1'; } catch (e) {}
  setTimeout(function () {
    pip.hidden = false;
    setMini(startMini);
  }, 1200);
  pip.querySelector('[data-livepip-close]').addEventListener('click', function () {
    setMini(true);
    remember(true);
    pip.querySelector('[data-livepip-reopen]').focus();
  });
  pip.querySelector('[data-livepip-reopen]').addEventListener('click', function () {
    setMini(false);
    remember(false);
    pip.querySelector('[data-live-open]').focus();
  });

  // Review bubbles take turns, like comments in a TikTok Live
  var reviews = viewer.querySelectorAll('[data-live-reviews] li');
  var reviewAt = 0, reviewTimer = null;
  function showReview() {
    reviews.forEach(function (li, i) { li.classList.toggle('is-on', i === reviewAt); });
    if (reviews.length) reviewAt = (reviewAt + 1) % reviews.length;
  }

  // Viewer questions that rise up the video like TikTok Live comments, timed to what the host shows
  // Questions are sample viewers; rows marked 'review' are real 5-star TikTok Shop reviews (masked names as on TikTok)
  var CHAT = [
    [1.5, 'nurul.ain', 'Rambut saya memang kering & kembang 😭'],
    [5, 'aisyah_92', 'Macam mana nak pakai spray ni Chez?'],
    [9.5, 'farah.hanim', 'Oh kena shake dulu baru spray 👌'],
    [12, 'mira_zul', 'Kalau terkena kulit kepala okay ke?'],
    [18.5, 'syaz.rina', 'Saya blow kejap je, lepas tu kembang balik 😩'],
    [22.5, 'G**i ♊** N**t', 'Kali ke-2 beli. Rambut lebih lembut & terlindung walaupun kerap guna hair dryer.', 'review'],
    [28.5, 'hafiz.k', 'Boleh spray sebelum iron rambut?'],
    [32, 'y**🦋', 'Guna sebelum & lepas straightener, rambut memang jadi lembut.', 'review'],
    [35, 'qis.rahman', 'Jadi ni heat protector sekali la? 🔥'],
    [41.5, 'liyana.m', 'Ada protein sekali, best!'],
    [45, 'dayana_', 'Spray ni berminyak tak?'],
    [50, '🐻**ི', 'Keratin spray ni best sangat, wangi macam dekat hair salon!', 'review'],
    [54, 'amir.danial', 'Water base, patut cepat serap 👍'],
    [59, 'ain_sofea', 'Rambut nipis pun dapat volume ke?'],
    [62, 'i**.', 'Baru 2 hari pakai, rambut dah mula lembut walaupun selalu blow.', 'review'],
    [65, 'iza.hani', 'Magic product 😍'],
    [68, 'nadia.rs', 'Rutin Chez macam mana? Shampoo dulu ke?'],
    [72, 'M**a', 'Lepas guna shampoo ni rambut lembut, senang diurus, rasa ringan.', 'review'],
    [76, 'ekin.ahmad', 'Mask terus, tak payah conditioner? Noted 📝'],
    [79, '💕**💕', 'Mask ni buat rambut keriting & kembang saya lembut dan senang urus.', 'review'],
    [82.5, 'sya_irah', 'Mask lagi bagus dari conditioner? Nak try!'],
    [85, 'fatin.z', 'Combo mask dengan keratin spray ada lagi tak?'],
    [88, '𝐒**𝐨 ♏**', 'Dah habis 4 botol, memang best keratin spray ni.', 'review']
  ];
  var CHAT_COLORS = ['#f6a36b', '#8fc7ff', '#b9e48c', '#ffb3c7', '#d3b3ff', '#ffd66b'];
  var chatList = viewer.querySelector('[data-live-chat]');
  var chatShown = -1;
  function mk(tag, cls, text) { var n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; }
  function chatItem(c, i) {
    var li = mk('li', 'lp-live__chat-item');
    var dot = mk('span', 'lp-live__chat-avatar', c[1].charAt(0).toUpperCase());
    dot.style.background = CHAT_COLORS[i % CHAT_COLORS.length];
    var body = mk('span', 'lp-live__chat-body');
    var name = mk('b', 'lp-live__chat-name', c[1]);
    if (c[3] === 'review') {
      li.className += ' is-review';
      name.appendChild(mk('span', 'lp-live__chat-badge', '★★★★★ Pembeli TikTok Shop'));
    }
    body.appendChild(name);
    body.appendChild(mk('span', 'lp-live__chat-text', c[2]));
    li.appendChild(dot); li.appendChild(body);
    return li;
  }
  function syncChat() {
    if (!chatList) return;
    var t = video.currentTime || 0, upTo = -1;
    for (var i = 0; i < CHAT.length; i++) if (CHAT[i][0] <= t) upTo = i;
    if (upTo === chatShown) return;
    if (upTo < chatShown) { chatList.textContent = ''; chatShown = -1; } // video looped back to the start
    for (var k = chatShown + 1; k <= upTo; k++) chatList.appendChild(chatItem(CHAT[k], k));
    while (chatList.children.length > 4) chatList.removeChild(chatList.firstChild);
    chatShown = upTo;
  }
  if (chatList) video.addEventListener('timeupdate', syncChat);

  function open() {
    if (viewer.open) return;
    if (!isNaN(pipVideo.currentTime) && pipVideo.currentTime > 0) video.currentTime = pipVideo.currentTime;
    pipVideo.pause();
    viewer.showModal();
    viewer.focus(); // keep focus on the page itself, so iPhone draws no ring around the X
    document.documentElement.classList.add('is-live-open');
    video.muted = false;
    soundBtn.hidden = true;
    video.play().catch(function () {
      // Some browsers won't play with sound straight away: play muted and offer a tap for sound
      // (unless the viewer was closed while the video was still loading)
      if (!viewer.open) return;
      video.muted = true;
      soundBtn.hidden = false;
      video.play().catch(function () {});
    });
    showReview();
    if (reviews.length > 1) reviewTimer = setInterval(showReview, 4000);
    if (window.chezPixel && product) window.chezPixel('ViewContent', { content_ids: [PRODUCT_ID], content_name: product.name + ' (live video)', content_type: 'product', value: product.price / 100, currency: 'MYR' });
  }

  function close() {
    if (viewer.open) viewer.close();
  }
  viewer.addEventListener('close', function () {
    video.pause();
    clearInterval(reviewTimer);
    document.documentElement.classList.remove('is-live-open');
    playPip();
  });

  document.querySelectorAll('[data-live-open]').forEach(function (b) { b.addEventListener('click', open); });
  viewer.querySelectorAll('[data-live-close]').forEach(function (b) { b.addEventListener('click', close); });

  soundBtn.addEventListener('click', function () {
    video.muted = false;
    soundBtn.hidden = true;
    video.play().catch(function () {});
  });
  // Tap on the video: one tap pauses or plays; a quick second tap (double tap) sends a heart
  // where the finger was, like TikTok, and leaves the video playing
  var hearts = viewer.querySelector('[data-live-hearts]');
  // Love bar in the host pill: every like that lands fills the bar a little; at 10 it pulses and
  // starts again. The count shows TikTok style (15.2K). The viewer's own likes are kept on this device.
  var likesBox = viewer.querySelector('[data-live-likes]');
  var likesCount = viewer.querySelector('[data-live-likes-count]');
  var meterHeart = viewer.querySelector('[data-live-meter-heart]');
  var meterFill = viewer.querySelector('[data-live-meter-fill]');
  var LIKES_BASE = 15236;
  var myLikes = 0;
  var METER_FULL = 500; // likes to fill the love bar once; then it starts again
  try { myLikes = parseInt(localStorage.getItem('chez-live-likes'), 10) || 0; } catch (e) {}
  function compact(n) {
    if (n < 1000) return String(n);
    if (n < 1000000) return (Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'K';
    return (Math.floor(n / 100000) / 10).toFixed(1).replace(/\.0$/, '') + 'M';
  }
  function showLikes() {
    var total = LIKES_BASE + myLikes;
    if (likesCount) likesCount.textContent = compact(total);
    if (likesBox) likesBox.setAttribute('aria-label', total.toLocaleString('en-US') + ' suka');
  }
  showLikes();
  // How full the love bar is: this viewer's likes towards the next 500 (a full bar stays full for a moment)
  function showFill() {
    if (!meterFill) return;
    var part = myLikes % METER_FULL;
    meterFill.style.width = (part === 0 && myLikes > 0 ? 100 : part / METER_FULL * 100) + '%';
  }
  showFill();
  function restart(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
  }
  function addLike() {
    myLikes++;
    try { localStorage.setItem('chez-live-likes', String(myLikes)); } catch (e) {}
    showLikes();
    showFill();
    var full = myLikes % METER_FULL === 0;
    restart(meterHeart, full ? 'is-full' : 'is-bump');
  }
  // While the viewer sends likes the love bar takes the place of the '4.8 · 12.0k sold' line,
  // and the line comes back 2.5 seconds after the last like lands
  var meterTimer = null;
  function showMeter() {
    if (!likesBox) return;
    likesBox.classList.add('is-on');
    likesBox.parentNode.classList.add('is-liking');
    clearTimeout(meterTimer);
    meterTimer = setTimeout(function () {
      likesBox.classList.remove('is-on');
      likesBox.parentNode.classList.remove('is-liking');
      if (myLikes % METER_FULL === 0 && meterFill) meterFill.style.width = '0%';
    }, 3600);
  }
  // Where the love bar's heart is, relative to the viewer
  function meterPoint(box) {
    showMeter();
    if (!meterHeart) return { x: 40, y: 40 };
    var r = meterHeart.getBoundingClientRect();
    return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
  }
  // TikTok LIVE style likes: chunky 3D stickers (a tile, a gem, a smile and a heart, our own designs)
  // tumble out where the finger was with a burst of confetti, and one more sticker floats up
  // the right-hand side. Colours are set once in a hidden <svg> of gradients.
  var NS = 'http://www.w3.org/2000/svg';
  var defs = document.createElementNS(NS, 'svg');
  defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true');
  defs.style.position = 'absolute';
  defs.innerHTML = '<defs>' +
    '<linearGradient id="lk-cyan" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5ff2f5"/><stop offset="1" stop-color="#2d7dff"/></linearGradient>' +
    '<linearGradient id="lk-violet" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8f86ff"/><stop offset="1" stop-color="#4b35e6"/></linearGradient>' +
    '<linearGradient id="lk-pink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6fb1"/><stop offset="1" stop-color="#c13cff"/></linearGradient>' +
    '<linearGradient id="lk-red" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7a9c"/><stop offset="1" stop-color="#fe2c55"/></linearGradient>' +
    '</defs>';
  hearts.appendChild(defs);
  var GLYPH_HEART = 'M24 33s-8.5-5.2-8.5-11.2a4.6 4.6 0 0 1 8.5-2.5 4.6 4.6 0 0 1 8.5 2.5C32.5 27.8 24 33 24 33z';
  // Each sticker: a darker copy underneath (the 3D edge) and the coloured face on top
  var STICKERS = [
    // rounded tile with a heart
    '<rect x="9" y="11" width="32" height="32" rx="8" fill="#e8337f"/><rect x="6" y="6" width="32" height="32" rx="8" fill="url(#lk-cyan)"/><path transform="translate(-2 -3)" d="' + GLYPH_HEART + '" fill="#1f56d8"/>',
    // gem with a heart
    '<path d="M27 8l15 9-4 19-14 7-14-7-4-19z" fill="#2f22a8" transform="translate(2 3)"/><path d="M24 5l15 9-4 19-11 7-11-7-4-19z" fill="url(#lk-violet)"/><path transform="translate(0 -3)" d="' + GLYPH_HEART + '" fill="#2b1c9c"/>',
    // circle with a smile
    '<circle cx="26" cy="27" r="17" fill="#8423c9"/><circle cx="23" cy="23" r="17" fill="url(#lk-pink)"/><path d="M14 21h18a9 9 0 0 1-18 0z" fill="#7a14b5"/>',
    // plain heart
    '<path transform="translate(2 3) scale(1.7) translate(-10 -10.5)" d="' + GLYPH_HEART + '" fill="#b5123c"/><path transform="scale(1.7) translate(-10 -10.5)" d="' + GLYPH_HEART + '" fill="url(#lk-red)"/>'
  ];
  var CONFETTI = ['#ff4f9a', '#ffd43b', '#5ab8ff', '#ff8fc1', '#7ee0ff'];
  function rand(min, max) { return min + Math.random() * (max - min); }
  function sticker(left, top, cls, size) {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('class', cls);
    svg.innerHTML = STICKERS[Math.floor(Math.random() * STICKERS.length)];
    svg.style.left = left + 'px';
    svg.style.top = top + 'px';
    svg.style.setProperty('--size', size + 'px');
    hearts.appendChild(svg);
    svg.addEventListener('animationend', function () { svg.remove(); });
    return svg;
  }
  function confetti(left, top) {
    var dot = document.createElement('i');
    dot.className = 'lp-live__like-dot';
    dot.style.left = left + 'px';
    dot.style.top = top + 'px';
    dot.style.background = CONFETTI[Math.floor(Math.random() * CONFETTI.length)];
    var a = Math.random() * Math.PI * 2, d = rand(40, 95);
    dot.style.setProperty('--dx', (Math.cos(a) * d).toFixed(0) + 'px');
    dot.style.setProperty('--dy', (Math.sin(a) * d - 30).toFixed(0) + 'px');
    dot.style.setProperty('--d', rand(4.5, 8).toFixed(0) + 'px');
    hearts.appendChild(dot);
    dot.addEventListener('animationend', function () { dot.remove(); });
  }
  function tumble(el) {
    el.style.setProperty('--rx', rand(-50, 50).toFixed(0) + 'deg');
    el.style.setProperty('--ry', rand(-60, 60).toFixed(0) + 'deg');
    el.style.setProperty('--rz', rand(-35, 35).toFixed(0) + 'deg');
  }
  function popHeart(x, y) {
    var box = viewer.getBoundingClientRect();
    var left = x - box.left, top = y - box.top;
    // 2 or 3 stickers in a cluster around the finger
    // ...then shrink and fly up into the love bar's heart
    var target = meterPoint(box);
    var count = 2 + Math.floor(Math.random() * 2);
    for (var i = 0; i < count; i++) {
      var sx = left + rand(-28, 28), sy = top + rand(-24, 16);
      var s = sticker(sx, sy, 'lp-live__like', Math.round(rand(49, 68)));
      tumble(s);
      s.style.setProperty('--px', rand(-30, 30).toFixed(0) + 'px');
      s.style.setProperty('--py', rand(-50, -20).toFixed(0) + 'px');
      s.style.setProperty('--tx', (target.x - sx).toFixed(0) + 'px');
      s.style.setProperty('--ty', (target.y - sy).toFixed(0) + 'px');
      s.style.animationDelay = (i * 0.07).toFixed(2) + 's';
    }
    for (var c = 0; c < 8; c++) confetti(left + rand(-10, 10), top + rand(-10, 10));
    // and one small sticker floats up the right-hand side
    var anchor = viewer.querySelector('.lp-live__product:not([hidden])') || viewer.querySelector('.lp-live__bar');
    var from = anchor ? anchor.getBoundingClientRect().top - box.top - 20 : box.height - 160;
    var r = sticker(box.width - rand(36, 56), from, 'lp-live__like-rise', Math.round(rand(27, 36)));
    tumble(r);
    r.style.setProperty('--sway', rand(-30, 10).toFixed(0) + 'px');
    // the like counts when the first sticker reaches the bar
    setTimeout(addLike, 1050);
  }
  var lastTap = 0, tapTimer = null;
  video.addEventListener('click', function (event) {
    var now = Date.now();
    if (now - lastTap < 300) {
      clearTimeout(tapTimer);
      tapTimer = null;
      popHeart(event.clientX, event.clientY);
      if (video.paused) video.play().catch(function () {});
      lastTap = now; // keep tapping fast for more hearts
      return;
    }
    lastTap = now;
    tapTimer = setTimeout(function () {
      tapTimer = null;
      // A single tap mutes or unmutes; the live keeps playing
      video.muted = !video.muted;
      soundBtn.hidden = !video.muted;
      if (video.paused) video.play().catch(function () {});
    }, 300);
  });
  video.addEventListener('dblclick', function (event) { event.preventDefault(); });

  var share = viewer.querySelector('[data-live-share]');
  share.addEventListener('click', function () {
    var url = location.origin + location.pathname;
    if (navigator.share) {
      navigator.share({ title: 'Chez Professional Keratin Spray', url: url }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () {
        share.setAttribute('aria-label', 'Pautan disalin');
        share.classList.add('is-copied');
        setTimeout(function () { share.classList.remove('is-copied'); share.setAttribute('aria-label', 'Kongsi'); }, 1600);
      });
    }
  });

  // Buy opens the bottom popup (Figma 260:1192): pick 1, 2 or 3 bottles, then Buy Now goes to checkout
  var sheet = viewer.querySelector('[data-live-sheet]');
  var sheetBackdrop = viewer.querySelector('[data-live-sheet-close]');
  var sheetOpts = viewer.querySelectorAll('[data-live-option]');
  var chosen = 'spray-1';
  function rmParts(node, sen) {
    var text = CHEZ.formatRM(sen).replace(/\s/g, '');
    var m = /^RM(\d[\d,]*)(\.\d\d)?$/.exec(text);
    node.textContent = 'RM';
    if (!m) { node.textContent = text; return; }
    var big = document.createElement('b'); big.textContent = m[1]; node.appendChild(big);
    var dot = document.createElement('i'); dot.textContent = '.'; node.appendChild(dot);
    var cents = document.createElement('span'); cents.textContent = (m[2] || '.00').slice(1); node.appendChild(cents);
  }
  function choose(id) {
    var p = CHEZ.products && CHEZ.products[id];
    if (!p || !CHEZ.formatRM) return;
    chosen = id;
    sheetOpts.forEach(function (b) { b.setAttribute('aria-checked', b.dataset.liveOption === id ? 'true' : 'false'); });
    viewer.querySelector('[data-live-sheet-img]').src = 'assets/home/live/' + id + '.jpg';
    rmParts(viewer.querySelector('[data-live-sheet-price]'), p.price);
    var off = viewer.querySelector('[data-live-sheet-off]');
    var was = viewer.querySelector('[data-live-sheet-was]');
    var save = viewer.querySelector('[data-live-sheet-save]');
    var hasWas = p.was && p.was > p.price;
    off.hidden = was.hidden = !hasWas;
    if (hasWas) {
      off.textContent = '-' + Math.round((1 - p.price / p.was) * 100) + '%';
      was.textContent = CHEZ.formatRM(p.was).replace(/\s/g, '');
    }
    // Grey tag: the RM3 HELLOCHEZ voucher from the shop list (amount from products.js)
    var voucherOff = CHEZ.voucherDiscount ? CHEZ.voucherDiscount('HELLOCHEZ', p.price) : 0;
    save.hidden = !voucherOff;
    if (voucherOff) save.textContent = CHEZ.formatRM(voucherOff).replace(/\s/g, '').replace(/\.00$/, '') + ' OFF';
  }
  sheetOpts.forEach(function (b) { b.addEventListener('click', function () { choose(b.dataset.liveOption); }); });

  // The same popup serves every product that comes in 1, 2 or 3 bottles (Figma 304:1182)
  var FAMILIES = {
    spray: { pin: 1, live: true, name: 'Leave In Keratin Spray', size: '135ml' },
    shampoo: { pin: 2, name: 'Keratin Treatment Shampoo', size: '280ml' },
    mask: { pin: 3, name: 'Keratin Treatment Mask', size: '280ml' },
    tonic: { pin: 4, name: 'Root Booster Hair Tonic', size: '135ml' }
  };
  var family = 'spray';
  function setFamily(key) {
    var f = FAMILIES[key];
    if (!f) return;
    family = key;
    chosen = key + '-1';
    viewer.querySelector('[data-live-sheet-pin]').textContent = f.pin;
    viewer.querySelector('[data-live-sheet-live]').hidden = !f.live;
    viewer.querySelector('[data-live-sheet-name]').textContent = f.name + ' \u00b7 ' + f.size;
    sheet.setAttribute('aria-label', 'Pilih ' + f.name);
    sheetOpts.forEach(function (b, i) {
      var id = key + '-' + (i + 1);
      b.dataset.liveOption = id;
      b.querySelector('img').src = 'assets/home/live/' + id + '.jpg';
      b.querySelector('[data-live-opt-ml]').textContent = f.size.replace('ml', ' ml');
    });
    viewer.querySelectorAll('.lp-live__zoom-slide img').forEach(function (img, i) {
      img.src = 'assets/home/live/' + key + '-' + (i + 1) + '-large.jpg?v=2';
      img.alt = 'Chez Professional ' + f.name + ', ' + (i + 1) + ' botol';
    });
    viewer.querySelector('[data-live-zoom-name]').textContent = f.name;
  }
  // mode 'cart' (Figma 304:1186): the same popup with an Add to Cart button instead of Buy Now
  var sheetMode = 'buy';
  function openSheet(key, mode) {
    sheetMode = mode === 'cart' ? 'cart' : 'buy';
    sheet.classList.toggle('is-cart', sheetMode === 'cart');
    var buyNow = viewer.querySelector('[data-live-sheet-buy]');
    buyNow.textContent = sheetMode === 'cart' ? 'Add to Cart' : 'Buy Now';
    buyNow.disabled = false;
    if (typeof key === 'string' && key !== family) setFamily(key);
    else if (typeof key === 'string') chosen = key + '-1';
    choose(chosen);
    // keep the grey X (36px above the popup) clear of the host / Visit Shop pills
    var pills = viewer.querySelector('.lp-live__pills');
    if (pills) {
      var room = viewer.getBoundingClientRect().bottom - pills.getBoundingClientRect().bottom - 12 - 36;
      sheet.style.maxHeight = Math.max(room, 300) + 'px';
    }
    sheet.hidden = sheetBackdrop.hidden = false;
    requestAnimationFrame(function () { viewer.classList.add('is-sheet-open'); });
  }
  function closeSheet() {
    viewer.classList.remove('is-sheet-open');
    setTimeout(function () { if (!viewer.classList.contains('is-sheet-open')) sheet.hidden = sheetBackdrop.hidden = true; }, 300);
  }
  buyBtn.addEventListener('click', function () { openSheet('spray'); });
  sheetBackdrop.addEventListener('click', closeSheet);
  viewer.querySelector('[data-live-sheet-x]').addEventListener('click', closeSheet);

  // Expand icon on an option opens its photo full screen (Figma 276:1317); swipe for the other two
  var zoom = viewer.querySelector('[data-live-zoom]');
  var zoomTrack = viewer.querySelector('[data-live-zoom-track]');
  var zoomCount = viewer.querySelector('[data-live-zoom-count]');
  var zoomCap = viewer.querySelector('[data-live-zoom-cap]');
  var zoomTotal = zoomTrack.children.length;
  function zoomLabel(i) {
    zoomCount.textContent = (i + 1) + '/' + zoomTotal;
    zoomCap.textContent = FAMILIES[family].size + ' \u00b7 ' + (i + 1) + (i ? ' bottles' : ' bottle');
  }
  function openZoom(i) {
    zoom.hidden = false;
    zoomTrack.scrollLeft = i * zoomTrack.clientWidth;
    zoomLabel(i);
    viewer.querySelector('[data-live-zoom-x]').focus({ preventScroll: true });
  }
  function closeZoom() { zoom.hidden = true; }
  zoomTrack.addEventListener('scroll', function () {
    var w = zoomTrack.clientWidth;
    if (w) zoomLabel(Math.max(0, Math.min(zoomTotal - 1, Math.round(zoomTrack.scrollLeft / w))));
  }, { passive: true });
  viewer.querySelector('[data-live-zoom-x]').addEventListener('click', closeZoom);
  sheetOpts.forEach(function (b, i) {
    var icon = b.querySelector('.lp-live__opt-zoom');
    if (!icon) return;
    icon.addEventListener('click', function (e) { e.stopPropagation(); openZoom(i); });
  });
  viewer.addEventListener('cancel', function (e) { if (!zoom.hidden) { e.preventDefault(); closeZoom(); } });
  viewer.addEventListener('close', closeZoom);
  viewer.addEventListener('close', function () { viewer.classList.remove('is-sheet-open'); sheet.hidden = sheetBackdrop.hidden = true; });
  var sheetBuy = viewer.querySelector('[data-live-sheet-buy]');
  sheetBuy.addEventListener('click', function () {
    var p = CHEZ.products && CHEZ.products[chosen];
    if (!CHEZ.cart || !p || sheetBuy.disabled) return;
    CHEZ.cart.add(chosen, 1);
    if (window.chezPixel) window.chezPixel('AddToCart', { content_ids: [chosen], content_name: p.name + ' (' + p.size + ')', content_type: 'product', contents: [{ id: chosen, quantity: 1 }], value: p.price / 100, currency: 'MYR' });
    if (sheetMode !== 'cart') { location.href = 'checkout.html'; return; }
    // Add to Cart: stay on the Live page, say it was added, then go back to the shop list
    sheetBuy.textContent = 'Ditambah ke troli \u2713';
    sheetBuy.disabled = true;
    setTimeout(function () {
      closeSheet();
      setTimeout(openShop, 320);
    }, 700);
  });

  // Shopping bag opens the shop list from the bottom (Figma 248:472): every product, with real prices
  var shop = viewer.querySelector('[data-live-shop]');
  var shopBackdrop = viewer.querySelector('[data-live-shop-close]');
  var shopList = viewer.querySelector('[data-live-shop-list]');
  var shopEmpty = viewer.querySelector('[data-live-shop-empty]');
  var SHOP_ITEMS = [
    { id: 'spray-1', cat: 'ala', title: '[Ala Carte] Leave In Keratin Spray', img: 'spray.jpg', live: true },
    { id: 'shampoo-1', cat: 'ala', title: '[Ala Carte] Keratin Treatment Shampoo', img: 'shampoo.jpg' },
    { id: 'mask-1', cat: 'ala', title: '[Ala Carte] Keratin Treatment Mask', img: 'mask.jpg' },
    { id: 'tonic-1', cat: 'ala', title: '[Ala Carte] Root Booster Hair Tonic', img: 'tonic.jpg' },
    { id: 'keratin-set', cat: 'combo', title: '[Combo 1] Keratin Treatment Combo', img: 'keratin-set.jpg' },
    { id: 'scalp-set', cat: 'combo', title: '[Combo 2] Scalp Treatment Combo', img: 'scalp-set.jpg' },
    { id: 'full-set', cat: 'combo', title: '[Combo 3] Routine Treatment Combo', img: 'full-set.jpg' }
  ];
  // "N products" on Visit Shop and the bag badge: the products in this shop list
  var liveProducts = viewer.querySelector('[data-live-products]');
  if (liveProducts) liveProducts.textContent = SHOP_ITEMS.length + ' products';
  viewer.querySelector('[data-live-products-count]').textContent = SHOP_ITEMS.length;
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function graphFor(off) {
    var steps = [25, 32, 33, 35];
    var best = steps.reduce(function (a, b) { return Math.abs(b - off) < Math.abs(a - off) ? b : a; });
    return 'assets/home/live/shop/g' + best + '.svg';
  }
  function addToCart(id) {
    var p = CHEZ.products[id];
    CHEZ.cart.add(id, 1);
    if (window.chezPixel) window.chezPixel('AddToCart', { content_ids: [id], content_name: p.name + ' (' + p.size + ')', content_type: 'product', contents: [{ id: id, quantity: 1 }], value: p.price / 100, currency: 'MYR' });
  }
  var shopBuilt = false;
  function buildShop() {
    if (shopBuilt || !CHEZ.products || !CHEZ.formatRM) return;
    shopBuilt = true;
    SHOP_ITEMS.forEach(function (item, i) {
      var p = CHEZ.products[item.id];
      if (!p) return;
      var li = el('li', 'lp-live__store-item');
      li.dataset.cat = item.cat;
      li.dataset.name = item.title.toLowerCase();
      var thumb = el('div', 'lp-live__store-thumb' + (item.contain ? ' is-contain' : ''));
      var img = el('img');
      img.src = item.src || ('assets/home/live/shop/' + item.img);
      img.alt = '';
      img.width = 110; img.height = 110;
      img.loading = 'lazy'; img.decoding = 'async';
      thumb.appendChild(img);
      thumb.appendChild(el('span', 'lp-live__store-pin', String(i + 1)));
      if (item.live) {
        var live = el('span', 'lp-live__sheet-live');
        var bars = el('i', 'lp-live__bars');
        bars.appendChild(el('b')); bars.appendChild(el('b')); bars.appendChild(el('b'));
        live.appendChild(bars);
        live.appendChild(document.createTextNode('LIVE now'));
        thumb.appendChild(live);
      }
      li.appendChild(thumb);

      var info = el('div', 'lp-live__store-info');
      var top = el('div', 'lp-live__store-text');
      var titleEl = el('p', 'lp-live__store-title', item.title);
      titleEl.dataset.title = item.title;
      top.appendChild(titleEl);
      if (p.sold) top.appendChild(el('p', 'lp-live__store-sold', p.sold + ' sold'));
      var hasWas = p.was && p.was > p.price;
      if (hasWas) top.appendChild(el('s', 'lp-live__store-was', CHEZ.formatRM(p.was).replace(/\s/g, '')));
      info.appendChild(top);

      var row = el('div', 'lp-live__store-row');
      var deal = el('div', 'lp-live__store-deal');
      var off = hasWas ? Math.round((1 - p.price / p.was) * 100) : 0;
      if (off) {
        var g = el('img', 'lp-live__store-graph');
        g.src = graphFor(off); g.alt = ''; g.width = 30; g.height = 39;
        deal.appendChild(g);
      }
      var priceBox = el('div', 'lp-live__store-pricebox');
      if (off) priceBox.appendChild(el('span', 'lp-live__store-off', '-' + off + '%'));
      var price = el('p', 'lp-live__price lp-live__store-price');
      rmParts(price, p.price);
      priceBox.appendChild(price);
      deal.appendChild(priceBox);
      row.appendChild(deal);

      var actions = el('div', 'lp-live__store-actions');
      var add = el('button', 'lp-live__store-add');
      add.type = 'button';
      add.setAttribute('aria-label', 'Tambah ' + item.title.replace(/^\[[^\]]+\]\s*/, '') + ' ke troli');
      var addImg = el('img'); addImg.src = 'assets/home/live/shop/addcart.svg'; addImg.alt = ''; addImg.width = 32; addImg.height = 32;
      add.appendChild(addImg);
      add.addEventListener('click', function () {
        var famKey = item.id.replace(/-\d+$/, '');
        if (FAMILIES[famKey]) { closeShop(); openSheet(famKey, 'cart'); return; }
        addToCart(item.id);
        add.classList.remove('is-added'); void add.offsetWidth; add.classList.add('is-added');
        setTimeout(function () { add.classList.remove('is-added'); }, 1200);
      });
      var buy = el('button', 'lp-live__store-buy', 'Buy');
      buy.type = 'button';
      buy.addEventListener('click', function () {
        var fam = item.id.replace(/-\d+$/, '');
        if (FAMILIES[fam]) { closeShop(); openSheet(fam); return; }
        addToCart(item.id);
        location.href = 'checkout.html';
      });
      actions.appendChild(add);
      actions.appendChild(buy);
      row.appendChild(actions);
      info.appendChild(row);
      li.appendChild(info);
      shopList.appendChild(li);
    });
  }

  var shopFilter = 'all';
  var shopQuery = viewer.querySelector('[data-live-shop-query]');
  // Mark the typed words inside a product name (safe: builds text nodes, never HTML strings)
  function highlightTitle(node, words) {
    if (!node) return;
    var text = node.dataset.title;
    node.textContent = '';
    if (!words.length) { node.textContent = text; return; }
    var lower = text.toLowerCase();
    var hit = new Array(text.length + 1).join('0').split('');
    words.forEach(function (w) {
      var at = lower.indexOf(w);
      while (at !== -1) { for (var k = at; k < at + w.length; k++) hit[k] = '1'; at = lower.indexOf(w, at + w.length); }
    });
    var i = 0;
    while (i < text.length) {
      var j = i;
      while (j < text.length && hit[j] === hit[i]) j++;
      var part = text.slice(i, j);
      if (hit[i] === '1') node.appendChild(el('mark', 'lp-live__store-hit', part));
      else node.appendChild(document.createTextNode(part));
      i = j;
    }
  }
  function applyShopFilter() {
    var words = shopQuery.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;
    Array.prototype.forEach.call(shopList.children, function (li) {
      var ok = (shopFilter === 'all' || li.dataset.cat === shopFilter) &&
        words.every(function (w) { return li.dataset.name.indexOf(w) !== -1; });
      li.hidden = !ok;
      if (ok) shown++;
      highlightTitle(li.querySelector('.lp-live__store-title'), words);
    });
    shopEmpty.hidden = shown > 0;
  }
  viewer.querySelectorAll('[data-live-shop-filter]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      shopFilter = chip.dataset.liveShopFilter;
      viewer.querySelectorAll('[data-live-shop-filter]').forEach(function (c) { c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'); });
      applyShopFilter();
    });
  });
  var findRow = viewer.querySelector('[data-live-shop-find]');
  var searchBtn = viewer.querySelector('[data-live-shop-search]');
  searchBtn.addEventListener('click', function () {
    var open = findRow.hidden;
    findRow.hidden = !open;
    searchBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) shopQuery.focus();
    else { shopQuery.value = ''; applyShopFilter(); }
  });
  shopQuery.addEventListener('input', applyShopFilter);
  viewer.querySelector('[data-live-shop-more]').addEventListener('click', function () {
    var shareBtn = viewer.querySelector('[data-live-share]');
    if (shareBtn) shareBtn.click();
  });

  // Voucher: HELLOCHEZ (RM3 off, products.js) is applied at checkout once claimed; a daily offer, the timer counts to midnight Malaysia time
  var VOUCHER = 'HELLOCHEZ';
  var claimBtn = viewer.querySelector('[data-live-voucher-claim]');
  var voucherTime = viewer.querySelector('[data-live-voucher-time]');
  function showClaimed() {
    var claimed = false;
    try { claimed = sessionStorage.getItem('chez-voucher') === VOUCHER; } catch (e) { /* ignore */ }
    claimBtn.textContent = claimed ? 'Claimed' : 'Claim';
    claimBtn.disabled = claimed;
  }
  claimBtn.addEventListener('click', function () {
    try { sessionStorage.setItem('chez-voucher', VOUCHER); } catch (e) { /* ignore */ }
    showClaimed();
  });
  var voucherTimer = null;
  function tickVoucher() {
    // Counts to midnight Malaysia time (UTC+8) whatever the phone's time zone; the voucher starts again each day
    var DAY = 86400;
    var myNow = Math.floor(Date.now() / 1000) + 8 * 3600;
    var left = DAY - (myNow % DAY);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    voucherTime.textContent = pad(Math.floor(left / 3600)) + ':' + pad(Math.floor(left % 3600 / 60)) + ':' + pad(left % 60);
  }

  function openShop() {
    buildShop();
    showClaimed();
    tickVoucher();
    clearInterval(voucherTimer);
    voucherTimer = setInterval(tickVoucher, 1000);
    var pills = viewer.querySelector('.lp-live__pills');
    if (pills) {
      var room = viewer.getBoundingClientRect().bottom - pills.getBoundingClientRect().bottom - 12 - 36;
      shop.style.maxHeight = Math.max(room, 320) + 'px';
    }
    shop.hidden = shopBackdrop.hidden = false;
    requestAnimationFrame(function () { viewer.classList.add('is-shop-open'); });
  }
  function closeShop() {
    viewer.classList.remove('is-shop-open');
    clearInterval(voucherTimer);
    setTimeout(function () { if (!viewer.classList.contains('is-shop-open')) shop.hidden = shopBackdrop.hidden = true; }, 300);
  }
  viewer.querySelector('.lp-live__bag').addEventListener('click', function (event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    openShop();
  }, true);
  shopBackdrop.addEventListener('click', closeShop);
  viewer.querySelector('[data-live-shop-x]').addEventListener('click', closeShop);
  viewer.addEventListener('close', function () { viewer.classList.remove('is-shop-open'); clearInterval(voucherTimer); shop.hidden = shopBackdrop.hidden = true; });
})();

// Chez Professional AI chat, TikTok style. It opens from "Tanya kami tentang produk" in the live viewer,
// and from the round chat button under the floating live video on the page (same chat, its own window).
// No paid AI service: each question is matched against the answer library below, in the browser.
(function () {
  var viewer = document.getElementById('live-viewer');
  if (!viewer) return;
  var WHATSAPP = 'https://wa.me/601159500464';

  // Price of a product from products.js, e.g. 'RM39' (or 'RM39.90')
  function rm(id) {
    var p = window.CHEZ && window.CHEZ.products[id];
    if (!p) return '';
    var v = p.price / 100;
    return 'RM' + (v % 1 ? v.toFixed(2) : v);
  }

  /*
   * ANSWER LIBRARY. To add a question: add a line to ANSWERS.
   * `q` is a list of word groups. The answer is used when the question holds at least one word
   * from EVERY group; when several answers fit, the one with the most groups wins (then the higher one).
   * Short words (3 letters or less) must appear as a whole word; longer ones may start a word.
   */
  var W = {
    spray: ['spray', 'semburan', 'sembur', 'leave in', 'leave-in', 'leavein'],
    shampoo: ['shampoo', 'syampu', 'sampu', 'syampoo', 'shampu'],
    mask: ['mask', 'masker', 'conditioner', 'kondisioner'],
    tonic: ['tonic', 'tonik', 'root booster', 'booster'],
    aqua: ['aqua', 'wax', 'gel', 'pomade', 'styling'],
    set: ['set', 'combo', 'pakej', 'bundle', 'package', 'lengkap'],
    price: ['harga', 'berapa', 'brp', 'hrg', 'price', 'mahal', 'murah', 'rm'],
    how: ['cara', 'guna', 'pakai', 'apply', 'camne', 'macam mana', 'mcm mana', 'macamana', 'mcmana', 'bagaimana', 'kali', 'langkah', 'step', 'rutin'],
    dry: ['kering', 'kembang', 'frizz', 'kusut', 'mengerbang', 'kasar', 'keras', 'kusam', 'tak lembut'],
    damage: ['rosak', 'bleach', 'peluntur', 'warna', 'color', 'colour', 'dye', 'bercabang', 'patah', 'rapuh', 'highlight', 'rebonding', 'rebond'],
    fall: ['gugur', 'luruh', 'rontok', 'botak', 'nipis', 'tumbuh', 'hair loss', 'hairloss', 'jarang'],
    scalp: ['kulit kepala', 'scalp', 'gatal', 'kelemumur', 'dandruff', 'berminyak', 'minyak', 'lemau'],
    heat: ['haba', 'panas', 'blow', 'dryer', 'pengering', 'iron', 'straight', 'pelurus', 'curl', 'catok', 'hair dryer'],
    ship: ['pos', 'postage', 'shipping', 'penghantaran', 'hantar', 'sampai', 'courier', 'kurier', 'delivery', 'caj pos', 'j&t'],
    east: ['sabah', 'sarawak', 'labuan', 'kk', 'kuching', 'miri', 'sandakan', 'tawau'],
    abroad: ['singapore', 'singapura', 'brunei', 'luar negara', 'oversea', 'international'],
    pay: ['bayar', 'bayaran', 'payment', 'fpx', 'duitnow', 'cod', 'online banking', 'kad', 'card', 'transfer', 'debit', 'kredit'],
    voucher: ['voucher', 'baucar', 'diskaun', 'discount', 'promo', 'kod', 'code', 'potongan', 'offer'],
    track: ['track', 'tracking', 'jejak', 'status', 'belum sampai', 'tak sampai', 'parcel', 'nombor pesanan'],
    halal: ['halal', 'jakim'],
    ingr: ['bahan', 'ingredient', 'kandungan', 'formula', 'sls', 'paraben', 'sulfate', 'sulfat'],
    reg: ['kkm', 'daftar', 'berdaftar', 'lulus', 'notifikasi', 'original', 'ori', 'tiruan', 'palsu', 'selamat'],
    special: ['mengandung', 'pregnant', 'hamil', 'menyusu', 'bersalin', 'pantang', 'bayi', 'baby', 'budak', 'kanak', 'anak', 'alahan', 'alergi', 'allergy', 'sensitif'],
    men: ['lelaki', 'men', 'laki', 'suami', 'abang'],
    hijab: ['tudung', 'hijab', 'bertudung'],
    result: ['hasil', 'result', 'nampak', 'berkesan', 'effect', 'kesan', 'berapa lama', 'cepat'],
    diff: ['beza', 'berbeza', 'difference', 'compare', 'banding', 'lebih bagus', 'mana satu', 'pilih'],
    order: ['order', 'beli', 'pesan', 'tempah', 'checkout', 'nak ambil', 'cara beli'],
    rinse: ['bilas', 'rinse', 'basuh'],
    size: ['ml', 'saiz', 'size', 'tahan', 'habis', 'isi', 'besar'],
    hello: ['hai', 'hi', 'hello', 'helo', 'assalamualaikum', 'salam', 'hey', 'selamat pagi', 'selamat petang'],
    thanks: ['terima kasih', 'thanks', 'thank', 'tq', 'ty', 'tenkiu'],
    human: ['admin', 'staff', 'whatsapp', 'wa', 'call', 'telefon', 'hubungi', 'contact', 'cakap dengan orang']
  };

  var ANSWERS = [
    // Prices
    { q: [W.price, W.spray], a: function () { return 'Leave In Keratin Spray 135ml: ' + rm('spray-1') + ' sebotol (harga asal RM52). Beli 2 botol ' + rm('spray-2') + ', 3 botol ' + rm('spray-3') + '. Harga belum termasuk pos 😊'; } },
    { q: [W.price, W.shampoo], a: function () { return 'Keratin Treatment Shampoo 280ml: ' + rm('shampoo-1') + ' sebotol. 2 botol ' + rm('shampoo-2') + ', 3 botol ' + rm('shampoo-3') + '. Harga belum termasuk pos.'; } },
    { q: [W.price, W.mask], a: function () { return 'Keratin Treatment Mask 280ml: ' + rm('mask-1') + ' sebotol. 2 botol ' + rm('mask-2') + ', 3 botol ' + rm('mask-3') + '. Harga belum termasuk pos.'; } },
    { q: [W.price, W.tonic], a: function () { return 'Root Booster Hair Tonic 135ml: ' + rm('tonic-1') + ' sebotol. 2 botol ' + rm('tonic-2') + ', 3 botol ' + rm('tonic-3') + '. Harga belum termasuk pos.'; } },
    { q: [W.price, W.aqua], a: function () { return 'Aqua Base Styling Hydration: ' + rm('aqua-1') + ' seunit, 2 unit ' + rm('aqua-2') + ', 3 unit ' + rm('aqua-3') + '.'; } },
    { q: [W.price, W.set], a: function () { return 'Set yang ada:\n• Keratin Treatment Set (shampoo + mask + spray): ' + rm('keratin-set') + '\n• Scalp Treatment Set (shampoo + mask + hair tonic): ' + rm('scalp-set') + '\n• Pakej Lengkap 4 Langkah (semua 4 produk): ' + rm('full-set') + '\nLebih jimat daripada beli satu-satu 👍'; } },
    { q: [W.price], a: function () { return 'Harga sebotol:\n• Keratin Spray Leave In 135ml: ' + rm('spray-1') + '\n• Keratin Treatment Shampoo 280ml: ' + rm('shampoo-1') + '\n• Keratin Treatment Mask 280ml: ' + rm('mask-1') + '\n• Root Booster Hair Tonic 135ml: ' + rm('tonic-1') + '\n• Pakej Lengkap 4 Langkah: ' + rm('full-set') + '\nBeli lebih banyak botol, lebih jimat.'; } },

    // Which product
    { q: [W.heat, W.spray], a: 'Boleh! Sembur Keratin Spray sebelum blow dry, iron atau curl. Ia membantu melindungi rambut daripada haba dan buat rambut lebih mudah digayakan 🔥' },
    { q: [W.order, W.how], a: 'Cara beli: tekan ikon beg di bawah, pilih produk dan bilangan botol, tekan Buy, isi alamat, kemudian bayar dengan FPX atau DuitNow QR. Resit dihantar ke emel anda 🛍️' },
    { q: [W.diff, W.shampoo, W.mask], a: 'Shampoo untuk membersih dan menambah kelembapan. Mask pula rawatan lebih mendalam selepas shampoo, untuk membaiki rambut rosak akibat haba dan pewarna serta mengawal rambut kembang. Paling baik guna kedua-duanya 👌' },
    { q: [W.diff], a: 'Ringkasnya:\n• Shampoo: bersih dan lembapkan\n• Mask: baiki rambut rosak, kurangkan kembang\n• Hair Tonic: segarkan kulit kepala, suburkan akar\n• Keratin Spray: lembap, lindungi daripada haba, tak perlu bilas\nCeritakan masalah rambut anda, saya cadangkan yang sesuai 😊' },
    { q: [W.dry], a: function () { return 'Untuk rambut kering dan kembang, cuba Keratin Treatment Set (shampoo + mask + spray), ' + rm('keratin-set') + '. Kalau nak mula dengan satu produk, Keratin Spray ' + rm('spray-1') + ': sembur, terus rasa lebih lembut dan mudah diurus ✨'; } },
    { q: [W.damage], a: function () { return 'Untuk rambut rosak akibat peluntur, pewarna atau haba, Keratin Treatment Mask membantu menggantikan protein keratin dan mengurangkan rambut patah dan bercabang. Lebih lengkap dengan Keratin Treatment Set, ' + rm('keratin-set') + '.'; } },
    { q: [W.fall], a: function () { return 'Untuk akar rambut, cuba Root Booster Hair Tonic (' + rm('tonic-1') + '): ada ginseng, biotin dan mentol untuk menyuburkan akar dan menyegarkan kulit kepala. Atau Scalp Treatment Set ' + rm('scalp-set') + '. Kalau rambut gugur teruk, sebaiknya jumpa doktor ya.'; } },
    { q: [W.scalp], a: 'Root Booster Hair Tonic membantu menyegarkan kulit kepala dengan ginseng, biotin dan mentol. Shampoo kami juga tanpa SLS dan paraben, lembut pada kulit kepala. Kalau gatal atau kelemumur teruk, sebaiknya jumpa doktor.' },
    { q: [W.heat], a: 'Ya, Leave In Keratin Spray membantu melindungi rambut daripada haba pengering dan pelurus rambut. Sembur sebelum blow dry atau iron 🔥' },
    { q: [W.hijab], a: 'Sesuai untuk yang bertudung 🧕 Hair Tonic membantu kulit kepala kekal segar sepanjang hari walaupun di bawah tudung, dan Keratin Spray buat rambut lembut tanpa perlu bilas.' },
    { q: [W.men], a: 'Boleh, produk Chez Professional sesuai untuk lelaki dan perempuan. Aqua Base pula untuk gaya rambut kemas dengan pegangan kuat.' },
    { q: [W.special], a: 'Untuk keadaan ini (mengandung, menyusu, kanak-kanak atau kulit sensitif), saya tak dapat pastikan. Sila tanya pasukan kami di ' + WHATSAPP + ' atau rujuk doktor dahulu ya.' },
    { q: [W.result], a: 'Keratin Spray: ramai pelanggan rasa rambut lebih lembut terus selepas disembur. Untuk produk lain, hasil berbeza ikut keadaan rambut, jadi guna secara konsisten dalam rutin 4 langkah.' },

    // How to use
    { q: [W.how, W.spray], a: 'Cara guna Keratin Spray: sembur pada rambut (paling sesuai rambut yang masih lembap), sikat supaya rata, kemudian blow dry atau gaya seperti biasa. Tak perlu bilas ✨' },
    { q: [W.rinse, W.spray], a: 'Keratin Spray tak perlu bilas. Sembur terus pada rambut dan gayakan.' },
    { q: [W.how, W.shampoo], a: 'Keratin Treatment Shampoo ialah langkah 1. Basahkan rambut, sapu dan urut perlahan pada rambut dan kulit kepala, kemudian bilas. Sila ikut juga arahan pada label botol.' },
    { q: [W.how, W.mask], a: 'Keratin Treatment Mask ialah langkah 2, selepas shampoo. Sapu dari batang hingga hujung rambut, biarkan seketika, kemudian bilas. Sila ikut juga arahan pada label botol.' },
    { q: [W.how, W.tonic], a: 'Root Booster Hair Tonic ialah langkah 3. Sapukan pada kulit kepala dan urut perlahan supaya meresap. Sila ikut juga arahan pada label botol.' },
    { q: [W.how, W.aqua], a: 'Aqua Base: ambil sedikit, ratakan pada rambut dan bentukkan gaya. Ia berasaskan air, jadi mudah dicuci dengan air sahaja.' },
    { q: [W.how], a: 'Rutin 4 langkah Chez Professional:\n1. Keratin Treatment Shampoo: bersihkan dan lembapkan\n2. Keratin Treatment Mask: pulihkan rambut rosak\n3. Root Booster Hair Tonic: untuk kulit kepala dan akar rambut\n4. Leave In Keratin Spray: sembur, tak perlu bilas, terus gayakan' },
    { q: [W.rinse], a: 'Shampoo dan mask perlu dibilas. Keratin Spray pula tak perlu bilas: sembur dan terus gayakan.' },

    // Product facts
    { q: [W.halal], a: 'Untuk status halal, sila semak dengan pasukan kami di ' + WHATSAPP + ' ya, mereka akan sahkan.' },
    { q: [W.ingr, W.tonic], a: 'Root Booster Hair Tonic mengandungi ginseng, biotin dan mentol. Untuk senarai bahan penuh, sila tanya pasukan kami di ' + WHATSAPP },
    { q: [W.ingr], a: 'Shampoo dan Mask kami tanpa SLS dan tanpa paraben. Spray diperkaya protein keratin, Hair Tonic ada ginseng, biotin dan mentol. Untuk senarai bahan penuh, sila tanya pasukan kami di ' + WHATSAPP },
    { q: [W.reg], a: 'Leave In Keratin Spray berdaftar dengan nombor notifikasi NOT250500223K. Untuk produk lain, pasukan kami boleh beri nombornya di ' + WHATSAPP },
    { q: [W.size], a: 'Saiz botol: Shampoo dan Mask 280ml, Keratin Spray dan Hair Tonic 135ml.' },

    // Orders and shipping
    { q: [W.ship, W.east], a: 'Pos ke Sabah, Sarawak dan Labuan: RM15 satu pesanan, sampai dalam 3 hingga 7 hari bekerja 📦' },
    { q: [W.east], a: 'Ya, kami hantar ke Sabah, Sarawak dan Labuan. Pos RM15 satu pesanan, 3 hingga 7 hari bekerja.' },
    { q: [W.abroad], a: 'Buat masa ini kami hanya hantar dalam Malaysia. Singapura dan Brunei akan dibuka tidak lama lagi.' },
    { q: [W.ship], a: 'Kos pos satu kadar setiap pesanan:\n• Semenanjung: RM6 (1 hingga 3 hari bekerja)\n• Sabah, Sarawak, Labuan: RM15 (3 hingga 7 hari bekerja)\nPesanan dipos dalam 1 hingga 2 hari bekerja selepas bayaran disahkan, melalui J&T Express.' },
    { q: [W.pay], a: 'Bayaran online melalui FPX (online banking) atau DuitNow QR, diproses oleh CHIP. Caj pemprosesan RM1 setiap pesanan. Buat masa ini tiada COD.' },
    { q: [W.voucher], a: 'Guna kod HELLOCHEZ semasa checkout untuk potongan RM3 🎉' },
    { q: [W.track], a: 'Pesanan dipos dalam 1 hingga 2 hari bekerja selepas bayaran disahkan. Untuk semak status pesanan, WhatsApp pasukan kami dengan nombor pesanan anda: ' + WHATSAPP },
    { q: [W.order], a: 'Cara beli: tekan ikon beg di bawah, pilih produk dan bilangan botol, tekan Buy, isi alamat, kemudian bayar dengan FPX atau DuitNow QR. Resit dihantar ke emel anda 🛍️' },

    // A product on its own
    { q: [W.set], a: function () { return 'Set yang ada:\n• Keratin Treatment Set (shampoo + mask + spray): ' + rm('keratin-set') + '\n• Scalp Treatment Set (shampoo + mask + hair tonic): ' + rm('scalp-set') + '\n• Pakej Lengkap 4 Langkah: ' + rm('full-set'); } },
    { q: [W.spray], a: function () { return 'Leave In Keratin Spray 135ml (' + rm('spray-1') + '): kelembapan berpanjangan, perlindungan haba dan tambahan keratin. Tak perlu bilas, sembur dan terus gayakan ✨'; } },
    { q: [W.shampoo], a: function () { return 'Keratin Treatment Shampoo 280ml (' + rm('shampoo-1') + '): tanpa SLS dan paraben, meningkatkan kelembapan dan memperbaiki struktur rambut.'; } },
    { q: [W.mask], a: function () { return 'Keratin Treatment Mask 280ml (' + rm('mask-1') + '): melembapkan rambut kering secara mendalam, membaiki kerosakan akibat peluntur, pewarna dan haba, dan melicinkan rambut kembang.'; } },
    { q: [W.tonic], a: function () { return 'Root Booster Hair Tonic 135ml (' + rm('tonic-1') + '): dengan ginseng, biotin dan mentol untuk menyuburkan akar rambut dan menyegarkan kulit kepala.'; } },
    { q: [W.aqua], a: function () { return 'Aqua Base Styling Hydration (' + rm('aqua-1') + '): pegangan kuat untuk gaya kemas, berasaskan air dan mudah dibilas.'; } },

    // Small talk
    { q: [W.human], a: 'Boleh chat terus dengan pasukan kami di WhatsApp: ' + WHATSAPP },
    { q: [W.thanks], a: 'Sama-sama! 🥰 Ada apa-apa lagi yang nak ditanya?' },
    { q: [W.hello], a: 'Hai! 👋 Nak tahu tentang harga, cara guna, atau produk yang sesuai untuk rambut anda?' }
  ];
  var UNKNOWN = 'Maaf, saya belum ada jawapan untuk soalan itu 🙏 Pasukan kami boleh bantu di ' + WHATSAPP + '\nAtau cuba tanya tentang harga, cara guna, masalah rambut atau kos pos.';

  function clean(text) {
    return ' ' + String(text).toLowerCase().replace(/[^a-z0-9&\s-]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }
  function has(text, word) {
    return text.indexOf(' ' + word + (word.length <= 3 ? ' ' : '')) >= 0;
  }
  function answerFor(question) {
    var text = clean(question);
    var best = null;
    ANSWERS.forEach(function (entry) {
      var fits = entry.q.every(function (group) { return group.some(function (w) { return has(text, w); }); });
      if (fits && (!best || entry.q.length > best.q.length)) best = entry;
    });
    if (!best) return UNKNOWN;
    return typeof best.a === 'function' ? best.a() : best.a;
  }

  // One chat window: `host` is the dialog it lives in, `trigger` the button that opens it.
  // `own` = the dialog belongs to the chat alone (the page chat), so opening/closing the chat opens/closes it.
  function mount(host, trigger, own) {
    var panel = host.querySelector('[data-live-ai]');
    var backdrop = host.querySelector('[data-live-ai-close]');
    if (!trigger || !panel || !backdrop) return;
    var log = panel.querySelector('[data-live-ai-log]');
    var chips = panel.querySelector('[data-live-ai-chips]');
    var form = panel.querySelector('[data-live-ai-form]');
    var input = panel.querySelector('[data-live-ai-input]');
    var send = form.querySelector('.lp-live__ai-send');

    // Text with web links made tappable
    function fill(node, text) {
      node.textContent = '';
      String(text).split(/(https?:\/\/[^\s)]+)/).forEach(function (part, i) {
        if (i % 2) {
          var a = document.createElement('a');
          a.href = part; a.target = '_blank'; a.rel = 'noopener';
          a.textContent = /wa\.me/.test(part) ? 'WhatsApp kami' : part;
          node.appendChild(a);
        } else if (part) node.appendChild(document.createTextNode(part));
      });
    }
    function bubble(role, text) {
      var li = document.createElement('li');
      li.className = 'lp-live__ai-msg lp-live__ai-msg--' + (role === 'user' ? 'me' : 'bot');
      var p = document.createElement('p');
      li.appendChild(p);
      if (text != null) fill(p, text);
      log.appendChild(li);
      log.scrollTop = log.scrollHeight;
      return p;
    }

    var busy = false;
    function askBot(text) {
      text = String(text || '').trim();
      if (!text || busy) return;
      busy = true;
      send.disabled = true;
      chips.hidden = true;
      bubble('user', text);
      var p = bubble('bot', null);
      p.className = 'lp-live__ai-typing';
      p.innerHTML = '<i></i><i></i><i></i>';
      p.setAttribute('aria-label', 'Sedang menaip');
      // A short "typing" pause, like a person answering
      setTimeout(function () {
        p.className = '';
        p.removeAttribute('aria-label');
        fill(p, answerFor(text));
        busy = false;
        send.disabled = !input.value.trim();
        chips.hidden = false;
        log.scrollTop = log.scrollHeight;
      }, 700 + Math.random() * 500);
    }

    function greet() {
      if (log.children.length) return;
      bubble('bot', 'Hai! 👋 Saya pembantu AI Chez Professional. Tanya apa saja tentang Keratin Spray, shampoo, mask, hair tonic, harga atau penghantaran.');
    }
    function open() {
      var pills = host.querySelector('.lp-live__pills');
      if (pills) {
        var room = host.getBoundingClientRect().bottom - pills.getBoundingClientRect().bottom - 12;
        panel.style.maxHeight = Math.max(room, 360) + 'px';
      }
      greet();
      if (own && !host.open) host.showModal();
      panel.hidden = backdrop.hidden = false;
      requestAnimationFrame(function () { host.classList.add('is-ai-open'); });
    }
    function close() {
      host.classList.remove('is-ai-open');
      input.blur();
      setTimeout(function () {
        if (host.classList.contains('is-ai-open')) return;
        panel.hidden = backdrop.hidden = true;
        if (own && host.open) host.close();
      }, 300);
    }

    trigger.addEventListener('click', function (event) {
      event.preventDefault();
      open();
    });
    backdrop.addEventListener('click', close);
    panel.querySelector('[data-live-ai-x]').addEventListener('click', close);
    host.addEventListener('close', function () { host.classList.remove('is-ai-open'); panel.hidden = backdrop.hidden = true; });
    chips.addEventListener('click', function (event) {
      var b = event.target.closest('button');
      if (b) askBot(b.textContent);
    });
    input.addEventListener('input', function () { send.disabled = busy || !input.value.trim(); });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var text = input.value;
      input.value = '';
      send.disabled = true;
      askBot(text);
    });
  }

  mount(viewer, viewer.querySelector('[data-live-ask]'), false);

  // Page chat: a copy of the same chat window in its own dialog, opened by the button under the floating live video
  var pageChat = document.getElementById('page-chat');
  var chatBtn = document.querySelector('[data-chat-open]');
  var srcPanel = viewer.querySelector('[data-live-ai]');
  var srcBackdrop = viewer.querySelector('[data-live-ai-close]');
  if (pageChat && chatBtn && srcPanel && srcBackdrop && typeof pageChat.showModal === 'function') {
    pageChat.appendChild(srcBackdrop.cloneNode(true));
    pageChat.appendChild(srcPanel.cloneNode(true));
    // Esc closes the dialog straight away; the chat slides away with it
    pageChat.addEventListener('cancel', function (event) {
      event.preventDefault();
      pageChat.querySelector('[data-live-ai-x]').click();
    });
    mount(pageChat, chatBtn, true);
  } else if (chatBtn) {
    chatBtn.hidden = true;
  }
})();
