/*
 * Admin: list paid orders, book couriers through EasyParcel (the AWB is the shipping label)
 * and mark orders shipped.
 * Data comes from /api/admin/orders, which only answers once the admin has signed in.
 */
(function () {
  var view = 'all'; // the Orders tab: all, unpaid, paid (to ship), shipped, completed or cancelled
  var orders = [];
  var selected = {}; // order id → true, for booking couriers and printing AWBs in one go
  // Back to the top of the page. On phones the body is the scroller (admin.css), on computers the window
  function pageTop() { window.scrollTo(0, 0); document.body.scrollTop = 0; }
  var easyparcel = { enabled: false, demo: false };
  var COUNTRY_NAMES = { SG: 'Singapore', BN: 'Brunei' }; // Malaysia is left off addresses
  var list = document.querySelector('[data-orders]');
  var message = document.querySelector('[data-message]');
  var app = document.querySelector('[data-app]');
  var loginScreen = document.querySelector('[data-login-screen]');
  var loginForm = document.querySelector('[data-login]');
  var passwordToggle = document.querySelector('[data-toggle-password]');
  var loginError = document.querySelector('[data-login-error]');
  var logoutButton = document.querySelector('[data-logout]');
  var sectionsNav = document.querySelector('[data-sections]');

  function rm(sen) {
    return 'RM ' + (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatDate(iso) {
    return iso ? new Date(iso).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  }

  function addressLines(order) {
    return [order.address1, order.address2, order.postcode + ' ' + order.city, order.state, COUNTRY_NAMES[order.country]].filter(Boolean);
  }

  // The phone design (phone.js): on a phone, and always for a packer. It draws the pages itself and uses this file's
  // orders, booking, printing and dialogs through the bridge at the end of this file.
  var phone = window.ChezPhone;
  var person = null; // who is signed in: { username, name, role, email }
  function isPacker() { return Boolean(person) && person.role === 'packer'; }

  function showMessage(text) {
    if (phone.on) phone.say(text);
    message.textContent = text;
    message.hidden = !text;
  }

  function request(url, method, body) {
    return fetch(url, {
      method: method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var error = new Error(data.error || 'Something went wrong (' + res.status + ').');
          error.status = res.status;
          throw error;
        }
        return data;
      });
    });
  }

  function api(method, body) {
    return request('/api/admin/orders' + (method === 'GET' ? '?status=all' : ''), method, body);
  }

  function showLogin(error) {
    document.body.classList.add('is-signed-out');
    app.hidden = true;
    logoutButton.hidden = true;
    sectionsNav.hidden = true;
    loginScreen.hidden = false;
    loginError.textContent = error || '';
    loginError.hidden = !error;
    loginForm.classList.toggle('has-error', Boolean(error));
    showMessage('');
    phone.login(error);
    if (phone.on) return;
    (loginForm.elements.username.value ? loginForm.elements.password : loginForm.elements.username).focus();
  }

  function showApp() {
    document.body.classList.remove('is-signed-out');
    loginScreen.hidden = true;
    loginForm.reset();
    setPasswordVisible(false);
    app.hidden = false;
    logoutButton.hidden = false;
    sectionsNav.hidden = false;
    showPerson();
    if (!isPacker()) setTimeout(loadNotifications, 0);
    if (pendingLink) {
      var link = pendingLink;
      pendingLink = null;
      setTimeout(function () { openFromLink(link); }, 0);
    }
  }
  var pendingLink = null; // a notification's link, opened after sign-in

  // The name and role at the bottom of the sidebar. The owner keeps the one in the page until they save a name
  function showPerson() {
    if (!person || (person.role === 'owner' && !person.name)) return;
    var name = person.name || person.username;
    document.querySelector('.account__name').textContent = name;
    document.querySelector('.account__role').textContent = person.role === 'owner' ? 'Store owner' : person.role.charAt(0).toUpperCase() + person.role.slice(1);
    document.querySelector('.account__avatar').textContent = name.split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase();
  }

  // Who is signed in decides what opens: the phone design loads the orders first, a computer the dashboard
  function enter() {
    return request('/api/admin/account', 'GET').then(function (data) {
      person = data.user;
      if (phone.on || isPacker()) return load();
      showSection('dashboard');
    }, handleError);
  }

  function setPasswordVisible(visible) {
    loginForm.elements.password.type = visible ? 'text' : 'password';
    passwordToggle.setAttribute('aria-pressed', String(visible));
    passwordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    passwordToggle.querySelector('img').src = visible ? '/admin/icon-eye-off.svg' : '/admin/icon-eye.svg';
  }

  // Typing again clears the red wrong-password state
  loginForm.addEventListener('input', function () {
    if (!loginForm.classList.contains('has-error')) return;
    loginForm.classList.remove('has-error');
    loginError.hidden = true;
  });
  passwordToggle.addEventListener('click', function () {
    setPasswordVisible(loginForm.elements.password.type === 'password');
    loginForm.elements.password.focus();
  });

  function handleError(error) {
    if (error.status === 401) showLogin();
    else showMessage(error.message);
  }

  var searchInput = document.querySelector('[data-search]');

  var STATUS = {
    toShip: { title: 'Order to fulfill', chip: 'To Ship' },
    shipped: { title: 'Shipped order', chip: 'Shipped', done: true },
    pending: { title: 'Waiting for payment', chip: 'Awaiting Payment' },
    failed: { title: 'Payment not completed', chip: 'Failed' }
  };

  function statusOf(order) {
    if (order.status === 'paid') return order.shipped_at ? STATUS.shipped : STATUS.toShip;
    return order.status === 'pending' ? STATUS.pending : STATUS.failed;
  }

  function itemCount(order) {
    return order.items.reduce(function (sum, line) { return sum + line.qty; }, 0);
  }

  function itemText(line) {
    return line.qty + ' x ' + line.name + ' (' + line.size + ')';
  }

  /* --- WhatsApp payment reminder (unpaid orders) --- */
  var waDialog = document.querySelector('[data-wa-dialog]');

  function waPhone(raw) {
    var phone = String(raw || '').replace(/\D/g, '');
    if (/^0/.test(phone)) phone = '6' + phone;
    return phone.length >= 10 ? phone : '';
  }

  function firstName(name) {
    var first = String(name || '').trim().split(/\s+/)[0] || '';
    return first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : 'Tuan/Puan';
  }

  // One line on what each product does (from the shop's own descriptions in products.js)
  var WA_BENEFIT = {
    shampoo: 'melembapkan dan memperbaiki struktur rambut',
    mask: 'membaiki kerosakan akibat peluntur, pewarna dan alat panas',
    spray: 'kelembapan berpanjangan dan perlindungan haba',
    tonic: 'ginseng, biotin dan mentol untuk akar dan kulit kepala',
    aqua: 'pegangan kuat, mudah dicuci dengan air',
    'keratin-set': 'rutin keratin lengkap: shampoo, mask dan spray',
    'scalp-set': 'jaga rambut dan kulit kepala: shampoo, mask dan tonic',
    'full-set': 'keempat-empat langkah rutin Chez Professional'
  };
  function waBenefit(line) {
    var id = String(line.id || '');
    return WA_BENEFIT[id] || WA_BENEFIT[id.replace(/-\d+$/, '')] || '';
  }

  // The messages, built on what the buyer put in the cart. WhatsApp shows *bold*, _italic_ and emoji, not HTML.
  function reminderText(order, kind) {
    var link = order.status === 'pending' && order.chip_checkout_url ? order.chip_checkout_url : location.origin + '/shop';
    var reorder = link.indexOf('/shop') !== -1;
    var lines = order.items.slice().sort(function (a, b) { return (b.price || 0) * b.qty - (a.price || 0) * a.qty; });
    var names = [];
    lines.forEach(function (l) { if (names.indexOf(l.name) === -1) names.push(l.name); });
    var lead = names.length ? '*' + names[0] + '*' + (names.length === 2 ? ' dan *' + names[1] + '*' : names.length > 2 ? ' dan ' + (names.length - 1) + ' lagi produk' : '') : 'Pesanan';
    var cart = lines.map(function (l) {
      return '• ' + l.qty + ' x ' + l.name + (l.size ? ' (' + l.size + ')' : '') + (l.price ? ' · ' + rm(l.price * l.qty) : '');
    }).join('\n');
    var perks = [];
    lines.forEach(function (l) {
      var b = waBenefit(l);
      var row = '✨ ' + l.name + ': ' + b;
      if (b && perks.indexOf(row) === -1) perks.push(row);
    });
    var summary = '🛒 *Dalam troli anda* (' + order.id + ')\n' + cart + '\n💰 Jumlah termasuk pos: *' + rm(order.total) + '*';
    var pay = reorder ? 'Buat pesanan semula di sini 👇\n' + link : 'Lengkapkan bayaran di sini 👇\n' + link;
    var hello = 'Hi ' + firstName(order.name) + ' 👋';
    var perkText = perks.length ? perks.join('\n') + '\n\n' : '';
    if (kind === 'help') {
      return hello + '\n\nKami perasan bayaran untuk ' + lead + ' anda di *Chez Professional* belum berjaya. Ada masalah semasa bayaran? 🙏\n\n' + summary +
        '\n\nAnda boleh cuba semula dengan online banking (FPX) atau DuitNow QR:\n' + link + '\n\nKalau masih tak lepas, balas sahaja mesej ini dan kami bantu ya 😊';
    }
    if (kind === 'last') {
      return hello + '\n\n' + lead + ' anda masih menunggu di *Chez Professional* 💕\n\n' + perkText + summary +
        '\n\nKami masih simpan pesanan ini untuk anda. Selepas bayaran, kami terus pos dan hantar nombor tracking ke WhatsApp ini 📦\n\n' + pay +
        '\n\nTerima kasih!';
    }
    return hello + '\n\nTerima kasih kerana memilih *Chez Professional*! ' + lead + ' yang anda pilih masih dalam troli dan *belum dibayar*.\n\n' + perkText + summary +
      '\n\n' + pay + '\n\nAda soalan? Balas sahaja mesej ini ya 😊';
  }

  // The text as WhatsApp shows it, for the preview
  function waHtml(text) {
    var safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return safe
      .replace(/(https?:\/\/[^\s]+)/g, '<span class="wa-link">$1</span>')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:]|$)/gm, '$1<b>$2</b>')
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:]|$)/gm, '$1<i>$2</i>')
      .replace(/(^|[\s(])~([^~\n]+)~(?=[\s).,!?:]|$)/gm, '$1<s>$2</s>')
      .replace(/\n/g, '<br>');
  }

  function openReminder(order) {
    var phone = waPhone(order.phone);
    var kind = 'friendly';
    waDialog.textContent = '';
    var body = el('div', 'wa');
    var head = el('div', 'wa__head');
    var titles = el('div');
    titles.appendChild(el('h2', 'bulk-dialog__title', 'WhatsApp reminder'));
    titles.appendChild(el('p', 'wa__sub', order.id + ' · ' + order.name + ' · +' + phone));
    head.appendChild(titles);
    var x = el('button', 'nc__x');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', function () { waDialog.close(); });
    head.appendChild(x);
    body.appendChild(head);

    var chips = el('div', 'nc__tabs wa__chips');
    [['friendly', 'Friendly reminder'], ['last', 'We kept your order'], ['help', 'Payment trouble?']].forEach(function (t) {
      var b = el('button', null, t[1]);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(t[0] === kind));
      b.addEventListener('click', function () {
        kind = t[0];
        chips.querySelectorAll('button').forEach(function (c) { c.setAttribute('aria-pressed', String(c === b)); });
        text.value = reminderText(order, kind);
        draw();
      });
      chips.appendChild(b);
    });
    body.appendChild(chips);

    var grid = el('div', 'wa__grid');
    var edit = el('label', 'wa__edit');
    edit.appendChild(el('span', null, 'Message (you can change it)'));
    var text = el('textarea');
    text.value = reminderText(order, kind);
    text.rows = 14;
    edit.appendChild(text);
    edit.appendChild(el('span', 'wa__hint', '*bold*  _italic_  ~strike~ work in WhatsApp.'));
    grid.appendChild(edit);

    var phoneBox = el('div', 'wa__phone');
    var bar = el('div', 'wa__bar');
    var avatar = el('img', 'wa__avatar');
    avatar.src = '/admin/dash/logo-bw.png?v=1';
    avatar.alt = '';
    bar.appendChild(avatar);
    var who = el('div');
    who.appendChild(el('p', 'wa__name', order.name));
    who.appendChild(el('p', 'wa__num', '+' + phone));
    bar.appendChild(who);
    phoneBox.appendChild(bar);
    var chat = el('div', 'wa__chat');
    var bubble = el('div', 'wa__bubble');
    var msg = el('div', 'wa__msg');
    bubble.appendChild(msg);
    var now = new Date(Date.now() + 8 * 3600 * 1000);
    bubble.appendChild(el('span', 'wa__time', String(now.getUTCHours()).padStart(2, '0') + ':' + String(now.getUTCMinutes()).padStart(2, '0') + ' ✓✓'));
    chat.appendChild(bubble);
    phoneBox.appendChild(chat);
    grid.appendChild(phoneBox);
    body.appendChild(grid);

    function draw() { msg.innerHTML = waHtml(text.value); }
    text.addEventListener('input', draw);
    draw();

    var foot = el('div', 'wa__foot');
    if (order.reminded_at) foot.appendChild(el('p', 'wa__last', 'Last reminder ' + formatDate(order.reminded_at)));
    var copy = el('button', 'button button--soft', 'Copy text');
    copy.type = 'button';
    copy.addEventListener('click', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(text.value) : Promise.reject()).then(function () { copy.textContent = 'Copied'; }, function () { text.select(); });
    });
    foot.appendChild(copy);
    var send = el('a', 'button wa__send', 'Open WhatsApp');
    send.target = '_blank';
    send.rel = 'noopener';
    send.addEventListener('click', function () {
      send.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text.value);
      postOrder(order, 'reminded', 'WhatsApp opened for ' + order.id + '. Press send there.');
      setTimeout(function () { waDialog.close(); }, 300);
    });
    send.href = 'https://wa.me/' + phone;
    foot.appendChild(send);
    body.appendChild(foot);
    waDialog.appendChild(body);
    waDialog.showModal();
  }

  /* --- Orders table (Figma 13:240) --- */
  var PAGE_SIZE = 10;
  var orderPage = 0;
  var detailId = null;
  var openRefunds = {}; // order id → true while a refund request is New or Approved
  var refundsByOrder = {}; // order id → { paid: sen refunded so far, reasons: [...] }
  var orderSearch = document.querySelector('[data-order-search]');
  var filterCourier = document.querySelector('[data-filter-courier]');
  var filterDays = document.querySelector('[data-filter-days]');
  var filterState = document.querySelector('[data-filter-state]');
  var filterAwb = document.querySelector('[data-filter-awb]');
  var filterVoucher = document.querySelector('[data-filter-voucher]');
  var filterNote = document.querySelector('[data-filter-note]');
  var filterTest = document.querySelector('[data-filter-test]');
  var detailBox = document.querySelector('[data-order-detail]');

  // "J&T Express (Malaysia) Sdn. Bhd." → "J&T Express"
  function courierOf(order) {
    return (order.ep_courier || order.ship_courier || '').replace(/\s*\([^)]*\)/g, '').replace(/\s*\b(Sdn\.?\s*Bhd\.?|Berhad|Bhd\.?)\s*$/i, '').trim();
  }
  // Delivered: marked by hand (Mark delivered) or by the server once EasyParcel tracking says so (see syncTracking)
  function isDelivered(order) { return Boolean(order.shipped_at) && Boolean(order.delivered_at); }
  function refundedAmount(order) { return (refundsByOrder[order.id] || {}).paid || 0; }
  // Paid orders refunded in full count as cancelled (Figma 13:1410)
  function fullyRefunded(order) { return order.status === 'paid' && refundedAmount(order) >= order.total; }
  function awbFailed(order) { return isToShip(order) && (order.ep_order_no ? !order.ep_awb_link && !order.ep_awb : Boolean(order.ep_error)); }

  // Which tab an order belongs to
  function tabOf(order) {
    if (order.status === 'pending' || order.status === 'failed') return 'unpaid';
    if (order.status !== 'paid' || fullyRefunded(order)) return 'cancelled';
    if (!order.shipped_at) return 'paid';
    return isDelivered(order) ? 'completed' : 'shipped';
  }

  function paymentPill(order) {
    if (fullyRefunded(order)) return pill('Refunded', 'muted');
    if (order.status === 'paid' && refundedAmount(order)) return pill('Part refunded', 'wait');
    if (order.status === 'paid') return pill(order.is_test ? 'Test paid' : 'Paid', order.is_test ? 'muted' : 'up');
    if (order.status === 'pending') return pill('Awaiting', 'muted');
    if (order.status === 'cancelled') return pill('Not paid', 'muted');
    return pill('Failed', 'down');
  }

  function statusPill(order) {
    if (openRefunds[order.id]) return pill('Refund requested', 'down');
    if (fullyRefunded(order)) return pill('Refunded', 'down');
    var tab = tabOf(order);
    if (tab === 'paid') return awbFailed(order) ? pill('AWB failed', 'down') : pill('To ship', 'wait');
    if (order.status === 'failed') return pill('Payment failed', 'down');
    return {
      unpaid: pill('Unpaid', 'muted'), shipped: pill('Shipped', 'ship'),
      completed: pill('Completed', 'up'), cancelled: pill('Cancelled', 'muted')
    }[tab];
  }

  function moreFilterCount() {
    return [filterState.value, filterAwb.value, filterVoucher.checked, filterNote.checked, filterTest.checked].filter(Boolean).length;
  }

  // Orders matching the tab, the search box and the filters
  function matchesFilters(order) {
    if (filterCourier.value && courierOf(order) !== filterCourier.value) return false;
    if (filterDays.value && Date.now() - Date.parse(order.paid_at || order.created_at) > Number(filterDays.value) * 864e5) return false;
    if (filterState.value && order.state !== filterState.value) return false;
    if (filterAwb.value === 'none' && order.ep_order_no) return false;
    if (filterAwb.value === 'booked' && !order.ep_order_no) return false;
    if (filterAwb.value === 'failed' && !awbFailed(order)) return false;
    if (filterVoucher.checked && !order.voucher) return false;
    if (filterNote.checked && !order.note) return false;
    if (filterTest.checked && order.is_test) return false;
    var words = orderSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    var text = [order.id, order.name, order.phone, order.email, addressLines(order).join(' '), courierOf(order), order.ep_awb]
      .concat(order.items.map(itemText)).join(' ').toLowerCase();
    return words.every(function (word) { return text.indexOf(word) !== -1; });
  }

  function visibleOrders() {
    return orders.filter(function (order) { return (view === 'all' || tabOf(order) === view) && matchesFilters(order); });
  }

  // Courier and state menus list what the orders actually have
  function fillFilterMenus() {
    [[filterCourier, orders.map(courierOf), 'All couriers'], [filterState, orders.map(function (o) { return o.state; }), 'All states']].forEach(function (menu) {
      var select = menu[0];
      var current = select.value;
      var values = menu[1].filter(Boolean).filter(function (v, i, all) { return all.indexOf(v) === i; }).sort();
      select.textContent = '';
      var any = el('option', null, menu[2]);
      any.value = '';
      select.appendChild(any);
      values.forEach(function (v) { var o = el('option', null, v); o.value = v; select.appendChild(o); });
      select.value = values.indexOf(current) !== -1 ? current : '';
    });
  }

  function render() {
    var shown = visibleOrders();
    // Tab counts use the filters too, so they match what each tab will show
    var counts = { all: 0, unpaid: 0, paid: 0, shipped: 0, completed: 0, cancelled: 0 };
    orders.forEach(function (order) {
      if (!matchesFilters(order)) return;
      counts.all += 1;
      counts[tabOf(order)] += 1;
    });
    Object.keys(counts).forEach(function (key) { document.querySelector('[data-view-count="' + key + '"]').textContent = counts[key]; });
    var extra = moreFilterCount();
    var badge = document.querySelector('[data-more-count]');
    badge.hidden = !extra;
    badge.textContent = extra;

    var pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
    if (orderPage >= pages) orderPage = pages - 1;
    var from = orderPage * PAGE_SIZE;
    var pageRows = shown.slice(from, from + PAGE_SIZE);

    list.textContent = '';
    if (!pageRows.length) {
      var tr = el('tr');
      var td = el('td', 'otable__empty', orders.length ? 'No orders match.' : 'No orders yet.');
      td.colSpan = 7;
      tr.appendChild(td);
      list.appendChild(tr);
    }
    pageRows.forEach(function (order) {
      var row = el('tr', 'otable__row');
      if (order.id === detailId) row.classList.add('is-open');
      if (selected[order.id]) row.classList.add('is-selected');
      var checkCell = el('td', 'otable__check');
      var pick = el('input');
      pick.type = 'checkbox';
      pick.checked = Boolean(selected[order.id]);
      pick.setAttribute('aria-label', 'Select order ' + order.id);
      pick.addEventListener('click', function (event) { event.stopPropagation(); });
      pick.addEventListener('change', function () {
        if (pick.checked) selected[order.id] = true;
        else delete selected[order.id];
        row.classList.toggle('is-selected', pick.checked);
        renderBulk();
        syncTableAll(pageRows);
      });
      checkCell.appendChild(pick);
      row.appendChild(checkCell);
      var idCell = el('td', 'otable__id');
      idCell.appendChild(el('span', null, order.id));
      idCell.appendChild(el('span', 'otable__date', dayText(order.paid_at || order.created_at)));
      row.appendChild(idCell);
      row.appendChild(el('td', null, order.name));
      row.appendChild(el('td', 'otable__num', rm(order.total)));
      var payCell = el('td');
      payCell.appendChild(paymentPill(order));
      row.appendChild(payCell);
      row.appendChild(el('td', null, courierOf(order) || '–'));
      var statusCell = el('td');
      statusCell.appendChild(statusPill(order));
      row.appendChild(statusCell);
      row.tabIndex = 0;
      row.addEventListener('click', function () { openDetail(order.id); });
      row.addEventListener('keydown', function (event) { if (event.key === 'Enter') openDetail(order.id); });
      list.appendChild(row);
    });
    syncTableAll(pageRows);

    // Phones (Figma 16:104): the same orders as cards
    var cards = document.querySelector('[data-order-cards]');
    cards.textContent = '';
    if (!pageRows.length) cards.appendChild(el('li', 'ocards__empty', orders.length ? 'No orders match.' : 'No orders yet.'));
    pageRows.forEach(function (order) {
      var card = el('li', 'ocard' + (order.id === detailId ? ' is-open' : ''));
      card.tabIndex = 0;
      var top = el('div', 'ocard__top');
      top.appendChild(el('span', 'ocard__id', order.id));
      top.appendChild(statusPill(order));
      card.appendChild(top);
      card.appendChild(el('p', 'ocard__name', order.name));
      var n = itemCount(order);
      card.appendChild(el('p', 'ocard__sub', n + (n === 1 ? ' item' : ' items') + ' \u00b7 ' + rm(order.total) + ' \u00b7 ' + dayText(order.paid_at || order.created_at)));
      card.appendChild(el('p', 'ocard__ship', (courierOf(order) || 'No courier yet') + ' \u00b7 AWB ' + (order.ep_awb || '\u2014')));
      card.addEventListener('click', function () { openDetail(order.id); });
      card.addEventListener('keydown', function (event) { if (event.key === 'Enter') openDetail(order.id); });
      cards.appendChild(card);
    });
    var printable = shown.filter(canPrint).length;
    var omPrint = document.querySelector('[data-om-print]');
    omPrint.textContent = 'Print AWB (' + printable + ')';
    omPrint.disabled = !printable;

    document.querySelector('[data-pager-text]').textContent = shown.length
      ? (from + 1) + '–' + (from + pageRows.length) + ' of ' + shown.length : '0 orders';
    document.querySelector('[data-pager-prev]').disabled = orderPage === 0;
    document.querySelector('[data-pager-next]').disabled = orderPage >= pages - 1;

    renderDetail();
    renderBulk();
  }

  var tableAll = document.querySelector('[data-table-all]');
  function syncTableAll(rows) {
    var picked = rows.filter(function (o) { return selected[o.id]; }).length;
    tableAll.checked = rows.length > 0 && picked === rows.length;
    tableAll.indeterminate = picked > 0 && picked < rows.length;
  }
  tableAll.addEventListener('change', function () {
    var from = orderPage * PAGE_SIZE;
    visibleOrders().slice(from, from + PAGE_SIZE).forEach(function (order) {
      if (tableAll.checked) selected[order.id] = true;
      else delete selected[order.id];
    });
    render();
  });

  document.querySelector('[data-pager-prev]').addEventListener('click', function () { orderPage -= 1; render(); });
  document.querySelector('[data-pager-next]').addEventListener('click', function () { orderPage += 1; render(); });

  [orderSearch, filterCourier, filterDays, filterState, filterAwb, filterVoucher, filterNote, filterTest].forEach(function (input) {
    input.addEventListener(input === orderSearch ? 'input' : 'change', function () { orderPage = 0; render(); });
  });
  document.querySelector('[data-filters-clear]').addEventListener('click', function () {
    filterState.value = filterAwb.value = '';
    filterVoucher.checked = filterNote.checked = filterTest.checked = false;
    document.querySelector('[data-more-filters]').open = false;
    orderPage = 0;
    render();
  });
  document.addEventListener('click', function (event) {
    var more = document.querySelector('[data-more-filters]');
    if (more.open && !more.contains(event.target)) more.open = false;
  });

  /* --- The chosen order, on the right --- */
  function openDetail(id) {
    detailId = id;
    render();
    if (isPhone()) return; // a sheet from the bottom (Figma 16:191)
    if (window.matchMedia('(max-width: 1099px)').matches) detailBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* --- Phone: the order opens as a sheet over the list (Figma 16:191) --- */
  function isPhone() { return window.matchMedia('(max-width: 767px)').matches; }
  var sheetDim = el('div', 'osheet-dim');
  sheetDim.hidden = true;
  document.body.appendChild(sheetDim);
  function closeSheet() { detailId = null; render(); }
  sheetDim.addEventListener('click', closeSheet);
  function syncSheet(open) {
    sheetDim.hidden = !open;
    document.documentElement.classList.toggle('osheet-open', open && isPhone());
  }
  // Drag the top of the sheet down to close it
  (function () {
    var startY = null;
    detailBox.addEventListener('touchstart', function (event) {
      // Only the fixed top drags the sheet; the rest scrolls as usual
      if (!isPhone() || !event.target.closest('.odetail__top') || event.target.closest('button')) { startY = null; return; }
      startY = event.touches[0].clientY;
    }, { passive: true });
    detailBox.addEventListener('touchmove', function (event) {
      if (startY == null) return;
      var dy = event.touches[0].clientY - startY;
      detailBox.style.transform = dy > 0 ? 'translateY(' + dy + 'px)' : '';
    }, { passive: true });
    detailBox.addEventListener('touchend', function (event) {
      if (startY == null) return;
      var dy = event.changedTouches[0].clientY - startY;
      startY = null;
      detailBox.style.transform = '';
      if (dy > 90) closeSheet();
    });
  })();

  // The short card head shown on phones: a bold line and a grey line; tap to see the full rows
  function cardHead(box, title, sub, button) {
    var head = el('div', 'odetail__card-head');
    var text = el('div', 'odetail__card-text');
    text.appendChild(el('p', 'odetail__card-title', title));
    if (sub) text.appendChild(el('p', 'odetail__card-sub', sub));
    head.appendChild(text);
    if (button) head.appendChild(button);
    text.addEventListener('click', function () { box.classList.toggle('is-open'); });
    box.appendChild(head);
  }

  function detailRow(box, label, value) {
    var row = el('div', 'odetail__row');
    row.appendChild(el('span', null, label));
    if (value instanceof Node) row.appendChild(value); else row.appendChild(el('strong', null, value));
    box.appendChild(row);
  }

  function steps(order) {
    var done = [order.status === 'paid', Boolean(order.printed_at || order.ep_awb || order.shipped_at), Boolean(order.shipped_at), isDelivered(order)];
    var wrap = el('ol', 'steps');
    ['Paid', 'Packed', 'Shipped', 'Delivered'].forEach(function (label, i) {
      var li = el('li', 'steps__item' + (done[i] ? ' is-done' : '') + (done[i] && done[i + 1] ? ' is-through' : ''));
      li.appendChild(el('span', 'steps__dot'));
      li.appendChild(el('span', 'steps__label', label));
      wrap.appendChild(li);
    });
    return wrap;
  }

  function postOrder(order, action, notice) {
    return api('POST', { id: order.id, action: action }).then(function () { load(notice); }, handleError);
  }

  function renderDetail() {
    var order = detailId && orders.filter(function (o) { return o.id === detailId; })[0];
    detailBox.hidden = !order;
    document.querySelector('.orders-layout').classList.toggle('has-detail', Boolean(order));
    syncSheet(Boolean(order));
    detailBox.textContent = '';
    if (!order) return;
    // The top (id, status, steps) stays in place on phones while the rest scrolls
    var top = el('div', 'odetail__top');
    top.appendChild(el('div', 'osheet-handle'));
    detailBox.appendChild(top);

    var head = el('div', 'odetail__head');
    head.appendChild(el('h2', 'odetail__id', order.id));
    var close = el('button', 'odetail__close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close order details');
    close.addEventListener('click', function () { detailId = null; render(); });
    head.appendChild(close);
    top.appendChild(head);
    var pills = el('div', 'odetail__pills');
    pills.appendChild(statusPill(order));
    if (order.is_test) pills.appendChild(pill('Test', 'muted'));
    top.appendChild(pills);
    top.appendChild(steps(order));

    // Payment
    detailBox.appendChild(el('h3', 'odetail__title', 'Payment · Chip'));
    var pay = el('div', 'odetail__box odetail__box--pay');
    cardHead(pay, 'Chip \u00b7 ' + ({ paid: 'Paid', pending: 'Awaiting payment', failed: 'Not completed', cancelled: 'Cancelled' }[order.status] || 'Not completed'),
      [order.chip_method ? methodName(order.chip_method) : '', rm(order.total), order.chip_purchase_id ? order.chip_purchase_id.slice(0, 12) : ''].filter(Boolean).join(' \u00b7 '));
    detailRow(pay, 'Transaction ID', order.chip_purchase_id ? order.chip_purchase_id.slice(0, 18) : '–');
    detailRow(pay, 'Status', {
      paid: 'Paid ' + formatDate(order.paid_at), pending: 'Waiting for payment', failed: 'Payment page did not open',
      cancelled: 'Cancelled' + (order.cancelled_at ? ' ' + formatDate(order.cancelled_at) : '')
    }[order.status] || 'Not completed');
    if (order.reminded_at && order.status !== 'paid') detailRow(pay, 'Reminder sent', formatDate(order.reminded_at));
    detailRow(pay, 'Products', rm(order.subtotal));
    if (order.discount) detailRow(pay, 'Voucher ' + order.voucher, '− ' + rm(order.discount));
    detailRow(pay, 'Postage', rm(order.shipping));
    if (order.fee) detailRow(pay, 'Payment fee', rm(order.fee));
    detailRow(pay, 'Amount', rm(order.total));
    detailBox.appendChild(pay);

    // Shipping
    if (order.status === 'paid') {
      detailBox.appendChild(el('h3', 'odetail__title', 'Shipping · EasyParcel'));
      var ship = el('div', 'odetail__box odetail__box--ship');
      var shipHead = cardHead.bind(null, ship, 'EasyParcel \u00b7 ' + (courierOf(order) || 'No courier yet'),
        order.ep_awb ? 'AWB ' + order.ep_awb + (order.printed_at || order.shipped_at ? '' : ' \u00b7 not printed')
          : order.ep_order_no ? 'Booked, AWB not ready' : 'AWB not printed');
      detailRow(ship, 'Courier', courierOf(order) || '–');
      // As in Figma 13:696: the AWB number, and whether it has been printed yet
      detailRow(ship, 'AWB', order.ep_awb
        ? order.ep_awb + (order.printed_at || order.shipped_at ? '' : ' \u00b7 not printed')
        : order.ep_order_no ? 'Booked, AWB not ready' : 'Not printed');
      if (order.ep_status) detailRow(ship, 'Tracking', order.ep_status);
      if (awbFailed(order) && order.ep_error && !order.ep_order_no) ship.appendChild(el('p', 'odetail__error', order.ep_error));
      var note = el('p', 'odetail__note');
      note.setAttribute('role', 'status');
      var actions = el('div', 'odetail__actions');
      var bookBox = el('div', 'ship odetail__book');
      bookBox.hidden = true;
      if (canBook(order)) {
        var book = el('button', 'button button--pink', 'Book courier');
        book.type = 'button';
        book.addEventListener('click', function () { bookBox.hidden = false; openBooking(order, bookBox); });
        actions.appendChild(book);
      }
      if (order.ep_awb_link) {
        var awb = el('a', 'button button--pink', 'Print AWB');
        awb.href = order.ep_awb_link;
        awb.target = '_blank';
        awb.rel = 'noopener';
        if (!order.shipped_at) awb.addEventListener('click', function () { postOrder(order, 'shipped', 'AWB opened for ' + order.id + '. The order moved to Shipped.'); });
        actions.appendChild(awb);
      } else if (order.ep_order_no && order.ep_order_no !== 'booked' && easyparcel.enabled) {
        var getAwb = el('button', 'button button--pink', 'Get AWB');
        getAwb.type = 'button';
        getAwb.addEventListener('click', function () {
          getAwb.disabled = true;
          shipApi({ id: order.id, action: 'refresh' }).then(function () { load(); }, function (error) { getAwb.disabled = false; note.textContent = error.message; });
        });
        actions.appendChild(getAwb);
      }
      if (order.ep_tracking_url) {
        var track = el('a', 'button button--soft', 'Track');
        track.href = order.ep_tracking_url;
        track.target = '_blank';
        track.rel = 'noopener';
        actions.appendChild(track);
      } else if (order.ep_awb && easyparcel.enabled) {
        var check = el('button', 'button button--soft', 'Track');
        check.type = 'button';
        check.addEventListener('click', function () {
          check.disabled = true;
          note.textContent = 'Checking…';
          shipApi({ id: order.id, action: 'track' }).then(function (data) { check.disabled = false; note.textContent = data.status; }, function (error) { check.disabled = false; note.textContent = error.message; });
        });
        actions.appendChild(check);
      } else {
        // Track stays in view (greyed) until there is an AWB to follow
        var trackLater = el('button', 'button button--soft', 'Track');
        trackLater.type = 'button';
        trackLater.disabled = true;
        trackLater.title = 'Available once the courier is booked';
        actions.appendChild(trackLater);
      }
      // Phone: the first action (Print AWB / Book courier / Get AWB) sits beside the card title
      var lead = actions.querySelector('.button--pink');
      if (lead) {
        var leadCopy = lead.cloneNode(true);
        leadCopy.classList.add('odetail__card-btn');
        leadCopy.addEventListener('click', function (event) {
          // A link (Print AWB) opens by itself; only run the original's own handler (moves the order to Shipped)
          if (lead.tagName === 'A') lead.dispatchEvent(new CustomEvent('click'));
          else { event.preventDefault(); lead.click(); }
        });
        shipHead(leadCopy);
      } else shipHead();
      ship.insertBefore(ship.lastChild, ship.firstChild);
      if (actions.childNodes.length) ship.appendChild(actions);
      ship.appendChild(note);
      ship.appendChild(bookBox);
      detailBox.appendChild(ship);
    }

    // Customer
    detailBox.appendChild(el('h3', 'odetail__title', 'Customer'));
    var who = el('div', 'odetail__customer');
    who.appendChild(el('p', 'odetail__name', order.name));
    var contact = el('p', 'odetail__muted');
    if (order.phone) {
      var digits = order.phone.replace(/\D/g, '');
      if (/^0/.test(digits)) digits = '6' + digits;
      var wa = el('a', null, order.phone);
      wa.href = 'https://wa.me/' + digits;
      wa.target = '_blank';
      wa.rel = 'noopener';
      wa.title = 'Open in WhatsApp';
      contact.appendChild(wa);
    }
    who.appendChild(contact);
    if (order.email) who.appendChild(el('p', 'odetail__muted', order.email));
    addressLines(order).forEach(function (line) { who.appendChild(el('p', 'odetail__muted', line)); });
    detailBox.appendChild(who);
    if (order.note) {
      detailBox.appendChild(el('h3', 'odetail__title', 'Note from the buyer'));
      detailBox.appendChild(el('p', 'odetail__buyer-note', order.note));
    }

    // Items
    var count = itemCount(order);
    detailBox.appendChild(el('h3', 'odetail__title', 'Items (' + count + ')'));
    var items = el('ul', 'odetail__items');
    order.items.forEach(function (line) {
      var li = el('li');
      var img = el('img');
      img.src = productImage(line.id);
      img.alt = '';
      img.width = 36;
      img.height = 36;
      img.loading = 'lazy';
      li.appendChild(img);
      var text = el('div');
      text.appendChild(el('p', 'odetail__item-name', line.name));
      text.appendChild(el('p', 'odetail__muted', 'Qty ' + line.qty + ' · ' + line.size));
      // A set: each bottle inside, so the right products are packed
      if (line.parts && line.parts.length) {
        var parts = el('ul', 'odetail__parts');
        line.parts.forEach(function (p) {
          parts.appendChild(el('li', null, p.name + (p.size ? ' (' + p.size + ')' : '') + ' \u00d7 ' + p.qty));
        });
        text.appendChild(parts);
      }
      li.appendChild(text);
      li.appendChild(el('strong', null, rm(line.price * line.qty)));
      items.appendChild(li);
    });
    detailBox.appendChild(items);

    // Refund request form (hidden until Refund is pressed)
    var refundForm = el('form', 'refund-form odetail__refund');
    refundForm.hidden = true;
    refundForm.innerHTML = '<label><span>Amount (RM)</span><input name="amount" inputmode="decimal"></label>' +
      '<label class="refund-form__wide"><span>Reason</span><input name="reason" maxlength="300" placeholder="For example: bottle arrived broken"></label>' +
      '<div class="refund-form__actions"><button type="submit" class="button button--primary">Save request</button></div>';
    refundForm.elements.amount.value = (order.total / 100).toFixed(2);
    refundForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var amount = refundForm.elements.amount.value.replace(/[^\d.]/g, '');
      request('/api/admin/refunds', 'POST', { action: 'add', orderId: order.id, amount: amount ? Math.round(Number(amount) * 100) : '', reason: refundForm.elements.reason.value })
        .then(function () { load('Refund request saved for ' + order.id + '. Pay it back in the CHIP portal, then mark it Refunded on the Finance page.'); }, handleError);
    });

    // Actions along the bottom
    var foot = el('div', 'odetail__foot');
    var tab = tabOf(order);
    function footButton(label, kind, onClick) {
      var b = el('button', 'button button--' + kind, label);
      b.type = 'button';
      if (onClick) b.addEventListener('click', function () { onClick(b); });
      foot.appendChild(b);
      return b;
    }
    // Reasons box (cancelled orders): hidden until View reason is pressed
    var reasonBox = el('div', 'odetail__reason');
    reasonBox.hidden = true;
    if (tab === 'shipped') {
      footButton('Mark delivered', 'soft', function (b) { b.disabled = true; postOrder(order, 'delivered', order.id + ' moved to Completed.'); });
      var parcel = order.ep_tracking_url ? el('a', 'button button--soft', 'Track parcel') : null;
      if (parcel) {
        parcel.href = order.ep_tracking_url;
        parcel.target = '_blank';
        parcel.rel = 'noopener';
        foot.appendChild(parcel);
      } else {
        var trackBtn = footButton('Track parcel', 'soft', function (b) {
          b.disabled = true;
          shipApi({ id: order.id, action: 'track' }).then(function (data) {
            b.disabled = false;
            showMessage(order.id + ': ' + data.status);
            if (data.delivered) load(order.id + ' was delivered. It moved to Completed.');
          }, function (error) { b.disabled = false; showMessage(error.message); });
        });
        trackBtn.disabled = !(order.ep_awb && easyparcel.enabled);
        if (trackBtn.disabled) trackBtn.title = 'No AWB to track';
      }
      footButton('Mark not shipped', 'dark', function (b) { b.disabled = true; postOrder(order, 'unshipped', order.id + ' moved back to To ship.'); });
    } else if (tab === 'completed') {
      footButton('View invoice', 'soft', function () { openInvoice(order); });
      var refundDone = footButton(openRefunds[order.id] ? 'Refund requested' : 'Refund', 'soft', function () {
        refundForm.hidden = !refundForm.hidden;
        if (!refundForm.hidden) refundForm.elements.reason.focus();
      });
      refundDone.disabled = Boolean(openRefunds[order.id]);
      if (order.delivered_at) footButton('Mark not delivered', 'dark', function (b) { b.disabled = true; postOrder(order, 'undelivered', order.id + ' moved back to Shipped.'); });
    } else if (tab === 'cancelled') {
      var reasons = (order.cancel_reason ? ['Cancelled: ' + order.cancel_reason] : [])
        .concat(((refundsByOrder[order.id] || {}).reasons || []).map(function (r) { return 'Refund: ' + r; }));
      if (!reasons.length) reasons = ['No reason was written down.'];
      reasons.forEach(function (r) { reasonBox.appendChild(el('p', null, r)); });
      footButton('View reason', 'soft', function (b) {
        reasonBox.hidden = !reasonBox.hidden;
        b.textContent = reasonBox.hidden ? 'View reason' : 'Hide reason';
      });
      var process = footButton('Process refund', 'soft', function () { showSection('finance'); });
      if (order.status !== 'paid') { process.disabled = true; process.title = 'Not paid, so there is nothing to refund'; }
      else process.title = 'Refund requests are on the Finance page';
      if (order.status === 'paid') footButton('View invoice', 'dark', function () { openInvoice(order); });
      else footButton('Restore order', 'dark', function (b) {
        b.disabled = true;
        detailId = order.id;
        postOrder(order, 'restore', order.id + ' is back in Unpaid.');
      });
    } else if (order.status === 'paid') {
      var packed = el('button', 'button button--soft', order.printed_at || order.shipped_at ? 'Packed' : 'Mark as packed');
      packed.type = 'button';
      packed.disabled = Boolean(order.printed_at || order.shipped_at);
      packed.addEventListener('click', function () { packed.disabled = true; postOrder(order, 'printed', order.id + ' marked as packed.'); });
      foot.appendChild(packed);
      var refund = el('button', 'button button--soft', openRefunds[order.id] ? 'Refund requested' : 'Refund');
      refund.type = 'button';
      refund.disabled = Boolean(openRefunds[order.id]);
      refund.addEventListener('click', function () { refundForm.hidden = !refundForm.hidden; if (!refundForm.hidden) refundForm.elements.reason.focus(); });
      foot.appendChild(refund);
      var shipped = el('button', 'button button--dark', order.shipped_at ? 'Mark not shipped' : 'Mark shipped');
      shipped.type = 'button';
      shipped.addEventListener('click', function () { shipped.disabled = true; postOrder(order, order.shipped_at ? 'unshipped' : 'shipped'); });
      foot.appendChild(shipped);
    } else if (tabOf(order) === 'unpaid') {
      // Payment reminder by WhatsApp: a ready message to check and edit, then sent from WhatsApp itself
      var phone = waPhone(order.phone);
      var remind = el('button', 'button button--soft', order.reminded_at ? 'Remind again' : 'Send reminder');
      remind.type = 'button';
      if (phone) {
        remind.title = order.reminded_at ? 'Last reminder ' + formatDate(order.reminded_at) : 'Check the message, then send it from WhatsApp';
        remind.addEventListener('click', function () { openReminder(order); });
      } else {
        remind.disabled = true;
        remind.title = 'No phone number';
      }
      foot.appendChild(remind);
      var cancel = el('button', 'button button--soft button--danger', 'Cancel order');
      cancel.type = 'button';
      cancel.addEventListener('click', function () {
        var reason = window.prompt('Cancel ' + order.id + '? It moves to Cancelled. If the buyer still pays it later, it comes back as paid.\n\nReason (optional):', '');
        if (reason === null) return;
        cancel.disabled = true;
        api('POST', { id: order.id, action: 'cancel', reason: reason }).then(function () { load(order.id + ' cancelled.'); }, handleError);
      });
      foot.appendChild(cancel);
    } else {
      var remove = el('button', 'button button--soft button--danger', 'Delete from list');
      remove.type = 'button';
      remove.addEventListener('click', function () {
        if (!window.confirm('Delete ' + order.id + ' from the list? This does not cancel or refund anything.')) return;
        detailId = null;
        postOrder(order, 'delete', order.id + ' deleted from the list.');
      });
      foot.appendChild(remove);
    }
    detailBox.appendChild(foot);
    detailBox.appendChild(reasonBox);
    detailBox.appendChild(refundForm);
  }

  // Invoice / receipt for a paid order, in a new tab, ready to print or save as PDF
  function openInvoice(order) {
    var win = window.open('', '_blank');
    if (!win) { showMessage('Allow pop-ups for this page to open the invoice.'); return; }
    function esc(text) { return String(text == null ? '' : text).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    var rows = order.items.map(function (line) {
      var inside = (line.parts || []).map(function (p) { return '<br><small>\u00b7 ' + esc(p.name) + (p.size ? ' (' + esc(p.size) + ')' : '') + ' \u00d7 ' + p.qty + '</small>'; }).join('');
      return '<tr><td>' + esc(line.name) + '<br><small>' + esc(line.size) + '</small>' + inside + '</td><td class="n">' + line.qty + '</td><td class="n">' + rm(line.price) + '</td><td class="n">' + rm(line.price * line.qty) + '</td></tr>';
    }).join('');
    var sums = [['Products', rm(order.subtotal)]];
    if (order.discount) sums.push(['Voucher ' + esc(order.voucher), '\u2212 ' + rm(order.discount)]);
    sums.push(['Postage', rm(order.shipping)]);
    if (order.fee) sums.push(['Payment fee', rm(order.fee)]);
    win.document.write('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Invoice ' + esc(order.id) + '</title><style>' +
      'body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#161823;max-width:720px;margin:40px auto;padding:0 24px}' +
      'h1{font-size:24px;margin:0}header{display:flex;justify-content:space-between;gap:24px;margin-bottom:32px}small,.m{color:#6b7280}' +
      'table{width:100%;border-collapse:collapse;margin:24px 0}th,td{padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:left;vertical-align:top}' +
      'th{font-size:12px;color:#6b7280;font-weight:500}.n{text-align:right;white-space:nowrap}.sum td{border:0;padding:4px 8px}.total td{font-weight:700;font-size:16px;border-top:2px solid #161823}' +
      '.cols{display:flex;gap:48px}button{margin-top:24px;padding:10px 18px;border:0;border-radius:10px;background:#fe2c55;color:#fff;font:inherit;cursor:pointer}@media print{button{display:none}body{margin:0}}' +
      '</style></head><body><header><div><h1>Invoice</h1><div class="m">' + esc(order.id) + '</div></div>' +
      '<div style="text-align:right"><strong>CHEZ H.H ENTERPRISE</strong><br><small>202003104948 (RA0057637-W)<br>chezprofessional.com \u00b7 +60 11-5950 0464</small></div></header>' +
      '<div class="cols"><div><small>Bill to</small><br><strong>' + esc(order.name) + '</strong><br>' + addressLines(order).map(esc).join('<br>') +
      (order.phone ? '<br>' + esc(order.phone) : '') + (order.email ? '<br>' + esc(order.email) : '') + '</div>' +
      '<div><small>Date paid</small><br>' + esc(formatDate(order.paid_at || order.created_at)) + '<br><br><small>Paid by</small><br>CHIP' +
      (order.chip_purchase_id ? '<br><small>' + esc(order.chip_purchase_id) + '</small>' : '') + '</div></div>' +
      '<table><thead><tr><th>Item</th><th class="n">Qty</th><th class="n">Price</th><th class="n">Amount</th></tr></thead><tbody>' + rows + '</tbody>' +
      '<tbody>' + sums.map(function (s) { return '<tr class="sum"><td colspan="3" class="n">' + s[0] + '</td><td class="n">' + s[1] + '</td></tr>'; }).join('') +
      '<tr class="total"><td colspan="3" class="n">Total paid</td><td class="n">' + rm(order.total) + '</td></tr>' +
      (refundedAmount(order) ? '<tr class="sum"><td colspan="3" class="n">Refunded</td><td class="n">\u2212 ' + rm(refundedAmount(order)) + '</td></tr>' +
        '<tr class="sum"><td colspan="3" class="n"><strong>Balance kept</strong></td><td class="n"><strong>' + rm(Math.max(0, order.total - refundedAmount(order))) + '</strong></td></tr>' : '') +
      '</tbody></table>' +
      '<p class="m">Thank you for shopping with Chez Professional.</p><button onclick="print()">Print or save as PDF</button></body></html>');
    win.document.close();
  }

  // Header Print AWB: the ticked orders, or every order on screen that has an AWB to print
  document.querySelector('[data-head-print]').addEventListener('click', function () {
    if (!selectedShown().filter(canPrint).length) {
      var printable = visibleOrders().filter(canPrint);
      if (!printable.length) { showMessage('No orders here have an AWB to print yet. Book a courier first.'); return; }
      printable.forEach(function (order) { selected[order.id] = true; });
      render();
    }
    bulkPrint.click();
  });

  // Phones: Print AWB at the bottom and the printer icon do what the header button does
  ['[data-om-print]', '[data-om-print-icon]'].forEach(function (sel) {
    document.querySelector(sel).addEventListener('click', function () { document.querySelector('[data-head-print]').click(); });
  });
  // Phones: the search icon shows the search box above the cards
  document.querySelector('[data-om-search-icon]').addEventListener('click', function () {
    var open = !document.body.classList.contains('om-search');
    document.body.classList.toggle('om-search', open);
    this.setAttribute('aria-expanded', String(open));
    if (open) orderSearch.focus();
  });

  // The search box is in the top bar on every page: typing jumps to All orders
  searchInput.addEventListener('input', function () {
    orderSearch.value = searchInput.value;
    orderPage = 0;
    if (currentSection !== 'orders') { setView('all'); showSection('orders'); }
    else render();
  });

  /* --- Export the orders shown as a spreadsheet (CSV) --- */
  function ringgit(sen) {
    return typeof sen === 'number' ? (sen / 100).toFixed(2) : '';
  }

  function csvCell(value) {
    var text = value == null ? '' : String(value);
    if (/^[=+\-@]/.test(text)) text = "'" + text; // stop spreadsheets running it as a formula
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  document.querySelector('[data-export]').addEventListener('click', function () {
    var rows = [['Order', 'Date', 'Status', 'Name', 'Phone', 'Email', 'Address', 'Postcode', 'City', 'State', 'Country',
      'Items', 'Subtotal (RM)', 'Voucher', 'Discount (RM)', 'Shipping (RM)', 'Fee (RM)', 'Total (RM)', 'Courier', 'AWB']];
    visibleOrders().forEach(function (order) {
      rows.push([order.id, formatDate(order.created_at), statusOf(order).chip + (order.is_test ? ' (test)' : ''),
        order.name, order.phone, order.email, [order.address1, order.address2].filter(Boolean).join(', '),
        order.postcode, order.city, order.state, order.country || 'MY', order.items.map(itemText).join('; '),
        ringgit(order.subtotal), order.voucher || '', ringgit(order.discount || 0), ringgit(order.shipping), ringgit(order.fee), ringgit(order.total),
        order.ep_courier || '', order.ep_awb || '']);
    });
    var csv = '\ufeff' + rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'chez-orders-' + view + '-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  });

  // `notice` is shown once the list has loaded (ignored when load is used as a promise callback)
  function load(notice) {
    showMessage('Loading…');
    return Promise.all([
      api('GET'),
      // Open refund requests show as "Refund requested"; the list still loads if this fails
      request('/api/admin/refunds', 'GET').catch(function () { return { refunds: [] }; })
    ]).then(function (res) {
      var data = res[0];
      showApp();
      showMessage(typeof notice === 'string' ? notice : '');
      orders = data.orders;
      openRefunds = {};
      refundsByOrder = {};
      res[1].refunds.forEach(function (r) {
        if (r.status === 'open' || r.status === 'approved') openRefunds[r.order_id] = true;
        if (r.status === 'rejected') return;
        var entry = refundsByOrder[r.order_id] || (refundsByOrder[r.order_id] = { paid: 0, reasons: [] });
        if (r.status === 'refunded') entry.paid += Number(r.amount) || 0;
        if (r.reason) entry.reasons.push(r.reason);
      });
      fillFilterMenus();
      easyparcel = data.easyparcel || easyparcel;
      // Forget ticks on orders that have left this list (shipped, or another tab)
      var kept = {};
      orders.forEach(function (order) {
        if (selected[order.id] && isSelectable(order)) kept[order.id] = true;
      });
      selected = kept;
      if (!isPacker()) loadEasyParcelStatus();
      render();
      phone.loaded(person);
      if (isPacker()) return;
      syncTracking().then(function (res) {
        if (res.delivered && res.delivered.length) load(deliveredNotice(res.delivered));
      });
    }, function (error) {
      orders = [];
      render();
      handleError(error);
    });
  }

  /* --- EasyParcel courier booking --- */
  var DETAIL = { pickup: 'Pickup', dropoff: 'Drop-off', 'dropoff/pickup': 'Pickup or drop-off' };

  function shipApi(body) {
    return request('/api/admin/shipping', 'POST', body);
  }

  // Asks EasyParcel for the status of every parcel not delivered yet; the server marks the delivered ones.
  // At most once every 3 minutes, so opening pages back and forth does not ask again each time.
  var syncState = { at: 0, busy: null };
  function syncTracking() {
    if (!easyparcel.enabled) return Promise.resolve({ checked: 0, delivered: [] });
    if (syncState.busy) return syncState.busy;
    if (Date.now() - syncState.at < 3 * 60 * 1000) return Promise.resolve({ checked: 0, delivered: [] });
    syncState.at = Date.now();
    syncState.busy = shipApi({ action: 'sync' }).then(function (res) {
      syncState.busy = null;
      return res;
    }, function () {
      syncState.busy = null;
      return { checked: 0, delivered: [] };
    });
    return syncState.busy;
  }
  function deliveredNotice(ids) {
    return ids.length === 1 ? ids[0] + ' was delivered (EasyParcel). It moved to Completed.'
      : ids.length + ' parcels were delivered (EasyParcel). They moved to Completed.';
  }

  function button(text, primary) {
    var node = el('button', 'button' + (primary ? ' button--primary' : ''), text);
    node.type = 'button';
    return node;
  }

  function linkButton(href, text) {
    var node = el('a', 'button', text);
    node.href = href;
    node.target = '_blank';
    node.rel = 'noopener';
    return node;
  }

  /** Courier details for a booked order (hidden when there is nothing to show yet). */
  function fillShipBox(order, box) {
    box.textContent = '';
    box.hidden = !order.ep_order_no;
    if (!order.ep_order_no) return;

    var note = el('p', 'ship__note');
    note.setAttribute('role', 'status');
    var actions = el('div', 'ship__actions');

    function fail(error) {
      if (error.status === 401) showLogin();
      else note.textContent = error.message;
    }

    box.appendChild(el('p', 'ship__title', (order.ep_courier || 'Courier') + (order.ep_awb ? ' · AWB ' + order.ep_awb : '')));
    note.textContent = order.ep_status || (order.ep_awb ? '' : 'Booked. The AWB is not ready yet; press Get AWB in a few minutes.');
    if (order.ep_tracking_url) actions.appendChild(linkButton(order.ep_tracking_url, 'Tracking page'));
    if (!order.ep_awb && easyparcel.enabled) {
      var refreshAwb = button('Get AWB', true);
      refreshAwb.addEventListener('click', function () {
        refreshAwb.disabled = true;
        shipApi({ id: order.id, action: 'refresh' }).then(function () { load(); }, function (error) {
          refreshAwb.disabled = false;
          fail(error);
        });
      });
      actions.appendChild(refreshAwb);
    }
    if (order.ep_awb && easyparcel.enabled) {
      var check = button('Check status');
      check.addEventListener('click', function () {
        check.disabled = true;
        note.textContent = 'Checking…';
        shipApi({ id: order.id, action: 'track' }).then(function (data) {
          check.disabled = false;
          note.textContent = data.status;
        }, function (error) {
          check.disabled = false;
          fail(error);
        });
      });
      actions.appendChild(check);
    }
    if (actions.childNodes.length) box.appendChild(actions);
    box.appendChild(note);
  }

  function openBooking(order, box) {
    box.textContent = '';
    var rates = [];
    var form = el('form', 'ship__form');
    if (easyparcel.demo) form.appendChild(el('p', 'ship__demo', 'EasyParcel demo: nothing is really shipped or charged.'));

    var weightRow = el('div', 'ship__weight');
    var weightId = 'weight-' + order.id;
    var weightLabel = el('label', null, 'Parcel weight (kg)');
    weightLabel.htmlFor = weightId;
    var weight = el('input');
    weight.id = weightId;
    weight.type = 'number';
    weight.step = '0.01';
    weight.min = '0.01';
    weight.max = '30';
    weight.inputMode = 'decimal';
    var refresh = el('button', 'button', 'Update prices');
    refresh.type = 'submit';
    weightRow.appendChild(weightLabel);
    weightRow.appendChild(weight);
    weightRow.appendChild(refresh);
    form.appendChild(weightRow);

    var dateRow = el('div', 'ship__weight');
    var dateId = 'date-' + order.id;
    var dateLabel = el('label', null, 'Pickup / drop-off date');
    dateLabel.htmlFor = dateId;
    var date = el('input');
    date.id = dateId;
    date.type = 'date';
    date.value = date.min = malaysiaToday();
    dateRow.appendChild(dateLabel);
    dateRow.appendChild(date);
    form.appendChild(dateRow);

    var choices = el('fieldset', 'ship__rates');
    choices.appendChild(el('legend', 'visually-hidden', 'Courier'));
    form.appendChild(choices);

    var note = el('p', 'ship__note');
    note.setAttribute('role', 'status');
    form.appendChild(note);

    // What the buyer paid for postage, and the courier priced at checkout
    if (order.ship_cost != null) {
      form.insertBefore(el('p', 'ship__note', 'At checkout: ' + (order.ship_courier || 'estimated postage') + ' ' + rm(order.ship_cost) +
        ' · buyer paid ' + (order.shipping ? rm(order.shipping) : 'nothing') + ' for postage'), weightRow);
    }

    var actions = el('div', 'ship__actions');
    var confirmButton = button('Book & pay', true);
    var cancel = button('Cancel');
    actions.appendChild(confirmButton);
    actions.appendChild(cancel);
    form.appendChild(actions);
    box.appendChild(form);

    function chosen() {
      var radio = choices.querySelector('input:checked');
      return radio ? rates[Number(radio.value)] : null;
    }

    function updateConfirm() {
      var rate = chosen();
      confirmButton.disabled = !rate;
      confirmButton.textContent = rate ? 'Book & pay ' + rm(rate.price) : 'Book & pay';
    }

    function getRates() {
      note.textContent = 'Getting courier prices…';
      confirmButton.disabled = true;
      refresh.disabled = true;
      shipApi({ id: order.id, action: 'quote', weight: weight.value }).then(function (data) {
        refresh.disabled = false;
        weight.value = data.weight;
        rates = data.rates;
        choices.querySelectorAll('.ship__rate').forEach(function (node) { node.remove(); });
        // The courier saved at checkout, unless the shop's default has changed since
        var saved = rates.findIndex(function (rate) { return rate.serviceId === order.ship_service; });
        var first = saved > 0 && (rates[saved].main || !rates[0].main) ? saved : 0;
        rates.forEach(function (rate, index) {
          var option = el('label', 'ship__rate');
          var radio = el('input');
          radio.type = 'radio';
          radio.name = 'rate-' + order.id;
          radio.value = String(index);
          radio.checked = index === first;
          radio.addEventListener('change', updateConfirm);
          var text = el('span', 'ship__rate-text');
          text.appendChild(el('strong', null, rate.courier + (rate.main ? ' (default)' : '')));
          // Most service names already say "(Pick Up)" or "(Drop-Off)"
          var detail = /pick|drop/i.test(rate.service) ? '' : DETAIL[rate.detail];
          text.appendChild(el('span', null, [rate.service, detail, rate.delivery].filter(Boolean).join(' · ')));
          option.appendChild(radio);
          option.appendChild(text);
          option.appendChild(el('span', 'ship__price', rm(rate.price)));
          choices.appendChild(option);
        });
        note.textContent = rates.length ? '' : 'No couriers are available for this address and weight.';
        updateConfirm();
      }, function (error) {
        refresh.disabled = false;
        if (error.status === 401) showLogin();
        else note.textContent = error.message;
      });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      getRates();
    });

    cancel.addEventListener('click', function () {
      fillShipBox(order, box);
    });

    confirmButton.addEventListener('click', function () {
      var rate = chosen();
      if (!rate) return;
      if (!window.confirm('Book ' + rate.courier + ' for ' + rm(rate.price) + '? It is paid from your EasyParcel credit straight away.')) return;
      confirmButton.disabled = true;
      cancel.disabled = true;
      note.textContent = 'Booking…';
      shipApi({ id: order.id, action: 'book', serviceId: rate.serviceId, weight: weight.value, collectDate: date.value }).then(function () {
        load('Courier booked for ' + order.id + '. Print the AWB and stick it on the parcel.');
      }, function (error) {
        if (error.status === 401) return showLogin();
        load(order.id + ': ' + error.message);
      });
    });

    getRates();
    weight.focus();
  }

  function malaysiaToday() {
    return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  }

  /* --- Several orders at once: book one courier for all, print every AWB in one PDF, mark shipped --- */
  var bulkBar = document.querySelector('[data-bulk]');
  var bulkAll = document.querySelector('[data-bulk-all]');
  var bulkCount = document.querySelector('[data-bulk-count]');
  var bulkBook = document.querySelector('[data-bulk-book]');
  var bulkPrint = document.querySelector('[data-bulk-print]');
  var bulkShipped = document.querySelector('[data-bulk-shipped]');
  var bulkDelete = document.querySelector('[data-bulk-delete]');
  var bulkDialog = document.querySelector('[data-bulk-dialog]');
  var bulkBusy = false;

  // Paid orders still waiting to be shipped can be ticked
  // Any order can be ticked (to delete it); booking, printing and Mark Shipped only use the ones still to ship
  function isSelectable(order) {
    return Boolean(order);
  }

  function isToShip(order) {
    return order.status === 'paid' && !order.shipped_at;
  }

  function canBook(order) {
    return isToShip(order) && easyparcel.enabled && !order.ep_order_no && (!order.is_test || easyparcel.demo);
  }

  // Booked, with an AWB link already or one EasyParcel can be asked for
  function canPrint(order) {
    return isToShip(order) && Boolean(order.ep_awb_link || (easyparcel.enabled && order.ep_order_no && order.ep_order_no !== 'booked'));
  }

  function selectableShown() {
    return visibleOrders().filter(isSelectable);
  }

  function selectedShown() {
    return selectableShown().filter(function (order) { return selected[order.id]; });
  }

  function plural(count, word) {
    return count + ' ' + word + (count === 1 ? '' : 's');
  }

  function renderBulk() {
    var shown = selectableShown();
    var picked = selectedShown();
    bulkBar.hidden = picked.length < 1; // shows once an order is ticked in the table
    bulkAll.checked = shown.length > 0 && picked.length === shown.length;
    bulkAll.indeterminate = picked.length > 0 && picked.length < shown.length;
    bulkCount.textContent = picked.length ? picked.length + ' of ' + shown.length + ' selected' : 'Select all (' + shown.length + ')';

    var toBook = picked.filter(canBook).length;
    var toPrint = picked.filter(canPrint).length;
    var shipping = true;
    var toShip = picked.filter(isToShip).length;
    bulkBook.hidden = !easyparcel.enabled || !shipping;
    bulkPrint.hidden = bulkShipped.hidden = !shipping;
    bulkBook.disabled = bulkBusy || !toBook;
    bulkBook.textContent = 'Book Courier' + (toBook ? ' (' + toBook + ')' : '');
    bulkPrint.disabled = bulkBusy || !toPrint;
    bulkPrint.textContent = 'Print AWB' + (toPrint ? ' (' + toPrint + ')' : '');
    bulkShipped.disabled = bulkBusy || !toShip;
    bulkShipped.textContent = 'Mark Shipped' + (toShip ? ' (' + toShip + ')' : '');
    bulkDelete.disabled = bulkBusy || !picked.length;
    bulkDelete.textContent = 'Delete' + (picked.length ? ' (' + picked.length + ')' : '');
  }

  bulkAll.addEventListener('change', function () {
    var tick = bulkAll.checked;
    selectableShown().forEach(function (order) {
      if (tick) selected[order.id] = true;
      else delete selected[order.id];
    });
    render();
  });

  // Runs task(item) for each item, `limit` at a time, in the list's order of starting
  function eachLimited(items, limit, task) {
    var next = 0;
    function worker() {
      if (next >= items.length) return Promise.resolve();
      var item = items[next++];
      return task(item).then(worker);
    }
    var workers = [];
    for (var i = 0; i < Math.min(limit, items.length); i++) workers.push(worker());
    return Promise.all(workers);
  }

  function orderLabel(order) {
    return order.id + ' (' + order.name + ', ' + (COUNTRY_NAMES[order.country] || order.state) + ')';
  }

  function fillIssues(listNode, rows) {
    listNode.textContent = '';
    rows.forEach(function (row) { listNode.appendChild(el('li', null, row)); });
    listNode.hidden = !rows.length;
  }

  bulkDialog.addEventListener('cancel', function (event) {
    if (bulkBusy) event.preventDefault(); // don't close halfway through booking
  });

  bulkBook.addEventListener('click', function () {
    var targets = selectedShown().filter(canBook);
    if (targets.length) openBulkBooking(targets);
  });

  function openBulkBooking(targets, after) {
    var quotes = {};
    var options = [];
    var balance = null;
    bulkDialog.textContent = '';

    var form = el('form', 'bulk-dialog__body');
    form.method = 'dialog';
    var title = el('h2', 'bulk-dialog__title', 'Book courier for ' + plural(targets.length, 'order'));
    form.appendChild(title);
    var intro = el('p', 'ship__note', 'One courier for all of them, at each order\u2019s usual parcel weight. To change a weight, book that order on its own.');
    form.appendChild(intro);
    if (easyparcel.demo) form.appendChild(el('p', 'ship__demo', 'EasyParcel demo: nothing is really shipped or charged.'));

    var dateRow = el('div', 'ship__weight');
    var dateLabel = el('label', null, 'Pickup / drop-off date');
    dateLabel.htmlFor = 'bulk-date';
    var date = el('input');
    date.id = 'bulk-date';
    date.type = 'date';
    date.value = date.min = malaysiaToday();
    dateRow.appendChild(dateLabel);
    dateRow.appendChild(date);
    form.appendChild(dateRow);

    var choices = el('fieldset', 'ship__rates');
    choices.appendChild(el('legend', 'visually-hidden', 'Courier'));
    form.appendChild(choices);

    var issues = el('ul', 'bulk-dialog__issues');
    issues.hidden = true;
    form.appendChild(issues);

    var note = el('p', 'ship__note');
    note.setAttribute('role', 'status');
    form.appendChild(note);

    var actions = el('div', 'ship__actions');
    var confirmButton = button('Book & pay', true);
    confirmButton.disabled = true;
    var cancel = button('Cancel');
    actions.appendChild(confirmButton);
    actions.appendChild(cancel);
    form.appendChild(actions);
    bulkDialog.appendChild(form);
    bulkDialog.showModal();

    cancel.addEventListener('click', function () { bulkDialog.close(); });

    function chosen() {
      var radio = choices.querySelector('input:checked');
      return radio ? options[Number(radio.value)] : null;
    }

    function update() {
      var option = chosen();
      var rows = [];
      targets.forEach(function (order) {
        var quote = quotes[order.id];
        if (quote && quote.error) rows.push(orderLabel(order) + ': ' + quote.error);
        else if (option && !(order.id in option.prices)) rows.push(orderLabel(order) + ': ' + option.courier + ' doesn\u2019t deliver there. Book it on its own.');
      });
      fillIssues(issues, rows.length ? ['Not included:'].concat(rows) : []);

      note.textContent = balance != null ? 'EasyParcel credit: ' + rm(balance) : '';
      confirmButton.disabled = !option;
      confirmButton.textContent = 'Book & pay';
      if (!option) return;
      var count = Object.keys(option.prices).length;
      confirmButton.textContent = 'Book ' + plural(count, 'order') + ' & pay ' + rm(option.total);
      if (balance != null && option.total > balance) {
        note.textContent = 'Not enough EasyParcel credit (' + rm(balance) + ') for ' + rm(option.total) + '. Top up in EasyParcel first, or tick fewer orders.';
        confirmButton.disabled = true;
      }
    }

    function showOptions() {
      var byService = {};
      targets.forEach(function (order) {
        var quote = quotes[order.id];
        if (!quote || !quote.rates) return;
        quote.rates.forEach(function (rate) {
          var option = byService[rate.serviceId];
          if (!option) {
            option = byService[rate.serviceId] = { serviceId: rate.serviceId, courier: rate.courier, service: rate.service, detail: rate.detail, delivery: rate.delivery, main: !!rate.main, total: 0, prices: {} };
            options.push(option);
          }
          option.prices[order.id] = rate.price;
          option.total += rate.price;
        });
      });
      // The shop's default courier first, then couriers that reach the most orders, then the cheapest
      options.sort(function (a, b) {
        return b.main - a.main || Object.keys(b.prices).length - Object.keys(a.prices).length || a.total - b.total;
      });

      options.forEach(function (option, index) {
        var count = Object.keys(option.prices).length;
        var row = el('label', 'ship__rate');
        var radio = el('input');
        radio.type = 'radio';
        radio.name = 'bulk-rate';
        radio.value = String(index);
        radio.checked = index === 0;
        radio.addEventListener('change', update);
        var text = el('span', 'ship__rate-text');
        text.appendChild(el('strong', null, option.courier + (option.main ? ' (default)' : '')));
        var detail = /pick|drop/i.test(option.service) ? '' : DETAIL[option.detail];
        text.appendChild(el('span', null, [option.service, detail, option.delivery].filter(Boolean).join(' · ')));
        text.appendChild(el('span', null, count === targets.length ? 'All ' + plural(count, 'order') : count + ' of ' + targets.length + ' orders'));
        row.appendChild(radio);
        row.appendChild(text);
        row.appendChild(el('span', 'ship__price', rm(option.total)));
        choices.appendChild(row);
      });
      update();
      if (!options.length) note.textContent = 'No courier can take these orders.';
    }

    var priced = 0;
    note.textContent = 'Getting courier prices… 0 of ' + targets.length;
    var signedOut = false;
    var credit = shipApi({ action: 'status' }).then(function (data) {
      if (data.connected) balance = data.balance;
    }, function () { /* credit is checked again by EasyParcel when booking */ });
    var prices = eachLimited(targets, 3, function (order) {
      if (signedOut) return Promise.resolve();
      return shipApi({ id: order.id, action: 'quote' }).then(function (data) {
        quotes[order.id] = { weight: data.weight, rates: data.rates };
      }, function (error) {
        if (error.status === 401) signedOut = true;
        quotes[order.id] = { error: error.message };
      }).then(function () {
        priced++;
        if (!options.length) note.textContent = 'Getting courier prices… ' + priced + ' of ' + targets.length;
      });
    });
    Promise.all([credit, prices]).then(function () {
      if (signedOut) {
        bulkDialog.close();
        return showLogin();
      }
      showOptions();
    });

    confirmButton.addEventListener('click', function () {
      var option = chosen();
      if (!option) return;
      var ids = targets.filter(function (order) { return order.id in option.prices; });
      if (!window.confirm('Book ' + option.courier + ' for ' + plural(ids.length, 'order') + ', ' + rm(option.total) + ' in total? It is paid from your EasyParcel credit straight away.')) return;

      bulkBusy = true;
      renderBulk();
      confirmButton.disabled = true;
      cancel.disabled = true;
      choices.disabled = true;
      date.disabled = true;
      var booked = [];
      var failed = [];
      var stop = '';
      var index = 0;

      function bookNext() {
        if (index >= ids.length) return Promise.resolve();
        var order = ids[index++];
        if (stop) {
          failed.push(orderLabel(order) + ': not booked (' + stop + ')');
          return bookNext();
        }
        note.textContent = 'Booking ' + index + ' of ' + ids.length + '…';
        return shipApi({ id: order.id, action: 'book', serviceId: option.serviceId, weight: quotes[order.id].weight, collectDate: date.value }).then(function () {
          booked.push(order.id);
        }, function (error) {
          if (error.status === 401) stop = 'signed out';
          // Without credit the rest would be refused too
          else if (/credit/i.test(error.message)) stop = 'not enough EasyParcel credit';
          failed.push(orderLabel(order) + ': ' + error.message);
        }).then(bookNext);
      }

      bookNext().then(function () {
        bulkBusy = false;
        // Keep the booked orders ticked, ready for Print AWB
        selected = {};
        booked.forEach(function (id) { selected[id] = true; });
        title.textContent = booked.length ? 'Couriers booked' : 'Nothing booked';
        intro.hidden = true;
        choices.hidden = true;
        dateRow.hidden = true;
        confirmButton.remove();
        cancel.disabled = false;
        cancel.textContent = 'Done';
        note.textContent = plural(booked.length, 'order') + ' booked with ' + option.courier + '.' +
          (booked.length ? ' Press Print AWB to print all the labels.' : '');
        fillIssues(issues, failed.length ? ['Not booked:'].concat(failed) : []);
        bulkDialog.addEventListener('close', function () {
          if (stop === 'signed out') return showLogin();
          (after || load)(booked.length ? plural(booked.length, 'courier') + ' booked. The booked orders are still ticked: press Print AWB to print all their labels.' : '');
        }, { once: true });
      });
    });
  }

  /* Print AWB: one PDF with every selected order's A6 label, opened in a new tab to print */
  var pdfLib = null;

  function loadPdfLib() {
    if (!pdfLib) {
      pdfLib = new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = '/admin/vendor/pdf-lib-1.17.1.min.js';
        script.onload = function () { resolve(window.PDFLib); };
        script.onerror = function () {
          pdfLib = null;
          reject(new Error('Couldn\u2019t load the PDF tool. Check the internet connection and try again.'));
        };
        document.head.appendChild(script);
      });
    }
    return pdfLib;
  }

  function awbLink(order) {
    if (order.ep_awb_link) return Promise.resolve(order.ep_awb_link);
    // Some couriers issue the AWB a little after booking
    return shipApi({ id: order.id, action: 'refresh' }).then(function (data) {
      if (!data.awbLink) throw new Error('the AWB isn\u2019t ready yet, try again in a few minutes');
      order.ep_awb_link = data.awbLink;
      return data.awbLink;
    });
  }

  // Through our server: the browser isn't allowed to read EasyParcel's PDF directly (no CORS)
  function fetchPdf(order) {
    return fetch('/api/admin/awb', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: order.id }),
      credentials: 'same-origin',
      cache: 'no-store'
    }).then(function (res) {
      if (res.ok) return res.arrayBuffer();
      return res.json().catch(function () { return {}; }).then(function (data) {
        var error = new Error(data.error || 'EasyParcel didn\u2019t send the AWB (' + res.status + ')');
        error.status = res.status;
        throw error;
      });
    });
  }

  // Printing the AWB means the parcel is going out: move those orders to Shipped
  function markShipped(orders) {
    var failed = [];
    return eachLimited(orders, 3, function (order) {
      return api('POST', { id: order.id, action: 'shipped' }).then(null, function (error) {
        if (error.status === 401) throw error;
        failed.push(order.id);
      });
    }).then(function () { return failed; });
  }

  bulkPrint.addEventListener('click', function () {
    var targets = selectedShown().filter(canPrint);
    if (!targets.length) return;
    printAwbs(targets, function (notice) {
      selected = {};
      load(notice);
    });
  });

  // Used by the Orders page and the Shipping page (Figma 14:203); after(notice) runs when done
  // watch (phone.js): step(order) after each AWB, failed() when nothing could be printed; the file then stays open to open again
  function printAwbs(targets, after, watch) {
    // Open the tab now, while it still counts as a click (pop-up blockers)
    var tab = window.open('', '_blank');
    if (tab) tab.document.write('<title>AWB</title><p style="font:16px -apple-system,sans-serif;padding:24px">Preparing ' + plural(targets.length, 'AWB') + '…</p>');

    bulkBusy = true;
    renderBulk();
    if (!watch) showMessage('Preparing ' + plural(targets.length, 'AWB') + '…');
    var files = [];
    var skipped = [];
    eachLimited(targets, 3, function (order) {
      return awbLink(order).then(function () { return fetchPdf(order); }).then(function (bytes) {
        files.push({ order: order, bytes: bytes });
      }, function (error) {
        if (error.status === 401) throw error;
        skipped.push(order.id + ': ' + error.message);
      }).then(function () { if (watch) watch.step(order); });
    }).then(function () {
      if (!files.length) throw new Error('No AWB could be printed. ' + skipped.join('; '));
      return loadPdfLib();
    }).then(function (PDFLib) {
      // Same order as the list on screen
      files.sort(function (a, b) { return targets.indexOf(a.order) - targets.indexOf(b.order); });
      return PDFLib.PDFDocument.create().then(function (merged) {
        return files.reduce(function (chain, file) {
          return chain.then(function () {
            return PDFLib.PDFDocument.load(file.bytes, { ignoreEncryption: true }).then(function (doc) {
              return merged.copyPages(doc, doc.getPageIndices());
            }).then(function (pages) {
              pages.forEach(function (page) { merged.addPage(page); });
            }, function () {
              skipped.push(file.order.id + ': the AWB file couldn\u2019t be read');
            });
          });
        }, Promise.resolve()).then(function () {
          if (!merged.getPageCount()) throw new Error('No AWB could be printed. ' + skipped.join('; '));
          return merged.save();
        });
      });
    }).then(function (bytes) {
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      var printed = targets.length - skipped.length;
      var opened = Boolean(tab && !tab.closed);
      if (opened) {
        tab.location.href = url;
        tab = null; // the labels are open: keep that tab even if marking shipped fails
      } else {
        var link = document.createElement('a');
        link.href = url;
        link.download = 'AWB-' + malaysiaToday() + '.pdf';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      if (!watch) setTimeout(function () { URL.revokeObjectURL(url); }, 60 * 1000);
      var printedOrders = files.filter(function (file) {
        return !skipped.some(function (note) { return note.indexOf(file.order.id + ':') === 0; });
      }).map(function (file) { return file.order; });
      return markShipped(printedOrders).then(function (failed) {
        bulkBusy = false;
        after(plural(printed, 'AWB') + ' opened in a new tab: print from there on the A6 label printer. ' +
          plural(printedOrders.length - failed.length, 'order') + ' moved to Shipped.' +
          (failed.length ? ' Not moved: ' + failed.join(', ') + '.' : '') +
          (skipped.length ? ' Not included: ' + skipped.join('; ') + '.' : ''), {
          url: url,
          opened: opened,
          n: printed,
          moved: printedOrders.length - failed.length,
          stuck: failed,
          skipped: skipped.map(function (note) { var at = note.indexOf(': '); return [note.slice(0, at), note.slice(at + 2)]; })
        });
      });
    }).catch(function (error) {
      if (tab) tab.close();
      bulkBusy = false;
      renderBulk();
      if (watch) watch.failed();
      handleError(error);
    });
  }

  /* Delete: take test orders and own bookings off the list. They stay in the database, so a mistake can be undone. */
  bulkDelete.addEventListener('click', function () {
    var targets = selectedShown();
    if (!targets.length) return;
    var real = targets.filter(function (order) { return order.status === 'paid' && !order.is_test; }).length;
    if (!window.confirm('Delete ' + plural(targets.length, 'order') + ' from the list?' +
      (real ? ' ' + real + ' of them ' + (real === 1 ? 'is a paid order' : 'are paid orders') + ', so ' + (real === 1 ? 'it' : 'they') + ' will also leave the sales numbers.' : '') +
      ' This does not cancel any courier booking or refund a payment.')) return;
    bulkBusy = true;
    renderBulk();
    var failed = [];
    eachLimited(targets, 3, function (order) {
      return api('POST', { id: order.id, action: 'delete' }).then(null, function (error) {
        if (error.status === 401) throw error;
        failed.push(order.id);
      });
    }).then(function () {
      bulkBusy = false;
      selected = {};
      load(plural(targets.length - failed.length, 'order') + ' deleted.' + (failed.length ? ' Not deleted: ' + failed.join(', ') + '.' : ''));
    }, function (error) {
      bulkBusy = false;
      handleError(error);
    });
  });

  bulkShipped.addEventListener('click', function () {
    var targets = selectedShown().filter(isToShip);
    if (!targets.length) return;
    var unbooked = targets.filter(function (order) { return !order.ep_order_no; }).length;
    if (!window.confirm('Mark ' + plural(targets.length, 'order') + ' as shipped?' +
      (unbooked && easyparcel.enabled ? ' ' + unbooked + ' of them ' + (unbooked === 1 ? 'has' : 'have') + ' no courier booked.' : ''))) return;
    bulkBusy = true;
    renderBulk();
    var failed = [];
    eachLimited(targets, 3, function (order) {
      return api('POST', { id: order.id, action: 'shipped' }).then(null, function (error) {
        if (error.status === 401) throw error;
        failed.push(order.id);
      });
    }).then(function () {
      bulkBusy = false;
      load(plural(targets.length - failed.length, 'order') + ' marked as shipped.' + (failed.length ? ' Not changed: ' + failed.join(', ') + '.' : ''));
    }, function (error) {
      bulkBusy = false;
      handleError(error);
    });
  });

  /* --- EasyParcel reminder on the orders page (details are in Settings) --- */
  var epBar = document.querySelector('[data-ep-bar]');

  function loadEasyParcelStatus() {
    epBar.hidden = true;
    if (!easyparcel.enabled) return;
    shipApi({ action: 'status' }).then(function (data) {
      if (data.connected) return;
      epBar.textContent = '';
      epBar.appendChild(el('p', 'ep-bar__text', 'EasyParcel isn\u2019t connected, so couriers can\u2019t be booked yet.'));
      var open = button('Open Settings', true);
      open.addEventListener('click', function () { showSection('settings'); });
      epBar.appendChild(open);
      epBar.hidden = false;
    }, function () { /* shown in Settings */ });
  }

  /* --- Settings --- */
  var settingsSection = document.querySelector('[data-settings-section]');

  function service(name) {
    var card = settingsSection.querySelector('[data-service="' + name + '"]');
    return {
      card: card,
      status: function (text, ok) {
        var badge = card.querySelector('[data-service-status]');
        badge.textContent = text;
        badge.className = 'badge' + (ok ? ' badge--done' : ok === false ? ' badge--warn' : '');
      },
      facts: function (rows) {
        var list = card.querySelector('[data-service-facts]');
        list.textContent = '';
        rows.forEach(function (row) {
          if (row[1] == null || row[1] === '') return;
          var item = el('div', 'service__fact');
          item.appendChild(el('dt', null, row[0]));
          item.appendChild(el('dd', null, row[1]));
          list.appendChild(item);
        });
      }
    };
  }

  /* Meta Pixel: the ID every page uses for Facebook and Instagram ads tracking (assets/pixel.js) */
  var pixelForm = settingsSection.querySelector('[data-pixel-form]');

  // Settings > Pixel & tracking (Figma 54:220)
  function showPixel(meta) {
    pixelForm.elements.pixelId.value = meta.pixelId || '';
    var status = settingsSection.querySelector('[data-px-status]');
    status.textContent = '';
    status.appendChild(meta.pixelId ? pill('Connected', 'up') : pill('Not set up', 'muted'));
    settingsSection.querySelector('[data-px-test]').href = meta.pixelId
      ? 'https://business.facebook.com/events_manager2/list/pixel/' + meta.pixelId + '/test_events'
      : 'https://business.facebook.com/events_manager2';
    settingsSection.querySelector('[data-px-note]').textContent = meta.pixelId
      ? 'To remove the pixel, empty the box and save.'
      : 'Paste the Pixel ID from Meta Events Manager (Data sources → your pixel → Settings).';
    var body = settingsSection.querySelector('[data-px-events]');
    body.textContent = '';
    var week = Date.now() - 7 * 24 * 3600 * 1000;
    (meta.events || []).forEach(function (e) {
      var tr = el('tr');
      tr.appendChild(el('td', null, e.name));
      tr.appendChild(el('td', null, e.d1.toLocaleString('en-MY')));
      tr.appendChild(el('td', null, e.d7.toLocaleString('en-MY')));
      tr.appendChild(el('td', null, e.last ? timeAgo(e.last) : '—'));
      var cell = el('td');
      cell.appendChild(!meta.pixelId ? pill('Off', 'muted') : e.last && Date.parse(e.last) > week ? pill('Receiving', 'up') : pill('No events yet', 'wait'));
      tr.appendChild(cell);
      body.appendChild(tr);
    });
  }

  function savePixel(id) {
    request('/api/admin/settings', 'POST', { action: 'metaPixel', pixelId: id }).then(function () {
      showMessage(id ? 'Meta Pixel saved. Visitors get it within 5 minutes.' : 'Meta Pixel removed.');
      loadSettings();
    }, function (error) {
      settingsSection.querySelector('[data-px-note]').textContent = error.message;
      handleError(error);
    });
  }

  function drawTracking(data) {
    var t = data.tracking || {};
    var visits = settingsSection.querySelector('[data-px-visits]');
    visits.checked = t.visits !== false;
    settingsSection.querySelector('[data-px-domain]').textContent = data.site.replace(/^https?:\/\//, '') + ' · domain verified';

    var ads = settingsSection.querySelector('[data-px-ads]');
    ads.textContent = '';
    var howto = settingsSection.querySelector('[data-px-howto]');
    howto.hidden = true;
    if (data.adsReady) ads.appendChild(pill('Connected', 'up'));
    else {
      ads.appendChild(pill('Not connected', 'wait'));
      var how = el('button', 'button button--soft', 'How to connect');
      how.type = 'button';
      how.addEventListener('click', function () { howto.hidden = !howto.hidden; });
      ads.appendChild(how);
    }

    var tt = settingsSection.querySelector('[data-px-tt]');
    var hint = settingsSection.querySelector('[data-px-tt-hint]');
    tt.textContent = '';
    if (t.tiktokPixelId) {
      hint.textContent = 'Pixel ID ' + t.tiktokPixelId + ' · ViewContent, AddToCart, InitiateCheckout, CompletePayment';
      tt.appendChild(pill('Connected', 'up'));
      var remove = el('button', 'button button--soft', 'Remove');
      remove.type = 'button';
      remove.addEventListener('click', function () {
        if (!window.confirm('Remove the TikTok Pixel? TikTok ads will stop seeing visits and purchases.')) return;
        saveTiktok('');
      });
      tt.appendChild(remove);
    } else {
      hint.textContent = 'Optional · for TikTok ads';
      tt.appendChild(pill('Not set up', 'muted'));
      var add = el('button', 'button button--soft', 'Add');
      add.type = 'button';
      add.addEventListener('click', function () {
        tt.textContent = '';
        var form = el('form', 'px-tt-form');
        var input = el('input');
        input.placeholder = 'TikTok Pixel ID';
        input.autocomplete = 'off';
        input.setAttribute('aria-label', 'TikTok Pixel ID');
        var save = el('button', 'button button--dark', 'Save');
        save.type = 'submit';
        var cancel = el('button', 'button button--soft', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', function () { drawTracking(data); });
        form.appendChild(input);
        form.appendChild(save);
        form.appendChild(cancel);
        form.addEventListener('submit', function (event) {
          event.preventDefault();
          if (input.value.trim()) saveTiktok(input.value.trim());
        });
        tt.appendChild(form);
        input.focus();
      });
      tt.appendChild(add);
    }
  }

  function saveTiktok(id) {
    request('/api/admin/settings', 'POST', { action: 'tiktokPixel', pixelId: id }).then(function () {
      showMessage(id ? 'TikTok Pixel saved. Visitors get it within 5 minutes.' : 'TikTok Pixel removed.');
      loadSettings();
    }, handleError);
  }

  /* Settings > Notifications (Figma 56:2): where alerts go and which emails are sent */
  var ntForm = settingsSection.querySelector('[data-nt-form]');
  var ntResult = settingsSection.querySelector('[data-nt-result]');
  var ntSaved = null;

  function ntSay(text, ok) {
    ntResult.textContent = text || '';
    ntResult.className = 'st-result nt-result' + (text ? (ok ? ' nt-result--ok' : ' nt-result--bad') : '');
  }
  function ntValue() {
    var v = { action: 'notify', to: ntForm.elements.to.value.split(/[,;\s]+/).filter(Boolean), alerts: {}, phone: {}, buyer: {} };
    settingsSection.querySelectorAll('[data-nt]').forEach(function (box) {
      var k = box.dataset.nt.split('.');
      v[k[0]][k[1]] = box.checked;
    });
    return v;
  }
  // Short note at the bottom of the screen that fades by itself
  var ntToastTimer;
  function ntToast(text) {
    var t = document.querySelector('.nt-toast');
    if (!t) { t = el('div', 'nt-toast'); t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = text;
    t.classList.add('is-on');
    clearTimeout(ntToastTimer);
    ntToastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2000);
  }
  function saveNotify(message) {
    return request('/api/admin/settings', 'POST', ntValue()).then(function (saved) {
      ntSaved = saved;
      ntForm.elements.to.value = saved.to.join(', ');
      if (message) ntToast(message);
      return saved;
    }, function (error) { ntSay(error.message, false); throw error; });
  }
  function drawNotify(n) {
    ntSaved = n;
    ntSay('');
    ntForm.elements.to.value = (n.to || []).join(', ');
    settingsSection.querySelectorAll('[data-nt]').forEach(function (box) {
      var k = box.dataset.nt.split('.');
      box.checked = Boolean(n[k[0]] && n[k[0]][k[1]]);
    });
    var conn = settingsSection.querySelector('[data-nt-conn]');
    var howto = settingsSection.querySelector('[data-nt-howto]');
    conn.textContent = '';
    howto.hidden = true;
    if (n.ready) conn.appendChild(pill('Connected', 'up'));
    else {
      conn.appendChild(pill('Not connected', 'wait'));
      var how = el('button', 'button button--soft', 'How to connect');
      how.type = 'button';
      how.addEventListener('click', function () { howto.hidden = !howto.hidden; });
      conn.appendChild(how);
    }
    settingsSection.querySelector('[data-nt-test]').disabled = !n.ready;
  }
  ntForm.addEventListener('submit', function (event) {
    event.preventDefault();
    ntSay('');
    saveNotify('Alert address saved.').catch(function () {});
  });
  settingsSection.querySelectorAll('[data-nt]').forEach(function (box) {
    box.addEventListener('change', function () {
      ntSay('');
      saveNotify(box.checked ? 'Switched on.' : 'Switched off.').catch(function () { box.checked = !box.checked; });
    });
  });
  settingsSection.querySelector('[data-nt-test]').addEventListener('click', function () {
    var btn = this;
    btn.disabled = true;
    ntSay('Sending…', true);
    var typed = ntValue().to.join(',');
    var saving = ntSaved && typed === (ntSaved.to || []).join(',') ? Promise.resolve() : saveNotify();
    saving.then(function () {
      return request('/api/admin/settings', 'POST', { action: 'testEmail' });
    }).then(function (r) {
      ntSay('Test email sent to ' + r.to.join(', ') + '. Check the inbox (and spam).', true);
    }, function (error) { ntSay(error.message, false); }).then(function () { btn.disabled = false; });
  });

  /* Phone notifications (Web Push, Figma 58:2). The service worker is admin/sw.js. */
  var npPush = null; // { publicKey, devices }
  var npSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var npIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var npStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  var npReg = npSupported ? navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).catch(function (e) { console.error(e); return null; }) : Promise.resolve(null);

  function npLabel() {
    var ua = navigator.userAgent;
    var device = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone'
      : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Computer';
    if ((device === 'iPhone' || device === 'iPad') && npStandalone) return device + ' (Home Screen)';
    var browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    return browser + ' on ' + device + (npStandalone ? ' (app)' : '');
  }
  function npKey(text) {
    var raw = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function npSay(text, ok) {
    var r = settingsSection.querySelector('[data-np-result]');
    r.textContent = text || '';
    r.className = 'st-result nt-result' + (text ? (ok ? ' nt-result--ok' : ' nt-result--bad') : '');
  }
  function npMyId() {
    try { return Number(localStorage.getItem('chez-push-id')) || null; } catch (e) { return null; }
  }
  function npSetMyId(id) {
    try { if (id) localStorage.setItem('chez-push-id', String(id)); else localStorage.removeItem('chez-push-id'); } catch (e) { /* ignore */ }
  }

  function drawPush(push) {
    npPush = push || { publicKey: null, devices: [] };
    var mine = npMyId();
    var list = settingsSection.querySelector('[data-np-devices]');
    list.textContent = '';
    list.hidden = !npPush.devices.length;
    npPush.devices.forEach(function (d) {
      var li = el('li');
      var left = el('div');
      var text = el('div');
      text.style.display = 'block';
      text.appendChild(el('p', 'st-label', d.label || 'Device'));
      text.appendChild(el('p', 'st-hint', 'Added ' + dayText(d.created_at) + ' · ' + (d.last_at ? 'last alert ' + timeAgo(d.last_at) : 'no alerts yet')));
      left.appendChild(text);
      if (d.id === mine) left.appendChild(pill('This device', 'up'));
      li.appendChild(left);
      var remove = el('button', 'button button--soft', 'Remove');
      remove.type = 'button';
      remove.addEventListener('click', function () {
        if (!window.confirm('Stop phone notifications on ' + (d.label || 'this device') + '?')) return;
        npRemove(d.id);
      });
      li.appendChild(remove);
      list.appendChild(li);
    });
    settingsSection.querySelector('[data-np-test]').hidden = !npPush.devices.length;
    npDrawThis();
  }

  function npDrawThis() {
    var hint = settingsSection.querySelector('[data-np-hint]');
    var box = settingsSection.querySelector('[data-np-this]');
    box.textContent = '';
    hint.textContent = npLabel();
    if (!npSupported) {
      box.appendChild(pill('Not available', 'muted'));
      hint.textContent = npIOS && !npStandalone
        ? 'Open the admin from the Home Screen icon to turn this on (Safari → Share → Add to Home Screen).'
        : 'This browser can\u2019t show notifications. Use Chrome, or the Home Screen app on iPhone (iOS 16.4+).';
      return;
    }
    if (Notification.permission === 'denied') {
      box.appendChild(pill('Blocked', 'down'));
      hint.textContent = npIOS ? 'Allow it in iPhone Settings → Notifications → Chez Admin, then reopen the app.' : 'Notifications are blocked for this site. Allow them in the browser\u2019s site settings.';
      return;
    }
    npReg.then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).then(function (sub) {
      var mine = npMyId();
      var on = Boolean(sub && mine && npPush.devices.some(function (d) { return d.id === mine; }));
      box.textContent = '';
      box.appendChild(on ? pill('On', 'up') : pill('Off', 'muted'));
      var b = el('button', 'button ' + (on ? 'button--soft' : 'button--dark'), on ? 'Turn off for this device' : 'Turn on for this device');
      b.type = 'button';
      b.addEventListener('click', function () { if (on) npRemove(mine); else npTurnOn(b); });
      box.appendChild(b);
    });
  }

  function npTurnOn(btn) {
    npSay('');
    btn.disabled = true;
    // Asked straight from the tap: iPhone only allows the question then
    Notification.requestPermission().then(function (permission) {
      if (permission !== 'granted') throw new Error('Notifications were not allowed on this device.');
      if (!npPush.publicKey) throw new Error('Phone notifications are not ready on the server. Try again in a minute.');
      return npReg.then(function (reg) {
        if (!reg) throw new Error('This browser could not start notifications.');
        return navigator.serviceWorker.ready;
      });
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (old) {
        return old || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: npKey(npPush.publicKey) });
      });
    }).then(function (sub) {
      return request('/api/admin/settings', 'POST', { action: 'pushSubscribe', subscription: sub.toJSON(), label: npLabel() });
    }).then(function (r) {
      npSetMyId(r.id);
      drawPush(r.push);
      npSay('Phone notifications are on for this device.', true);
    }, function (error) {
      npSay(error.message, false);
      npDrawThis();
    }).then(function () { btn.disabled = false; });
  }

  function npRemove(id) {
    var mine = id === npMyId();
    request('/api/admin/settings', 'POST', { action: 'pushRemove', id: id }).then(function (r) {
      if (mine) {
        npSetMyId(null);
        npReg.then(function (reg) { return reg && reg.pushManager.getSubscription(); }).then(function (sub) { if (sub) sub.unsubscribe(); });
      }
      drawPush(r.push);
      npSay('Removed.', true);
    }, function (error) { npSay(error.message, false); });
  }

  settingsSection.querySelector('[data-np-test]').addEventListener('click', function () {
    var btn = this;
    btn.disabled = true;
    npSay('Sending…', true);
    request('/api/admin/settings', 'POST', { action: 'pushTest' }).then(function (r) {
      drawPush(r.push);
      npSay('Sent to ' + r.sent + ' device' + (r.sent === 1 ? '' : 's') + (r.failed ? ', ' + r.failed + ' failed' + (r.errors && r.errors[0] ? ' (' + r.errors[0] + ')' : '') : '') +
        (r.removed ? ', ' + r.removed + ' removed (no longer subscribed)' : '') + '.', !r.failed);
    }, function (error) { npSay(error.message, false); }).then(function () { btn.disabled = false; });
  });

  settingsSection.querySelector('[data-px-visits]').addEventListener('change', function (event) {
    var box = event.target;
    if (!box.checked && !window.confirm('Stop counting visitors? The Analytics page will show no new visits until it is switched on again.')) { box.checked = true; return; }
    request('/api/admin/settings', 'POST', { action: 'tracking', visits: box.checked }).then(function () {
      showMessage(box.checked ? 'Visitor counting is on.' : 'Visitor counting is off.');
    }, function (error) { box.checked = !box.checked; handleError(error); });
  });

  pixelForm.addEventListener('submit', function (event) {
    event.preventDefault();
    savePixel(pixelForm.elements.pixelId.value.replace(/\s/g, ''));
  });

  /* Settings (Figma 15:387): menu on the left, one part shown at a time */
  var stTab = 'payments';
  var stData = null;
  var stOff = null; // payment options switched off, while being changed

  function showStTab(name) {
    stTab = name;
    settingsSection.querySelectorAll('[data-st-tab]').forEach(function (b) { b.setAttribute('aria-current', String(b.dataset.stTab === name)); });
    settingsSection.querySelectorAll('[data-st-pane]').forEach(function (p) { p.hidden = p.dataset.stPane !== name; });
    updateStSave();
  }
  settingsSection.querySelectorAll('[data-st-tab]').forEach(function (b) {
    b.addEventListener('click', function () { showStTab(b.dataset.stTab); });
  });

  // Save changes: payment methods (Payments) or the pixel ID (Pixel & tracking)
  var stSave = document.querySelector('[data-st-save]');
  function methodsChanged() {
    if (!stData || !stData.chip.options || !stOff) return false;
    var saved = stData.chip.options.filter(function (o) { return !o.on; }).map(function (o) { return o.key; }).sort().join(',');
    return saved !== stOff.slice().sort().join(',');
  }
  function updateStSave() {
    var pixelChanged = stData && pixelForm.elements.pixelId.value.replace(/\s/g, '') !== ((stData.meta && stData.meta.pixelId) || '');
    stSave.disabled = !(stTab === 'payments' ? methodsChanged() : stTab === 'pixel' ? pixelChanged : stTab === 'shipping' ? shipChanged() : false);
    stSave.hidden = stTab !== 'payments' && stTab !== 'pixel' && stTab !== 'shipping';
  }
  pixelForm.elements.pixelId.addEventListener('input', updateStSave);
  stSave.addEventListener('click', function () {
    if (stTab === 'pixel') { pixelForm.requestSubmit(); return; }
    stSave.disabled = true;
    if (stTab === 'shipping') {
      request('/api/admin/settings', 'POST', shipValue()).then(function () {
        showMessage('Shipping settings saved.');
        loadSettings();
      }, function (error) { handleError(error); updateStSave(); });
      return;
    }
    request('/api/admin/settings', 'POST', { action: 'payments', off: stOff }).then(function () {
      showMessage('Payment methods saved. The checkout page shows the change within a minute.');
      loadSettings();
    }, function (error) { handleError(error); updateStSave(); });
  });

  function timeAgo(iso) {
    if (!iso) return 'never';
    var mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + ' min ago';
    if (mins < 48 * 60) return Math.round(mins / 60) + ' h ago';
    return dayText(iso);
  }

  function facts(box, rows) {
    box.textContent = '';
    rows.forEach(function (r) {
      if (r[1] == null || r[1] === '') return;
      box.appendChild(el('dt', null, r[0]));
      var dd = el('dd');
      if (r[1] instanceof Node) dd.appendChild(r[1]); else dd.textContent = r[1];
      box.appendChild(dd);
    });
  }
  function link(text, href) {
    var a = el('a', 'panel__link', text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  function drawSettingsMain(data) {
    stData = data;
    var c = data.chip;
    var site = SITE_URL.replace(/\/$/, '');

    facts(settingsSection.querySelector('[data-st-profile]'), [
      ['Store name', 'Chez Professional'],
      ['Website', link(site.replace(/^https?:\/\//, ''), site)],
      ['Phone / WhatsApp', data.shipFromPhone.replace(/^(\d{3})(\d{4})(\d+)$/, '$1-$2 $3')],
      ['Ships from', data.easyparcel.shipFrom],
      ['Currency', 'Malaysian ringgit (RM)'],
      ['Delivers to', data.postage.countries.join(', ')]
    ]);
    facts(settingsSection.querySelector('[data-st-seo]'), [
      ['Domain', link(site.replace(/^https?:\/\//, ''), site)],
      ['This preview', data.site.indexOf(site.replace(/^https?:\/\/(www\.)?/, '')) === -1 ? data.site.replace(/^https?:\/\//, '') : ''],
      ['Sitemap', link('/sitemap.xml', site + '/sitemap.xml')],
      ['Robots', link('/robots.txt', site + '/robots.txt')],
      ['Meta catalogue feed', link('/meta-catalog.csv', site + '/meta-catalog.csv')],
      ['Search Console', 'Set up (domain verified 29 Oct 2026)']
    ]);

    // Payments
    var live = settingsSection.querySelector('[data-st-live]');
    live.checked = !c.testMode;
    settingsSection.querySelector('[data-st-live-text]').textContent = c.testMode ? 'Off — using test keys (no real money)' : 'On — using live keys';
    settingsSection.querySelector('[data-st-brand]').value = c.brand || 'Not set';
    settingsSection.querySelector('[data-st-secret]').value = c.secretSet ? (c.testMode ? 'test_' : 'live_') + '•••••••••••• (saved in Cloudflare)' : 'Not set';
    var list = settingsSection.querySelector('[data-st-methods]');
    list.textContent = '';
    if (!c.options) list.appendChild(el('li', 'st-hint', 'CHIP could not be asked right now. Try again in a minute.'));
    else {
      stOff = c.options.filter(function (o) { return !o.on; }).map(function (o) { return o.key; });
      c.options.forEach(function (o) {
        var li = el('li');
        var label = el('label', 'st-method');
        var box = el('input');
        box.type = 'checkbox';
        box.checked = o.on;
        box.addEventListener('change', function () {
          stOff = stOff.filter(function (k) { return k !== o.key; });
          if (!box.checked) stOff.push(o.key);
          updateStSave();
        });
        label.appendChild(box);
        var logos = el('span', 'st-method__logos');
        (o.logos || []).slice(0, 2).forEach(function (src) {
          var img = el('img');
          img.src = src;
          img.alt = '';
          logos.appendChild(img);
        });
        label.appendChild(logos);
        label.appendChild(el('span', null, o.name));
        li.appendChild(label);
        list.appendChild(li);
      });
    }
    settingsSection.querySelector('[data-st-webhook]').value = data.webhook;
    var status = settingsSection.querySelector('[data-st-webhook-status]');
    status.textContent = '';
    var recent = data.sync.lastPaid && Date.now() - Date.parse(data.sync.lastPaid) < 7 * 86400000;
    status.appendChild(pill(recent ? 'Receiving payments' : 'No payment this week', recent ? 'up' : 'muted'));
    status.appendChild(el('span', 'st-hint', 'Last payment confirmed ' + timeAgo(data.sync.lastPaid)));
    var log = settingsSection.querySelector('[data-st-sync]');
    log.textContent = '';
    [
      ['Chip', 'payment confirmed', data.sync.lastPaid],
      ['EasyParcel', 'courier booked', data.sync.lastBooked],
      ['EasyParcel', 'parcel shipped', data.sync.lastShipped],
      ['Catalogue', 'prices, postage or vouchers changed', data.sync.catalogAt],
      ['Meta Pixel', 'pixel ID saved', data.sync.pixelAt]
    ].forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', 'st-sync__service', r[0]));
      tr.appendChild(el('td', 'st-sync__event', r[1].charAt(0).toUpperCase() + r[1].slice(1)));
      var when = el('td', 'st-sync__when', r[2] ? dayText(r[2]) + ', ' + timeOf(r[2]) : '—');
      tr.appendChild(when);
      var st = el('td', 'st-sync__status');
      st.appendChild(r[2] ? pill(timeAgo(r[2]), 'up') : pill('Not yet', 'muted'));
      tr.appendChild(st);
      log.appendChild(tr);
    });

    // Tracking
    drawTracking(data);
    if (data.notify) drawNotify(data.notify);
    drawPush(data.push);

    // Audit log
    var body = settingsSection.querySelector('[data-st-audit]');
    body.textContent = '';
    if (!data.audit.length) emptyRow(body, 5, 'Nothing recorded yet. Changes made from now on show here.');
    data.audit.forEach(function (a) {
      var tr = el('tr');
      cell(tr, dayText(a.at) + ', ' + timeOf(a.at));
      cell(tr, a.area.replace(/-/g, ' ').replace(/^./, function (x) { return x.toUpperCase(); }));
      cell(tr, a.action ? a.action.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() : '—');
      cell(tr, a.target || '—');
      cell(tr, pill(a.ok ? 'Done' : 'Failed', a.ok ? 'up' : 'down'));
      body.appendChild(tr);
    });
    updateStSave();
  }

  settingsSection.querySelector('[data-st-test]').addEventListener('click', function () {
    var button = this;
    var out = settingsSection.querySelector('[data-st-test-result]');
    button.disabled = true;
    out.textContent = 'Checking…';
    out.className = 'st-result';
    request('/api/admin/settings', 'POST', { action: 'testChip' }).then(function (r) {
      button.disabled = false;
      out.textContent = r.ok ? 'Connected (' + (r.testMode ? 'test' : 'live') + ') · ' + r.methods + ' payment methods · ' + rm(r.available) + ' available · ' + r.ms + ' ms' : 'Failed: ' + r.error;
      out.className = 'st-result ' + (r.ok ? 'is-ok' : 'is-bad');
    }, function (error) { button.disabled = false; out.textContent = error.message; out.className = 'st-result is-bad'; });
  });
  settingsSection.querySelector('[data-st-webhook-copy]').addEventListener('click', function () {
    var button = this;
    var input = settingsSection.querySelector('[data-st-webhook]');
    function done() { button.textContent = 'Copied'; setTimeout(function () { button.textContent = 'Copy'; }, 1500); }
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, function () { input.select(); });
    else { input.select(); document.execCommand('copy'); done(); }
  });

  /* Settings > Shipping (Figma 54:2): connection, credit, pickup address, couriers, postage, Auto-book */
  var spForm = settingsSection.querySelector('[data-sp-form]');
  var spAuto = settingsSection.querySelector('[data-sp-auto]');
  var spShip = null;     // what was last saved
  var spCouriers = null; // couriers as shown now: [{ name, on, main }]

  function shipValue() {
    var f = spForm.elements;
    var main = spCouriers.filter(function (c) { return c.main; })[0];
    return {
      action: 'shipping',
      pickup: { name: f.name.value, phone: f.phone.value, address1: f.address1.value, address2: f.address2.value, postcode: f.postcode.value, city: f.city.value, state: f.state.value },
      courier: main ? main.name : '',
      off: spCouriers.filter(function (c) { return !c.on; }).map(function (c) { return c.name; }),
      autoBook: spAuto.checked
    };
  }
  function shipChanged() {
    return Boolean(spShip && spCouriers) && JSON.stringify(shipValue()) !== spShip;
  }
  spForm.addEventListener('input', updateStSave);
  spForm.addEventListener('change', updateStSave);
  spForm.addEventListener('submit', function (event) { event.preventDefault(); });
  spAuto.addEventListener('change', function () {
    if (spAuto.checked && !window.confirm('Book a courier automatically for every paid order? Each booking is paid from EasyParcel credit straight away.')) spAuto.checked = false;
    updateStSave();
  });

  function spDrawCouriers() {
    var list = settingsSection.querySelector('[data-sp-couriers]');
    list.textContent = '';
    spCouriers.forEach(function (c) {
      var li = el('li', 'sp-courier');
      var label = el('label', 'st-method');
      var box = el('input');
      box.type = 'checkbox';
      box.checked = c.on;
      box.disabled = c.main;
      box.addEventListener('change', function () { c.on = box.checked; spDrawCouriers(); updateStSave(); });
      label.appendChild(box);
      label.appendChild(el('span', null, c.name));
      li.appendChild(label);
      if (c.main) li.appendChild(pill('Default', 'muted'));
      else if (c.on) {
        var make = el('button', 'sp-default', 'Make default');
        make.type = 'button';
        make.addEventListener('click', function () {
          spCouriers.forEach(function (o) { o.main = o === c; });
          spDrawCouriers();
          updateStSave();
        });
        li.appendChild(make);
      }
      list.appendChild(li);
    });
  }

  function drawStShipping(data) {
    var ep = data.easyparcel;
    var f = spForm.elements;
    var states = settingsSection.querySelector('[data-sp-states]');
    states.textContent = '';
    (ep.states || []).forEach(function (s) {
      var o = el('option', null, s[1]);
      o.value = s[0];
      states.appendChild(o);
    });
    ['name', 'phone', 'address1', 'address2', 'postcode', 'city', 'state'].forEach(function (k) { f[k].value = ep.pickup[k] || ''; });
    spAuto.checked = ep.autoBook;
    spCouriers = ep.couriers.map(function (c) { return { name: c.name, on: c.on || c.main, main: c.main }; });
    spDrawCouriers();
    spShip = JSON.stringify(shipValue());

    var p = data.postage;
    var rows = [['Peninsular Malaysia', p.flat.west, p.free && p.free.west], ['Sabah & Sarawak', p.flat.east, p.free && p.free.east], ['Labuan', p.flat.labuan, p.free && p.free.labuan]];
    var body = settingsSection.querySelector('[data-sp-postage]');
    body.textContent = '';
    rows.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', null, r[0]));
      tr.appendChild(el('td', null, rm(r[1]) + (r[2] ? ' · free from ' + rm(r[2]) : '')));
      body.appendChild(tr);
    });
    var abroad = el('tr');
    abroad.appendChild(el('td', null, 'Singapore & Brunei'));
    var cell = el('td');
    cell.appendChild(p.countries.length > 1 ? document.createTextNode('Courier rate') : pill('Closed', 'muted'));
    abroad.appendChild(cell);
    body.appendChild(abroad);

    drawShipConnection(ep);
    updateStSave();
  }

  function drawShipConnection(ep) {
    var text = settingsSection.querySelector('[data-sp-conn]');
    var actions = settingsSection.querySelector('[data-sp-conn-actions]');
    var credit = settingsSection.querySelector('[data-sp-credit]');
    actions.textContent = '';
    credit.hidden = true;
    if (!ep.configured) {
      text.textContent = 'Add the EasyParcel app\u2019s client ID and secret in Cloudflare to switch this on.';
      actions.appendChild(pill('Not set up', 'muted'));
      return;
    }
    text.textContent = 'Checking…';
    shipApi({ action: 'status' }).then(function (status) {
      actions.textContent = '';
      if (status.connected) {
        text.textContent = (status.demo ? 'Sandbox account (nothing is really shipped)' : 'Live account') + (status.connectedAt ? ' · connected ' + dayText(status.connectedAt) : '');
        actions.appendChild(pill('Connected', 'up'));
        var disconnect = el('button', 'button button--soft', 'Disconnect');
        disconnect.type = 'button';
        disconnect.addEventListener('click', function () {
          if (!window.confirm('Disconnect EasyParcel? Couriers can\u2019t be booked until it is connected again.')) return;
          shipApi({ action: 'disconnect' }).then(loadSettings, handleError);
        });
        actions.appendChild(disconnect);
        credit.hidden = false;
        settingsSection.querySelector('[data-sp-balance]').textContent = status.balance != null ? rm(status.balance) : '—';
      } else {
        text.textContent = 'Sign in to the shop\u2019s EasyParcel account to book couriers.';
        actions.appendChild(pill('Not connected', 'wait'));
        var connect = el('a', 'button button--primary sp-link', 'Connect EasyParcel');
        connect.href = '/api/admin/easyparcel-connect';
        actions.appendChild(connect);
      }
    }, function (error) {
      text.textContent = error.message;
      actions.appendChild(pill('Error', 'down'));
    });
  }
  settingsSection.querySelector('[data-sp-refresh]').addEventListener('click', function () {
    var value = settingsSection.querySelector('[data-sp-balance]');
    value.textContent = '…';
    shipApi({ action: 'status' }).then(function (status) {
      value.textContent = status.balance != null ? rm(status.balance) : '—';
    }, handleError);
  });

  function loadSettings() {
    request('/api/admin/settings', 'GET').then(function (data) {
      drawSettingsMain(data);
      drawStHome(data);

      drawStShipping(data);

      showPixel(data.meta || {});

    }, handleError);
  }

  function setView(name) {
    if (name === 'pending') name = 'unpaid';
    view = name;
    orderPage = 0;
    document.querySelectorAll('[data-view]').forEach(function (t) {
      t.setAttribute('aria-pressed', String(t.dataset.view === name));
    });
  }

  document.querySelectorAll('[data-view]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      setView(tab.dataset.view);
      render();
    });
  });

  loginForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var button = loginForm.querySelector('.login__submit');
    if (!loginForm.elements.username.value.trim() || !loginForm.elements.password.value) {
      showLogin('Please enter your username and password.');
      return;
    }
    button.disabled = true;
    request('/api/admin/login', 'POST', {
      username: loginForm.elements.username.value.trim(),
      password: loginForm.elements.password.value
    }).then(function () {
      button.disabled = false;
      enter();
    }, function (error) {
      button.disabled = false;
      loginForm.elements.password.value = '';
      showLogin(error.message);
    });
  });

  logoutButton.addEventListener('click', function () {
    request('/api/admin/logout', 'POST').then(function () {
      orders = [];
      render();
      showLogin();
    }, handleError);
  });

  /* --- Orders / Analytics switch --- */
  var ordersSection = document.querySelector('[data-orders-section]');
  var analyticsSection = document.querySelector('[data-analytics-section]');
  var analyticsBody = document.querySelector('[data-analytics-body]');
  var tooltip = document.querySelector('[data-tooltip]');
  var statsDays = 30;
  var lastStats = null;

  var dashboardSection = document.querySelector('[data-dashboard-section]');
  var currentSection = 'dashboard';

  var SECTIONS = {
    dashboard: { title: 'Dashboard', sub: '', load: loadDashboard },
    orders: { title: 'Orders', sub: 'Manage and fulfil customer orders', load: load },
    products: { title: 'Products', sub: 'Manage catalogue, stock and pricing', load: function () { showPView(pView); return loadProducts(); } },
    shipping: { title: 'Shipping', sub: 'Couriers, rates and AWB fulfilment', load: function () { return loadShipping(); } },
    finance: { title: 'Finance', sub: 'Balances, settlements and reconciliation', load: function () { return loadFinance(); } },
    marketing: { title: 'Marketing', sub: 'Pixel, catalogue, vouchers and campaigns', load: function () { showMkTab(mkTab); return loadMarketing(); } },
    analytics: { title: 'Analytics', sub: 'Sales, funnel and product performance', load: loadStats },
    customers: { title: 'Customers', sub: 'Buyers, loyalty and orders', load: function () { return loadCustomers(); } },
    settings: { title: 'Settings', sub: 'Store configuration and integrations', load: loadSettings }
  };

  function showSection(name) {
    var section = SECTIONS[name];
    if (phone.on) {
      currentSection = name;
      document.body.dataset.section = name;
      phone.section(name);
      return;
    }
    document.querySelectorAll('[data-section]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.section === name));
    });
    currentSection = name;
    document.body.classList.toggle('is-dash', name === 'dashboard');
    document.body.dataset.section = name;
    document.querySelector('[data-om-icons]').hidden = name !== 'orders';
    document.querySelectorAll('[data-m-icons]').forEach(function (g) { g.hidden = g.dataset.mIcons !== name; });
    document.body.classList.remove('st-m-pane', 'cu-sheet-open');
    var tip = document.querySelector('[data-tooltip]');
    if (tip) tip.hidden = true;
    var more = document.querySelector('[data-more]');
    if (more) more.setAttribute('aria-pressed', String(!!document.querySelector('[data-more-section="' + name + '"]')));
    pageTop();
    dashboardSection.hidden = name !== 'dashboard';
    ordersSection.hidden = name !== 'orders';
    analyticsSection.hidden = name !== 'analytics';
    settingsSection.hidden = name !== 'settings';
    document.querySelectorAll('[data-page-section]').forEach(function (page) { page.hidden = page.dataset.pageSection !== name; });
    showMessage('');
    document.querySelector('[data-order-actions]').hidden = name !== 'orders';
    document.querySelector('[data-product-actions]').hidden = name !== 'products';
    document.querySelector('[data-pm-actions]').hidden = true;
    document.querySelector('[data-ship-actions]').hidden = name !== 'shipping';
    document.querySelector('[data-fin-actions]').hidden = name !== 'finance';
    document.querySelector('[data-mk-actions]').hidden = name !== 'marketing';
    document.querySelector('[data-an-actions]').hidden = name !== 'analytics';
    document.querySelector('[data-cu-actions]').hidden = name !== 'customers';
    document.querySelector('[data-st-actions]').hidden = name !== 'settings';
    document.querySelector('[data-dash-actions]').hidden = name !== 'dashboard';
    document.querySelector('[data-page-title]').textContent = section.title;
    document.querySelector('[data-page-sub]').textContent = name === 'dashboard' ? todayText() + ' \u00b7 Overview of your store' : section.sub;
    section.load();
  }

  document.querySelectorAll('[data-section]').forEach(function (button) {
    button.addEventListener('click', function () { showSection(button.dataset.section); });
  });

  document.querySelector('[data-an-days]').addEventListener('change', function () {
    statsDays = this.value;
    loadStats();
  });
  document.querySelector('[data-an-export]').addEventListener('click', function () {
    if (!lastStats) return;
    var rows = [['Day', 'Visitors', 'Page views', 'Orders', 'Sales (RM)']];
    lastStats.daily.forEach(function (d) { rows.push([d.day, d.visitors, d.views, d.orders, (d.sales / 100).toFixed(2)]); });
    if (lastStats.breakdown) {
      rows.push([]);
      rows.push(['Sales breakdown', 'Note', 'Amount']);
      breakdownRows(lastStats.breakdown).forEach(function (r) { rows.push([r[0], r[1], r[2].replace('−', '-')]); });
    }
    rows.push([]);
    rows.push(['Product', 'Size', 'Units', 'Revenue (RM)']);
    lastStats.products.forEach(function (p) { rows.push([p.name, p.size, p.qty, (p.sales / 100).toFixed(2)]); });
    downloadCsv(rows, 'chez-analytics-' + lastStats.since + '-' + lastStats.range + '.csv');
  });

  function loadStats() {
    // Keep the previous numbers on screen, dimmed, while the new range loads
    analyticsBody.classList.add('is-loading');
    request('/api/admin/stats?days=' + statsDays, 'GET').then(function (data) {
      analyticsBody.classList.remove('is-loading');
      showMessage('');
      lastStats = data;
      renderStats(data);
      loadRoas();
    }, function (error) {
      analyticsBody.classList.remove('is-loading');
      handleError(error);
    });
  }

  /* --- Formatting --- */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function shortDate(day) {
    var parts = day.split('-');
    return Number(parts[2]) + ' ' + MONTHS[Number(parts[1]) - 1];
  }

  function compact(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(n >= 10000000 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return String(n);
  }

  function rmCompact(sen) {
    return 'RM ' + compact(Math.round(sen / 100));
  }

  function percent(fraction) {
    if (!fraction) return '0%';
    var value = fraction * 100;
    return (value < 10 ? value.toFixed(1) : Math.round(value)) + '%';
  }

  /* --- Render --- */
  var AN_RANGE = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', month: 'This month' };

  function renderStats(data) {
    var t = data.totals;
    var prev = data.previous;
    var prevAov = prev.orders ? prev.sales / prev.orders : 0;
    var prevConv = prev.visitors ? prev.orders / prev.visitors : 0;
    var cards = document.querySelector('[data-an-cards]');
    cards.textContent = '';
    [
      ['Sales', t.sales >= 100000 ? 'RM ' + Math.round(t.sales / 100).toLocaleString('en-MY') : rm(t.sales), change(t.sales, prev.sales)],
      ['Orders', t.orders.toLocaleString('en-MY'), change(t.orders, prev.orders)],
      ['Avg. order value', t.orders ? rm(t.averageOrder) : '—', change(t.averageOrder, prevAov)],
      ['Conversion rate', percent(t.conversion), change(t.conversion, prevConv)]
    ].forEach(function (c) {
      var card = el('article', 'fin-card');
      card.title = 'Compared with the ' + (data.range === 'month' ? 'same days last month' : data.days + ' days before');
      card.appendChild(el('p', 'fin-card__label', c[0]));
      card.appendChild(el('p', 'fin-card__value', c[1]));
      card.appendChild(changePill(c[2]));
      cards.appendChild(card);
    });

    // Daily sales: one bar per day
    var label = AN_RANGE[data.range] || ('Last ' + data.days + ' days');
    document.querySelector('[data-an-daily-sub]').textContent = label + ' · ' + shortDate(data.daily[0].day) + ' – ' + shortDate(data.daily[data.daily.length - 1].day);
    document.querySelector('[data-an-daily-total]').textContent = rm(t.sales) + ' from ' + plural(t.orders, 'order', 'orders');
    var bars = document.querySelector('[data-an-bars]');
    bars.textContent = '';
    var max = Math.max.apply(null, data.daily.map(function (d) { return d.sales; }).concat([1]));
    bars.style.setProperty('--n', data.daily.length);
    data.daily.forEach(function (d) {
      var bar = el('span', 'an-bars__bar' + (d.sales ? '' : ' is-zero'));
      bar.style.height = d.sales ? Math.max(3, Math.round(d.sales / max * 100)) + '%' : '3px';
      bar.title = shortDate(d.day) + ': ' + rm(d.sales) + ' · ' + plural(d.orders, 'order', 'orders');
      bars.appendChild(bar);
    });
    if (!t.sales) bars.appendChild(el('p', 'mk-bars__empty', 'No paid orders in this period yet.'));

    drawBreakdown(data.breakdown);

    // Funnel: visitors → cart → checkout → paid
    var funnel = document.querySelector('[data-an-funnel]');
    funnel.textContent = '';
    var steps = [['Visits', t.visitors], ['Add to cart', Math.max(t.cartVisitors || 0, t.checkoutVisitors)], ['Checkout', t.checkoutVisitors], ['Clicked Buat Pesanan', t.payVisitors || 0], ['Reached payment page', t.gatewayVisitors || 0], ['Purchase', t.orders]];
    steps.forEach(function (st) {
      var share = t.visitors ? st[1] / t.visitors : 0;
      var li = el('li', 'an-funnel__step');
      var head = el('p', 'an-funnel__name');
      head.appendChild(document.createTextNode(st[0] + '  '));
      head.appendChild(el('span', 'an-funnel__count', st[1].toLocaleString('en-MY')));
      li.appendChild(head);
      var row = el('div', 'an-funnel__row');
      var track = el('div', 'an-funnel__track');
      var fill = el('div', 'an-funnel__fill');
      fill.style.width = (st[1] ? Math.max(1.5, Math.min(100, share * 100)) : 0) + '%';
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el('span', 'an-funnel__pct', t.visitors ? percent(share) : '—'));
      li.appendChild(row);
      funnel.appendChild(li);
    });

    // Top products, with their share of product sales
    var body = document.querySelector('[data-an-products]');
    body.textContent = '';
    var productTotal = data.products.reduce(function (sum, p) { return sum + p.sales; }, 0);
    if (!data.products.length) emptyRow(body, 4, 'No paid orders in this period yet.');
    data.products.slice(0, 6).forEach(function (p) {
      var tr = el('tr');
      var name = el('div', 'name-cell');
      var img = el('img', 'thumb');
      img.src = productImage(p.id);
      img.alt = '';
      img.loading = 'lazy';
      name.appendChild(img);
      var text = el('div');
      text.appendChild(el('p', 'name-cell__title', p.name));
      if (p.size) text.appendChild(el('p', 'name-cell__sub', p.size));
      name.appendChild(text);
      cell(tr, name);
      cell(tr, String(p.qty), 'num');
      cell(tr, rm(p.sales), 'num');
      cell(tr, productTotal ? Math.round(p.sales / productTotal * 100) + '%' : '—', 'num');
      body.appendChild(tr);
    });

    drawVisitors(data);
    drawSources(data.sources);
    drawDevices(data.devices);
    drawPages(data.pages);
    if (!anHistoryLoaded) loadHistory();
  }

  // Sales breakdown: [name, small text, amount, is it a total]. Fees not known yet are left out, and said
  function breakdownRows(b) {
    var orders = plural(b.orders, 'order', 'orders');
    function known(fee, all, some) { return !b.orders ? 'No orders yet' : fee.known < b.orders ? some + ' ' + fee.known + ' of ' + orders : all; }
    function less(n) { return n ? '− ' + rm(n) : rm(0); }
    var waits = b.chip.known < b.orders || b.courier.known < b.orders;
    return [
      ['Total sales', 'With postage, before vouchers', rm(b.gross)],
      ['CHIP fees', known(b.chip, 'Taken from each payment', 'Known for'), b.orders && !b.chip.known ? '—' : less(b.chip.amount)],
      ['EasyParcel fees', known(b.courier, 'Every order booked', 'Booked for'), b.orders && !b.courier.known ? '—' : less(b.courier.amount)],
      ['Vouchers', 'Used on ' + plural(b.vouchers.orders, 'order', 'orders'), less(b.vouchers.amount)],
      b.refunds.amount ? ['Refunds', 'Paid back on ' + plural(b.refunds.orders, 'order', 'orders'), less(b.refunds.amount)] : null,
      ['Net sales', waits ? 'Before the fees not known yet' : 'After everything above', rm(b.net), true],
      ['Taken off', b.gross ? 'Net sales is ' + percent(b.net / b.gross) + ' of total sales' : 'Percent of total sales', b.gross ? percent((b.gross - b.net) / b.gross) : '—']
    ].filter(Boolean);
  }

  function drawBreakdown(b) {
    var dl = document.querySelector('[data-an-breakdown]');
    dl.textContent = '';
    if (!b) return;
    breakdownRows(b).forEach(function (r) {
      var dt = el('dt', r[3] ? 'facts__total' : null, r[0]);
      dt.appendChild(el('small', null, r[1]));
      dl.appendChild(dt);
      dl.appendChild(el('dd', r[3] ? 'facts__total' : null, r[2]));
    });
  }

  /* --- Analytics: visitors, sources, devices, pages, daily numbers by month --- */
  var FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var anHistoryLoaded = false;

  /* --- Ad return (ROAS) --- */
  var roasBox = document.querySelector('[data-an-roas]');
  var roasForm = roasBox.querySelector('[data-roas-form]');
  var ROAS_NAMES = { Meta: 'Facebook & Instagram', TikTok: 'TikTok', Google: 'Google', Other: 'Other' };
  var ROAS_LOGO = { Meta: 'facebook', TikTok: 'tiktok', Google: 'google' };

  function roasText(value) {
    return value === null || value === undefined ? '—' : value.toFixed(2) + 'x';
  }

  function loadRoas() {
    request('/api/admin/ads?days=' + statsDays, 'GET').then(drawRoas, function (error) {
      roasBox.querySelector('[data-roas-foot]').textContent = 'Ad return could not be loaded: ' + error.message;
    });
  }

  function drawRoas(data) {
    var t = data.totals;
    roasBox.querySelector('[data-roas-sub]').textContent = 'Ad spend against the sales it brought in · ' + shortDate(data.since) + ' – ' + shortDate(data.until);
    var stats = roasBox.querySelector('[data-roas-stats]');
    stats.textContent = '';
    anStat(stats, 'Ad spend', t.spend ? rm(t.spend) : 'RM 0', data.meta.live ? 'Meta read live' : 'From what you entered');
    anStat(stats, 'Sales from ads', rm(t.adSales), plural(t.adOrders, 'order', 'orders'));
    anStat(stats, 'ROAS', roasText(t.roas), t.roas === null ? 'Add ad spend to see it' : 'RM ' + t.roas.toFixed(2) + ' back for every RM 1');
    anStat(stats, 'All sales ÷ ad spend', roasText(t.blended), t.perOrder ? rm(t.perOrder) + ' ad cost per ad order' : rm(t.sales) + ' total sales');
    var good = t.roas !== null && t.roas >= 1;
    stats.children[2].classList.toggle('is-good', t.roas !== null && good);
    stats.children[2].classList.toggle('is-bad', t.roas !== null && !good);

    var body = roasBox.querySelector('[data-roas-channels]');
    body.textContent = '';
    data.channels.forEach(function (c) {
      var tr = document.createElement('tr');
      var name = el('td', 'roas-table__name');
      if (ROAS_LOGO[c.name]) {
        var img = el('img');
        img.src = '/admin/dash/src-' + ROAS_LOGO[c.name] + '.svg';
        img.alt = '';
        img.width = 20;
        img.height = 20;
        name.appendChild(img);
      }
      name.appendChild(el('span', null, ROAS_NAMES[c.name] || c.name));
      if (c.live) name.appendChild(pill('Live', 'up'));
      tr.appendChild(name);
      tr.appendChild(el('td', 'num', c.spend ? rm(c.spend) : '—'));
      tr.appendChild(el('td', 'num', c.visitors.toLocaleString('en-MY')));
      tr.appendChild(el('td', 'num', c.orders.toLocaleString('en-MY')));
      tr.appendChild(el('td', 'num', rm(c.sales)));
      var r = el('td', 'num roas-table__roas' + (c.roas === null ? '' : c.roas >= 1 ? ' is-good' : ' is-bad'), roasText(c.roas));
      tr.appendChild(r);
      body.appendChild(tr);
    });

    var notes = [];
    if (data.tracking) notes.push('Orders are matched to the ad channel the buyer came from, counted from ' + dayText(data.tracking) + '.');
    else notes.push('Orders are matched to the ad channel the buyer came from, starting with the next order.');
    notes.push('“All sales ÷ ad spend” counts every paid order, including buyers who saw an ad and came back later.');
    if (data.meta.live && data.meta.reported) notes.push('Meta itself counts ' + plural(data.meta.reported.purchases, 'purchase', 'purchases') + ' worth ' + rm(data.meta.reported.value) + ' (ROAS ' + roasText(data.meta.reported.roas) + ').');
    else if (data.meta.error) notes.push('Meta could not be read: ' + data.meta.error);
    else notes.push('Meta spend is typed in for now; once the Meta ads key is added it is read automatically.');
    roasBox.querySelector('[data-roas-foot]').textContent = notes.join(' ');

    var list = roasBox.querySelector('[data-roas-entries]');
    list.textContent = '';
    data.entries.forEach(function (e) {
      var li = el('li', 'roas-entry');
      var text = el('div');
      text.appendChild(el('p', 'roas-entry__title', (ROAS_NAMES[e.channel] || e.channel) + ' · ' + rm(e.amount)));
      text.appendChild(el('p', 'roas-entry__sub', shortDate(e.start) + (e.end !== e.start ? ' – ' + shortDate(e.end) : '') + ' ' + e.start.slice(0, 4) + (e.note ? ' · ' + e.note : '')));
      li.appendChild(text);
      var del = el('button', 'button button--soft roas-entry__del', 'Remove');
      del.type = 'button';
      del.addEventListener('click', function () {
        if (!window.confirm('Remove this ad spend (' + rm(e.amount) + ')?')) return;
        del.disabled = true;
        request('/api/admin/ads', 'POST', { action: 'delete', id: e.id }).then(loadRoas, function (error) { del.disabled = false; handleError(error); });
      });
      li.appendChild(del);
      list.appendChild(li);
    });
    roasBox.querySelector('[data-roas-entries-n]').textContent = data.entries.length;
    roasBox.querySelector('[data-roas-entries-box]').hidden = !data.entries.length;
  }

  roasBox.querySelector('[data-roas-new]').addEventListener('click', function () {
    roasForm.hidden = !roasForm.hidden;
    if (!roasForm.hidden) {
      var today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
      if (!roasForm.elements.end.value) roasForm.elements.end.value = today;
      if (!roasForm.elements.start.value) roasForm.elements.start.value = today;
      roasForm.elements.amount.focus();
    }
  });
  roasBox.querySelector('[data-roas-cancel]').addEventListener('click', function () { roasForm.hidden = true; });
  roasForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var f = roasForm.elements;
    var amount = Math.round(parseFloat(String(f.amount.value).replace(/[^0-9.]/g, '')) * 100);
    if (!amount || amount < 1) { showMessage('Type the amount spent, for example 350.00.', 'error'); f.amount.focus(); return; }
    var save = roasForm.querySelector('[type="submit"]');
    save.disabled = true;
    request('/api/admin/ads', 'POST', { action: 'add', channel: f.channel.value, start: f.start.value, end: f.end.value || f.start.value, amount: amount, note: f.note.value })
      .then(function () {
        save.disabled = false;
        roasForm.hidden = true;
        f.amount.value = '';
        f.note.value = '';
        showMessage('Ad spend saved.');
        loadRoas();
      }, function (error) { save.disabled = false; handleError(error); });
  });

  function anStat(box, label, value, sub) {
    var c = el('div', 'an-vstat');
    c.appendChild(el('p', 'an-vstat__label', label));
    c.appendChild(el('p', 'an-vstat__value', value));
    if (sub) c.appendChild(el('p', 'an-vstat__sub', sub));
    box.appendChild(c);
  }

  function drawVisitors(data) {
    var t = data.totals;
    var days = data.daily;
    document.querySelector('[data-an-visits-sub]').textContent = 'People who opened the shop each day · ' + shortDate(days[0].day) + ' – ' + shortDate(days[days.length - 1].day);
    var stats = document.querySelector('[data-an-vstats]');
    stats.textContent = '';
    var sum = days.reduce(function (a, d) { return a + d.visitors; }, 0);
    var best = days.reduce(function (a, d) { return d.visitors > a.visitors ? d : a; }, days[0]);
    anStat(stats, 'Visitors', t.visitors.toLocaleString('en-MY'), 'counted once each');
    anStat(stats, 'Page views', t.views.toLocaleString('en-MY'), t.visitors ? (t.views / t.visitors).toFixed(1) + ' per visitor' : '');
    anStat(stats, 'Average a day', Math.round(sum / days.length).toLocaleString('en-MY'), 'visitors');
    anStat(stats, 'Busiest day', best.visitors ? shortDate(best.day) : '—', best.visitors ? best.visitors.toLocaleString('en-MY') + ' visitors' : '');

    var bars = document.querySelector('[data-an-vbars]');
    bars.textContent = '';
    bars.style.setProperty('--n', days.length);
    var max = Math.max.apply(null, days.map(function (d) { return d.visitors; }).concat([1]));
    days.forEach(function (d) {
      var bar = el('span', 'an-bars__bar' + (d.visitors ? '' : ' is-zero'));
      bar.style.height = d.visitors ? Math.max(3, Math.round(d.visitors / max * 100)) + '%' : '3px';
      bar.tabIndex = 0;
      bar.setAttribute('aria-label', shortDate(d.day) + ': ' + d.visitors + ' visitors, ' + d.views + ' page views');
      var show = function (event) {
        bars.querySelectorAll('.is-on').forEach(function (b) { b.classList.remove('is-on'); });
        bar.classList.add('is-on');
        showTooltip(event, WEEKDAYS[new Date(d.day + 'T00:00:00Z').getUTCDay()] + ', ' + shortDate(d.day), [[d.visitors.toLocaleString('en-MY'), 'visitors'], [d.views.toLocaleString('en-MY'), 'page views']]);
      };
      bar.addEventListener('pointerenter', show);
      bar.addEventListener('click', show);
      bar.addEventListener('focus', show);
      bar.addEventListener('pointerleave', function () { bar.classList.remove('is-on'); hideTooltip(); });
      bar.addEventListener('blur', function () { bar.classList.remove('is-on'); hideTooltip(); });
      bars.appendChild(bar);
    });
    if (!sum) bars.appendChild(el('p', 'mk-bars__empty', 'No visits recorded in this period yet.'));
    var axis = document.querySelector('[data-an-vaxis]');
    axis.textContent = '';
    [days[0], days[Math.floor((days.length - 1) / 2)], days[days.length - 1]].forEach(function (d) { axis.appendChild(el('span', null, shortDate(d.day))); });
  }

  // Brand logos for the big sources; the rest keep a coloured letter
  var SRC_LOGOS = { 'Facebook': 'facebook', 'Instagram': 'instagram', 'TikTok': 'tiktok', 'Google': 'google' };
  var SRC_ICONS = {
    'Facebook': ['#1877f2', 'f'], 'Instagram': ['linear-gradient(135deg, #f58529, #dd2a7b 55%, #8134af)', 'IG'], 'TikTok': ['#161823', '♪'],
    'Google': ['#ea4335', 'G'], 'WhatsApp': ['#25d366', 'W'], 'YouTube': ['#ff0000', '▶'], 'Threads': ['#161823', '@'],
    'Direct': ['#6b7280', '→'], 'Other websites': ['#9ca3af', '◎'], 'Other': ['#d1d5db', '…']
  };

  function drawSources(rows) {
    var list = document.querySelector('[data-an-sources]');
    list.textContent = '';
    var total = rows.reduce(function (a, r) { return a + r.count; }, 0);
    document.querySelector('[data-an-src-total]').textContent = total ? total.toLocaleString('en-MY') + ' visitors' : '';
    if (!rows.length) { list.appendChild(el('li', 'an-empty', 'No visits yet.')); return; }
    var max = rows[0].count;
    rows.forEach(function (r) {
      var li = el('li', 'an-src__item');
      var logo = SRC_LOGOS[r.name];
      var badge;
      if (logo) {
        badge = el('img', 'an-src__icon an-src__icon--logo');
        badge.src = '/admin/dash/src-' + logo + '.svg';
        badge.alt = '';
      } else {
        var icon = SRC_ICONS[r.name] || ['#fe2c55', (r.name || '?').charAt(0).toUpperCase()];
        badge = el('span', 'an-src__icon', icon[1]);
        badge.style.background = icon[0];
      }
      li.appendChild(badge);
      var body = el('div', 'an-src__body');
      var head = el('div', 'an-src__head');
      head.appendChild(el('span', 'an-src__name', r.name));
      var val = el('span', 'an-src__val', r.count.toLocaleString('en-MY'));
      val.appendChild(el('span', 'an-src__pct', percent(r.count / total)));
      head.appendChild(val);
      body.appendChild(head);
      var track = el('div', 'an-track');
      var fill = el('div', 'an-track__fill');
      fill.style.width = Math.max(1.5, r.count / max * 100) + '%';
      track.appendChild(fill);
      body.appendChild(track);
      li.appendChild(body);
      list.appendChild(li);
    });
  }

  var DEV_ICONS = {
    Phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>',
    Computer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    Tablet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>'
  };
  var DEV_COLORS = ['#fe2c55', '#ff8fa3', '#ffc9d4', '#d1d5db', '#9ca3af'];

  function drawDevices(rows) {
    var box = document.querySelector('[data-an-devices]');
    box.textContent = '';
    var total = rows.reduce(function (a, r) { return a + r.count; }, 0);
    if (!total) { box.appendChild(el('p', 'an-empty', 'No visits yet.')); return; }
    var ring = svg('svg', { viewBox: '0 0 120 120', class: 'an-dev__ring', role: 'img', 'aria-label': rows.map(function (r) { return r.name + ' ' + percent(r.count / total); }).join(', ') });
    var C = 2 * Math.PI * 46;
    var offset = 0;
    ring.appendChild(svg('circle', { cx: 60, cy: 60, r: 46, fill: 'none', stroke: '#f3f4f6', 'stroke-width': 16 }));
    rows.forEach(function (r, i) {
      var len = r.count / total * C;
      var gap = rows.length > 1 && len > 3 ? 2 : 0;
      ring.appendChild(svg('circle', { cx: 60, cy: 60, r: 46, fill: 'none', stroke: DEV_COLORS[i % DEV_COLORS.length], 'stroke-width': 16, 'stroke-dasharray': Math.max(0, len - gap) + ' ' + C, 'stroke-dashoffset': -offset, transform: 'rotate(-90 60 60)' }));
      offset += len;
    });
    var mid = svg('text', { x: 60, y: 58, 'text-anchor': 'middle', class: 'an-dev__total' });
    mid.textContent = total.toLocaleString('en-MY');
    ring.appendChild(mid);
    var cap = svg('text', { x: 60, y: 74, 'text-anchor': 'middle', class: 'an-dev__cap' });
    cap.textContent = 'visitors';
    ring.appendChild(cap);
    box.appendChild(ring);
    var legend = el('ul', 'an-dev__legend');
    rows.forEach(function (r, i) {
      var li = el('li', 'an-dev__item');
      var icon = el('span', 'an-dev__icon');
      icon.innerHTML = DEV_ICONS[r.name] || DEV_ICONS.Computer;
      icon.style.color = i === 0 ? '#fe2c55' : '#6b7280';
      icon.style.setProperty('--dot', DEV_COLORS[i % DEV_COLORS.length]);
      li.appendChild(icon);
      var text = el('div', 'an-dev__text');
      text.appendChild(el('p', 'an-dev__name', r.name));
      text.appendChild(el('p', 'an-dev__count', r.count.toLocaleString('en-MY') + (r.count === 1 ? ' visitor' : ' visitors')));
      li.appendChild(text);
      li.appendChild(el('span', 'an-dev__pct', percent(r.count / total)));
      legend.appendChild(li);
    });
    box.appendChild(legend);
  }

  function drawPages(rows) {
    var list = document.querySelector('[data-an-pages]');
    list.textContent = '';
    var total = rows.reduce(function (a, r) { return a + r.count; }, 0);
    document.querySelector('[data-an-pages-total]').textContent = total ? total.toLocaleString('en-MY') + ' page views' : '';
    if (!rows.length) { list.appendChild(el('li', 'an-empty', 'No visits yet.')); return; }
    var max = rows[0].count;
    rows.forEach(function (r, i) {
      var li = el('li', 'an-pages__item');
      li.appendChild(el('span', 'an-pages__rank', String(i + 1)));
      li.appendChild(el('span', 'an-pages__name', r.name));
      var track = el('div', 'an-track');
      var fill = el('div', 'an-track__fill');
      fill.style.width = Math.max(1.5, r.count / max * 100) + '%';
      track.appendChild(fill);
      li.appendChild(track);
      var val = el('span', 'an-src__val', r.count.toLocaleString('en-MY'));
      val.appendChild(el('span', 'an-src__pct', percent(r.count / total)));
      li.appendChild(val);
      list.appendChild(li);
    });
  }

  function loadHistory() {
    anHistoryLoaded = true;
    request('/api/admin/history', 'GET').then(drawMonths, function (error) {
      anHistoryLoaded = false;
      var box = document.querySelector('[data-an-months]');
      box.textContent = '';
      box.appendChild(el('p', 'an-empty', error.message));
    });
  }

  function drawMonths(data) {
    var box = document.querySelector('[data-an-months]');
    box.textContent = '';
    if (!data.months.length) { box.appendChild(el('p', 'an-empty', 'No visits recorded yet.')); return; }
    data.months.forEach(function (m, i) {
      var det = el('details', 'an-month');
      if (i === 0) det.open = true;
      var sum = el('summary', 'an-month__head');
      var name = el('div', 'an-month__name');
      name.appendChild(el('p', 'an-month__title', FULL_MONTHS[Number(m.month.slice(5, 7)) - 1] + ' ' + m.month.slice(0, 4)));
      name.appendChild(el('p', 'an-month__sub', plural(m.days.length, 'day', 'days') + (i === 0 ? ' so far' : '')));
      sum.appendChild(name);
      [[m.visitors.toLocaleString('en-MY'), 'Visitors'], [m.views.toLocaleString('en-MY'), 'Page views'], [String(m.orders), 'Orders'], [rm(m.sales), 'Sales']].forEach(function (v) {
        var c = el('div', 'an-month__stat');
        c.appendChild(el('p', 'an-month__label', v[1]));
        c.appendChild(el('p', 'an-month__value', v[0]));
        sum.appendChild(c);
      });
      sum.appendChild(el('span', 'an-month__chev'));
      det.appendChild(sum);
      var table = el('table', 'an-mtable');
      var head = el('thead');
      var hr = el('tr');
      ['Day', 'Visitors', 'Views', 'Orders', 'Sales'].forEach(function (h, k) {
        var th = el('th', k ? 'num' : null, h);
        th.scope = 'col';
        hr.appendChild(th);
      });
      head.appendChild(hr);
      table.appendChild(head);
      var body = el('tbody');
      m.days.forEach(function (d) {
        var tr = el('tr', d.visitors || d.orders ? null : 'is-quiet');
        var day = el('td', 'an-mtable__day');
        day.appendChild(el('span', 'an-mtable__wd', WEEKDAYS[new Date(d.day + 'T00:00:00Z').getUTCDay()]));
        day.appendChild(document.createTextNode(String(Number(d.day.slice(8, 10)))));
        tr.appendChild(day);
        tr.appendChild(el('td', 'num', d.visitors.toLocaleString('en-MY')));
        tr.appendChild(el('td', 'num', d.views.toLocaleString('en-MY')));
        tr.appendChild(el('td', 'num' + (d.orders ? ' is-strong' : ''), String(d.orders)));
        tr.appendChild(el('td', 'num' + (d.sales ? ' is-strong' : ''), d.sales ? rm(d.sales) : '—'));
        body.appendChild(tr);
      });
      table.appendChild(body);
      var wrap = el('div', 'an-month__days');
      wrap.appendChild(table);
      det.appendChild(wrap);
      box.appendChild(det);
    });
  }

  /* Horizontal bars: one brand colour, value at the end of each bar */
  function barList(list, rows, emptyText) {
    list.textContent = '';
    if (!rows.length) {
      list.appendChild(el('li', 'bars__empty', emptyText));
      return;
    }
    var total = rows.reduce(function (sum, r) { return sum + r.count; }, 0);
    var max = Math.max.apply(null, rows.map(function (r) { return r.count; }));
    rows.forEach(function (r) {
      var item = el('li', 'bars__item');
      var head = el('div', 'bars__head');
      head.appendChild(el('span', 'bars__name', r.name));
      head.appendChild(el('span', 'bars__value', r.count.toLocaleString('en-MY') + ' · ' + percent(r.count / total)));
      item.appendChild(head);
      var bar = el('div', 'bars__bar');
      bar.style.width = Math.max(2, (r.count / max) * 100) + '%';
      item.appendChild(bar);
      list.appendChild(item);
    });
  }

  /* Column chart drawn as SVG: thin columns, 4px rounded tops, hover tooltip per day */
  var SVG = 'http://www.w3.org/2000/svg';

  function svg(tag, attrs) {
    var node = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function niceMax(value) {
    if (value <= 0) return 4;
    var power = Math.pow(10, Math.floor(Math.log10(value)));
    var steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < steps.length; i++) if (steps[i] * power >= value) return steps[i] * power;
    return 10 * power;
  }

  function columnChart(box, rows, valueOf, options) {
    box.textContent = '';
    var width = Math.max(280, box.clientWidth);
    var height = 220;
    var pad = { top: 12, right: 8, bottom: 28, left: 52 };
    var innerW = width - pad.left - pad.right;
    var innerH = height - pad.top - pad.bottom;
    var values = rows.map(valueOf);
    var max = niceMax(Math.max.apply(null, values));
    var band = innerW / rows.length;
    var barW = Math.max(2, Math.min(24, band - 2));
    var y = function (v) { return pad.top + innerH - (v / max) * innerH; };

    var chart = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, width: width, height: height, role: 'img' });
    chart.setAttribute('aria-label', box.parentNode.querySelector('.card__title').textContent + ', ' + rows.length + ' days. See the daily numbers table for every value.');

    // Hairline gridlines with clean tick values
    [0, 0.5, 1].forEach(function (f) {
      var v = max * f;
      var gy = y(v);
      chart.appendChild(svg('line', { x1: pad.left, x2: width - pad.right, y1: gy, y2: gy, class: 'chart__grid' }));
      var label = svg('text', { x: pad.left - 8, y: gy + 4, class: 'chart__tick', 'text-anchor': 'end' });
      label.textContent = options.tick(v);
      chart.appendChild(label);
    });

    // A few date labels along the bottom
    var labelEvery = Math.ceil(rows.length / 6);
    rows.forEach(function (row, i) {
      if (i % labelEvery !== 0 && i !== rows.length - 1) return;
      if (i !== rows.length - 1 && rows.length - 1 - i < labelEvery / 2) return;
      var t = svg('text', { x: pad.left + band * i + band / 2, y: height - 8, class: 'chart__tick', 'text-anchor': 'middle' });
      t.textContent = shortDate(row.day);
      chart.appendChild(t);
    });

    rows.forEach(function (row, i) {
      var v = values[i];
      var cx = pad.left + band * i + band / 2;
      if (v > 0) {
        var top = y(v);
        var h = pad.top + innerH - top;
        var r = Math.min(4, barW / 2, h);
        var x0 = cx - barW / 2;
        var x1 = cx + barW / 2;
        var base = pad.top + innerH;
        var d = 'M' + x0 + ',' + base + 'V' + (top + r) + 'Q' + x0 + ',' + top + ' ' + (x0 + r) + ',' + top +
          'H' + (x1 - r) + 'Q' + x1 + ',' + top + ' ' + x1 + ',' + (top + r) + 'V' + base + 'Z';
        chart.appendChild(svg('path', { d: d, class: 'chart__bar', 'data-index': i }));
      }
      // The whole day's column is the hover/focus target, not just the painted bar
      var hit = svg('rect', { x: pad.left + band * i, y: pad.top, width: band, height: innerH, class: 'chart__hit', tabindex: 0 });
      hit.setAttribute('aria-label', shortDate(row.day) + ': ' + options.details(row).map(function (p) { return p.join(' '); }).join(', '));
      var show = function (event) { showTooltip(event, shortDate(row.day), options.details(row)); highlight(chart, i); };
      hit.addEventListener('pointermove', show);
      hit.addEventListener('focus', show);
      hit.addEventListener('pointerleave', function () { hideTooltip(); highlight(chart, -1); });
      hit.addEventListener('blur', function () { hideTooltip(); highlight(chart, -1); });
      chart.appendChild(hit);
    });

    box.appendChild(chart);
    if (values.every(function (v) { return !v; })) box.appendChild(el('p', 'chart__empty', options.empty));
  }

  function highlight(chart, index) {
    chart.querySelectorAll('.chart__bar').forEach(function (bar) {
      bar.classList.toggle('is-active', Number(bar.dataset.index) === index);
    });
  }

  function showTooltip(event, title, parts) {
    tooltip.textContent = '';
    tooltip.appendChild(el('p', 'tooltip__title', title));
    parts.forEach(function (p) {
      var line = el('p', 'tooltip__row');
      line.appendChild(el('strong', null, p[0]));
      line.appendChild(document.createTextNode(' ' + p[1]));
      tooltip.appendChild(line);
    });
    tooltip.hidden = false;
    var rect = event.target.getBoundingClientRect();
    var x = event.clientX || rect.left + rect.width / 2;
    var yPos = event.clientY || rect.top;
    var w = tooltip.offsetWidth;
    tooltip.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2)) + 'px';
    tooltip.style.top = Math.max(8, yPos - tooltip.offsetHeight - 12) + 'px';
  }

  function hideTooltip() { tooltip.hidden = true; }

  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (lastStats && !analyticsSection.hidden) renderStats(lastStats);
      if (dash.stats && !dashboardSection.hidden) drawSalesChart(dash.stats); }, 150);
  });

  /* --- Dashboard (Figma 375:2060) --- */
  var dash = { days: '7', stats: null, orders: [] }; // days: '7', '30', '90' or 'month'
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function todayText() {
    var d = new Date(Date.now() + 8 * 3600 * 1000); // Malaysian date
    return DAY_NAMES[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  // Product photo for a dashboard row (the same pictures as the shop)
  function productImage(id) {
    if (addedImages[id]) return addedImages[id];
    if (/^(spray|shampoo|mask|tonic)-[123]$/.test(id || '')) return '/assets/home/live/' + id + '.jpg';
    if (/^aqua-/.test(id || '')) return '/assets/shop/aqua.jpg';
    var sets = { 'keratin-set': 'set-keratin', 'scalp-set': 'set-scalp', 'full-set': 'set-full' };
    return sets[id] ? '/assets/shop/' + sets[id] + '.jpg' : '/assets/favicon-192.png';
  }

  // Change against the period before: null when there was nothing before (shown as "New")
  function change(now, before) {
    if (!before) return now ? null : 0;
    return (now - before) / before;
  }

  function changePill(value) {
    var pill = el('span', 'pill');
    if (value == null) { pill.textContent = 'New'; pill.classList.add('pill--up'); return pill; }
    var pct = Math.round(value * 1000) / 10;
    pill.textContent = (pct > 0 ? '+' : '') + pct + '%';
    pill.classList.add(pct < 0 ? 'pill--down' : 'pill--up');
    return pill;
  }

  function sparkline(values, color) {
    var w = 100, h = 40;
    var max = Math.max.apply(null, values), min = Math.min.apply(null, values);
    var span = max - min || 1;
    var pts = values.map(function (v, i) {
      var px = values.length > 1 ? i * w / (values.length - 1) : w / 2;
      return px.toFixed(1) + ',' + (h - 4 - (v - min) / span * (h - 8)).toFixed(1);
    }).join(' ');
    var box = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, width: w, height: h, class: 'kpi2__spark', 'aria-hidden': 'true' });
    box.appendChild(svg('polyline', { points: pts, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    return box;
  }

  function renderKpis(data) {
    var box = document.querySelector('[data-dash-kpis]');
    box.textContent = '';
    var t = data.totals;
    var p = data.previous || { visitors: 0, orders: 0, sales: 0 };
    var prevAov = p.orders ? p.sales / p.orders : 0;
    var prevConv = p.visitors ? p.orders / p.visitors : 0;
    var rows = [
      ['Revenue', 'RM ' + Math.round(t.sales / 100).toLocaleString('en-MY'), change(t.sales, p.sales), data.daily.map(function (d) { return d.sales; })],
      ['Orders', t.orders.toLocaleString('en-MY'), change(t.orders, p.orders), data.daily.map(function (d) { return d.orders; })],
      [['Avg. order value', 'Avg. order'], rm(t.averageOrder), change(t.averageOrder, prevAov), data.daily.map(function (d) { return d.orders ? d.sales / d.orders : 0; })],
      [['Conversion rate', 'Conversion'], percent(t.conversion), change(t.conversion, prevConv), data.daily.map(function (d) { return d.visitors ? d.orders / d.visitors : 0; })]
    ];
    rows.forEach(function (row) {
      var card = el('article', 'kpi2');
      var text = el('div', 'kpi2__text');
      var label = el('p', 'kpi2__label');
      if (typeof row[0] === 'string') label.textContent = row[0];
      else { label.appendChild(el('span', 'd-only', row[0][0])); label.appendChild(el('span', 'm-only', row[0][1])); }
      text.appendChild(label);
      text.appendChild(el('p', 'kpi2__value', row[1]));
      text.appendChild(changePill(row[2]));
      card.appendChild(text);
      card.appendChild(sparkline(row[3], row[2] != null && row[2] < 0 ? '#6b7280' : '#fe2c55'));
      card.title = data.range === 'month' ? 'Compared with the same days last month' : 'Compared with the ' + data.days + ' days before';
      box.appendChild(card);
    });
  }

  // Revenue as pink bars, orders as a grey line (each on its own scale). 90 days are shown week by week.
  function salesPoints(data) {
    var days = data.daily;
    if (days.length <= 60) {
      return days.map(function (d) {
        var parts = d.day.split('-');
        var weekday = DAY_SHORT[new Date(Date.UTC(+parts[0], parts[1] - 1, +parts[2])).getUTCDay()];
        return { label: days.length <= 7 ? weekday : shortDate(d.day), title: weekday + ', ' + shortDate(d.day), sales: d.sales, orders: d.orders };
      });
    }
    // Weeks counted back from today, so the last bar always ends today
    var weeks = [];
    for (var end = days.length; end > 0; end -= 7) {
      var chunk = days.slice(Math.max(0, end - 7), end);
      weeks.unshift({
        label: shortDate(chunk[0].day),
        title: shortDate(chunk[0].day) + ' – ' + shortDate(chunk[chunk.length - 1].day),
        sales: chunk.reduce(function (s, d) { return s + d.sales; }, 0),
        orders: chunk.reduce(function (s, d) { return s + d.orders; }, 0)
      });
    }
    return weeks;
  }

  function drawSalesChart(data) {
    var box = document.querySelector('[data-sales-chart]');
    box.textContent = '';
    var points = salesPoints(data);
    var n = points.length;
    // Phones (Figma 16:2): a smaller chart with no grid lines or day labels
    var phone = window.matchMedia('(max-width: 767px)').matches;
    var w = Math.max(280, box.clientWidth || 700), h = phone ? 110 : 190, top = 8, bottom = phone ? 0 : 28;
    var plotH = h - top - bottom;
    var maxSales = Math.max.apply(null, points.map(function (p) { return p.sales; })) || 1;
    var maxOrders = Math.max.apply(null, points.map(function (p) { return p.orders; })) || 1;
    // A line from edge to edge with a soft fill below (revenue); orders as a light line
    var pad = 4;
    var step = n > 1 ? (w - pad * 2) / (n - 1) : 0;
    function cx(i) { return n > 1 ? pad + step * i : w / 2; }
    function y(v, max) { return top + plotH - v / max * plotH * 0.82; }
    var chart = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, width: w, height: h, role: 'img', 'aria-label': 'Revenue and orders' });
    if (!phone) for (var g = 1; g < 4; g++) chart.appendChild(svg('line', { x1: 0, x2: w, y1: top + g * plotH / 3, y2: top + g * plotH / 3, class: 'sales-chart__grid' }));
    var rev = points.map(function (p, i) { return cx(i).toFixed(1) + ',' + y(p.sales, maxSales).toFixed(1); });
    var base = (top + plotH).toFixed(1);
    if (n > 1) {
      chart.appendChild(svg('polygon', { points: cx(0).toFixed(1) + ',' + base + ' ' + rev.join(' ') + ' ' + cx(n - 1).toFixed(1) + ',' + base, class: 'sales-chart__area' }));
      chart.appendChild(svg('polyline', { points: points.map(function (p, i) { return cx(i).toFixed(1) + ',' + y(p.orders, maxOrders).toFixed(1); }).join(' '), class: 'sales-chart__orders' }));
      chart.appendChild(svg('polyline', { points: rev.join(' '), class: 'sales-chart__rev' }));
    } else {
      chart.appendChild(svg('circle', { cx: cx(0), cy: y(points[0].sales, maxSales), r: 4, class: 'sales-chart__dot' }));
    }
    // Labels: every day for a week, otherwise up to 7 evenly spaced (5 on phones); the ends line up with the edges
    var count = phone ? 0 : n <= 7 ? n : 7;
    var shown = {};
    for (var k = 0; k < count; k++) shown[Math.round(k * (n - 1) / Math.max(1, count - 1))] = true;
    points.forEach(function (p, i) {
      if (!shown[i]) return;
      var anchor = n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle';
      var t = svg('text', { x: n > 1 && i === 0 ? 0 : n > 1 && i === n - 1 ? w : cx(i), y: h - 6, 'text-anchor': anchor, class: 'sales-chart__day' });
      t.textContent = p.label;
      chart.appendChild(t);
    });
    // Hover or tap: a guide line and a dot on the day, with its numbers
    var guide = svg('line', { x1: 0, x2: 0, y1: top, y2: top + plotH, class: 'sales-chart__guide' });
    var dot = svg('circle', { cx: 0, cy: 0, r: 4.5, class: 'sales-chart__dot' });
    guide.style.display = dot.style.display = 'none';
    chart.appendChild(guide);
    chart.appendChild(dot);
    var half = n > 1 ? step / 2 : w / 2;
    points.forEach(function (p, i) {
      var hit = svg('rect', { x: Math.max(0, cx(i) - half), y: 0, width: half * 2, height: h - bottom, fill: 'transparent' });
      function show(event) {
        guide.setAttribute('x1', cx(i)); guide.setAttribute('x2', cx(i));
        dot.setAttribute('cx', cx(i)); dot.setAttribute('cy', y(p.sales, maxSales));
        guide.style.display = dot.style.display = '';
        showTooltip(event, p.title, [[rm(p.sales), 'revenue'], [String(p.orders), p.orders === 1 ? 'order' : 'orders']]);
      }
      hit.addEventListener('mousemove', show);
      hit.addEventListener('click', show);
      hit.addEventListener('mouseleave', function () { guide.style.display = dot.style.display = 'none'; hideTooltip(); });
      chart.appendChild(hit);
    });
    box.appendChild(chart);
  }


  function renderTop(data) {
    var list = document.querySelector('[data-top]');
    list.textContent = '';
    var rows = data.products.slice(0, 3);
    if (!rows.length) { list.appendChild(el('li', 'top__empty', 'No sales in this period yet.')); return; }
    rows.forEach(function (p) {
      var li = el('li', 'top__row');
      var img = el('img');
      img.src = productImage(p.id);
      img.alt = '';
      img.width = 40;
      img.height = 40;
      img.loading = 'lazy';
      li.appendChild(img);
      var text = el('div', 'top__text');
      text.appendChild(el('p', 'top__name', p.name));
      text.appendChild(el('p', 'top__sub', p.qty + ' sold'));
      li.title = p.name + (p.size ? ' (' + p.size + ')' : '');
      li.appendChild(text);
      li.appendChild(el('p', 'top__amount', rm(p.sales)));
      list.appendChild(li);
    });
  }

  function dashStatus(order) {
    if (order.status === 'paid' && order.shipped_at && order.delivered_at) return ['Completed', 'pill--up'];
    if (order.status === 'paid') return order.shipped_at ? ['Shipped', 'pill--ship'] : ['To ship', 'pill--wait'];
    return order.status === 'pending' ? ['Awaiting payment', 'pill--muted'] : ['Failed', 'pill--down'];
  }

  // The four task cards, the bell and the Recent orders table; returns the orders still to ship
  function renderOrdersPart(list) {
    var toShip = list.filter(isToShip);
    // AWB failed: EasyParcel refused the booking, or it was booked but no AWB came back
    var awb = toShip.filter(function (o) { return o.ep_order_no ? !o.ep_awb_link && !o.ep_awb : Boolean(o.ep_error); });
    document.querySelector('[data-task-value="ship"]').textContent = toShip.length;
    document.querySelector('[data-task-value="awb"]').textContent = awb.length;
    document.querySelector('[data-task="awb"]').classList.toggle('is-zero', !awb.length);

    var body = document.querySelector('[data-recent]');
    body.textContent = '';
    var recent = list.filter(function (o) { return o.status === 'paid'; }).slice(0, 3);
    if (!recent.length) {
      var empty = el('tr');
      var cell = el('td', 'recent__empty', 'No paid orders yet.');
      cell.colSpan = 4;
      empty.appendChild(cell);
      body.appendChild(empty);
    }
    // Phones: the same orders as a simple list (Figma 383:2688)
    var listM = document.querySelector('[data-recent-m]');
    listM.textContent = '';
    if (!recent.length) listM.appendChild(el('li', 'recent-m__empty', 'No paid orders yet.'));
    recent.forEach(function (order) {
      var li = el('li', 'recent-m__row');
      var text = el('div', 'recent-m__text');
      var when = new Date(order.paid_at || order.created_at);
      text.appendChild(el('p', 'recent-m__id', order.id + ' \u00b7 ' + when.getDate() + ' ' + MONTHS[when.getMonth()] + ', ' + when.toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' }).toUpperCase()));
      text.appendChild(el('p', 'recent-m__sub', order.name + ' \u00b7 ' + rm(order.total).replace(' ', '')));
      li.appendChild(text);
      var st = dashStatus(order);
      li.appendChild(el('span', 'pill ' + st[1], st[0]));
      listM.appendChild(li);
    });
    recent.forEach(function (order) {
      var tr = el('tr');
      tr.appendChild(el('td', 'recent__id', order.id));
      tr.appendChild(el('td', null, order.name));
      tr.appendChild(el('td', null, rm(order.total)));
      var st = dashStatus(order);
      var td = el('td');
      td.appendChild(el('span', 'pill ' + st[1], st[0]));
      tr.appendChild(td);
      body.appendChild(tr);
    });
    return toShip;
  }

  function setApp(name, sub, pillText, ok) {
    var row = document.querySelector('[data-app-row="' + name + '"]');
    row.querySelector('[data-app-sub]').textContent = sub;
    var pill = row.querySelector('[data-app-pill]');
    pill.textContent = pillText;
    pill.className = 'pill ' + (ok ? 'pill--up' : ok === false ? 'pill--down' : 'pill--muted');
  }

  function loadApps(toShip) {
    request('/api/admin/settings', 'GET').then(function (data) {
      setApp('chip', 'Payments · ' + (data.chip.testMode ? 'test mode' : 'live'), data.chip.testMode ? 'Test mode' : 'Connected', !data.chip.testMode);
      var meta = data.meta || {};
      setApp('meta', meta.pixelId ? 'Tracking · pixel ' + meta.pixelId : 'Tracking · no pixel ID', meta.pixelId ? 'Connected' : 'Not set', Boolean(meta.pixelId));
      var unbooked = toShip.filter(function (o) { return !o.ep_order_no; }).length;
      if (!data.easyparcel.configured) { setApp('easyparcel', 'Shipping', 'Not set up', false); return; }
      shipApi({ action: 'status' }).then(function (status) {
        var sub = 'Shipping · ' + (unbooked ? unbooked + ' AWB pending' : 'no AWB pending') + (status.balance != null ? ' · credit ' + rm(status.balance) : '');
        setApp('easyparcel', sub, status.connected ? 'Connected' : 'Not connected', Boolean(status.connected));
      }, function () { setApp('easyparcel', 'Shipping', 'Error', false); });
    }, function () {});
    var now = new Date();
    document.querySelector('[data-dash-sync]').textContent = 'Last sync ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
  }

  // A task card's number; red when something needs doing
  function setTask(name, value, title) {
    var card = document.querySelector('[data-task="' + name + '"]');
    card.querySelector('[data-task-value]').textContent = value == null ? '\u2013' : value;
    card.classList.toggle('is-zero', !value);
    card.title = title || '';
  }

  function loadDashboard() {
    dashboardSection.classList.add('is-loading');
    Promise.all([
      request('/api/admin/orders?status=all', 'GET'),
      request('/api/admin/stats?days=' + dash.days, 'GET'),
      // Counts for the Refund requests and Low stock cards; the dashboard still shows if these fail
      request('/api/admin/refunds', 'GET').catch(function () { return null; }),
      request('/api/admin/products?days=30', 'GET').catch(function () { return null; })
    ]).then(function (res) {
      showApp();
      dashboardSection.classList.remove('is-loading');
      easyparcel = res[0].easyparcel || easyparcel;
      dash.orders = res[0].orders;
      dash.stats = res[1];
      document.querySelector('[data-sales-days]').textContent = dash.stats.range === 'month' ? 'this month' : dash.stats.days + ' days';
      document.querySelector('[data-dash-date]').textContent = todayText();
      var toShip = renderOrdersPart(dash.orders);
      syncTracking().then(function (r) {
        if (r.delivered && r.delivered.length && currentSection === 'dashboard') loadDashboard();
      });
      setTask('refund', res[2] ? res[2].open : null);
      if (res[3]) rememberImages(res[3].products);
      var counted = res[3] && res[3].stock.some(function (item) { return item.left != null; });
      setTask('stock', counted ? res[3].lowStock : null, counted ? null : 'Enter your stock on the Products page');
      renderKpis(dash.stats);
      drawSalesChart(dash.stats);
      renderTop(dash.stats);
      loadApps(toShip);
    }, function (error) {
      dashboardSection.classList.remove('is-loading');
      handleError(error);
    });
  }

  // The period (7, 14, 21 or 30 days): the menu by the title and the buttons above the sales chart stay in step
  function setDashDays(days) {
    dash.days = days;
    document.querySelector('[data-dash-days]').value = days;
    document.querySelectorAll('[data-dash-chip]').forEach(function (chip) {
      chip.setAttribute('aria-pressed', String(chip.dataset.dashChip === days));
    });
    loadDashboard();
  }
  document.querySelector('[data-dash-days]').addEventListener('change', function (event) {
    setDashDays(event.target.value);
  });
  document.querySelectorAll('[data-dash-chip]').forEach(function (chip) {
    chip.addEventListener('click', function () { setDashDays(chip.dataset.dashChip); });
  });

  // Export: the chosen range's daily numbers as a spreadsheet (CSV)
  document.querySelector('[data-dash-export]').addEventListener('click', function () {
    if (!dash.stats) return;
    var lines = [['Day', 'Visitors', 'Page views', 'Orders', 'Sales (RM)'].join(',')];
    dash.stats.daily.forEach(function (d) { lines.push([d.day, d.visitors, d.views, d.orders, (d.sales / 100).toFixed(2)].join(',')); });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    link.download = 'chez-dashboard-' + dash.stats.since + '-' + dash.days + 'd.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  });

  function openOrders(name) { setView(name); showSection('orders'); }
  document.querySelector('[data-task="ship"]').addEventListener('click', function () { openOrders('paid'); });
  document.querySelector('[data-task="refund"]').addEventListener('click', function () { showSection('finance'); });
  document.querySelector('[data-task="stock"]').addEventListener('click', function () { showSection('products'); });
  document.querySelector('[data-task="awb"]').addEventListener('click', function () { showSection('shipping'); });
  /* --- Notification centre (the bell) --- */
  var nc = document.querySelector('[data-nc]');
  var ncBody = nc.querySelector('[data-nc-body]');
  var ncData = null;
  var ncTab = 'all';
  var ncSeenAtOpen = '';
  var NC_SEEN = 'chez-nc-seen';
  var NC_ICON = {
    paid: '/admin/dash/nc-paid.svg', unpaid: '/admin/dash/nc-unpaid.svg', shipped: '/admin/dash/na-ship.svg?v=1',
    delivered: '/admin/dash/nc-delivered.svg', refund: '/admin/dash/na-refund.svg?v=1', awb: '/admin/dash/na-awb.svg?v=1',
    ship: '/admin/dash/na-ship.svg?v=1', stock: '/admin/dash/na-stock.svg?v=1'
  };
  var NC_ORDERS = { paid: 1, unpaid: 1, shipped: 1, delivered: 1 };

  function ncSeen() {
    try { return localStorage.getItem(NC_SEEN) || ''; } catch (e) { return ''; }
  }
  function ncMarkSeen(iso) {
    try { localStorage.setItem(NC_SEEN, iso); } catch (e) { /* private mode */ }
  }
  function ncUnread(data, seen) {
    if (!data) return 0;
    if (!seen) return data.events.length ? Math.min(data.events.length, 9) : 0;
    return data.events.filter(function (e) { return e.at > seen; }).length;
  }
  function ncDot() {
    var n = ncUnread(ncData, ncSeen());
    var show = n > 0 || Boolean(ncData && ncData.action.some(function (a) { return a.kind !== 'ship' || a.count; }));
    document.querySelectorAll('[data-bell-dot]').forEach(function (dot) { dot.hidden = !show; });
    document.querySelectorAll('[data-bell]').forEach(function (b) { b.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' new' : '')); });
  }
  function loadNotifications() {
    if (app.hidden) return Promise.resolve();
    return request('/api/admin/notifications', 'GET').then(function (data) {
      ncData = data;
      ncDot();
      if (!nc.hidden) drawNc();
    }, function () { /* the bell keeps its last state */ });
  }

  function ncDayLabel(iso) {
    var day = new Date(Date.parse(iso) + 8 * 3600 * 1000).toISOString().slice(0, 10);
    var today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    var yesterday = new Date(Date.now() - 16 * 3600 * 1000).toISOString().slice(0, 10);
    return day === today ? 'Today' : day === yesterday ? 'Yesterday' : 'Earlier';
  }

  function ncRow(item, unread) {
    var b = el('button', 'nc-item nc-item--' + item.kind + (unread ? ' is-unread' : ''));
    b.type = 'button';
    var icon = el('span', 'nc-item__icon');
    icon.style.setProperty('--icon', 'url(' + (NC_ICON[item.kind] || NC_ICON.paid) + ')');
    b.appendChild(icon);
    var text = el('span', 'nc-item__text');
    text.appendChild(el('span', 'nc-item__title', item.title));
    text.appendChild(el('span', 'nc-item__body', item.body));
    b.appendChild(text);
    if (item.at) b.appendChild(el('span', 'nc-item__time', timeAgo(item.at)));
    else if (item.count) b.appendChild(el('span', 'nc-item__count', String(item.count)));
    b.addEventListener('click', function () { ncGo(item); });
    return b;
  }

  function ncGo(item) {
    closeNc();
    if (item.target === 'ship') openOrders('paid');
    else if (item.target === 'refund' || (item.kind === 'refund' && !item.order)) showSection('finance');
    else if (item.target === 'stock') showSection('products');
    else if (item.order) openOrdersFor(item.order, 'all');
  }

  function drawNc() {
    ncBody.textContent = '';
    if (!ncData) { ncBody.appendChild(el('p', 'nc__empty', 'Loading…')); return; }
    var actions = ncTab === 'orders' ? ncData.action.filter(function (a) { return a.kind === 'ship'; })
      : ncData.action;
    var events = ncData.events.filter(function (e) {
      return ncTab === 'all' || (ncTab === 'orders' ? NC_ORDERS[e.kind] : !NC_ORDERS[e.kind] || e.kind === 'unpaid');
    });
    if (actions.length) {
      var box = el('div', 'nc-group nc-group--action');
      box.appendChild(el('h3', 'nc-group__label', 'Needs action'));
      actions.forEach(function (a) { box.appendChild(ncRow(a, false)); });
      ncBody.appendChild(box);
    }
    var current = null;
    var group = null;
    events.forEach(function (e) {
      var label = ncDayLabel(e.at);
      if (label !== current) {
        current = label;
        group = el('div', 'nc-group');
        group.appendChild(el('h3', 'nc-group__label', label));
        ncBody.appendChild(group);
      }
      group.appendChild(ncRow(e, !ncSeenAtOpen || e.at > ncSeenAtOpen));
    });
    if (!actions.length && !events.length) {
      var empty = el('div', 'nc__empty');
      empty.appendChild(el('p', 'nc__empty-title', 'You are all caught up'));
      empty.appendChild(el('p', null, 'New orders, shipping and stock alerts from the last 14 days show here.'));
      ncBody.appendChild(empty);
    }
    nc.querySelector('[data-nc-read]').hidden = !ncUnread(ncData, ncSeenAtOpen);
  }

  function openNc() {
    ncSeenAtOpen = ncSeen();
    nc.hidden = false;
    document.body.classList.add('nc-open');
    drawNc();
    loadNotifications();
    setTimeout(function () { nc.classList.add('is-open'); }, 10);
    nc.querySelector('.nc__x').focus();
  }
  function closeNc() {
    if (nc.hidden) return;
    // everything shown is now read
    if (ncData) ncMarkSeen(ncData.now);
    nc.classList.remove('is-open');
    document.body.classList.remove('nc-open');
    nc.hidden = true;
    ncDot();
  }
  document.querySelectorAll('[data-bell]').forEach(function (bell) {
    bell.addEventListener('click', function () { if (nc.hidden) openNc(); else closeNc(); });
  });
  nc.querySelectorAll('[data-nc-close]').forEach(function (b) { b.addEventListener('click', closeNc); });
  nc.querySelector('[data-nc-read]').addEventListener('click', function () {
    if (!ncData) return;
    ncMarkSeen(ncData.now);
    ncSeenAtOpen = ncData.now;
    drawNc();
    ncDot();
  });
  nc.querySelectorAll('[data-nc-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      ncTab = b.dataset.ncTab;
      nc.querySelectorAll('[data-nc-tab]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      drawNc();
    });
  });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') closeNc(); });
  // Checked when the admin comes back on screen (at most once a minute), not on a timer: each check reads the database
  var ncLastLoad = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || Date.now() - ncLastLoad < 60000) return;
    ncLastLoad = Date.now();
    loadNotifications();
  });

  // Phones: More in the tab bar holds Log Out
  var moreButton = document.querySelector('[data-more]');
  var moreMenu = document.querySelector('[data-more-menu]');
  function setMore(open) {
    moreMenu.hidden = !open;
    moreButton.setAttribute('aria-expanded', String(open));
  }
  moreButton.addEventListener('click', function (event) {
    event.stopPropagation();
    setMore(moreMenu.hidden);
  });
  document.addEventListener('click', function (event) {
    if (!moreMenu.hidden && !moreMenu.contains(event.target)) setMore(false);
  });
  document.querySelectorAll('[data-more-section]').forEach(function (b) {
    b.addEventListener('click', function () { setMore(false); showSection(b.dataset.moreSection); });
  });
  document.querySelector('[data-more-logout]').addEventListener('click', function () {
    setMore(false);
    logoutButton.click();
  });
  document.querySelector('[data-view-all]').addEventListener('click', function () { openOrders('all'); });

  /* ---------- Products, Shipping, Finance, Marketing, Customers (sidebar of Figma 13:3) ---------- */
  var pageDays = { products: 30, shipping: 30, marketing: 30 };
  var SITE_URL = 'https://www.chezprofessional.com';
  // The shop's pages, for the share link maker (same list as functions/_lib/catalog.js)
  var SHARE_PAGES = [
    ['/', 'Home (Keratin Spray page)'], ['/shop', 'Shop'],
    ['/shop/keratin-spray', 'Leave In Keratin Spray'], ['/shop/keratin-shampoo', 'Keratin Treatment Shampoo'],
    ['/shop/keratin-mask', 'Keratin Treatment Mask'], ['/shop/hair-tonic', 'Root Booster Hair Tonic'],
    ['/shop/aqua-base', 'Aqua Base Styling Hydration'], ['/shop/combo-keratin', '[Combo 1] Keratin Treatment Set'],
    ['/shop/combo-scalp', '[Combo 2] Scalp Treatment Set'], ['/shop/combo-full', '[Combo 3] 4 Routine Treatment Set']
  ];

  function pageSection(name) { return document.querySelector('[data-page-section="' + name + '"]'); }

  function loadPage(name, url, draw) {
    var section = pageSection(name);
    section.classList.add('is-loading');
    return request(url, 'GET').then(function (data) {
      showApp();
      section.classList.remove('is-loading');
      draw(data);
      return data;
    }, function (error) {
      section.classList.remove('is-loading');
      handleError(error);
    });
  }

  // Small number cards along the top of a page: [label, value, extra (text or node), tone]
  function statCards(box, rows) {
    box.textContent = '';
    rows.forEach(function (r) {
      var card = el('article', 'stat' + (r[3] ? ' stat--' + r[3] : ''));
      card.appendChild(el('p', 'stat__label', r[0]));
      card.appendChild(el('p', 'stat__value', r[1]));
      if (r[2]) card.appendChild(typeof r[2] === 'string' ? el('p', 'stat__sub', r[2]) : r[2]);
      box.appendChild(card);
    });
  }

  function cell(tr, content, className) {
    var td = el('td', className);
    if (content instanceof Node) td.appendChild(content);
    else td.textContent = content == null ? '' : content;
    tr.appendChild(td);
    return td;
  }

  function emptyRow(body, columns, text) {
    var tr = el('tr');
    var td = cell(tr, text, 'grid-table__empty');
    td.colSpan = columns;
    body.appendChild(tr);
  }

  function pill(text, tone) { return el('span', 'pill pill--' + tone, text); }

  // A day in Malaysian time, e.g. "9 Dec 2026"
  function dayText(iso) {
    if (!iso) return '–';
    var d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
    return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  // '14:32', Malaysia time
  function timeOf(iso) {
    var d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }

  function monthText(key) {
    return MONTHS[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
  }

  function downloadCsv(rows, filename) {
    var csv = '﻿' + rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  function thumb(src) {
    var img = el('img', 'thumb');
    img.src = src;
    img.alt = '';
    img.width = 40;
    img.height = 40;
    img.loading = 'lazy';
    return img;
  }

  function nameCell(image, title, sub) {
    var box = el('div', 'name-cell');
    if (image) box.appendChild(thumb(image));
    var text = el('div');
    text.appendChild(el('p', 'name-cell__title', title));
    if (sub) text.appendChild(el('p', 'name-cell__sub', sub));
    box.appendChild(text);
    return box;
  }

  // Opens the Orders page filtered to one order or customer
  function openOrdersFor(query, tab) {
    if (phone.on) { phone.order(query); return; }
    orderSearch.value = query;
    detailId = null;
    openOrders(tab || 'all');
  }

  // 7 / 30 / 90 day buttons at the top of Products, Shipping and Marketing
  document.querySelectorAll('[data-period]').forEach(function (group) {
    var name = group.dataset.period;
    group.querySelectorAll('[data-period-days]').forEach(function (button) {
      button.addEventListener('click', function () {
        pageDays[name] = Number(button.dataset.periodDays);
        group.querySelectorAll('[data-period-days]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
        SECTIONS[name].load();
      });
    });
  });

  /* --- Products (Figma 14:2) --- */
  var STOCK_STATUS = { ok: ['In stock', 'up'], low: ['Low stock', 'wait'], out: ['Out of stock', 'down'], untracked: ['Not counted', 'muted'] };
  var PRODUCT_STATUS = { active: ['Active', 'up'], low: ['Low stock', 'wait'], out: ['Out of stock', 'down'], draft: ['Draft', 'muted'] };
  var CAT_NAMES = { spray: 'Keratin Spray', shampoo: 'Shampoo', mask: 'Mask', tonic: 'Hair Tonic', aqua: 'Styling', set: 'Set', other: 'Other' };
  var catalogData = null;
  var productTab = 'all';
  var productPage = 0;
  var pickedProducts = {};
  var addedImages = {}; // option id → photo, for products added on this page (orders and dashboard rows)
  var productSearch = document.querySelector('[data-product-search]');
  var productCat = document.querySelector('[data-product-cat]');
  var productStatus = document.querySelector('[data-product-status]');
  var productDialog = document.querySelector('[data-product-dialog]');

  function rememberImages(list) {
    (list || []).forEach(function (p) {
      if (p.added) p.options.forEach(function (o) { addedImages[o.id] = p.image; });
    });
  }

  // "39.90" → 3990 sen; "" → null; anything else → NaN
  function toSen(value) {
    var text = String(value == null ? '' : value).replace(/rm/i, '').replace(/,/g, '').trim();
    if (!text) return null;
    return /^\d+(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : NaN;
  }
  function fromSen(sen) { return sen == null ? '' : (sen / 100).toFixed(2); }

  function productMatches(p) {
    if (productTab === 'active' && !(p.status === 'active' || p.status === 'low')) return false;
    if (productTab === 'draft' && p.status !== 'draft') return false;
    if (productTab === 'out' && p.status !== 'out') return false;
    if (productCat.value && p.cat !== productCat.value) return false;
    if (productStatus.value && p.status !== productStatus.value) return false;
    var words = productSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var hay = (p.name + ' ' + p.slug + ' ' + p.options.map(function (o) { return o.id + ' ' + o.size; }).join(' ')).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function shownProducts() { return catalogData ? catalogData.products.filter(productMatches) : []; }

  function drawProducts(data) {
    catalogData = data;
    rememberImages(data.products);
    // categories that have products
    var current = productCat.value;
    productCat.textContent = '';
    var any = el('option', null, 'All categories');
    any.value = '';
    productCat.appendChild(any);
    data.categories.forEach(function (c) {
      if (!data.products.some(function (p) { return p.cat === c; })) return;
      var o = el('option', null, CAT_NAMES[c] || c);
      o.value = c;
      productCat.appendChild(o);
    });
    productCat.value = current;
    Object.keys(pickedProducts).forEach(function (slug) {
      if (!data.products.some(function (p) { return p.slug === slug; })) delete pickedProducts[slug];
    });
    renderProducts();
  }

  function renderProducts() {
    if (!catalogData) return;
    var counts = { all: 0, active: 0, draft: 0, out: 0 };
    catalogData.products.forEach(function (p) {
      counts.all += 1;
      if (p.status === 'active' || p.status === 'low') counts.active += 1;
      if (p.status === 'draft') counts.draft += 1;
      if (p.status === 'out') counts.out += 1;
    });
    Object.keys(counts).forEach(function (k) { document.querySelector('[data-ptab-count="' + k + '"]').textContent = counts[k]; });
    document.querySelector('[data-pview-count]').textContent = counts.all;

    var shown = shownProducts();
    var pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
    if (productPage >= pages) productPage = pages - 1;
    var from = productPage * PAGE_SIZE;
    var rows = shown.slice(from, from + PAGE_SIZE);
    var body = document.querySelector('[data-product-rows]');
    body.textContent = '';
    if (!rows.length) {
      var tr = el('tr');
      var td = el('td', 'otable__empty', 'No products match.');
      td.colSpan = 7;
      tr.appendChild(td);
      body.appendChild(tr);
    }
    rows.forEach(function (p) {
      var row = el('tr', 'otable__row' + (pickedProducts[p.slug] ? ' is-selected' : ''));
      var checkCell = el('td', 'otable__check');
      var pick = el('input');
      pick.type = 'checkbox';
      pick.checked = Boolean(pickedProducts[p.slug]);
      pick.setAttribute('aria-label', 'Select ' + p.name);
      pick.addEventListener('click', function (event) { event.stopPropagation(); });
      pick.addEventListener('change', function () {
        if (pick.checked) pickedProducts[p.slug] = true;
        else delete pickedProducts[p.slug];
        row.classList.toggle('is-selected', pick.checked);
        syncProductPicks(rows);
      });
      checkCell.appendChild(pick);
      row.appendChild(checkCell);
      var nameTd = el('td', 'ptable__name');
      nameTd.appendChild(nameCell(p.image, p.name, p.added ? 'Added here' : ''));
      row.appendChild(nameTd);
      row.appendChild(el('td', null, p.options[0].id + (p.options.length > 1 ? ' +' + (p.options.length - 1) : '')));
      row.appendChild(el('td', null, p.priceFrom === p.priceTo ? rm(p.priceFrom) : rm(p.priceFrom) + ' – ' + rm(p.priceTo)));
      var stockTd = el('td', null, p.stock == null ? '–' : p.stock.toLocaleString('en-MY'));
      if (p.stock == null) stockTd.title = 'Not counted yet';
      row.appendChild(stockTd);
      var soldTd = el('td', null, p.qtyAll.toLocaleString('en-MY'));
      soldTd.title = p.qty + ' in the last ' + catalogData.days + ' days';
      row.appendChild(soldTd);
      var statusTd = el('td');
      statusTd.appendChild(pill(PRODUCT_STATUS[p.status][0], PRODUCT_STATUS[p.status][1]));
      row.appendChild(statusTd);
      row.tabIndex = 0;
      row.addEventListener('click', function () { openProduct(p); });
      row.addEventListener('keydown', function (event) { if (event.key === 'Enter') openProduct(p); });
      body.appendChild(row);
    });
    drawProductCards(rows);
    document.querySelector('[data-ppager-text]').textContent = shown.length ? (from + 1) + '–' + (from + rows.length) + ' of ' + shown.length : '0 products';
    document.querySelector('[data-ppager-prev]').disabled = productPage === 0;
    document.querySelector('[data-ppager-next]').disabled = productPage >= pages - 1;
    syncProductPicks(rows);
  }

  var ptableAll = document.querySelector('[data-ptable-all]');
  function syncProductPicks(rows) {
    var picked = rows.filter(function (p) { return pickedProducts[p.slug]; }).length;
    ptableAll.checked = rows.length > 0 && picked === rows.length;
    ptableAll.indeterminate = picked > 0 && picked < rows.length;
    var total = Object.keys(pickedProducts).length;
    document.querySelector('[data-product-bulk]').hidden = !total;
    document.querySelector('[data-product-picked]').textContent = total + ' selected';
  }
  ptableAll.addEventListener('change', function () {
    var from = productPage * PAGE_SIZE;
    shownProducts().slice(from, from + PAGE_SIZE).forEach(function (p) {
      if (ptableAll.checked) pickedProducts[p.slug] = true;
      else delete pickedProducts[p.slug];
    });
    renderProducts();
  });
  document.querySelectorAll('[data-ptab]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      productTab = tab.dataset.ptab;
      productPage = 0;
      document.querySelectorAll('[data-ptab]').forEach(function (t) { t.setAttribute('aria-pressed', String(t === tab)); });
      renderProducts();
    });
  });
  [productSearch, productCat, productStatus].forEach(function (input) {
    input.addEventListener(input === productSearch ? 'input' : 'change', function () { productPage = 0; renderProducts(); });
  });
  // Phones (Figma 16:234): products as cards
  function drawProductCards(rows) {
    var list = document.querySelector('[data-product-cards]');
    list.textContent = '';
    if (!rows.length) list.appendChild(el('li', 'mcards__empty', 'No products match.'));
    rows.forEach(function (p) {
      var card = el('li', 'pcard');
      var img = thumb(p.image);
      img.width = 60;
      img.height = 60;
      card.appendChild(img);
      var text = el('div', 'pcard__text');
      var top = el('div', 'pcard__top');
      top.appendChild(el('p', 'pcard__name', p.name));
      top.appendChild(pill(PRODUCT_STATUS[p.status][0], PRODUCT_STATUS[p.status][1]));
      text.appendChild(top);
      text.appendChild(el('p', 'pcard__sku', p.options[0].id + (p.options.length > 1 ? ' +' + (p.options.length - 1) : '')));
      var price = p.priceFrom === p.priceTo ? rm(p.priceFrom) : rm(p.priceFrom) + ' – ' + rm(p.priceTo);
      text.appendChild(el('p', 'pcard__meta', price + '  \u00b7  ' + (p.stock == null ? 'stock not counted' : p.stock.toLocaleString('en-MY') + ' in stock')));
      card.appendChild(text);
      card.tabIndex = 0;
      card.addEventListener('click', function () { openProduct(p); });
      card.addEventListener('keydown', function (event) { if (event.key === 'Enter') openProduct(p); });
      list.appendChild(card);
    });
  }
  ['[data-pm-add-icon]', '[data-product-fab]'].forEach(function (sel) {
    document.querySelector(sel).addEventListener('click', function () { document.querySelector('[data-product-add]').click(); });
  });
  // Phones: the search icon shows the page's search or filters
  document.querySelectorAll('[data-m-search]').forEach(function (button) {
    button.addEventListener('click', function () {
      var cls = 'm-search-' + button.dataset.mSearch;
      var open = !document.body.classList.contains(cls);
      document.body.classList.toggle(cls, open);
      button.setAttribute('aria-expanded', String(open));
      if (open && button.dataset.mSearch === 'products') productSearch.focus();
    });
  });
  document.querySelector('[data-ppager-prev]').addEventListener('click', function () { productPage -= 1; renderProducts(); });
  document.querySelector('[data-ppager-next]').addEventListener('click', function () { productPage += 1; renderProducts(); });

  function pickedList() {
    return catalogData ? catalogData.products.filter(function (p) { return pickedProducts[p.slug]; }) : [];
  }

  function productApi(body) { return request('/api/admin/products', 'POST', body); }

  /* The product dialog: one box for editing, adding, bulk price, bulk stock and import */
  function dialogShell(title, sub) {
    productDialog.textContent = '';
    var form = el('form', 'bulk-dialog__body pform');
    form.noValidate = true;
    var head = el('div', 'pform__head');
    var titles = el('div');
    titles.appendChild(el('h2', 'bulk-dialog__title', title));
    if (sub) titles.appendChild(sub instanceof Node ? sub : el('p', 'pform__sub', sub));
    head.appendChild(titles);
    var close = el('button', 'odetail__close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', function () { productDialog.close(); });
    head.appendChild(close);
    form.appendChild(head);
    var error = el('p', 'pform__error');
    error.setAttribute('role', 'alert');
    var foot = el('div', 'pform__foot');
    productDialog.appendChild(form);
    return {
      form: form,
      error: error,
      foot: foot,
      finish: function (saveLabel, onSave, extra, after) {
        form.appendChild(error);
        if (extra) foot.appendChild(extra);
        var spacer = el('span', 'pform__spacer');
        foot.appendChild(spacer);
        var cancel = el('button', 'button button--soft', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', function () { productDialog.close(); });
        foot.appendChild(cancel);
        var save = el('button', 'button button--pink', saveLabel);
        save.type = 'submit';
        foot.appendChild(save);
        form.appendChild(foot);
        form.addEventListener('submit', function (event) {
          event.preventDefault();
          error.textContent = '';
          save.disabled = true;
          Promise.resolve().then(onSave).then(function (notice) {
            productDialog.close();
            showMessage(notice || 'Saved.');
            (after || loadProducts)();
          }, function (err) {
            save.disabled = false;
            error.textContent = err.message || 'Could not save.';
          });
        });
        productDialog.showModal();
      }
    };
  }

  function field(label, input, hint) {
    var box = el('label', 'pform__field');
    box.appendChild(el('span', 'pform__label', label));
    box.appendChild(input);
    if (hint) box.appendChild(el('span', 'pform__hint', hint));
    return box;
  }

  function input(name, value, attrs) {
    var i = el('input');
    i.name = name;
    i.value = value == null ? '' : value;
    Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); });
    return i;
  }

  // A table of option rows: price and crossed-out price (plus units and weight for products added here)
  function priceTable(options, extended) {
    var table = el('table', 'pform__table');
    var head = el('tr');
    ['Option', 'Price (RM)', 'Original (RM)'].concat(extended ? ['Units', 'Weight (kg)', ''] : []).forEach(function (h) { head.appendChild(el('th', null, h)); });
    var thead = el('thead');
    thead.appendChild(head);
    table.appendChild(thead);
    var body = el('tbody');
    table.appendChild(body);
    function addRow(o) {
      var tr = el('tr');
      tr.dataset.id = o.id || '';
      var size = extended ? input('size', o.size, { placeholder: 'e.g. 100ml x 1 botol', 'aria-label': 'Option' }) : el('span', 'pform__option', o.size + ' · ' + o.id);
      var c = el('td');
      c.appendChild(size);
      tr.appendChild(c);
      [['price', fromSen(o.price), 'Price'], ['was', fromSen(o.was), 'Original price, crossed out (optional)']].forEach(function (f) {
        var td = el('td');
        td.appendChild(input(f[0], f[1], { inputmode: 'decimal', 'aria-label': f[2], placeholder: f[0] === 'was' ? 'none' : '' }));
        tr.appendChild(td);
      });
      if (extended) {
        var u = el('td');
        u.appendChild(input('units', o.units || 1, { inputmode: 'numeric', 'aria-label': 'Units in this option (for stock)' }));
        tr.appendChild(u);
        var w = el('td');
        w.appendChild(input('weight', o.weight || '', { inputmode: 'decimal', placeholder: 'auto', 'aria-label': 'Parcel weight in kg' }));
        tr.appendChild(w);
        var x = el('td');
        var remove = el('button', 'odetail__close');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Remove this option');
        remove.addEventListener('click', function () { if (body.children.length > 1) tr.remove(); });
        x.appendChild(remove);
        tr.appendChild(x);
      }
      body.appendChild(tr);
    }
    options.forEach(addRow);
    return { table: table, body: body, addRow: addRow };
  }

  function readPriceRows(body, extended) {
    return Array.prototype.map.call(body.querySelectorAll('tr'), function (tr) {
      var get = function (n) { var i = tr.querySelector('[name="' + n + '"]'); return i ? i.value : ''; };
      var price = toSen(get('price'));
      var was = toSen(get('was'));
      var label = extended ? (get('size') || 'An option') : tr.querySelector('.pform__option').textContent;
      if (price === null || isNaN(price)) throw new Error(label + ': enter the price, for example 39.00.');
      if (isNaN(was)) throw new Error(label + ': the original price should look like 52.00, or be left empty.');
      var row = { id: tr.dataset.id, price: price, was: was };
      if (extended) {
        row.size = get('size').trim();
        row.units = Number(get('units')) || 1;
        row.weight = get('weight').trim() === '' ? '' : Number(get('weight'));
      }
      return row;
    });
  }

  // Stock rows for the counted items behind these products
  function stockRows(keys) {
    var box = el('div', 'pform__stock');
    keys.forEach(function (key) {
      var item = catalogData.stock.filter(function (s) { return s.key === key; })[0];
      if (!item) return;
      var row = el('div', 'pform__stock-row');
      row.dataset.key = key;
      row.appendChild(nameCell(item.image, item.name, item.left == null ? 'Not counted yet' : item.left + ' left · counted ' + dayText(item.countedAt) + ', ' + item.soldSince + ' sold since'));
      row.appendChild(field('On the shelf now', input('count', item.left == null ? '' : Math.max(0, item.left), { inputmode: 'numeric' })));
      row.appendChild(field('Alert at', input('low', item.low, { inputmode: 'numeric' })));
      row.dataset.was = item.left == null ? '' : String(Math.max(0, item.left));
      row.dataset.low = String(item.low);
      box.appendChild(row);
    });
    return box;
  }

  // Saves the stock rows that changed, one after another
  function saveStockRows(box) {
    var changed = Array.prototype.filter.call(box.querySelectorAll('.pform__stock-row'), function (row) {
      var count = row.querySelector('[name="count"]').value.trim();
      var low = row.querySelector('[name="low"]').value.trim();
      return count !== row.dataset.was || low !== row.dataset.low;
    });
    return changed.reduce(function (chain, row) {
      return chain.then(function () {
        var count = row.querySelector('[name="count"]').value.trim();
        if (!/^\d+$/.test(count)) throw new Error('Stock: enter a whole number for what is on the shelf.');
        var low = row.querySelector('[name="low"]').value.trim();
        return productApi({ action: 'stock', key: row.dataset.key, count: Number(count), low: low === '' ? '' : Number(low) });
      });
    }, Promise.resolve()).then(function () { return changed.length; });
  }

  // Shrinks a photo to at most 1000px and returns it as a JPEG data address
  function shrinkPhoto(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('This file is not a photo the browser can open.')); };
      img.src = url;
    });
  }

  function openProduct(p) {
    var isNew = !p;
    p = p || { added: true, status: 'active', cat: 'other', name: '', image: '', options: [{ size: '', price: null, was: null, units: 1 }], details: { description: '', highlights: [], how: '' }, stockKeys: [] };
    var link = null;
    if (!isNew) {
      link = el('a', 'panel__link', p.status === 'draft' ? 'Draft: not in the shop' : 'View in shop');
      if (p.status !== 'draft') { link.href = '/shop/' + p.slug; link.target = '_blank'; link.rel = 'noopener'; }
    }
    var d = dialogShell(isNew ? 'Add product' : p.name, link);
    var form = d.form;

    var status = el('select');
    status.name = 'status';
    [['active', 'Active: in the shop'], ['draft', 'Draft: hidden, cannot be bought']].forEach(function (s) {
      var o = el('option', null, s[1]);
      o.value = s[0];
      status.appendChild(o);
    });
    status.value = p.status === 'draft' ? 'draft' : 'active';

    var photo = p.image;
    if (p.added) {
      var grid = el('div', 'pform__grid');
      var nameInput = input('name', p.name, { maxlength: '80', placeholder: 'e.g. Keratin Serum 50ml' });
      grid.appendChild(field('Product name', nameInput));
      var cat = el('select');
      cat.name = 'cat';
      catalogData.categories.forEach(function (c) { var o = el('option', null, CAT_NAMES[c] || c); o.value = c; cat.appendChild(o); });
      cat.value = p.cat || 'other';
      grid.appendChild(field('Category', cat, 'Which chip it shows under in the shop'));
      var mlInput = input('ml', p.ml || '', { inputmode: 'numeric', maxlength: '5', placeholder: 'e.g. 100' });
      grid.appendChild(field('Volume (ml)', mlInput, 'Shown on the product page. Empty option names fill in as "100ml x 1 botol"'));
      form.appendChild(grid);

      // Photos: the first is the main photo (shop card, cart); the rest join the gallery on the product page
      var MAX_PHOTOS = 8;
      var photos = [photo].concat(p.images || []).filter(Boolean);
      var photoBox = el('div', 'pform__photos');
      var photoList = el('ul', 'pform__thumbs');
      var pickPhoto = el('label', 'button button--soft', '');
      var file = el('input');
      file.type = 'file';
      file.accept = 'image/jpeg,image/png,image/webp';
      file.multiple = true;
      file.hidden = true;
      var pickText = document.createTextNode('');
      pickPhoto.appendChild(pickText);
      pickPhoto.appendChild(file);
      var photoNote = el('span', 'pform__hint', '');
      function drawPhotos() {
        photoList.textContent = '';
        photos.forEach(function (src, i) {
          var li = el('li', 'pform__thumb' + (i === 0 ? ' is-main' : ''));
          var img = el('img');
          img.src = src; img.alt = ''; img.width = 84; img.height = 84;
          li.appendChild(img);
          if (i === 0) li.appendChild(el('span', 'pform__main', 'Main'));
          else {
            var main = el('button', 'pform__make', 'Make main');
            main.type = 'button';
            main.addEventListener('click', function () { photos.splice(i, 1); photos.unshift(src); drawPhotos(); });
            li.appendChild(main);
          }
          var x = el('button', 'pform__x', '\u2715');
          x.type = 'button';
          x.setAttribute('aria-label', 'Remove photo ' + (i + 1));
          x.addEventListener('click', function () { photos.splice(i, 1); drawPhotos(); });
          li.appendChild(x);
          photoList.appendChild(li);
        });
        photoList.hidden = !photos.length;
        pickText.textContent = photos.length ? 'Add photos' : 'Choose photos';
        pickPhoto.hidden = photos.length >= MAX_PHOTOS;
        photoNote.textContent = photos.length
          ? photos.length + ' of ' + MAX_PHOTOS + ' photos. The first (Main) shows in the shop; all show on the product page.'
          : 'Choose up to ' + MAX_PHOTOS + ' photos at once. Square photos work best. Each is shrunk to 1000px before upload.';
      }
      file.addEventListener('change', function () {
        var picked = Array.prototype.slice.call(file.files || [], 0, MAX_PHOTOS - photos.length);
        file.value = '';
        if (!picked.length) return;
        var done = 0;
        var failed = '';
        photoNote.textContent = 'Uploading 1 of ' + picked.length + '…';
        picked.reduce(function (chain, f) {
          return chain.then(function () {
            return shrinkPhoto(f).then(function (data) {
              return request('/api/admin/product-image', 'POST', { image: data });
            }).then(function (res) {
              if (photos.length < MAX_PHOTOS) photos.push(res.url);
            }, function (err) { failed = err.message; }).then(function () {
              done++;
              drawPhotos();
              if (done < picked.length) photoNote.textContent = 'Uploading ' + (done + 1) + ' of ' + picked.length + '…';
            });
          });
        }, Promise.resolve()).then(function () { if (failed) photoNote.textContent = failed; });
      });
      drawPhotos();
      photoBox.appendChild(photoList);
      var photoRow = el('div', 'pform__photo');
      photoRow.appendChild(pickPhoto);
      photoRow.appendChild(photoNote);
      photoBox.appendChild(photoRow);
      form.appendChild(field('Photos', photoBox));
    }

    form.appendChild(field('Status', status));
    form.appendChild(el('h3', 'pform__title', 'Options and prices'));
    form.appendChild(el('p', 'pform__hint', p.added
      ? 'One row per choice the buyer can pick. Units: how many bottles the option holds, for stock. Weight: leave empty to use the usual parcel size.'
      : 'Original price is shown crossed out next to the price. Leave it empty for none.'));
    var prices = priceTable(p.options, p.added);
    var scroll = el('div', 'pform__scroll');
    scroll.appendChild(prices.table);
    form.appendChild(scroll);
    if (p.added) {
      // Volume (ml): option names that are empty, or were filled in from the volume, follow it ("100ml x 2 botol")
      var autoSize = /^\d+ml x \d+ botol$/;
      var fillSizes = function () {
        var ml = parseInt(mlInput.value, 10);
        if (!(ml > 0)) return;
        Array.prototype.forEach.call(prices.body.querySelectorAll('tr'), function (tr) {
          var size = tr.querySelector('[name="size"]');
          var units = tr.querySelector('[name="units"]');
          if (!size || (size.value.trim() && !autoSize.test(size.value.trim()))) return;
          size.value = ml + 'ml x ' + (Math.max(1, parseInt(units && units.value, 10) || 1)) + ' botol';
        });
      };
      mlInput.addEventListener('input', function () { mlInput.value = mlInput.value.replace(/\D/g, ''); fillSizes(); });
      prices.body.addEventListener('input', function (e) { if (e.target.name === 'units') fillSizes(); });
      var addOption = el('button', 'panel__link', '+ Add option');
      addOption.type = 'button';
      addOption.addEventListener('click', function () { if (prices.body.children.length < 6) { prices.addRow({ size: '', units: prices.body.children.length + 1 }); fillSizes(); } });
      form.appendChild(addOption);
      var description = el('textarea');
      description.name = 'description';
      description.rows = 3;
      description.maxLength = 1500;
      description.value = p.details.description;
      form.appendChild(field('Description', description));
      var highlights = el('textarea');
      highlights.name = 'highlights';
      highlights.rows = 3;
      highlights.value = p.details.highlights.join('\n');
      form.appendChild(field('Key points', highlights, 'One per line, shown as a list on the product page'));
      var how = el('textarea');
      how.name = 'how';
      how.rows = 2;
      how.maxLength = 800;
      how.value = p.details.how;
      form.appendChild(field('How to use', how));
    }
    var stockBox = null;
    if (!isNew && p.stockKeys.length) {
      form.appendChild(el('h3', 'pform__title', 'Stock'));
      stockBox = stockRows(p.stockKeys);
      form.appendChild(stockBox);
    }
    if (isNew) form.appendChild(el('p', 'pform__hint', 'After saving, open the product again to enter its stock.'));

    var remove = null;
    if (p.added && !isNew) {
      remove = el('button', 'button button--soft button--danger', 'Remove product');
      remove.type = 'button';
      remove.addEventListener('click', function () {
        if (!window.confirm('Remove ' + p.name + ' from the shop for good? Past orders keep their details.')) return;
        productApi({ action: 'remove', slug: p.slug }).then(function () {
          productDialog.close();
          showMessage(p.name + ' removed.');
          loadProducts();
        }, function (err) { d.error.textContent = err.message; });
      });
    }

    d.finish(isNew ? 'Add product' : 'Save', function () {
      var rows = readPriceRows(prices.body, p.added);
      var chain = Promise.resolve();
      if (p.added) {
        chain = chain.then(function () {
          return productApi({ action: 'save', product: {
            slug: isNew ? undefined : p.slug,
            name: form.elements.name.value, cat: form.elements.cat.value, image: photos[0] || '', images: photos.slice(1), ml: form.elements.ml.value,
            description: form.elements.description.value, highlights: form.elements.highlights.value.split('\n'), how: form.elements.how.value,
            status: status.value, options: rows
          } });
        });
      } else {
        var changes = {};
        rows.forEach(function (r) {
          var o = p.options.filter(function (x) { return x.id === r.id; })[0];
          if (r.price !== o.price || (r.was || null) !== (o.was || null)) changes[r.id] = { price: r.price, was: r.was };
        });
        if (Object.keys(changes).length) chain = chain.then(function () { return productApi({ action: 'prices', changes: changes }); });
        if (status.value !== (p.status === 'draft' ? 'draft' : 'active')) {
          if (status.value === 'draft' && p.slug === 'keratin-spray' && !window.confirm('The home page sells Keratin Spray. In draft, buyers there will be told it is not available. Continue?')) return Promise.reject(new Error('Not saved.'));
          chain = chain.then(function () { return productApi({ action: 'status', slugs: [p.slug], status: status.value }); });
        }
      }
      if (stockBox) chain = chain.then(function () { return saveStockRows(stockBox); });
      return chain.then(function () { return (form.elements.name ? form.elements.name.value : p.name) + ' saved. The shop shows the change now.'; });
    }, remove);
  }

  // Bulk: Update price for every option of the ticked products
  function bulkPrice() {
    var list = pickedList();
    var options = [];
    list.forEach(function (p) { p.options.forEach(function (o) { options.push(Object.assign({}, o, { size: p.name + ' · ' + o.size })); }); });
    var d = dialogShell('Update price', list.length + ' product' + (list.length === 1 ? '' : 's') + ', ' + options.length + ' options');
    var prices = priceTable(options, false);
    var scroll = el('div', 'pform__scroll');
    scroll.appendChild(prices.table);
    d.form.appendChild(scroll);
    d.finish('Save prices', function () {
      var changes = {};
      readPriceRows(prices.body, false).forEach(function (r) {
        var o = options.filter(function (x) { return x.id === r.id; })[0];
        if (r.price !== o.price || (r.was || null) !== (o.was || null)) changes[r.id] = { price: r.price, was: r.was };
      });
      if (!Object.keys(changes).length) return 'No prices changed.';
      return productApi({ action: 'prices', changes: changes }).then(function () { return Object.keys(changes).length + ' price' + (Object.keys(changes).length === 1 ? '' : 's') + ' saved. The shop shows them now.'; });
    });
  }

  // Bulk: Update stock for the bottles behind the ticked products
  function bulkStock() {
    var keys = [];
    pickedList().forEach(function (p) { p.stockKeys.forEach(function (k) { if (keys.indexOf(k) === -1) keys.push(k); }); });
    var d = dialogShell('Update stock', 'Stock is counted on the single bottles; sets use one of each.');
    var box = stockRows(keys);
    d.form.appendChild(box);
    d.finish('Save stock', function () {
      return saveStockRows(box).then(function (n) { return n ? 'Stock saved.' : 'No stock changed.'; });
    });
  }

  function bulkStatus(status) {
    var list = pickedList();
    if (status === 'draft' && list.some(function (p) { return p.slug === 'keratin-spray'; }) &&
      !window.confirm('The home page sells Keratin Spray. In draft, buyers there will be told it is not available. Continue?')) return;
    productApi({ action: 'status', slugs: list.map(function (p) { return p.slug; }), status: status }).then(function () {
      showMessage(list.length + ' product' + (list.length === 1 ? '' : 's') + (status === 'draft' ? ' moved to draft (hidden from the shop).' : ' set active (in the shop).'));
      pickedProducts = {};
      loadProducts();
    }, handleError);
  }

  document.querySelectorAll('[data-pbulk]').forEach(function (b) {
    b.addEventListener('click', function () {
      var what = b.dataset.pbulk;
      if (what === 'price') bulkPrice();
      else if (what === 'stock') bulkStock();
      else bulkStatus(what);
    });
  });
  document.querySelector('[data-product-add]').addEventListener('click', function () {
    if (catalogData) openProduct(null);
  });

  /* Import CSV: one row per option. Columns: sku, price, original_price, status, stock (any order; extra columns ignored) */
  function parseCsv(text) {
    var rows = [];
    var row = [];
    var cellText = '';
    var quoted = false;
    text = text.replace(/^﻿/, '');
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { cellText += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cellText += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',' || ch === ';') { row.push(cellText); cellText = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cellText); cellText = '';
        if (row.some(function (c) { return c.trim(); })) rows.push(row);
        row = [];
      } else cellText += ch;
    }
    row.push(cellText);
    if (row.some(function (c) { return c.trim(); })) rows.push(row);
    return rows;
  }

  function exportProductsCsv() {
    var rows = [['sku', 'product', 'option', 'price', 'original_price', 'status', 'stock']];
    catalogData.products.forEach(function (p) {
      p.options.forEach(function (o) {
        // stock goes on the single-bottle row of each counted item (spray-1, or units 1 for products added here)
        var single = p.stockKeys.length === 1 && (p.added ? o.units === 1 : /-1$/.test(o.id));
        var level = single && catalogData.stock.filter(function (s) { return s.key === p.stockKeys[0]; })[0];
        var stock = level && level.left != null ? Math.max(0, level.left) : '';
        rows.push([o.id, p.name, o.size, fromSen(o.price), fromSen(o.was), p.status === 'draft' ? 'draft' : 'active', stock]);
      });
    });
    downloadCsv(rows, 'chez-products.csv');
  }

  var importFile = document.querySelector('[data-import-file]');
  document.querySelector('[data-product-import]').addEventListener('click', function () {
    if (!catalogData) return;
    var d = dialogShell('Import CSV', 'Change many prices, statuses or stock counts at once from a spreadsheet.');
    var steps = el('ol', 'pform__steps');
    ['Download the current list below and open it in Excel or Google Sheets.',
      'Change the price, original_price (crossed out, or empty), status (active or draft) or stock (bottles on the shelf, single-bottle rows only). Leave a cell empty to keep it.',
      'Save as CSV and choose the file here. New products are added with the Add product button.'].forEach(function (t) { steps.appendChild(el('li', null, t)); });
    d.form.appendChild(steps);
    var download = el('button', 'button button--soft', 'Download current list');
    download.type = 'button';
    download.addEventListener('click', exportProductsCsv);
    d.form.appendChild(download);
    var summary = el('div', 'pform__summary');
    d.form.appendChild(summary);
    var parsed = null;
    var choose = el('button', 'button button--soft', 'Choose CSV file');
    choose.type = 'button';
    choose.addEventListener('click', function () { importFile.value = ''; importFile.click(); });
    importFile.onchange = function () {
      var f = importFile.files[0];
      if (!f) return;
      f.text().then(function (text) {
        summary.textContent = '';
        d.error.textContent = '';
        parsed = null;
        var table = parseCsv(text);
        var head = (table.shift() || []).map(function (h) { return h.trim().toLowerCase().replace(/\s+/g, '_'); });
        var col = function (names) { for (var i = 0; i < names.length; i++) { var at = head.indexOf(names[i]); if (at !== -1) return at; } return -1; };
        var c = { sku: col(['sku', 'id']), price: col(['price', 'harga']), was: col(['original_price', 'was', 'original']), status: col(['status']), stock: col(['stock', 'stok']) };
        if (c.sku === -1) throw new Error('The file needs a "sku" column. Download the current list to see the layout.');
        var rows = [];
        table.forEach(function (r, i) {
          var get = function (k) { return c[k] === -1 ? '' : String(r[c[k]] || '').trim(); };
          var sku = get('sku');
          if (!sku) return;
          var price = toSen(get('price'));
          var was = toSen(get('was'));
          if (isNaN(price) || isNaN(was)) throw new Error('Row ' + (i + 2) + ' (' + sku + '): prices should look like 39.00.');
          var stock = get('stock');
          if (stock && !/^\d+$/.test(stock)) throw new Error('Row ' + (i + 2) + ' (' + sku + '): stock should be a whole number.');
          rows.push({ sku: sku, price: price === null ? '' : price, was: was, status: get('status').toLowerCase(), stock: stock === '' ? '' : Number(stock) });
        });
        if (!rows.length) throw new Error('No rows with a SKU were found.');
        parsed = rows;
        var known = {};
        catalogData.products.forEach(function (p) { p.options.forEach(function (o) { known[o.id] = o; }); });
        var unknown = rows.filter(function (r) { return !known[r.sku]; }).map(function (r) { return r.sku; });
        if (unknown.length) throw new Error('Unknown SKU: ' + unknown.slice(0, 5).join(', ') + '. SKUs must match the list.');
        var priceChanges = rows.filter(function (r) { return r.price !== '' && (r.price !== known[r.sku].price || (r.was || null) !== (known[r.sku].was || null)); }).length;
        var statusRows = rows.filter(function (r) { return r.status; }).length;
        var stockRowsN = rows.filter(function (r) { return r.stock !== ''; }).length;
        summary.appendChild(el('p', null, f.name + ': ' + rows.length + ' rows. ' + priceChanges + ' price change' + (priceChanges === 1 ? '' : 's') + ', ' + statusRows + ' with a status, ' + stockRowsN + ' with stock.'));
      }).catch(function (err) { parsed = null; d.error.textContent = err.message; });
    };
    d.finish('Import', function () {
      if (!parsed) throw new Error('Choose a CSV file first.');
      return productApi({ action: 'import', rows: parsed }).then(function (res) {
        return 'Imported: ' + res.prices + ' price' + (res.prices === 1 ? '' : 's') + ' and ' + res.stock + ' stock count' + (res.stock === 1 ? '' : 's') + ' saved.';
      });
    }, choose);
  });

  /* Products views: All products, Sales channels, Meta Catalog (Figma 15:515), Sync log */
  var pView = 'all';
  var pmData = null;
  var PVIEW_SUB = {
    all: 'Manage catalogue, stock and pricing',
    channels: 'Where your products are sold',
    meta: 'Sync your products to Facebook & Instagram Shop',
    log: 'When Meta last read your catalogue'
  };
  function showPView(name) {
    pView = name;
    var page = pageSection('products');
    page.querySelectorAll('[data-pview]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.pview === name)); });
    page.querySelectorAll('[data-pview-pane]').forEach(function (p) { p.hidden = p.dataset.pviewPane !== name; });
    if (currentSection === 'products') {
      document.querySelector('[data-product-actions]').hidden = name !== 'all';
      document.querySelector('[data-pm-actions]').hidden = name !== 'meta' && name !== 'log';
      document.querySelector('[data-page-sub]').textContent = PVIEW_SUB[name];
      if (isPhone()) document.querySelector('[data-page-title]').textContent = name === 'meta' ? 'Meta Catalog' : 'Products';
    }
    if (name !== 'all') loadMetaCatalog();
  }
  pageSection('products').querySelectorAll('[data-pview]').forEach(function (b) {
    b.addEventListener('click', function () { showPView(b.dataset.pview); });
  });

  function loadMetaCatalog() {
    return loadPage('products', '/api/admin/meta-catalog', drawMetaCatalog);
  }

  function shortTime(iso) {
    if (!iso) return '—';
    var t = typeof iso === 'number' ? new Date(iso * 1000).toISOString() : iso;
    return dayText(t) + ', ' + timeOf(t);
  }

  function drawMetaCatalog(data) {
    pmData = data;
    var page = pageSection('products');
    var q = function (sel) { return page.querySelector(sel); };
    var feed = data.feed;
    var schedule = feed && feed.schedule ? (feed.schedule.interval || '').toLowerCase() : '';

    // Header card
    q('[data-pm-sub]').textContent = data.connected
      ? 'Catalog: ' + data.catalog.name + ' · Feed: ' + (feed ? feed.name : 'none yet') + (schedule ? ' · Auto-sync: ' + schedule : '')
      : 'Feed: ' + data.feedUrl.replace(/^https?:\/\//, '') + ' · Meta reads it on the schedule set in Commerce Manager';
    var pillBox = q('[data-pm-pill]');
    pillBox.textContent = '';
    pillBox.appendChild(data.connected ? pill('Connected', 'up') : data.tokenSet ? pill('Can’t read', 'down') : pill('Feed ready', 'wait'));
    var alert = q('[data-pm-alert]');
    alert.hidden = data.connected;
    alert.textContent = data.metaError
      ? 'Meta said: ' + data.metaError + ' The token needs the catalog_management permission and the catalogue given to the system user.'
      : 'Meta’s own review status (Approved, Rejected) shows here once META_ADS_TOKEN is added in Cloudflare with the catalog_management permission. Until then the status is the shop’s own check of each item.';
    var connect = document.querySelector('[data-pm-connect]');
    connect.textContent = data.connected ? 'Open Commerce Manager' : 'Connect Meta';
    connect.href = data.connected ? 'https://business.facebook.com/commerce/catalogs/' + data.catalog.id + '/products' : 'https://business.facebook.com/commerce/';
    document.querySelector('[data-pm-sync]').disabled = !data.connected || !feed;
    document.querySelector('[data-pm-sync]').title = data.connected ? (feed ? 'Ask Meta to read the feed now' : 'Add the feed in Commerce Manager first') : 'Connect Meta first';
    var t = data.totals;

    // Number cards
    var next = '—';
    if (feed && feed.schedule && feed.upload && feed.upload.start_time) {
      var hours = { HOURLY: 1, DAILY: 24, WEEKLY: 168 }[feed.schedule.interval] || 0;
      if (hours) next = timeOf(new Date(Date.parse(feed.upload.start_time) + hours * 3600000).toISOString());
    }
    statCards(q('[data-pm-cards]'), [
      ['Products sent', t.sent + ' / ' + t.all, t.all - t.sent ? (t.all - t.sent) + ' left out' : 'All products'],
      ['Approved by Meta', t.approved === null ? '—' : String(t.approved), t.approved === null ? 'Needs Meta connected' : ''],
      ['Errors', String(t.errors), t.errors ? 'See the table' : 'None', t.errors ? 'down' : null],
      ['Next sync', next, next === '—' ? (data.connected ? 'No feed schedule' : 'Set by Meta') : schedule]
    ]);

    // Table
    var body = q('[data-pm-rows]');
    body.textContent = '';
    data.rows.forEach(function (r) {
      var tr = el('tr');
      var name = el('td', 'grid-table__strong');
      var wrap = el('div', 'pm-prod');
      var img = el('img');
      img.src = r.image.replace(/^https?:\/\/[^/]+/, '');
      img.alt = '';
      img.loading = 'lazy';
      wrap.appendChild(img);
      wrap.appendChild(el('span', null, r.title));
      name.appendChild(wrap);
      tr.appendChild(name);
      var price = el('td');
      price.appendChild(document.createTextNode(rm(r.price)));
      if (r.was) price.appendChild(el('s', 'pm-was', rm(r.was)));
      tr.appendChild(price);
      cell(tr, r.availability === 'out of stock' ? 'Out of stock' : r.left === null ? 'In stock' : 'In stock (' + r.left + ')');
      cell(tr, pill(r.status.text, r.status.tone));
      body.appendChild(tr);
    });

    // Auto-sync
    q('[data-pm-auto-switch]').checked = !!schedule || !data.connected;
    q('[data-pm-auto]').textContent = data.connected
      ? (schedule ? 'Meta reads the feed ' + schedule + ' (change it in Commerce Manager)' : 'No schedule: Meta reads the feed only when you press Sync now')
      : 'The feed always has today’s prices and stock; Meta reads it on its own schedule';
    var feedLink = q('[data-pm-feed]');
    feedLink.href = '/meta-catalog.csv';
    feedLink.textContent = 'Open the feed file (' + t.sent + ' items)';

    // Sales channels
    var channels = q('[data-pm-channels]');
    channels.textContent = '';
    [
      ['Website shop', 'chezprofessional.com · checkout with CHIP', pill('Active', 'up'), t.all + ' products'],
      ['Facebook & Instagram', 'Meta catalogue from the feed · catalogue ads, Instagram product tags', data.connected ? pill('Connected', 'up') : pill('Feed ready', 'wait'), t.sent + ' products'],
      ['WhatsApp', 'Buyers ask on 011-5950 0464 from the product pages', pill('Active', 'up'), 'Chat only']
    ].forEach(function (c) {
      var row = el('div', 'pm-channel');
      var text = el('div');
      text.appendChild(el('p', 'pm-channel__name', c[0]));
      text.appendChild(el('p', 'pm-sub', c[1]));
      row.appendChild(text);
      row.appendChild(el('span', 'pm-sub', c[3]));
      row.appendChild(c[2]);
      channels.appendChild(row);
    });

    // Sync log
    var up = q('[data-pm-uploads]');
    up.textContent = '';
    if (!data.uploads.length) emptyRow(up, 6, data.connected ? 'Meta hasn’t read the feed yet.' : 'Shows once Meta is connected.');
    data.uploads.forEach(function (u) {
      var tr = el('tr');
      cell(tr, shortTime(u.start_time));
      cell(tr, u.end_time ? shortTime(u.end_time) : pill('Running', 'wait'));
      cell(tr, String(u.num_detected_items || 0));
      cell(tr, String(u.num_persisted_items || 0));
      cell(tr, u.error_count ? pill(String(u.error_count), 'down') : '0');
      cell(tr, String(u.warning_count || 0));
      up.appendChild(tr);
    });
    var ch = q('[data-pm-changes]');
    ch.textContent = '';
    if (!data.changes.length) emptyRow(ch, 4, 'No catalogue changes recorded yet.');
    data.changes.forEach(function (a) {
      var tr = el('tr');
      cell(tr, shortTime(a.at));
      cell(tr, (a.area === 'meta-catalog' ? 'Meta ' : '') + (a.action ? a.action.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() : 'change'));
      cell(tr, a.target || '—');
      cell(tr, pill(a.ok ? 'Done' : 'Failed', a.ok ? 'up' : 'down'));
      ch.appendChild(tr);
    });
  }

  document.querySelector('[data-pm-sync]').addEventListener('click', function () {
    var button = this;
    button.disabled = true;
    request('/api/admin/meta-catalog', 'POST', { action: 'sync' }).then(function () {
      showMessage('Meta is reading the feed now. The numbers update in a few minutes.');
      setTimeout(loadMetaCatalog, 4000);
    }, function (error) { button.disabled = false; handleError(error); });
  });

  pageSection('products').querySelector('[data-pm-select]').addEventListener('click', function () {
    if (!pmData) return;
    var d = dialogShell('Select products to send', 'Ticked products go to the Meta catalogue (Facebook and Instagram). The shop itself is not changed.');
    var list = el('div', 'pm-pick');
    var boxes = [];
    pmData.rows.forEach(function (r) {
      var label = el('label', 'st-method');
      var box = el('input');
      box.type = 'checkbox';
      box.checked = !r.off;
      box.value = r.id;
      boxes.push(box);
      label.appendChild(box);
      label.appendChild(el('span', null, r.title));
      list.appendChild(label);
    });
    d.form.appendChild(list);
    d.finish('Save', function () {
      var off = boxes.filter(function (b) { return !b.checked; }).map(function (b) { return b.value; });
      return request('/api/admin/meta-catalog', 'POST', { action: 'select', off: off }).then(function () {
        return 'Saved. The feed changes now; Meta picks it up on its next read.';
      });
    }, null, loadMetaCatalog);
  });

  function loadProducts() { return loadPage('products', '/api/admin/products?days=' + pageDays.products, drawProducts); }

  /* --- Shipping (Figma 14:203) --- */
  var shipData = null;
  var batchPage = 0;
  var batchPicked = {};
  var ZONE_NAMES = { west: 'Peninsular Malaysia', east: 'Sabah & Sarawak', labuan: 'Labuan' };
  var shipPrint = document.querySelector('[data-ship-print]');
  var shipPickup = document.querySelector('[data-ship-pickup]');
  var ratesForm = document.querySelector('[data-rates-form]');
  var ratesEditing = false;

  function shipCourierName(name) {
    return String(name || '').replace(/\s*\([^)]*\)/g, '').replace(/\s*\b(Sdn\.?\s*Bhd\.?|Berhad|Bhd\.?)\s*$/i, '').trim();
  }

  // Two-letter tile for a courier: "J&T Express" → JT, "Pos Laju" → PL
  function courierInitials(name) {
    var words = String(name).replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(function (w) { return w && !/^express$/i.test(w); });
    var text = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2);
    return text.toUpperCase();
  }

  // Where a parcel is: [status, tone, pickup text]
  function batchStatus(s) {
    if (s.shipped_at && /pick|transit|hub|depart|arriv|out for|sort|on the way|received by|deliver/i.test(s.ep_status || '')) return ['Picked up', 'up', 'Done'];
    if (s.shipped_at) return s.booked ? ['Printed', 'ship', pickupText(s.collect)] : ['Shipped', 'ship', '–'];
    if (!s.booked) return s.error ? ['AWB failed', 'down', '–'] : ['To book', 'muted', '–'];
    if (s.printed_at) return ['Printed', 'ship', pickupText(s.collect)];
    return ['Not printed', 'wait', pickupText(s.collect)];
  }

  function pickupText(day) {
    if (!day) return '–';
    var today = malaysiaToday();
    var tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 24 * 3600 * 1000).toISOString().slice(0, 10);
    if (day === today) return 'Today';
    if (day === tomorrow) return 'Tomorrow';
    if (day < today) return dayText(day + 'T00:00:00+08:00') + ' (passed)';
    return dayText(day + 'T00:00:00+08:00');
  }

  function batchPickedRows() {
    return shipData ? shipData.batch.filter(function (s) { return batchPicked[s.id]; }) : [];
  }

  // Print AWB: the ticked parcels, or every booked parcel not printed yet
  function printTargets() {
    var picked = batchPickedRows();
    var from = picked.length ? picked : (shipData ? shipData.batch.filter(function (s) { return !s.printed_at; }) : []);
    return from.filter(canPrint);
  }

  // Schedule pickup: book the courier (with its pickup date) for the ticked parcels, or every one not booked
  function pickupTargets() {
    var picked = batchPickedRows();
    return (picked.length ? picked : (shipData ? shipData.batch : [])).filter(canBook);
  }

  function renderShipActions() {
    var print = printTargets().length;
    var book = pickupTargets().length;
    shipPrint.textContent = 'Print AWB' + (print ? ' (' + print + ')' : '');
    shipPrint.disabled = bulkBusy || !print;
    shipPickup.textContent = 'Schedule pickup' + (book ? ' (' + book + ')' : '');
    shipPickup.disabled = bulkBusy || !book;
    shipPickup.hidden = !easyparcel.enabled;
    // Phones (Figma 16:315): the button at the bottom and the list title follow the chosen view
    var seg = shipPageEl.dataset.shipSeg;
    var mPrint = document.querySelector('[data-sm-print]');
    var mPickup = document.querySelector('[data-sm-pickup]');
    mPrint.textContent = print ? 'Print ' + plural(print, 'AWB label') : 'No AWB to print';
    mPrint.disabled = shipPrint.disabled;
    mPrint.hidden = seg === 'pickup' || !print;
    mPickup.textContent = book ? 'Schedule pickup (' + book + ')' : 'Nothing to book';
    mPickup.disabled = shipPickup.disabled;
    mPickup.hidden = seg !== 'pickup' || !easyparcel.enabled || !book;
    var batch = shipData ? shipData.batch : [];
    document.querySelector('[data-batch-mtitle]').textContent = seg === 'pickup'
      ? 'Pickup \u00b7 ' + batch.filter(canBook).length + ' to book'
      : 'AWB batch \u00b7 ' + batch.filter(function (x) { return !x.shipped_at; }).length + ' ready'; // ready = not handed to the courier yet
  }

  var shipPageEl = document.querySelector('[data-page-section="shipping"]');
  document.querySelectorAll('[data-ship-segment]').forEach(function (button) {
    button.addEventListener('click', function () {
      shipPageEl.dataset.shipSeg = button.dataset.shipSegment;
      document.querySelectorAll('[data-ship-segment]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
      renderShipActions();
    });
  });
  document.querySelector('[data-sm-print]').addEventListener('click', function () { shipPrint.click(); });
  document.querySelector('[data-sm-print-icon]').addEventListener('click', function () { shipPrint.click(); });
  document.querySelector('[data-sm-pickup]').addEventListener('click', function () { shipPickup.click(); });

  function drawBatchCards(shown) {
    var list = document.querySelector('[data-batch-cards]');
    list.textContent = '';
    if (!shown.length) list.appendChild(el('li', 'mcards__empty', 'Nothing to print or hand over.'));
    shown.forEach(function (s) {
      var st = batchStatus(s);
      var card = el('li', 'bcard' + (batchPicked[s.id] ? ' is-selected' : ''));
      if (canBook(s)) card.dataset.book = '1';
      var pick = el('input');
      pick.type = 'checkbox';
      pick.checked = Boolean(batchPicked[s.id]);
      pick.setAttribute('aria-label', 'Select ' + s.id);
      pick.addEventListener('click', function (event) { event.stopPropagation(); });
      pick.addEventListener('change', function () {
        if (pick.checked) batchPicked[s.id] = true;
        else delete batchPicked[s.id];
        renderBatch();
      });
      card.appendChild(pick);
      var text = el('div', 'bcard__text');
      var id = el('p', 'bcard__id', s.id);
      if (s.is_test) id.appendChild(el('span', 'batch-table__test', 'Test'));
      text.appendChild(id);
      text.appendChild(el('p', 'bcard__sub', (shipCourierName(s.courier) || 'No courier yet') + (st[2] && st[2] !== '–' && st[2] !== 'Done' ? ' \u00b7 Pickup ' + st[2] : '')));
      card.appendChild(text);
      var status = pill(st[0], st[1]);
      if (s.error && !s.booked) status.title = s.error;
      card.appendChild(status);
      card.addEventListener('click', function () { openOrdersFor(s.id, s.shipped_at ? 'shipped' : 'paid'); });
      list.appendChild(card);
    });
  }

  function afterShipAction(notice) {
    batchPicked = {};
    showMessage(String(notice || '').replace(/ The booked orders are still ticked: press Print AWB to print all their labels\./, ' Press Print AWB to print their labels.'));
    loadShipping();
  }

  shipPrint.addEventListener('click', function () {
    var targets = printTargets();
    if (targets.length) printAwbs(targets, afterShipAction);
  });
  shipPickup.addEventListener('click', function () {
    var targets = pickupTargets();
    if (targets.length) openBulkBooking(targets, afterShipAction);
  });

  function drawCouriers(list) {
    var box = document.querySelector('[data-courier-list]');
    box.textContent = '';
    list.forEach(function (c) {
      var li = el('li', 'couriers__row');
      li.appendChild(el('span', 'couriers__tile', courierInitials(c.name)));
      var text = el('div', 'couriers__text');
      var name = el('p', 'couriers__name', c.name);
      if (c.main) name.appendChild(el('span', 'couriers__main', 'Main'));
      text.appendChild(name);
      text.appendChild(el('p', 'couriers__sub', c.parcels ? plural(c.parcels, 'parcel') + ' · ' + rm(c.cost) + ' postage' : 'Not used yet'));
      li.appendChild(text);
      var label = el('label', 'switch');
      var box2 = el('input');
      box2.type = 'checkbox';
      box2.checked = c.on;
      box2.setAttribute('role', 'switch');
      box2.setAttribute('aria-label', c.name + (c.on ? ' is on' : ' is off'));
      box2.addEventListener('change', function () {
        var on = box2.checked;
        var left = list.filter(function (x) { return x.on && x !== c; }).length;
        if (!on && !left) {
          box2.checked = true;
          showMessage('Keep at least one courier on, or no parcel can be booked.');
          return;
        }
        if (!on && c.main && !window.confirm(c.name + ' is the courier the shop books first. Switch it off? Bookings will use the cheapest courier still on.')) {
          box2.checked = true;
          return;
        }
        box2.disabled = true;
        request('/api/admin/shipments', 'POST', { action: 'courier', name: c.name, on: on }).then(function () {
          c.on = on;
          box2.disabled = false;
          box2.setAttribute('aria-label', c.name + (on ? ' is on' : ' is off'));
          showMessage(c.name + (on ? ' switched on.' : ' switched off: it won’t be booked.'));
        }, function (error) {
          box2.disabled = false;
          box2.checked = !on;
          handleError(error);
        });
      });
      label.appendChild(box2);
      label.appendChild(el('span', 'switch__track'));
      li.appendChild(label);
      box.appendChild(li);
    });
  }

  function drawRates(rates) {
    var body = document.querySelector('[data-rates]');
    body.textContent = '';
    ['west', 'east', 'labuan'].forEach(function (zone) {
      var tr = el('tr');
      tr.appendChild(el('td', 'zones__name', ZONE_NAMES[zone]));
      [['rate', rates.flat[zone]], ['free', rates.free[zone]]].forEach(function (f) {
        var td = el('td');
        if (ratesEditing) {
          var i = el('input');
          i.name = f[0] + '-' + zone;
          i.inputMode = 'decimal';
          i.value = f[1] == null ? '' : fromSen(f[1]);
          i.placeholder = f[0] === 'free' ? 'never' : '';
          i.setAttribute('aria-label', ZONE_NAMES[zone] + (f[0] === 'rate' ? ' rate (RM)' : ' free above (RM)'));
          td.appendChild(i);
        } else {
          td.textContent = f[1] == null ? '–' : f[1] === 0 && f[0] === 'rate' ? 'Free' : rm(f[1]);
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    document.querySelector('[data-rates-actions]').hidden = !ratesEditing;
    document.querySelector('[data-rates-edit]').hidden = ratesEditing;
  }

  document.querySelector('[data-rates-edit]').addEventListener('click', function () {
    if (!shipData) return;
    ratesEditing = true;
    drawRates(shipData.rates);
    ratesForm.querySelector('input').focus();
  });
  document.querySelector('[data-rates-cancel]').addEventListener('click', function () {
    ratesEditing = false;
    document.querySelector('[data-rates-error]').textContent = '';
    drawRates(shipData.rates);
  });
  ratesForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var error = document.querySelector('[data-rates-error]');
    error.textContent = '';
    var rates = {};
    var free = {};
    try {
      ['west', 'east', 'labuan'].forEach(function (zone) {
        var rate = toSen(ratesForm.elements['rate-' + zone].value);
        var above = toSen(ratesForm.elements['free-' + zone].value);
        if (rate === null || isNaN(rate)) throw new Error(ZONE_NAMES[zone] + ': enter the rate, for example 6.00.');
        if (isNaN(above)) throw new Error(ZONE_NAMES[zone] + ': Free above should look like 150.00, or be left empty.');
        rates[zone] = rate;
        free[zone] = above;
      });
    } catch (err) {
      error.textContent = err.message;
      return;
    }
    var save = ratesForm.querySelector('[type="submit"]');
    save.disabled = true;
    request('/api/admin/shipments', 'POST', { action: 'rates', rates: rates, free: free }).then(function (res) {
      save.disabled = false;
      ratesEditing = false;
      shipData.rates = res.rates;
      drawRates(res.rates);
      showMessage('Postage saved. Checkout and the shop pages use the new rates now.');
    }, function (err) {
      save.disabled = false;
      if (err.status === 401) return handleError(err);
      error.textContent = err.message;
    });
  });

  function renderBatch() {
    var rows = shipData.batch;
    var pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (batchPage >= pages) batchPage = pages - 1;
    var from = batchPage * PAGE_SIZE;
    var shown = rows.slice(from, from + PAGE_SIZE);
    var body = document.querySelector('[data-batch-rows]');
    body.textContent = '';
    if (!shown.length) emptyRow(body, 6, 'Nothing to print or hand over. Paid orders show here until the courier has them.');
    shown.forEach(function (s) {
      var st = batchStatus(s);
      var tr = el('tr', 'otable__row' + (batchPicked[s.id] ? ' is-selected' : ''));
      var check = el('td', 'otable__check');
      var pick = el('input');
      pick.type = 'checkbox';
      pick.checked = Boolean(batchPicked[s.id]);
      pick.setAttribute('aria-label', 'Select ' + s.id);
      pick.addEventListener('click', function (event) { event.stopPropagation(); });
      pick.addEventListener('change', function () {
        if (pick.checked) batchPicked[s.id] = true;
        else delete batchPicked[s.id];
        tr.classList.toggle('is-selected', pick.checked);
        syncBatchPicks(shown);
      });
      check.appendChild(pick);
      tr.appendChild(check);
      var idCell = el('td', 'batch-table__id', s.id);
      if (s.is_test) idCell.appendChild(el('span', 'batch-table__test', 'Test'));
      tr.appendChild(idCell);
      tr.appendChild(el('td', null, shipCourierName(s.courier) || '–'));
      var awb = s.awb || (s.booked ? 'Not ready' : '–');
      if (s.awb && !(s.printed_at || s.shipped_at)) awb = 'Not printed';
      var awbCell = el('td', 'batch-table__awb', awb);
      if (s.awb) awbCell.title = 'AWB ' + s.awb;
      tr.appendChild(awbCell);
      var statusCell = el('td');
      statusCell.appendChild(pill(st[0], st[1]));
      if (s.error && !s.booked) statusCell.title = s.error;
      else if (s.ep_status) statusCell.title = s.ep_status;
      tr.appendChild(statusCell);
      tr.appendChild(el('td', null, st[2]));
      tr.tabIndex = 0;
      tr.title = 'Open ' + s.id + ' in Orders';
      var open = function () { openOrdersFor(s.id, s.shipped_at ? 'shipped' : 'paid'); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (event) { if (event.key === 'Enter') open(); });
      body.appendChild(tr);
    });
    drawBatchCards(shown);
    document.querySelector('[data-bpager-text]').textContent = rows.length ? (from + 1) + '–' + (from + shown.length) + ' of ' + rows.length : '0 parcels';
    document.querySelector('[data-bpager-prev]').disabled = batchPage === 0;
    document.querySelector('[data-bpager-next]').disabled = batchPage >= pages - 1;
    syncBatchPicks(shown);
  }

  var batchAll = document.querySelector('[data-batch-all]');
  function syncBatchPicks(shown) {
    var picked = shown.filter(function (s) { return batchPicked[s.id]; }).length;
    batchAll.checked = shown.length > 0 && picked === shown.length;
    batchAll.indeterminate = picked > 0 && picked < shown.length;
    renderShipActions();
  }
  batchAll.addEventListener('change', function () {
    var from = batchPage * PAGE_SIZE;
    shipData.batch.slice(from, from + PAGE_SIZE).forEach(function (s) {
      if (batchAll.checked) batchPicked[s.id] = true;
      else delete batchPicked[s.id];
    });
    renderBatch();
  });
  document.querySelector('[data-bpager-prev]').addEventListener('click', function () { batchPage -= 1; renderBatch(); });
  document.querySelector('[data-bpager-next]').addEventListener('click', function () { batchPage += 1; renderBatch(); });

  function drawShipping(data) {
    shipData = data;
    Object.keys(batchPicked).forEach(function (id) {
      if (!data.batch.some(function (s) { return s.id === id; })) delete batchPicked[id];
    });

    var panel = document.querySelector('[data-ship-failed-panel]');
    var failed = document.querySelector('[data-ship-failed]');
    failed.textContent = '';
    panel.hidden = !data.failed.length;
    data.failed.forEach(function (s) {
      var li = el('li', 'issue-list__row');
      var text = el('div');
      text.appendChild(el('p', 'issue-list__title', s.id + ' · ' + s.name));
      text.appendChild(el('p', 'issue-list__sub', s.error));
      li.appendChild(text);
      var open = el('button', 'button button--soft', 'Open order');
      open.type = 'button';
      open.addEventListener('click', function () { openOrdersFor(s.id, 'paid'); });
      li.appendChild(open);
      failed.appendChild(li);
    });

    drawCouriers(data.courierList);
    syncTracking().then(function (res) {
      if (res.checked && currentSection === 'shipping') loadPage('shipping', '/api/admin/shipments?days=30', drawShipping);
    });
    ratesEditing = false;
    document.querySelector('[data-rates-error]').textContent = '';
    drawRates(data.rates);
    renderBatch();
  }

  function loadShipping() {
    var credit = document.querySelector('[data-ship-credit]');
    credit.textContent = '';
    if (easyparcel.enabled) {
      shipApi({ action: 'status' }).then(function (status) {
        credit.textContent = status.connected ? 'EasyParcel credit ' + (status.balance != null ? rm(status.balance) : '–') : 'EasyParcel not connected';
      }, function () {});
    }
    return loadPage('shipping', '/api/admin/shipments?days=30', drawShipping);
  }

  /* --- Finance --- */
  var finance = { month: '', data: null };
  var monthSelect = document.querySelector('[data-finance-month]');

  function drawFinance(data) {
    finance.data = data;
    finance.month = data.month;
    if (monthSelect.options.length !== data.months.length) {
      monthSelect.textContent = '';
      data.months.forEach(function (key) {
        var option = el('option', null, key === data.thisMonth ? 'This month (' + monthText(key) + ')' : monthText(key));
        option.value = key;
        monthSelect.appendChild(option);
      });
    }
    monthSelect.value = data.month;
    var t = data.current;
    drawFinCards(data);
    finPage = 0;
    renderTx();
    drawSettlement(data);
    drawIssues(data);

    var dl = document.querySelector('[data-finance-breakdown]');
    dl.textContent = '';
    [
      ['Products sold', rm(t.products)],
      ['Voucher discounts', '− ' + rm(t.discounts)],
      ['Postage paid by buyers', rm(t.postage)],
      // until December 2026 buyers paid RM1 an order; it is inside the prices now
      t.fees ? ['Payment fees paid by buyers', rm(t.fees)] : null,
      ['Total collected', rm(t.collected), 'total'],
      ['Paid to EasyParcel', '− ' + rm(t.courier)],
      ['Refunds paid back', '− ' + rm(t.refunded)],
      ['Net', rm(t.net), 'total']
    ].filter(Boolean).forEach(function (row) {
      dl.appendChild(el('dt', row[2] ? 'facts__total' : null, row[0]));
      dl.appendChild(el('dd', row[2] ? 'facts__total' : null, row[1]));
    });

    var body = document.querySelector('[data-finance-months]');
    body.textContent = '';
    data.history.forEach(function (m) {
      var tr = el('tr');
      if (m.month === data.month) tr.className = 'is-current';
      cell(tr, monthText(m.month), 'grid-table__strong');
      cell(tr, String(m.orders), 'num');
      cell(tr, rm(m.collected), 'num');
      cell(tr, rm(m.courier), 'num');
      cell(tr, rm(m.refunded), 'num');
      cell(tr, rm(m.net), 'num grid-table__strong');
      tr.addEventListener('click', function () { loadFinance(m.month); });
      body.appendChild(tr);
    });
  }

  /* Finance (Figma 14:387): CHIP cards, transactions, settlement and reconciliation */
  var finTab = 'all';
  var finPage = 0;
  var METHOD_NAMES = { fpx: 'FPX', fpx_b2b1: 'FPX (business)', duitnow_qr: 'DuitNow QR', dnqr: 'DuitNow QR', razer_duitnow: 'DuitNow QR', visa: 'Card', mastercard: 'Card', maestro: 'Card', card: 'Card',
    razer_tng: 'eWallet', razer_grabpay: 'eWallet', razer_boost: 'eWallet', razer_shopeepay: 'eWallet', tng: 'eWallet', grabpay: 'eWallet', boost: 'eWallet', shopeepay: 'eWallet' };
  var TX_STATUS = { success: ['Success', 'up'], failed: ['Failed', 'down'], refund: ['Refund', 'muted'] };

  function methodName(code) {
    if (!code) return '–';
    var key = String(code).toLowerCase();
    if (METHOD_NAMES[key]) return METHOD_NAMES[key];
    if (/razer|wallet|tng|grab|boost|shopee/.test(key)) return 'eWallet';
    return key.replace(/_/g, ' ').replace(/^\w/, function (c) { return c.toUpperCase(); });
  }

  function txTime(iso) {
    var d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return pad(d.getUTCDate()) + ' ' + MONTHS[d.getUTCMonth()] + ' · ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }

  function finCard(box, label, value, pillText, tone) {
    var card = el('article', 'fin-card');
    card.appendChild(el('p', 'fin-card__label', label));
    card.appendChild(el('p', 'fin-card__value', value));
    if (pillText) card.appendChild(pill(pillText, tone));
    box.appendChild(card);
  }

  function drawFinCards(data) {
    drawFinMobile(data);
    var box = document.querySelector('[data-fin-cards]');
    box.textContent = '';
    var c = data.chip;
    var b = c && c.balance;
    var mode = data.testMode ? ' (test)' : '';
    if (b) {
      finCard(box, 'Available balance' + mode, rm(b.available), b.available > 0 ? 'Ready to withdraw' : 'Nothing to withdraw', b.available > 0 ? 'up' : 'muted');
      var held = Math.max(0, b.balance - b.available);
      finCard(box, 'Pending settlement', rm(held), b.pending > 0 ? 'Withdrawing ' + rm(b.pending) : held > 0 ? 'Held by CHIP for now' : 'Nothing held', held > 0 ? 'ship' : 'muted');
    } else {
      finCard(box, 'Available balance', '–', 'CHIP not reachable', 'muted');
      finCard(box, 'Pending settlement', '–', 'CHIP not reachable', 'muted');
    }
    var t = data.current;
    var thisMonth = data.month === data.thisMonth;
    finCard(box, thisMonth ? 'Refunds this month' : 'Refunds · ' + monthText(data.month), rm(t.refunded), plural(t.refunds, 'refund'), t.refunds ? 'down' : 'muted');
    if (c) {
      var rate = c.turnover.amount ? (c.turnover.fee / c.turnover.amount * 100).toFixed(1) + '% average fee' : 'No payments yet';
      finCard(box, 'Transaction fees' + (thisMonth ? '' : ' · ' + monthText(data.month)), rm(c.turnover.fee), rate, 'muted');
    } else {
      finCard(box, 'Transaction fees', '–', 'CHIP not reachable', 'muted');
    }
  }

  // Phones (Figma 16:408): balance card, two small cards
  function drawFinMobile(data) {
    var box = document.querySelector('[data-fin-m]');
    box.textContent = '';
    var b = data.chip && data.chip.balance;
    var card = el('article', 'fin-m__balance');
    card.appendChild(el('p', 'fin-m__label', 'Available balance' + (data.testMode ? ' (test)' : '')));
    card.appendChild(el('p', 'fin-m__value', b ? rm(b.available) : '–'));
    card.appendChild(el('p', 'fin-m__sub', !b ? 'CHIP not reachable' : b.pending ? 'On its way to your bank: ' + rm(b.pending) : b.available > 0 ? 'Ready to withdraw' : 'Nothing to withdraw yet'));
    var withdraw = el('a', 'button button--pink fin-m__withdraw', 'Withdraw');
    withdraw.href = 'https://portal.chip-in.asia/';
    withdraw.target = '_blank';
    withdraw.rel = 'noopener';
    card.appendChild(withdraw);
    box.appendChild(card);
    var row = el('div', 'fin-m__cards');
    var month = MONTHS[Number(String(data.month).slice(5, 7)) - 1] || '';
    [['Pending settlement', b ? rm(Math.max(0, b.balance - b.available)) : '–'], ['Refunds (' + month + ')', rm(data.current.refunded)]].forEach(function (c) {
      var small = el('article', 'fin-m__card');
      small.appendChild(el('p', 'fin-m__card-label', c[0]));
      small.appendChild(el('p', 'fin-m__card-value', c[1]));
      row.appendChild(small);
    });
    box.appendChild(row);
  }

  function drawTxCards(shown) {
    var list = document.querySelector('[data-tx-cards]');
    list.textContent = '';
    if (!shown.length) list.appendChild(el('li', 'mcards__empty', 'No transactions in ' + monthText(finance.month) + '.'));
    shown.forEach(function (r) {
      var li = el('li', 'txcard');
      li.appendChild(el('span', 'txcard__tile txcard__tile--' + r.status));
      var text = el('div', 'txcard__text');
      var id = el('p', 'txcard__id', r.order);
      if (r.test) id.appendChild(el('span', 'batch-table__test', 'Test'));
      text.appendChild(id);
      text.appendChild(el('p', 'txcard__sub', methodName(r.method) + ' \u00b7 ' + txTime(r.at)));
      li.appendChild(text);
      var side = el('div', 'txcard__side');
      side.appendChild(el('p', 'txcard__amount', (r.status === 'refund' ? '− ' : '') + rm(r.amount)));
      side.appendChild(pill(TX_STATUS[r.status][0], TX_STATUS[r.status][1]));
      li.appendChild(side);
      li.tabIndex = 0;
      li.addEventListener('click', function () { openOrdersFor(r.order); });
      list.appendChild(li);
    });
  }

  function shownTx() {
    var rows = (finance.data && finance.data.transactions) || [];
    return finTab === 'all' ? rows : rows.filter(function (r) { return r.status === finTab; });
  }

  function renderTx() {
    var rows = shownTx();
    var pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (finPage >= pages) finPage = pages - 1;
    var from = finPage * PAGE_SIZE;
    var shown = rows.slice(from, from + PAGE_SIZE);
    var body = document.querySelector('[data-fin-rows]');
    body.textContent = '';
    if (!shown.length) emptyRow(body, 6, 'No ' + (finTab === 'all' ? '' : TX_STATUS[finTab][0].toLowerCase() + ' ') + 'transactions in ' + monthText(finance.month) + '.');
    shown.forEach(function (r) {
      var tr = el('tr', 'otable__row');
      tr.appendChild(el('td', null, txTime(r.at)));
      var idCell = el('td', 'fin-table__id', r.chipId ? r.chipId.slice(0, 8) : '–');
      if (r.chipId) idCell.title = 'CHIP ' + r.chipId;
      if (r.test) idCell.appendChild(el('span', 'batch-table__test', 'Test'));
      tr.appendChild(idCell);
      tr.appendChild(el('td', null, r.order));
      tr.appendChild(el('td', null, methodName(r.method)));
      var amount = el('td', null, (r.status === 'refund' ? '− ' : '') + rm(r.amount));
      if (r.fee != null) amount.title = 'CHIP fee ' + rm(r.fee);
      tr.appendChild(amount);
      var st = el('td');
      st.appendChild(pill(TX_STATUS[r.status][0], TX_STATUS[r.status][1]));
      tr.appendChild(st);
      tr.tabIndex = 0;
      tr.title = 'Open ' + r.order + ' in Orders';
      var open = function () { openOrdersFor(r.order); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (event) { if (event.key === 'Enter') open(); });
      body.appendChild(tr);
    });
    drawTxCards(shown);
    document.querySelector('[data-fpager-text]').textContent = rows.length ? (from + 1) + '–' + (from + shown.length) + ' of ' + rows.length : '0 transactions';
    document.querySelector('[data-fpager-prev]').disabled = finPage === 0;
    document.querySelector('[data-fpager-next]').disabled = finPage >= pages - 1;
  }

  document.querySelectorAll('[data-fin-tab]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      finTab = tab.dataset.finTab;
      finPage = 0;
      document.querySelectorAll('[data-fin-tab]').forEach(function (t) { t.setAttribute('aria-pressed', String(t === tab)); });
      renderTx();
    });
  });
  document.querySelector('[data-fpager-prev]').addEventListener('click', function () { finPage -= 1; renderTx(); });
  document.querySelector('[data-fpager-next]').addEventListener('click', function () { finPage += 1; renderTx(); });

  function finRow(list, title, sub, side) {
    var li = el('li', 'fin-list__row');
    var text = el('div', 'fin-list__text');
    text.appendChild(el('p', 'fin-list__title', title));
    if (sub) text.appendChild(el('p', 'fin-list__sub', sub));
    li.appendChild(text);
    if (side) li.appendChild(side);
    list.appendChild(li);
  }

  function drawSettlement(data) {
    var list = document.querySelector('[data-fin-settle]');
    list.textContent = '';
    var b = data.chip && data.chip.balance;
    if (!b) {
      finRow(list, 'CHIP could not be reached', 'Try again in a few minutes, or check the CHIP portal.');
      return;
    }
    finRow(list, rm(b.gross), 'Collected in CHIP, before fees', pill('Collected', 'muted'));
    finRow(list, rm(Math.max(0, b.gross - b.balance)), 'CHIP fees taken', pill('Fees', 'muted'));
    if (b.reserved) finRow(list, rm(b.reserved), 'Held by CHIP for a while before release', pill('Held', 'wait'));
    if (b.pending) finRow(list, rm(b.pending), 'On its way to your bank', pill('Scheduled', 'ship'));
    finRow(list, rm(b.available), 'Can be paid out now', pill(b.available > 0 ? 'Available' : 'None', b.available > 0 ? 'up' : 'muted'));
  }

  function drawIssues(data) {
    var list = document.querySelector('[data-fin-issues]');
    list.textContent = '';
    if (!data.issues.length) {
      finRow(list, 'Everything matches', data.chip ? 'CHIP payments and orders agree for ' + monthText(data.month) + '.' : 'Orders checked; CHIP totals could not be read.', pill('OK', 'up'));
      return;
    }
    data.issues.forEach(function (issue) {
      var action = el('button', 'button button--soft', issue.type === 'unpaid' ? 'Mark paid' : 'Review');
      action.type = 'button';
      action.addEventListener('click', function () {
        if (issue.type === 'unpaid') {
          action.disabled = true;
          request('/api/admin/finance', 'POST', { action: 'markPaid', id: issue.id }).then(function () {
            showMessage(issue.id + ' marked paid: CHIP confirmed the payment. It is now in To ship.');
            loadFinance(finance.month);
          }, function (error) { action.disabled = false; handleError(error); });
        } else if (issue.type === 'refund') {
          document.querySelector('[data-refunds-panel]').scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (issue.type === 'totals') {
          window.open('https://portal.chip-in.asia/', '_blank', 'noopener');
        } else {
          openOrdersFor(issue.id);
        }
      });
      finRow(list, issue.title, issue.text, action);
    });
  }

  var REFUND_STATUS = { open: ['New', 'wait'], approved: ['Approved', 'ship'], refunded: ['Refunded', 'up'], rejected: ['Rejected', 'muted'] };

  // The status of one refund: a select coloured by status; changing it saves at once
  function refundStatusSelect(r) {
    var select = el('select', 'status-select status-select--' + r.status);
    Object.keys(REFUND_STATUS).forEach(function (key) {
      var option = el('option', null, REFUND_STATUS[key][0]);
      option.value = key;
      select.appendChild(option);
    });
    select.value = r.status;
    select.setAttribute('aria-label', 'Status of the refund for ' + r.order_id);
    select.addEventListener('change', function () {
      select.disabled = true;
      request('/api/admin/refunds', 'POST', { action: 'status', id: r.id, status: select.value }).then(function (res) {
        drawRefunds(res);
        if (select.value === 'refunded' || r.status === 'refunded') loadFinance(finance.month);
      }, function (error) { select.disabled = false; select.value = r.status; handleError(error); });
    });
    return select;
  }

  // Phones (Figma 65:2): each refund request as a card, nothing to scroll sideways
  function drawRefundCards(data) {
    var list = document.querySelector('[data-refund-cards]');
    list.textContent = '';
    if (!data.refunds.length) list.appendChild(el('li', 'mcards__empty', 'No refund requests yet.'));
    data.refunds.forEach(function (r) {
      var card = el('li', 'rcard');
      var top = el('div', 'rcard__top');
      var link = el('button', 'rcard__order', r.order_id);
      link.type = 'button';
      link.addEventListener('click', function () { openOrdersFor(r.order_id); });
      top.appendChild(link);
      top.appendChild(refundStatusSelect(r));
      card.appendChild(top);
      card.appendChild(el('p', 'rcard__who', (r.name || 'No name') + ' \u00b7 ' + dayText(r.created_at)));
      if (r.reason) card.appendChild(el('p', 'rcard__reason', r.reason));
      var amount = el('div', 'rcard__amount');
      amount.appendChild(el('span', null, 'Amount'));
      amount.appendChild(el('strong', null, rm(r.amount)));
      card.appendChild(amount);
      list.appendChild(card);
    });
  }

  function drawRefunds(data) {
    drawRefundCards(data);
    var body = document.querySelector('[data-refunds]');
    body.textContent = '';
    if (!data.refunds.length) emptyRow(body, 6, 'No refund requests yet.');
    data.refunds.forEach(function (r) {
      var tr = el('tr');
      cell(tr, dayText(r.created_at));
      var link = el('button', 'panel__link', r.order_id);
      link.type = 'button';
      link.addEventListener('click', function () { openOrdersFor(r.order_id); });
      cell(tr, link);
      cell(tr, r.name || '–');
      cell(tr, rm(r.amount), 'num grid-table__strong');
      cell(tr, r.reason || '–', 'grid-table__wrap');
      cell(tr, refundStatusSelect(r));
      body.appendChild(tr);
    });
  }

  function loadRefunds() {
    return request('/api/admin/refunds', 'GET').then(drawRefunds, handleError);
  }

  function loadFinance(month) {
    if (typeof month === 'string') finance.month = month;
    loadRefunds();
    return loadPage('finance', '/api/admin/finance' + (finance.month ? '?month=' + finance.month : ''), drawFinance);
  }

  monthSelect.addEventListener('change', function () { loadFinance(monthSelect.value); });

  var refundForm = document.querySelector('[data-refund-form]');
  document.querySelector('[data-refund-new]').addEventListener('click', function () {
    refundForm.hidden = !refundForm.hidden;
    if (!refundForm.hidden) refundForm.elements.orderId.focus();
  });
  document.querySelector('[data-refund-cancel]').addEventListener('click', function () {
    refundForm.reset();
    refundForm.hidden = true;
  });
  refundForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var amount = refundForm.elements.amount.value.replace(/[^\d.]/g, '');
    var save = refundForm.querySelector('[type="submit"]');
    save.disabled = true;
    request('/api/admin/refunds', 'POST', {
      action: 'add',
      orderId: refundForm.elements.orderId.value.trim(),
      amount: amount ? Math.round(Number(amount) * 100) : '',
      reason: refundForm.elements.reason.value
    }).then(function (res) {
      save.disabled = false;
      refundForm.reset();
      refundForm.hidden = true;
      drawRefunds(res);
      showMessage('Refund request saved.');
    }, function (error) {
      save.disabled = false;
      handleError(error);
    });
  });

  // The month's paid orders as a spreadsheet, for the accountant
  document.querySelector('[data-finance-export]').addEventListener('click', function () {
    var key = finance.month;
    request('/api/admin/orders?status=all', 'GET').then(function (res) {
      var rows = [['Order', 'Paid', 'Name', 'Products (RM)', 'Discount (RM)', 'Postage (RM)', 'Fee (RM)', 'Total (RM)', 'Paid by', 'CHIP fee (RM)', 'CHIP payment', 'Courier cost (RM)', 'Courier']];
      res.orders.forEach(function (o) {
        if (o.status !== 'paid' || o.is_test || !o.paid_at) return;
        var d = new Date(new Date(o.paid_at).getTime() + 8 * 3600 * 1000).toISOString();
        if (d.slice(0, 7) !== key) return;
        rows.push([o.id, d.slice(0, 10), o.name, ringgit(o.subtotal), ringgit(o.discount || 0), ringgit(o.shipping), ringgit(o.fee), ringgit(o.total),
          o.chip_method ? methodName(o.chip_method) : '', o.chip_fee == null ? '' : ringgit(o.chip_fee), o.chip_purchase_id || '',
          o.ep_price == null ? '' : ringgit(o.ep_price), o.ep_courier || '']);
      });
      downloadCsv(rows, 'chez-finance-' + key + '.csv');
    }, handleError);
  });

  /* --- Marketing --- */
  var sharePage = document.querySelector('[data-share-page]');
  var shareForm = document.querySelector('[data-share-link]');
  var shareUrl = document.querySelector('[data-share-url]');
  SHARE_PAGES.forEach(function (page) {
    var option = el('option', null, page[1]);
    option.value = page[0];
    sharePage.appendChild(option);
  });
  function updateShareLink() {
    shareUrl.value = SITE_URL + shareForm.elements.page.value + '?utm_source=' + shareForm.elements.source.value;
  }
  shareForm.addEventListener('change', updateShareLink);
  updateShareLink();
  document.querySelector('[data-share-copy]').addEventListener('click', function () {
    var button = this;
    function done() { button.textContent = 'Copied'; setTimeout(function () { button.textContent = 'Copy'; }, 1500); }
    if (navigator.clipboard) navigator.clipboard.writeText(shareUrl.value).then(done, function () { shareUrl.select(); });
    else { shareUrl.select(); document.execCommand('copy'); done(); }
  });

  var mkData = null;
  var mkTab = 'pixel';
  var VOUCHER_TYPES = { fixed: 'Fixed amount', percent: 'Percentage', ship: 'Free shipping' };
  var VOUCHER_TONE = { Active: 'up', Paused: 'muted', Scheduled: 'ship', Ended: 'muted', 'Used up': 'wait', Removed: 'muted' };

  function showMkTab(name) {
    mkTab = name;
    document.querySelectorAll('[data-mk-tab]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.mkTab === name)); });
    document.querySelectorAll('[data-mk-pane]').forEach(function (p) { p.hidden = p.dataset.mkPane !== name; });
    document.querySelector('[data-mk-create]').hidden = name === 'catalog';
    document.querySelector('[data-mkc-new-set]').hidden = name !== 'catalog';
    document.querySelector('[data-mkc-new-ad]').hidden = name !== 'catalog';
    document.querySelector('[data-page-sub]').textContent = name === 'catalog' ? 'Product sets, dynamic ads and catalogue campaigns' : SECTIONS.marketing.sub;
  }
  document.querySelectorAll('[data-mk-tab]').forEach(function (b) {
    b.addEventListener('click', function () { showMkTab(b.dataset.mkTab); });
  });
  document.querySelectorAll('[data-mk-goto]').forEach(function (b) {
    b.addEventListener('click', function () { showMkTab(b.dataset.mkGoto); pageTop(); });
  });
  document.querySelector('[data-mk-days]').addEventListener('change', function () {
    pageDays.marketing = Number(this.value);
    loadMarketing();
  });

  // '2026-12-01' → '1 Dec'
  function shortDay(day) {
    var p = String(day).split('-');
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1];
  }
  function voucherValue(v) {
    if (v.type === 'percent') return v.value + '%';
    if (v.type === 'fixed') return rm(v.value).replace(/\.00$/, '');
    return '—';
  }
  function voucherValidity(v) {
    if (v.start && v.end) {
      var a = v.start.split('-');
      var b = v.end.split('-');
      return a[0] === b[0] && a[1] === b[1] ? Number(a[2]) + '–' + shortDay(v.end) : shortDay(v.start) + ' – ' + shortDay(v.end);
    }
    if (v.end) return 'Until ' + shortDay(v.end);
    if (v.start) return 'From ' + shortDay(v.start);
    return v.type ? 'Ongoing' : '—';
  }
  function voucherUsage(v) { return v.limit ? v.used + ' / ' + v.limit : v.used + ' used'; }

  function drawPixel(data) {
    var pixelId = data.meta && data.meta.pixelId;
    var px = data.pixel;
    var ready = data.meta && data.meta.adsReady;
    var pixelPill = document.querySelector('[data-mk-pixel-pill]');
    var receiving = px && !px.error && px.events.some(function (e) { return e.day > 0; });
    var pillState = !pixelId ? ['Not set', 'down'] : !ready ? ['On the site', 'up'] : px && px.error ? ['Check', 'wait'] : receiving ? ['Active', 'up'] : ['No events', 'wait'];
    pixelPill.textContent = pillState[0];
    pixelPill.className = 'pill pill--' + pillState[1];
    document.querySelector('[data-mk-pixel]').textContent = pixelId ? 'Pixel ID ' + pixelId.replace(/(\d{4})(?=\d)/g, '$1 ') : 'No pixel ID yet';

    var body = document.querySelector('[data-mk-events]');
    body.textContent = '';
    var events = px && !px.error ? px.events : ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Purchase'].map(function (n) { return { name: n }; });
    events.forEach(function (e) {
      var tr = el('tr');
      cell(tr, e.name, 'grid-table__strong');
      var known = e.week != null;
      cell(tr, known ? e.day.toLocaleString('en-MY') : '—');
      cell(tr, known ? e.week.toLocaleString('en-MY') : '—');
      var st = !known ? ['—', 'muted'] : e.day > 0 ? ['Healthy', 'up'] : e.week > 0 ? ['Review', 'wait'] : ['No data', 'muted'];
      var p = pill(st[0], st[1]);
      if (known && e.last) p.title = 'Last received ' + dayText(e.last);
      cell(tr, known ? p : '—');
      body.appendChild(tr);
    });
    document.querySelector('[data-mk-pixel-note]').textContent = !pixelId
      ? 'Add the pixel ID on the Settings page so Facebook and Instagram ads can see visits and sales.'
      : !ready ? 'The pixel is on every page. Event counts from Meta show here once Meta Ads is connected.'
        : px && px.error ? 'Meta did not give the event counts: ' + px.error
          : 'Review: Meta got none in the last 24 hours (normal for Purchase on a day with no sales). No data: none in 7 days.';
  }

  function drawAds(data) {
    var ads = data.ads;
    var ok = ads && !ads.error;
    var kpis = document.querySelector('[data-mk-kpis]');
    kpis.textContent = '';
    [
      ['Ad spend', ok ? rm(ads.spend).replace(/\.\d\d$/, '') : '—', ok ? ads.clicks.toLocaleString('en-MY') + ' clicks' : ''],
      ['Purchases', ok ? String(ads.purchases) : '—', 'Shop orders: ' + data.totals.orders],
      ['ROAS', ok && ads.roas != null ? ads.roas.toFixed(1) + 'x' : '—', ok && ads.value ? rm(ads.value).replace(/\.\d\d$/, '') + ' in sales' : '']
    ].forEach(function (k) {
      var tile = el('div', 'mk-kpi');
      tile.appendChild(el('p', 'mk-kpi__label', k[0]));
      tile.appendChild(el('p', 'mk-kpi__value', k[1]));
      if (k[2]) tile.appendChild(el('p', 'mk-kpi__sub', k[2]));
      kpis.appendChild(tile);
    });

    var bars = document.querySelector('[data-mk-bars]');
    bars.textContent = '';
    // one bar per day of the period, ad spend
    var byDay = {};
    (ok ? ads.days : []).forEach(function (d) { byDay[d.day] = d.spend; });
    var list = [];
    for (var t = Date.parse(data.since + 'T00:00:00Z'); t <= Date.parse(data.today + 'T00:00:00Z'); t += 86400000) {
      var day = new Date(t).toISOString().slice(0, 10);
      list.push({ day: day, spend: byDay[day] || 0 });
    }
    var max = Math.max.apply(null, list.map(function (d) { return d.spend; }).concat([1]));
    bars.classList.toggle('is-empty', !ok);
    bars.style.setProperty('--n', list.length);
    list.forEach(function (d) {
      var bar = el('span', 'mk-bars__bar');
      bar.style.height = ok ? Math.max(2, Math.round(d.spend / max * 100)) + '%' : (20 + (Number(d.day.slice(8)) * 37 % 60)) + '%';
      bar.title = shortDay(d.day) + (ok ? ': ' + rm(d.spend) : '');
      bars.appendChild(bar);
    });
    if (!ok) bars.appendChild(el('p', 'mk-bars__empty', ads && ads.error ? 'Meta Ads could not be read' : 'Meta Ads not connected yet'));

    var accountErrors = ok ? ads.accounts.filter(function (a) { return a.error; }) : [];
    document.querySelector('[data-mk-ads-note]').textContent = !data.meta.adsReady
      ? 'Ad spend, purchases and ROAS show here once the Meta Ads access token is added. Shop orders are from this site.'
      : ads && ads.error ? 'Meta said: ' + ads.error
        : 'Daily ad spend, ' + shortDay(data.since) + ' – ' + shortDay(data.today) + ' (' + ads.accounts.filter(function (a) { return !a.error; }).map(function (a) { return a.name; }).join(', ') + '). Purchases and ROAS as Meta counts them.'
          + (accountErrors.length ? ' Not read: ' + accountErrors.map(function (a) { return a.id + ' (' + a.error + ')'; }).join('; ') : '');
  }

  function voucherRow(v, full) {
    var tr = el('tr');
    cell(tr, el('span', 'code-tag', v.code));
    cell(tr, VOUCHER_TYPES[v.type] || '—');
    cell(tr, v.type ? voucherValue(v) : '—');
    cell(tr, voucherValidity(v));
    cell(tr, voucherUsage(v));
    if (full) {
      cell(tr, String(v.orders), 'num grid-table__strong');
      cell(tr, rm(v.discount), 'num');
      cell(tr, rm(v.sales), 'num');
    }
    cell(tr, pill(v.status, VOUCHER_TONE[v.status] || 'muted'));
    if (full) {
      var actions = el('div', 'mk-actions');
      if (v.type) {
        var edit = el('button', 'panel__link', 'Edit');
        edit.type = 'button';
        edit.addEventListener('click', function () { openVoucher(v); });
        actions.appendChild(edit);
        var pause = el('button', 'panel__link', v.off ? 'Restart' : 'Pause');
        pause.type = 'button';
        pause.addEventListener('click', function () {
          pause.disabled = true;
          request('/api/admin/marketing', 'POST', { action: 'pause', code: v.code, off: !v.off }).then(function () {
            showMessage(v.code + (v.off ? ' is on again.' : ' is paused: buyers no longer see it.'));
            loadMarketing();
          }, function (error) { pause.disabled = false; handleError(error); });
        });
        actions.appendChild(pause);
      }
      cell(tr, actions);
    }
    return tr;
  }

  function drawVouchers(data) {
    var short = document.querySelector('[data-mk-vshort]');
    var full = document.querySelector('[data-mk-vouchers]');
    short.textContent = '';
    full.textContent = '';
    var list = data.vouchers;
    if (!list.length) {
      emptyRow(short, 6, 'No vouchers yet. Use Create voucher to add one.');
      emptyRow(full, 10, 'No vouchers yet. Use Create voucher to add one.');
    }
    list.forEach(function (v) {
      short.appendChild(voucherRow(v, false));
      full.appendChild(voucherRow(v, true));
    });
    document.querySelector('[data-mk-vsub]').textContent = 'Orders, discount and sales: last ' + data.days + ' days';
  }

  var OBJECTIVES = { OUTCOME_SALES: 'Sales', PRODUCT_CATALOG_SALES: 'Catalogue sales', CONVERSIONS: 'Conversions', OUTCOME_TRAFFIC: 'Traffic', LINK_CLICKS: 'Traffic', OUTCOME_AWARENESS: 'Reach', REACH: 'Reach', OUTCOME_ENGAGEMENT: 'Engagement', OUTCOME_LEADS: 'Leads', OUTCOME_APP_PROMOTION: 'App' };

  function drawCatalog(data) {
    // Product sets
    var body = document.querySelector('[data-mkc-sets]');
    body.textContent = '';
    data.sets.forEach(function (set) {
      var tr = el('tr');
      var name = cell(tr, set.name, 'grid-table__strong');
      if (set.auto) name.appendChild(el('span', 'mkc-auto', 'Automatic'));
      cell(tr, String(set.ids.length));
      cell(tr, set.auto ? (set.ids.length ? pill('Active', 'up') : pill('No sales yet', 'muted')) : set.on ? pill('Active', 'up') : pill('Draft', 'muted'));
      var act = cell(tr, '');
      if (!set.auto) {
        var edit = el('button', 'panel__link', 'Edit');
        edit.type = 'button';
        edit.addEventListener('click', function () { openProductSet(set); });
        act.appendChild(edit);
      }
      body.appendChild(tr);
    });

    // Dynamic ads: ready when the pixel sends the event and the catalogue has products
    var list = document.querySelector('[data-mkc-dyn]');
    list.textContent = '';
    var events = {};
    ((data.pixel && data.pixel.events) || []).forEach(function (e) { events[e.name] = e; });
    var known = !!(data.pixel && data.pixel.events);
    var catalogCamps = data.ads && data.ads.campaigns ? data.ads.campaigns.filter(function (c) { return c.catalog; }) : [];
    var running = catalogCamps.some(function (c) { return c.status === 'ACTIVE'; });
    [
      ['Retarget cart viewers', 'Show items left in the cart (AddToCart, no Purchase)', 'AddToCart'],
      ['Retarget past buyers', 'Suggest repeat purchases to people who bought (Purchase)', 'Purchase'],
      ['Browse-based suggestions', 'Recommend similar products to people who viewed one (ViewContent)', 'ViewContent']
    ].forEach(function (d) {
      var li = el('li');
      var text = el('div');
      text.appendChild(el('p', 'mkc-dyn__name', d[0]));
      text.appendChild(el('p', 'mkc-dyn__sub', d[1]));
      li.appendChild(text);
      var e = events[d[2]];
      var status;
      if (!data.meta.pixelId) status = pill('No pixel', 'down');
      else if (running) status = pill('Catalogue ads running', 'up');
      else if (!known) status = pill('Pixel on', 'wait');
      else if (e && e.week) status = pill('Ready · ' + e.week + ' this week', 'up');
      else status = pill('No events yet', 'wait');
      li.appendChild(status);
      list.appendChild(li);
    });

    // Campaigns that use the catalogue
    var cb = document.querySelector('[data-mkc-campaigns]');
    cb.textContent = '';
    var sub = document.querySelector('[data-mkc-csub]');
    sub.textContent = '';
    if (!data.meta.adsReady) emptyRow(cb, 6, 'Meta Ads is not connected yet (META_ADS_TOKEN in Cloudflare).');
    else if (data.ads.error) emptyRow(cb, 6, 'Meta Ads could not be read: ' + data.ads.error);
    else if (!catalogCamps.length) {
      emptyRow(cb, 6, 'No campaign uses the catalogue yet. Your other campaigns are on the Campaigns tab.');
    }
    else sub.textContent = 'Last ' + data.days + ' days';
    var now = Date.now();
    catalogCamps.forEach(function (c) {
      var tr = el('tr');
      cell(tr, c.name, 'grid-table__strong');
      cell(tr, OBJECTIVES[c.objective] || (c.objective || '—').toLowerCase());
      cell(tr, rm(c.spend), 'num');
      cell(tr, rm(c.value), 'num');
      cell(tr, c.spend ? (c.value / c.spend).toFixed(1) + 'x' : '—', 'num');
      var st = c.start && Date.parse(c.start) > now ? ['Scheduled', 'ship']
        : c.stop && Date.parse(c.stop) < now ? ['Ended', 'muted']
        : CAMPAIGN_STATUS[c.status] || [String(c.status || '').toLowerCase(), 'muted'];
      cell(tr, pill(st[0], st[1]));
      cb.appendChild(tr);
    });
  }

  function openProductSet(set) {
    var editing = !!set;
    set = set || { id: null, name: '', ids: [], on: true };
    var d = dialogShell(editing ? 'Edit product set' : 'Create product set', 'A group of products for catalogue ads, e.g. Raya collection.');
    var name = input('name', set.name, { maxlength: '40', placeholder: 'e.g. Raya collection', autocomplete: 'off' });
    d.form.appendChild(field('Name', name));
    var list = el('div', 'pm-pick');
    var boxes = [];
    mkData.catalog.forEach(function (r) {
      var label = el('label', 'st-method');
      var box = el('input');
      box.type = 'checkbox';
      box.value = r.id;
      box.checked = set.ids.indexOf(r.id) !== -1;
      boxes.push(box);
      label.appendChild(box);
      label.appendChild(el('span', null, r.title));
      list.appendChild(label);
    });
    var products = el('div', 'pform__field');
    products.appendChild(el('span', 'pform__label', 'Products'));
    products.appendChild(list);
    d.form.appendChild(products);
    var on = el('label', 'st-method');
    var onBox = el('input');
    onBox.type = 'checkbox';
    onBox.checked = set.on !== false;
    on.appendChild(onBox);
    on.appendChild(el('span', null, 'Active (written in the feed)'));
    d.form.appendChild(on);
    var extra = null;
    if (editing) {
      extra = el('button', 'button button--soft', 'Delete');
      extra.type = 'button';
      extra.addEventListener('click', function () {
        if (!window.confirm('Delete the set ' + set.name + '? Ads using it in Meta will have no products from it.')) return;
        request('/api/admin/marketing', 'POST', { action: 'deleteSet', id: set.id }).then(function () {
          productDialog.close();
          showMessage('Set deleted.');
          loadMarketing();
        }, function (error) { d.error.textContent = error.message; });
      });
    }
    d.finish('Save', function () {
      return request('/api/admin/marketing', 'POST', {
        action: 'set', id: set.id, name: name.value,
        ids: boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; }),
        on: onBox.checked
      }).then(function () { return 'Product set saved. The feed has it now.'; });
    }, extra, loadMarketing);
  }
  document.querySelector('[data-mkc-new-set]').addEventListener('click', function () { if (mkData) openProductSet(null); });

  var CAMPAIGN_STATUS = { ACTIVE: ['Active', 'up'], PAUSED: ['Paused', 'muted'], CAMPAIGN_PAUSED: ['Paused', 'muted'], ARCHIVED: ['Archived', 'muted'], IN_PROCESS: ['Starting', 'wait'], WITH_ISSUES: ['Issues', 'down'] };
  function drawCampaigns(data) {
    var body = document.querySelector('[data-mk-campaigns]');
    body.textContent = '';
    var ads = data.ads;
    if (!data.meta.adsReady) emptyRow(body, 6, 'Meta Ads is not connected yet.');
    else if (ads.error) emptyRow(body, 6, 'Meta Ads could not be read: ' + ads.error);
    else if (!ads.campaigns.length) emptyRow(body, 6, 'No campaigns ran in this period.');
    else ads.campaigns.forEach(function (c) {
      var tr = el('tr');
      var name = el('div', 'name-cell');
      var text = el('div');
      text.appendChild(el('p', 'name-cell__title', c.name));
      text.appendChild(el('p', 'name-cell__sub', c.account + (c.stop ? ' · ends ' + dayText(c.stop) : '')));
      name.appendChild(text);
      cell(tr, name);
      var st = CAMPAIGN_STATUS[c.status] || [String(c.status || '').toLowerCase().replace(/_/g, ' '), 'muted'];
      cell(tr, pill(st[0], st[1]));
      cell(tr, c.daily ? rm(c.daily).replace(/\.00$/, '') + '/day' : c.lifetime ? rm(c.lifetime).replace(/\.00$/, '') + ' total' : 'Ad set budget');
      cell(tr, rm(c.spend), 'num grid-table__strong');
      cell(tr, String(c.purchases), 'num');
      cell(tr, c.spend && c.value ? (c.value / c.spend).toFixed(1) + 'x' : '—', 'num');
      body.appendChild(tr);
    });

    var rBody = document.querySelector('[data-referrals]');
    rBody.textContent = '';
    if (!data.referrals.length) emptyRow(rBody, 4, 'No referral codes used in this period.');
    data.referrals.forEach(function (r) {
      var tr = el('tr');
      cell(tr, el('span', 'code-tag', r.code));
      cell(tr, String(r.orders), 'num grid-table__strong');
      cell(tr, rm(r.sales), 'num');
      cell(tr, dayText(r.last));
      rBody.appendChild(tr);
    });
    barList(document.querySelector('[data-mk-sources]'), data.sources.map(function (s) { return { name: s.name, count: s.visitors }; }), 'No visitors in this period yet.');
  }

  function drawMarketing(data) {
    mkData = data;
    drawPixel(data);
    drawAds(data);
    drawVouchers(data);
    drawCatalog(data);
    drawCampaigns(data);
  }

  /* Create or change a voucher (uses the product dialog box) */
  function openVoucher(v) {
    var editing = !!v;
    v = v || { code: '', type: 'fixed', value: null, start: null, end: null, limit: null, off: false };
    var shell = dialogShell(editing ? 'Edit voucher ' + v.code : 'Create voucher', 'Buyers tap an active voucher at checkout. One voucher per order.');
    var grid = el('div', 'pform__grid mk-vform');
    var code = input('code', v.code, { maxlength: '20', autocomplete: 'off', placeholder: 'e.g. RAYA10' });
    code.addEventListener('input', function () { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    grid.appendChild(field('Code', code, 'Letters and numbers only'));
    var type = el('select');
    type.name = 'type';
    Object.keys(VOUCHER_TYPES).forEach(function (k) {
      var o = el('option', null, VOUCHER_TYPES[k]);
      o.value = k;
      type.appendChild(o);
    });
    type.value = v.type;
    grid.appendChild(field('Type', type));
    var value = input('value', v.type === 'fixed' && v.value ? (v.value / 100).toFixed(2).replace(/\.00$/, '') : v.type === 'percent' ? v.value : '', { inputmode: 'decimal' });
    var valueField = field('Amount (RM)', value);
    grid.appendChild(valueField);
    var limit = input('limit', v.limit || '', { inputmode: 'numeric', placeholder: 'No limit' });
    grid.appendChild(field('Usage limit', limit, 'Most paid orders that can use it'));
    var start = input('start', v.start || '', { type: 'date' });
    grid.appendChild(field('Starts', start, 'Empty: from today'));
    var end = input('end', v.end || '', { type: 'date' });
    grid.appendChild(field('Ends', end, 'Empty: no end date'));
    function syncType() {
      valueField.hidden = type.value === 'ship';
      valueField.querySelector('.pform__label').textContent = type.value === 'percent' ? 'Percent off (%)' : 'Amount off (RM)';
    }
    type.addEventListener('change', syncType);
    syncType();
    shell.form.appendChild(grid);

    var del = null;
    if (editing) {
      del = el('button', 'button button--soft mk-delete', 'Delete');
      del.type = 'button';
      del.addEventListener('click', function () {
        if (!window.confirm('Delete voucher ' + v.code + '? Buyers can no longer use it. Orders that used it keep the code.')) return;
        del.disabled = true;
        request('/api/admin/marketing', 'POST', { action: 'delete', code: v.code }).then(function () {
          productDialog.close();
          showMessage(v.code + ' deleted.');
          loadMarketing();
        }, function (error) { del.disabled = false; shell.error.textContent = error.message; });
      });
    }
    shell.finish(editing ? 'Save' : 'Create voucher', function () {
      var amount = type.value === 'fixed' ? Math.round(Number(String(value.value).replace(/[^\d.]/g, '')) * 100)
        : type.value === 'percent' ? Number(value.value) : 0;
      return request('/api/admin/marketing', 'POST', {
        action: 'voucher', was: editing ? v.code : '', code: code.value, type: type.value, value: amount,
        start: start.value || null, end: end.value || null, limit: limit.value.trim() || null, off: v.off
      }).then(function () {
        mkTab = 'vouchers';
        return (editing ? 'Saved ' : 'Created ') + code.value + '.';
      });
    }, del, function () { showMkTab('vouchers'); loadMarketing(); });
  }
  document.querySelector('[data-mk-create]').addEventListener('click', function () { openVoucher(null); });

  function loadMarketing() { return loadPage('marketing', '/api/admin/marketing?days=' + pageDays.marketing, drawMarketing); }

  /* --- Customers (Figma 15:180) --- */
  var customers = { list: [], page: 0, picked: {}, open: null };
  var customerSearch = document.querySelector('[data-customer-search]');
  var customerTag = document.querySelector('[data-customer-tag]');
  var customerSince = document.querySelector('[data-customer-since]');
  var TAG_TONE = { VIP: 'up', New: 'ship', Regular: 'muted' };
  var STAGE_TONE = { 'To ship': 'wait', Shipped: 'ship', Completed: 'up', Refunded: 'down' };
  var AVATARS = [['#fdba74', '#fb7185'], ['#a5b4fc', '#6366f1'], ['#86efac', '#16a34a'], ['#f9a8d4', '#db2777']];

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }
  function avatar(c, size) {
    var n = 0;
    String(c.key).split('').forEach(function (ch) { n = (n + ch.charCodeAt(0)) % AVATARS.length; });
    var a = el('span', 'cu-avatar' + (size ? ' cu-avatar--' + size : ''), initials(c.name));
    a.style.background = 'linear-gradient(90deg, ' + AVATARS[n][0] + ', ' + AVATARS[n][1] + ')';
    a.setAttribute('aria-hidden', 'true');
    return a;
  }
  function shortDay2(iso) {
    var d = new Date(Date.parse(iso) + 8 * 3600 * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + ' ' + MONTHS[d.getUTCMonth()] + (d.getUTCFullYear() !== new Date().getUTCFullYear() ? ' ' + d.getUTCFullYear() : '');
  }

  function shownCustomers() {
    var words = customerSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var digits = customerSearch.value.replace(/\D/g, '');
    var tag = customerTag.value;
    var since = customerSince.value ? new Date(Date.now() - Number(customerSince.value) * 86400000).toISOString() : '';
    return customers.list.filter(function (c) {
      if (tag && c.tag !== tag) return false;
      if (since && c.last < since) return false;
      var text = [c.name, c.phone, c.email, c.city, c.state].join(' ').toLowerCase();
      var phoneHit = digits.length >= 4 && String(c.phone || '').replace(/\D/g, '').indexOf(digits.replace(/^6?0/, '')) !== -1;
      return phoneHit || words.every(function (w) { return text.indexOf(w) !== -1; });
    });
  }

  function drawCustomerRows() {
    var body = document.querySelector('[data-customers]');
    body.textContent = '';
    var list = shownCustomers();
    var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    customers.page = Math.min(customers.page, pages - 1);
    var from = customers.page * PAGE_SIZE;
    var shown = list.slice(from, from + PAGE_SIZE);
    if (!list.length) emptyRow(body, 6, customers.list.length ? 'No customers match these filters.' : 'No paid orders yet.');
    shown.forEach(function (c) {
      var tr = el('tr', 'cu-row' + (customers.open === c.key ? ' is-open' : ''));
      var check = el('input');
      check.type = 'checkbox';
      check.checked = !!customers.picked[c.key];
      check.setAttribute('aria-label', 'Select ' + c.name);
      check.addEventListener('click', function (e) { e.stopPropagation(); });
      check.addEventListener('change', function () {
        if (check.checked) customers.picked[c.key] = true; else delete customers.picked[c.key];
        updateCustomerExport();
      });
      cell(tr, check, 'cu-check');
      var who = el('div', 'name-cell');
      who.appendChild(avatar(c));
      var text = el('div');
      text.appendChild(el('p', 'name-cell__title', c.name));
      text.appendChild(el('p', 'name-cell__sub', c.phone || c.email || ''));
      who.appendChild(text);
      cell(tr, who);
      cell(tr, String(c.orders));
      cell(tr, rm(c.spent));
      cell(tr, shortDay2(c.last));
      cell(tr, pill(c.tag, TAG_TONE[c.tag] || 'muted'));
      tr.tabIndex = 0;
      tr.addEventListener('click', function () { openCustomer(c, true); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') openCustomer(c, true); });
      body.appendChild(tr);
    });
    drawCustomerCards(shown, list.length);
    document.querySelector('[data-cpager-text]').textContent = list.length ? (from + 1) + '–' + (from + shown.length) + ' of ' + list.length : '0 customers';
    document.querySelector('[data-cpager-prev]').disabled = customers.page === 0;
    document.querySelector('[data-cpager-next]').disabled = customers.page >= pages - 1;
    var all = document.querySelector('[data-customer-all]');
    all.checked = list.length > 0 && list.every(function (c) { return customers.picked[c.key]; });
    if (!customers.open || !list.some(function (c) { return c.key === customers.open; })) {
      if (list.length) openCustomer(list[0]); else drawCustomerDetail(null);
    }
  }

  function openCustomer(c, picked) {
    customers.open = c.key;
    if (picked && isPhone()) { document.body.classList.add('cu-sheet-open'); cuDim.hidden = false; }
    // narrow screens: the panel is under the table, so bring it into view
    if (picked && window.innerWidth < 1200 && !isPhone()) setTimeout(function () { document.querySelector('[data-customer-detail]').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 0);
    document.querySelectorAll('.cu-row').forEach(function (r) { r.classList.remove('is-open'); });
    drawCustomerDetail(c);
    var rows = document.querySelectorAll('.cu-row');
    var shown = shownCustomers().slice(customers.page * PAGE_SIZE, customers.page * PAGE_SIZE + PAGE_SIZE);
    shown.forEach(function (x, i) { if (x.key === c.key && rows[i]) rows[i].classList.add('is-open'); });
  }

  function drawCustomerDetail(c) {
    var box = document.querySelector('[data-customer-detail]');
    box.textContent = '';
    if (!c) { box.appendChild(el('p', 'cu-detail__empty', 'Pick a customer to see their orders.')); return; }
    var head = el('div', 'cu-detail__head');
    head.appendChild(avatar(c, 'big'));
    var t = el('div');
    t.appendChild(el('h2', 'cu-detail__name', c.name));
    var since = new Date(Date.parse(c.first) + 8 * 3600 * 1000);
    t.appendChild(el('p', 'cu-detail__sub', 'Customer since ' + MONTHS[since.getUTCMonth()] + ' ' + since.getUTCFullYear() + ' · ' + c.tag));
    head.appendChild(t);
    var shut = el('button', 'odetail__close cu-detail__close');
    shut.type = 'button';
    shut.setAttribute('aria-label', 'Close');
    shut.addEventListener('click', closeCuSheet);
    head.appendChild(shut);
    box.insertBefore(el('div', 'osheet-handle'), box.firstChild);
    box.appendChild(head);

    var stats = el('div', 'cu-stats');
    [['Orders', String(c.orders)], ['Spent', rm(c.spent).replace(/\.00$/, '')], ['Returns', Math.round((c.returned || 0) / c.orders * 100) + '%']].forEach(function (x) {
      var tile = el('div', 'cu-stat');
      tile.appendChild(el('p', 'cu-stat__label', x[0]));
      tile.appendChild(el('p', 'cu-stat__value', x[1]));
      stats.appendChild(tile);
    });
    box.appendChild(stats);

    box.appendChild(el('h3', 'cu-detail__title', 'Recent orders'));
    var orders = el('ul', 'cu-orders');
    (c.recent || []).forEach(function (o) {
      var li = el('li');
      var b = el('button', 'cu-orders__row');
      b.type = 'button';
      b.title = 'Open order ' + o.id;
      b.appendChild(el('span', 'cu-orders__id', o.id));
      b.appendChild(el('span', 'cu-orders__day', shortDay2(o.at)));
      b.appendChild(el('span', 'cu-orders__total', rm(o.total)));
      b.appendChild(pill(o.stage, STAGE_TONE[o.stage] || 'muted'));
      b.addEventListener('click', function () { openOrdersFor(o.id); });
      li.appendChild(b);
      orders.appendChild(li);
    });
    box.appendChild(orders);

    box.appendChild(el('hr', 'cu-detail__line'));
    box.appendChild(el('h3', 'cu-detail__title', 'Buys most'));
    var buys = el('ul', 'cu-buys');
    (c.products || []).forEach(function (p) {
      var li = el('li', 'name-cell');
      var img = el('img', 'thumb');
      img.src = productImage(p.id);
      img.alt = '';
      li.appendChild(img);
      var text = el('div');
      text.appendChild(el('p', 'name-cell__title', p.name));
      text.appendChild(el('p', 'name-cell__sub', (p.size ? p.size + ' · ' : '') + p.qty + ' bought'));
      li.appendChild(text);
      buys.appendChild(li);
    });
    box.appendChild(buys);

    box.appendChild(el('hr', 'cu-detail__line'));
    var contact = el('dl', 'cu-contact');
    [['Phone', c.phone], ['Email', c.email], ['Ships to', [c.city, c.state].filter(Boolean).join(', ')]].forEach(function (x) {
      if (!x[1]) return;
      contact.appendChild(el('dt', null, x[0]));
      contact.appendChild(el('dd', null, x[1]));
    });
    box.appendChild(contact);

    var actions = el('div', 'cu-detail__actions');
    if (c.whatsapp) {
      var wa = el('a', 'button button--pink', 'Send message');
      wa.href = 'https://wa.me/' + c.whatsapp;
      wa.target = '_blank';
      wa.rel = 'noopener';
      actions.appendChild(wa);
    }
    var view = el('button', 'button button--soft', 'View orders');
    view.type = 'button';
    view.addEventListener('click', function () { openOrdersFor(c.phone || c.email || c.lastOrder); });
    actions.appendChild(view);
    box.appendChild(actions);
  }

  function updateCustomerExport() {
    var n = Object.keys(customers.picked).length;
    document.querySelector('[data-customer-export]').textContent = n ? 'Export (' + n + ')' : 'Export';
  }

  function drawCustomers(data) {
    customers.list = data.customers;
    var s = data.summary;
    document.querySelector('[data-customer-sum]').textContent = s.customers.toLocaleString('en-MY') + ' customers · ' + s.vip + ' VIP · ' + s.repeat + ' came back · ' + s.newThisMonth + ' new this month';
    drawCustomerRows();
  }

  [customerSearch, customerTag, customerSince].forEach(function (input) {
    input.addEventListener(input === customerSearch ? 'input' : 'change', function () { customers.page = 0; drawCustomerRows(); });
  });
  document.querySelector('[data-cpager-prev]').addEventListener('click', function () { customers.page -= 1; drawCustomerRows(); });
  document.querySelector('[data-cpager-next]').addEventListener('click', function () { customers.page += 1; drawCustomerRows(); });
  document.querySelector('[data-customer-all]').addEventListener('change', function () {
    var on = this.checked;
    shownCustomers().forEach(function (c) { if (on) customers.picked[c.key] = true; else delete customers.picked[c.key]; });
    updateCustomerExport();
    drawCustomerRows();
  });
  document.querySelector('[data-customer-export]').addEventListener('click', function () {
    var picked = Object.keys(customers.picked).length;
    var list = picked ? customers.list.filter(function (c) { return customers.picked[c.key]; }) : shownCustomers();
    var rows = [['Name', 'Phone', 'Email', 'City', 'State', 'Tag', 'Orders', 'Spent (RM)', 'First order', 'Last order']];
    list.forEach(function (c) {
      rows.push([c.name, c.phone, c.email || '', c.city || '', c.state || '', c.tag, c.orders, ringgit(c.spent), dayText(c.first), dayText(c.last)]);
    });
    downloadCsv(rows, 'chez-customers-' + new Date().toISOString().slice(0, 10) + '.csv');
  });

  function loadCustomers() { return loadPage('customers', '/api/admin/customers', drawCustomers); }

  /* ---------- Phones (Figma 17:2, 17:80, 17:162, 17:240, 17:319, 17:391) ---------- */
  // Buttons that press another button (the header +, the bottom bars)
  document.querySelectorAll('[data-m-click]').forEach(function (b) {
    b.addEventListener('click', function () {
      var target = document.querySelector(b.dataset.mClick);
      if (target) target.click();
    });
  });

  // Customers: tag chips, cards, and the detail as a sheet from the bottom
  document.querySelectorAll('[data-cu-chip]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      customerTag.value = chip.dataset.cuChip;
      document.querySelectorAll('[data-cu-chip]').forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
      customerTag.dispatchEvent(new Event('change'));
    });
  });
  customerTag.addEventListener('change', function () {
    document.querySelectorAll('[data-cu-chip]').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.cuChip === customerTag.value)); });
  });
  function drawCustomerCards(shown, total) {
    var list = document.querySelector('[data-customer-cards]');
    list.textContent = '';
    if (!total) list.appendChild(el('li', 'mcards__empty', customers.list.length ? 'No customers match.' : 'No paid orders yet.'));
    shown.forEach(function (c) {
      var card = el('li', 'cucard');
      card.appendChild(avatar(c, 'm'));
      var text = el('div', 'cucard__text');
      text.appendChild(el('p', 'cucard__name', c.name));
      text.appendChild(el('p', 'cucard__sub', plural(c.orders, 'order') + ' \u00b7 ' + rm(c.spent).replace(/\.00$/, '')));
      card.appendChild(text);
      card.appendChild(pill(c.tag, TAG_TONE[c.tag] || 'muted'));
      card.tabIndex = 0;
      card.addEventListener('click', function () { openCustomer(c, true); });
      list.appendChild(card);
    });
  }
  var cuDim = el('div', 'osheet-dim cu-dim');
  cuDim.hidden = true;
  document.body.appendChild(cuDim);
  function closeCuSheet() { document.body.classList.remove('cu-sheet-open'); cuDim.hidden = true; }
  cuDim.addEventListener('click', closeCuSheet);

  // Settings: the list first, a row opens its page, Back returns to the list
  function drawStHome(data) {
    var chip = data.chip || {};
    var ep = data.easyparcel || {};
    var states = {
      payments: !chip.connected ? ['Not connected', 'down'] : chip.testMode ? ['Test mode', 'wait'] : ['Connected', 'up'],
      shipping: !ep.configured ? ['Not set', 'down'] : ep.demo ? ['Demo', 'wait'] : ['Connected', 'up'],
      pixel: data.meta && data.meta.pixelId ? ['Connected', 'up'] : ['Not set', 'down']
    };
    Object.keys(states).forEach(function (k) {
      var box = document.querySelector('[data-st-mpill="' + k + '"]');
      box.textContent = '';
      box.appendChild(pill(states[k][0], states[k][1]));
    });
  }
  document.querySelectorAll('[data-st-open]').forEach(function (row) {
    row.addEventListener('click', function () {
      var tab = document.querySelector('[data-st-tab="' + row.dataset.stOpen + '"]');
      if (tab) tab.click();
      document.body.classList.add('st-m-pane');
      document.querySelector('[data-page-title]').textContent = row.querySelector('span').textContent;
      pageTop();
    });
  });
  // Back sits above the page title, as on iPhone
  (function () {
    var head = document.querySelector('.page-head');
    head.insertBefore(document.querySelector('[data-st-mback]'), head.firstChild);
  })();
  document.querySelector('[data-st-mback]').addEventListener('click', function () {
    document.body.classList.remove('st-m-pane');
    document.querySelector('[data-page-title]').textContent = 'Settings';
    pageTop();
  });

  // Meta Catalog from the More menu; the Products tab goes back to the product list
  document.querySelector('[data-more-meta]').addEventListener('click', function () {
    setMore(false);
    showSection('products');
    showPView('meta');
  });
  document.querySelector('.tabbar__item[data-section="products"]').addEventListener('click', function () { showPView('all'); });

  // Tables on phones: each row becomes a card (title, status at the top right, the rest on one line)
  function cardifyTable(body) {
    var table = body.closest('table');
    table.classList.add('m-cards');
    var heads = Array.prototype.map.call(table.querySelectorAll('thead th'), function (th) { return { label: th.textContent.trim(), num: th.classList.contains('num') }; });
    Array.prototype.forEach.call(body.rows, function (tr) {
      var titled = false;
      var metas = 0;
      Array.prototype.forEach.call(tr.cells, function (td, i) {
        td.classList.remove('m-title', 'm-pill', 'm-act', 'm-meta', 'm-sep', 'm-hide', 'm-empty');
        var text = td.textContent.trim();
        var head = heads[i] || { label: '', num: false };
        if (td.colSpan > 1) td.classList.add('m-empty');
        else if (td.querySelector('.pill, .status-select')) td.classList.add('m-pill');
        else if (td.querySelector('input[type="checkbox"]')) td.classList.add('m-hide');
        else if (!titled && text) { td.classList.add('m-title'); titled = true; }
        else if (td.querySelector('button, a') && !td.querySelector('.code-tag')) td.classList.add(text ? 'm-act' : 'm-hide');
        else if (!text) td.classList.add('m-hide');
        else {
          td.classList.add('m-meta');
          if (metas) td.classList.add('m-sep');
          metas += 1;
          td.dataset.pre = /^\d[\d,]*$/.test(text) || !head.num ? '' : head.label + ' ';
          td.dataset.suf = /^\d[\d,]*$/.test(text) && head.label ? ' ' + (text === '1' ? head.label.toLowerCase().replace(/s$/, '') : head.label.toLowerCase()) : '';
        }
      });
    });
  }
  ['[data-mk-vshort]', '[data-mk-vouchers]', '[data-mkc-sets]', '[data-mkc-campaigns]', '[data-mk-campaigns]', '[data-referrals]', '[data-pm-rows]', '[data-an-products]'].forEach(function (sel) {
    var body = document.querySelector(sel);
    if (!body) return;
    new MutationObserver(function () { cardifyTable(body); }).observe(body, { childList: true });
    cardifyTable(body);
  });

  // Buttons that jump to another page
  document.querySelectorAll('[data-open-orders]').forEach(function (b) {
    b.addEventListener('click', function () { orderSearch.value = ''; openOrders(b.dataset.openOrders); });
  });
  document.querySelectorAll('[data-section-link]').forEach(function (b) {
    b.addEventListener('click', function () { showSection(b.dataset.sectionLink); });
  });

  // Refresh: reopen the same page with the newest files. A Home Screen web app has no reload button,
  // and iPhone keeps the old page in memory when the app is reopened.
  function refreshAdmin() {
    if (phone.on) { window.location.reload(); return; }
    var section = document.body.dataset.section;
    var url = '/admin/?' + (section && SECTIONS[section] ? 'open=' + section + '&' : '') + 'r=' + Date.now();
    document.querySelectorAll('.page-refresh').forEach(function (b) { b.classList.add('is-spinning'); });
    window.location.replace(url);
  }
  document.querySelectorAll('[data-refresh]').forEach(function (b) { b.addEventListener('click', refreshAdmin); });

  // When the app comes back on screen, check whether a newer admin has gone live
  function versionIn(html) { return (html.match(/(?:admin|phone|desk)\.(?:js|css)\?v=[a-f0-9]+/g) || []).join(' '); }
  var adminVersion = versionIn(document.documentElement.outerHTML);
  var lastVersionCheck = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !adminVersion || Date.now() - lastVersionCheck < 30000) return;
    lastVersionCheck = Date.now();
    fetch('/admin/?check=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
      var now = versionIn(html);
      if (now && now !== adminVersion) document.querySelector('[data-update-note]').hidden = false;
    }).catch(function () {});
  });

  // Coming back from the EasyParcel sign-in
  var connectParams = new URLSearchParams(window.location.search);
  var connectResult = connectParams.get('easyparcel');
  if (connectResult) history.replaceState(null, '', window.location.pathname);

  // What phone.js uses from this file. The dialogs move out of the page for computers, which is hidden on a phone
  ['[data-bulk-dialog]', '[data-wa-dialog]', '[data-product-dialog]', '[data-update-note]'].forEach(function (s) { document.body.appendChild(document.querySelector(s)); });
  productDialog.addEventListener('close', function () { if (phone.on) phone.changed(); });
  phone.attach({
    request: request,
    enter: enter,
    reload: load,
    wake: function () { if (person) load(); }, // a computer window made as narrow as a phone
    signedOut: function () { showLogin(); },
    desktop: function () { showSection(SECTIONS[currentSection] ? currentSection : 'dashboard'); },
    orders: function () { return orders; },
    refunds: function () { return { open: openRefunds, by: refundsByOrder }; },
    easyparcel: function () { return easyparcel; },
    tabOf: tabOf,
    courierOf: courierOf,
    awbFailed: awbFailed,
    canBook: canBook,
    canPrint: canPrint,
    refundedAmount: refundedAmount,
    addressLines: addressLines,
    waPhone: waPhone,
    methodName: methodName,
    productImage: productImage,
    catNames: CAT_NAMES,
    csv: downloadCsv,
    book: openBulkBooking,
    print: printAwbs,
    ship: markShipped,
    invoice: openInvoice,
    remind: openReminder,
    product: function (data, p) { catalogData = data; openProduct(p); },
    push: { supported: npSupported, ios: npIOS, standalone: npStandalone, reg: npReg, key: npKey, label: npLabel, id: npMyId, setId: npSetMyId }
  });
  if (connectResult && phone.on) history.replaceState(null, '', window.location.pathname + '#settings/shipping');
  enter();
  // Opened from a phone notification: /admin/?order=CP… or /admin/?open=products
  function openFromLink(href) {
    var params = new URL(href, window.location.href).searchParams;
    var order = params.get('order');
    var open = params.get('open');
    if (!order && !(open && SECTIONS[open])) return;
    if (window.location.search) history.replaceState(null, '', window.location.pathname);
    if (order) openOrdersFor(order, 'all'); else showSection(open);
  }
  // applied once signed in (showApp), as the order list must be loaded first
  pendingLink = connectResult ? null : window.location.href;
  if (!app.hidden && pendingLink) { openFromLink(pendingLink); pendingLink = null; }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (event) {
      if (event.data && event.data.open) openFromLink(event.data.open);
    });
  }
  // Back from connecting EasyParcel: show the result on the Settings page
  if (connectResult) {
    var notice = {
      connected: 'EasyParcel is connected.',
      failed: 'EasyParcel could not be connected. ' + (connectParams.get('reason') || 'Please try again.')
    }[connectResult];
    setTimeout(function () {
      if (app.hidden) return;
      if (!phone.on) showSection('settings');
      if (notice) showMessage(notice);
    }, 600);
  }

})();
