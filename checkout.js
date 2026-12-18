/*
 * Checkout page (checkout.html, Figma node 353:980): delivery address (in a sheet), the ticked cart
 * items with a note for the seller each, delivery option, voucher, referral code, order summary and Pay.
 * The shipping fee comes from /api/shipping-quote (flat fee per region within Malaysia); /api/checkout
 * works everything out again when the buyer pays.
 * Runs in demo mode (nothing is charged) until the order server reports that CHIP payment
 * is switched on; see functions/api/checkout-config.js.
 */
(function () {
  var CHEZ = window.CHEZ;
  var SHOP = window.CHEZ_SHOP;
  // Checkout works on the items ticked on the cart page (troli.html); unticked ones stay in the cart
  var allCart = CHEZ.cart;
  var cart = {
    items: allCart.picked,
    count: function () { return allCart.picked().reduce(function (n, item) { return n + item.qty; }, 0); },
    subtotal: allCart.pickedSubtotal,
    clear: allCart.clearPicked
  };
  var products = CHEZ.products;
  var SAVED_KEY = 'chez-customer';
  var NOTES_KEY = 'chez-notes';
  var demo = true;
  var testMode = false;
  // 'checking' until the order server answers, 'unreachable' if it can't be reached
  var configState = 'checking';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function rm(sen) { return 'RM' + (sen / 100).toFixed(2); }
  // "RM 39.00" with a bigger ringgit figure, as in the design
  function bigPrice(node, sen) {
    var parts = (sen / 100).toFixed(2).split('.');
    node.textContent = '';
    node.appendChild(el('small', '', 'RM'));
    node.appendChild(el('b', '', parts[0] + '.'));
    node.appendChild(el('small', '', parts[1]));
  }
  function shopItem(id) {
    return SHOP ? SHOP.items.filter(function (i) { return i.variants.indexOf(id) !== -1; })[0] || null : null;
  }

  var form = $('[data-checkout-form]');
  var stateSelect = $('[data-state-select]');
  var countrySelect = $('[data-country-select]');
  var payButton = $('[data-pay-button]');
  var formError = $('[data-form-error]');
  var postcodeInput = form.elements.postcode;
  var cityInput = form.elements.city;
  var referralInput = $('[data-referral]');
  var voucher = ''; // the code the buyer chose

  // Coming back from CHIP without paying
  var payment = new URLSearchParams(window.location.search).get('payment');
  if (payment === 'failed' || payment === 'cancelled') {
    var paymentNotice = $('[data-payment-notice]');
    paymentNotice.textContent = payment === 'failed'
      ? 'Pembayaran anda tidak berjaya. Item anda masih di sini, jadi anda boleh cuba lagi.'
      : 'Pembayaran dibatalkan. Item anda masih di sini bila-bila anda bersedia.';
    paymentNotice.hidden = false;
  }

  function addOption(select, value, text) {
    var option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    select.appendChild(option);
  }

  var openCountries = CHEZ.countries.filter(function (country) { return country[3]; });
  openCountries.forEach(function (country) { addOption(countrySelect, country[0], country[1]); });
  // With only Malaysia open there is nothing to choose
  countrySelect.closest('.co-field').hidden = openCountries.length < 2;

  /* --- Address rules for each country --- */
  var COUNTRY = {
    MY: { postcode: /^\d{5}$/, postcodeLength: 5, postcodeMode: 'numeric', postcodeHint: '', postcodeError: '5 digit.',
      phone: '012-345 6789', phoneError: 'Sila masukkan nombor telefon bimbit Malaysia yang sah.',
      places: CHEZ.states.map(function (s) { return s[0]; }), placeLabel: 'Negeri' },
    SG: { postcode: /^\d{6}$/, postcodeLength: 6, postcodeMode: 'numeric', postcodeHint: '', postcodeError: '6 digit.',
      phone: '9123 4567', phoneError: 'Sila masukkan nombor telefon Singapura yang sah (8 digit).', places: null },
    BN: { postcode: /^[A-Z]{2}\d{4}$/, postcodeLength: 6, postcodeMode: 'text', postcodeHint: 'BS8811', postcodeError: 'Seperti BS8811.',
      phone: '712 3456', phoneError: 'Sila masukkan nombor telefon Brunei yang sah (7 digit).',
      places: CHEZ.districts, placeLabel: 'Daerah' }
  };
  var PHONE_CODES = { MY: '60', SG: '65', BN: '673' };

  function rules() {
    return COUNTRY[countrySelect.value] || COUNTRY.MY;
  }

  function applyCountry() {
    var r = rules();
    postcodeInput.maxLength = r.postcodeLength;
    postcodeInput.inputMode = r.postcodeMode;
    postcodeInput.placeholder = r.postcodeHint;
    postcodeInput.style.textTransform = r.postcodeMode === 'text' ? 'uppercase' : '';
    $('[data-postcode-error]').textContent = r.postcodeError;
    form.elements.phone.placeholder = r.phone;
    $('[data-phone-error]').textContent = r.phoneError;

    // State (Malaysia), district (Brunei) or nothing (Singapore)
    var keep = stateSelect.value;
    stateSelect.textContent = '';
    $('[data-state-field]').hidden = !r.places;
    stateSelect.required = Boolean(r.places);
    if (r.places) {
      $('[data-state-label]').textContent = r.placeLabel;
      $('[data-state-error]').textContent = 'Sila pilih ' + r.placeLabel.toLowerCase() + '.';
      addOption(stateSelect, '', 'Pilih ' + r.placeLabel.toLowerCase());
      r.places.forEach(function (place) { addOption(stateSelect, place, place); });
      if (r.places.indexOf(keep) !== -1) stateSelect.value = keep;
    }
    if (countrySelect.value === 'SG' && !cityInput.value.trim()) cityInput.value = 'Singapore';
  }

  /* --- Saved details (this device only) --- */
  var FIELDS = ['name', 'phone', 'email', 'address1', 'address2', 'postcode', 'city', 'country', 'state'];
  try {
    var saved = JSON.parse(localStorage.getItem(SAVED_KEY));
    if (saved) {
      FIELDS.forEach(function (name) {
        if (!saved[name]) return;
        form.elements[name].value = saved[name];
        if (name === 'country') applyCountry(); // so the saved district or state can be selected next
      });
    }
  } catch (e) { /* nothing saved or storage blocked */ }
  if (!countrySelect.value) countrySelect.value = 'MY';
  applyCountry();

  /* --- Postcode lookup: fills in city and state once five digits are typed --- */
  var cityTypedByBuyer = false;
  var postcodeTable = null;

  function loadPostcodes() {
    if (!postcodeTable) {
      postcodeTable = fetch('assets/postcodes.json?v=33470926').then(function (res) {
        if (!res.ok) throw new Error('postcodes ' + res.status);
        return res.json();
      }).then(function (data) {
        // codes: "43000123.9,…" = postcode, index into cities, ".", index into states
        var map = {};
        data.codes.split(',').forEach(function (row) {
          var dot = row.indexOf('.');
          map[row.slice(0, 5)] = [data.cities[+row.slice(5, dot)], data.states[+row.slice(dot + 1)]];
        });
        return map;
      }).catch(function () {
        postcodeTable = null; // try again next time; the buyer can still type city and state
        return {};
      });
    }
    return postcodeTable;
  }

  function fillFromPostcode() {
    var code = postcodeInput.value.trim();
    if (countrySelect.value !== 'MY' || !/^\d{5}$/.test(code)) return;
    loadPostcodes().then(function (map) {
      var match = map[code];
      if (!match || postcodeInput.value.trim() !== code) return;
      // Never overwrite a city the buyer typed on this page (saved or auto-filled ones are fine)
      if (!cityTypedByBuyer || !cityInput.value.trim()) {
        cityInput.value = match[0];
        if (cityInput.closest('.co-field').classList.contains('is-invalid')) checkField(cityInput);
      }
      if (stateSelect.value !== match[1]) {
        stateSelect.value = match[1];
        if (stateSelect.closest('.co-field').classList.contains('is-invalid')) checkField(stateSelect);
      }
    });
  }

  postcodeInput.addEventListener('focus', function () { if (countrySelect.value === 'MY') loadPostcodes(); });
  postcodeInput.addEventListener('input', fillFromPostcode);
  cityInput.addEventListener('input', function () { cityTypedByBuyer = true; });

  /* --- Validation --- */
  function normalizePhone(value) {
    return value.replace(/[\s()-]/g, '');
  }

  function phoneValid(value) {
    var country = countrySelect.value;
    var digits = normalizePhone(value).replace(/^\+/, '');
    var code = PHONE_CODES[country];
    if (digits.indexOf(code) === 0 && digits.length > code.length + 6) digits = digits.slice(code.length);
    if (country === 'MY') return /^0?1\d{8,9}$/.test(digits);
    return country === 'SG' ? /^[3689]\d{7}$/.test(digits) : /^[2-8]\d{6}$/.test(digits);
  }

  function fieldValid(input) {
    var value = input.value.trim();
    var valid = input.checkValidity();
    if (input.name === 'phone') valid = phoneValid(value);
    if (input.name === 'postcode') valid = rules().postcode.test(value.toUpperCase().replace(/\s/g, ''));
    if (input.required && !value) valid = false;
    return valid;
  }

  function checkField(input) {
    var valid = fieldValid(input);
    input.closest('.co-field').classList.toggle('is-invalid', !valid);
    input.setAttribute('aria-invalid', String(!valid));
    return valid;
  }

  var addressInputs = Array.prototype.slice.call(form.querySelectorAll('.co-field__input')).filter(function (input) {
    return !input.closest('.co-field').hidden;
  });

  addressInputs.forEach(function (input) {
    // Only start flagging a field once the buyer has left it, then update live
    input.addEventListener('blur', function () { if (input.value) checkField(input); });
    input.addEventListener('input', function () {
      if (input.closest('.co-field').classList.contains('is-invalid')) checkField(input);
    });
  });

  function addressComplete() {
    return addressInputs.every(function (input) { return input.closest('.co-field').hidden || fieldValid(input); });
  }

  function collect() {
    var data = {};
    FIELDS.forEach(function (name) { data[name] = form.elements[name].value.trim(); });
    data.phone = normalizePhone(data.phone);
    data.postcode = data.postcode.toUpperCase().replace(/\s/g, '');
    if (!rules().places) data.state = '';
    return data;
  }

  /* --- Address card and sheet --- */
  var addrDone = addressComplete(); // the buyer saved a full address (or had one saved on this device)
  var sheet = $('[data-addr-sheet]');
  var sheetBack = $('[data-addr-back]');
  var addrSection = $('.co-addr');
  var lastOpener = null;

  function drawAddress() {
    $('[data-addr-empty]').hidden = addrDone;
    $('[data-addr-filled]').hidden = !addrDone;
    if (!addrDone) return;
    var d = collect();
    $('[data-addr-who]').textContent = d.name + ' · ' + form.elements.phone.value.trim();
    $('[data-addr-where]').textContent = [d.address1, d.address2, [d.postcode, d.city].join(' '), d.state].filter(Boolean).join(', ');
  }

  function openSheet() {
    lastOpener = document.activeElement;
    sheet.hidden = false;
    sheetBack.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      sheet.classList.add('is-open');
      sheetBack.classList.add('is-open');
    });
    var first = addressInputs.filter(function (input) { return !fieldValid(input); })[0] || addressInputs[0];
    setTimeout(function () { first.focus({ preventScroll: true }); }, 260);
  }

  function closeSheet() {
    sheet.classList.remove('is-open');
    sheetBack.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(function () {
      sheet.hidden = true;
      sheetBack.hidden = true;
    }, 250);
    if (lastOpener && lastOpener.focus) lastOpener.focus({ preventScroll: true });
  }

  form.querySelectorAll('[data-addr-open]').forEach(function (button) { button.addEventListener('click', openSheet); });
  $('[data-addr-close]').addEventListener('click', closeSheet);
  sheetBack.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !sheet.hidden) closeSheet();
  });
  // Enter in a field moves on instead of sending the whole form
  sheet.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && event.target.type !== 'checkbox') {
      event.preventDefault();
      saveAddress();
    }
  });

  function saveAddress() {
    var firstInvalid = null;
    addressInputs.forEach(function (input) {
      if (!checkField(input) && !firstInvalid) firstInvalid = input;
    });
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }
    addrDone = true;
    addrSection.classList.remove('is-invalid');
    $('[data-addr-error]').hidden = true;
    rememberDetails();
    drawAddress();
    closeSheet();
    updateQuote();
  }
  $('[data-addr-save]').addEventListener('click', saveAddress);

  function rememberDetails() {
    try {
      if (form.elements.remember.checked) localStorage.setItem(SAVED_KEY, JSON.stringify(collect()));
      else localStorage.removeItem(SAVED_KEY);
    } catch (e) { /* storage blocked */ }
  }
  // Kept while typing too, so a half-filled form is still there when the buyer comes back.
  // Unticking "Simpan butiran pada peranti ini" removes it at once.
  ['input', 'change', 'focusout'].forEach(function (type) { sheet.addEventListener(type, rememberDetails); });

  /* --- Items, each with a note for the seller --- */
  var notes = {};
  try { notes = JSON.parse(sessionStorage.getItem(NOTES_KEY)) || {}; } catch (e) { notes = {}; }
  function saveNotes() {
    try { sessionStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch (e) { /* ignore */ }
  }

  var MINUS = '<svg viewBox="0 0 48 48" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="22" width="36" height="4" rx="1"/></svg>';
  var PLUS = '<svg viewBox="0 0 48 48" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="22" width="36" height="4" rx="1"/><rect x="22" y="6" width="4" height="36" rx="1"/></svg>';
  var itemList = $('[data-items]');

  function row(item) {
    var p = products[item.id];
    var shop = shopItem(item.id);
    var href = shop ? SHOP.url(shop) : '/shop';
    var li = el('li', 'co-item');
    var top = el('div', 'co-item__row');

    var pic = el('a', 'tr-item__pic');
    pic.href = href;
    pic.tabIndex = -1;
    pic.setAttribute('aria-hidden', 'true');
    var img = el('img');
    img.src = shop ? SHOP.variantImg(shop, item.id) : 'assets/products/' + item.id + '.png';
    img.alt = ''; img.width = 98; img.height = 98; img.loading = 'lazy';
    pic.appendChild(img);
    top.appendChild(pic);

    var info = el('div', 'tr-item__info');
    var name = el('a', 'co-item__name', p.name);
    name.href = href;
    name.appendChild(el('br'));
    name.appendChild(el('span', '', p.size));
    info.appendChild(name);

    var foot = el('div', 'tr-item__foot');
    var prices = el('div', 'tr-item__prices');
    var now = el('p', 'tr-item__price');
    var big = el('span');
    bigPrice(big, p.price);
    now.appendChild(big);
    prices.appendChild(now);
    if (p.was) {
      var was = el('p', 'tr-item__was');
      was.appendChild(el('s', '', rm(p.was)));
      was.appendChild(el('span', 'tr-off', '-' + Math.round((1 - p.price / p.was) * 100) + '%'));
      prices.appendChild(was);
    }
    foot.appendChild(prices);

    // quantity: minus at 1 asks to remove the item from the cart
    var step = el('div', 'tr-step');
    step.setAttribute('role', 'group');
    step.setAttribute('aria-label', 'Kuantiti ' + p.name);
    var minus = el('button');
    minus.type = 'button';
    minus.innerHTML = MINUS;
    minus.setAttribute('aria-label', item.qty <= 1 ? 'Buang ' + p.name : 'Kurangkan kuantiti');
    minus.addEventListener('click', function () {
      if (item.qty > 1) allCart.setQty(item.id, item.qty - 1);
      else if (window.confirm('Buang ' + p.name + ' (' + p.size + ') dari troli?')) allCart.remove(item.id);
    });
    var out = el('output', '', String(item.qty));
    var plus = el('button');
    plus.type = 'button';
    plus.innerHTML = PLUS;
    plus.setAttribute('aria-label', 'Tambah kuantiti');
    plus.disabled = item.qty >= allCart.MAX_QTY;
    plus.addEventListener('click', function () { allCart.setQty(item.id, item.qty + 1); });
    step.appendChild(minus);
    step.appendChild(out);
    step.appendChild(plus);
    foot.appendChild(step);
    info.appendChild(foot);
    top.appendChild(info);
    li.appendChild(top);

    var note = el('textarea', 'co-note');
    note.maxLength = 200;
    note.rows = 2;
    note.placeholder = 'Nota untuk penjual (pilihan)\nContoh : Hadiah, Tinggalkan di receptionist';
    note.setAttribute('aria-label', 'Nota untuk penjual tentang ' + p.name + ' (pilihan)');
    note.value = notes[item.id] || '';
    note.addEventListener('input', function () {
      notes[item.id] = note.value;
      saveNotes();
    });
    li.appendChild(note);
    return li;
  }

  function renderItems() {
    // keep keyboard focus on the same control after a redraw
    var active = document.activeElement;
    var activeRow = active && active.closest ? active.closest('.co-item') : null;
    var rowIndex = activeRow ? Array.prototype.indexOf.call(itemList.children, activeRow) : -1;
    var controls = activeRow ? Array.prototype.slice.call(activeRow.querySelectorAll('button, textarea')) : [];
    var controlIndex = controls.indexOf(active);
    itemList.textContent = '';
    cart.items().forEach(function (item) { itemList.appendChild(row(item)); });
    var sameRow = itemList.children[Math.min(rowIndex, itemList.children.length - 1)];
    if (rowIndex > -1 && sameRow) {
      var again = sameRow.querySelectorAll('button, textarea')[controlIndex];
      if (again) again.focus({ preventScroll: true });
    }
  }

  /* --- Delivery options: one flat fee per region; the address decides which applies --- */
  var REGIONS = [
    { key: 'west', name: 'Penghantaran standard (Semenanjung)', short: 'Semenanjung', days: [2, 5] },
    { key: 'east', name: 'Penghantaran standard (Sabah, Sarawak, Labuan)', short: 'Sabah, Sarawak, Labuan', days: [4, 9] }
  ];
  var DAYS = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
  var MONTHS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];

  // Public holidays that fall on a weekday: Malaysia's national holidays, plus Kuala Lumpur's (where orders are packed),
  // plus the likely replacement days for holidays on a Sunday. Islamic dates may move by a day once confirmed.
  // UPDATE ONCE A YEAR: after the last year listed, the estimate simply skips weekends again.
  var HOLIDAYS = [
    '2026-12-25', // Krismas
    '2027-01-01', // Tahun Baru (KL)
    '2027-01-22', // Thaipusam (KL)
    '2027-02-01', // Hari Wilayah Persekutuan (KL)
    '2027-02-08', // Tahun Baru Cina (cuti ganti, 7 Feb jatuh hari Ahad)
    '2027-02-24', // Nuzul Al-Quran (KL)
    '2027-03-10', '2027-03-11', // Hari Raya Aidilfitri
    '2027-05-17', // Hari Raya Haji
    '2027-05-20', // Hari Wesak
    '2027-06-07', // Hari Keputeraan Yang di-Pertuan Agong
    '2027-06-08', // Awal Muharram (cuti ganti, 6 Jun jatuh hari Ahad)
    '2027-08-16', // Maulidur Rasul (cuti ganti, 15 Ogos jatuh hari Ahad)
    '2027-08-31', // Hari Kebangsaan
    '2027-09-16', // Hari Malaysia
    '2027-10-28' // Deepavali
  ];
  function isHoliday(d) {
    var key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    return HOLIDAYS.indexOf(key) !== -1;
  }

  // n working days (Monday to Friday, not public holidays) from today: 1–2 days to pack plus the courier's time (shipping policy)
  function workingDaysFromNow(n) {
    var d = new Date();
    while (n > 0) {
      d.setDate(d.getDate() + 1);
      if (d.getDay() !== 0 && d.getDay() !== 6 && !isHoliday(d)) n -= 1;
    }
    return d;
  }
  function dayText(d) {
    return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  function regionOf(stateName) {
    var state = CHEZ.states.filter(function (s) { return s[0] === stateName; })[0];
    return state ? state[1] : '';
  }

  var shipBox = $('[data-ship]');
  // Before there is an address the buyer picks the area (the cart page's choice is kept), so postage is
  // in the total from the start; the address then decides
  var ZONE_KEY = 'chez-ship-zone';
  var zone = 'west';
  try { if (localStorage.getItem(ZONE_KEY) === 'east') zone = 'east'; } catch (e) { /* storage blocked */ }
  function freeShipVoucher() {
    var v = voucher && CHEZ.voucherFor ? CHEZ.voucherFor(voucher) : null;
    return Boolean(v && v.type === 'ship');
  }
  function zoneFee(key) {
    return freeShipVoucher() ? 0 : CHEZ.postageFee(key === 'east' ? 'Sabah' : 'Selangor', cart.subtotal());
  }

  function renderShipOptions(chosen, fee, locked) {
    var hadFocus = shipBox.contains(document.activeElement);
    shipBox.textContent = '';
    shipBox.hidden = countrySelect.value !== 'MY';
    REGIONS.forEach(function (region) {
      var opt = el('label', 'co-ship__opt');
      var main = el('span', 'co-ship__main');
      var radio = el('input', 'co-radio');
      radio.type = 'radio';
      radio.name = 'ship-region';
      radio.value = region.key;
      radio.checked = region.key === chosen;
      radio.disabled = locked && region.key !== chosen;
      radio.addEventListener('change', function () {
        zone = region.key;
        try { localStorage.setItem(ZONE_KEY, zone); } catch (e) { /* storage blocked */ }
        render();
      });
      opt.classList.toggle('is-off', locked && region.key !== chosen);
      main.appendChild(radio);
      var textBox = el('span', 'co-ship__text');
      textBox.appendChild(el('span', 'co-ship__name', region.name));
      textBox.appendChild(el('span', 'co-ship__when', 'Terima pada ' + dayText(workingDaysFromNow(region.days[0])) + ' - ' + dayText(workingDaysFromNow(region.days[1]))));
      main.appendChild(textBox);
      opt.appendChild(main);
      var price = region.key === chosen && typeof fee === 'number' ? fee : zoneFee(region.key);
      opt.appendChild(el('span', 'co-ship__price', price === 0 ? 'Percuma' : rm(price)));
      shipBox.appendChild(opt);
      if (hadFocus && radio.checked) radio.focus({ preventScroll: true });
    });
  }

  /* --- Shipping fee --- */
  var quote = null;        // { fee, label } for the address
  var quoteKey = '';
  var quoteReady = Promise.resolve();
  var quoteTimer;

  function destination() {
    if (!addrDone) return null;
    var postcode = postcodeInput.value.trim().toUpperCase().replace(/\s/g, '');
    var r = rules();
    if (!r.postcode.test(postcode) || (r.places && !stateSelect.value)) return null;
    return { country: countrySelect.value, postcode: postcode, state: r.places ? stateSelect.value : '' };
  }

  // Flat postage within Malaysia when the order server can't be asked; abroad there is no estimate
  function estimate(where) {
    if (where.country !== 'MY') {
      return { error: 'Kos penghantaran ke ' + countrySelect.selectedOptions[0].textContent + ' tidak dapat dikira sekarang. Sila cuba lagi dalam beberapa minit.' };
    }
    return { fee: CHEZ.postageFee(where.state, cart.subtotal()), label: 'Delivery to ' + where.state };
  }

  function updateQuote() {
    var where = destination();
    var items = cart.items();
    var key = where ? JSON.stringify([where, items]) : '';
    if (key === quoteKey) return;
    quoteKey = key;
    quote = null;
    clearTimeout(quoteTimer);
    if (!where || !items.length) {
      quoteReady = Promise.resolve();
      render();
      return;
    }
    render();
    quoteReady = new Promise(function (resolve) {
      quoteTimer = setTimeout(function () {
        var asked = demo ? Promise.reject(new Error('demo')) : fetch(CHEZ.config.orderApi + '/shipping-quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: items, destination: where })
        }).then(function (res) {
          if (res.ok) return res.json();
          // The server says why (e.g. no shipping fee abroad right now); otherwise estimate below
          return res.status === 503 ? res.json().then(function (body) { return { error: body.error }; }) : Promise.reject(new Error(res.status));
        });
        asked.catch(function () { return estimate(where); }).then(function (result) {
          if (key === quoteKey) {
            quote = result;
            render();
          }
          resolve();
        });
      }, 350);
    });
  }

  /* --- Vouchers (products.js): tap to use, tap again to remove --- */
  var voucherList = $('[data-vouchers]');
  function voucherOff() {
    return voucher ? CHEZ.voucherDiscount(voucher, cart.subtotal()) : 0;
  }
  // A free-postage voucher takes the postage off within Malaysia (the server does the same)
  function shipFee(q) {
    var v = voucher && CHEZ.voucherFor ? CHEZ.voucherFor(voucher) : null;
    return v && v.type === 'ship' && countrySelect.value === 'MY' ? 0 : q.fee;
  }
  function renderVouchers() {
    voucherList.textContent = '';
    Object.keys(CHEZ.vouchers || {}).forEach(function (code) {
      var v = CHEZ.voucherFor ? CHEZ.voucherFor(code) : null;
      if (!v) return; // paused, not started or ended
      var amount = v.type === 'percent' ? v.value + '%' : v.type === 'ship' ? 'Pos percuma' : rm(v.value);
      var li = el('li');
      var opt = el('label', 'co-voucher__opt');
      var main = el('span', 'co-ship__main');
      var tick = el('input', 'co-radio');
      tick.type = 'checkbox';
      tick.checked = voucher === code;
      tick.setAttribute('aria-label', 'Guna baucar ' + code);
      tick.addEventListener('change', function () {
        voucher = tick.checked ? code : '';
        codeSays('');
        try {
          if (voucher) sessionStorage.setItem('chez-voucher', voucher);
          else sessionStorage.removeItem('chez-voucher');
        } catch (e) { /* ignore */ }
        renderVouchers();
        render();
      });
      main.appendChild(tick);
      var textBox = el('span', 'co-ship__text');
      textBox.appendChild(el('span', 'co-ship__name', 'Baucar ' + code));
      textBox.appendChild(el('span', 'co-ship__when', (v.type === 'ship' ? 'Penghantaran percuma ke seluruh Malaysia'
        : 'Diskaun ' + amount.replace('.00', '') + ' daripada jumlah pembelian') + ' sempena pembelian di website kedai rasmi Chez Professional.'
        + (v.end ? ' Sah sehingga ' + v.end.split('-').reverse().join('/') + '.' : '')));
      main.appendChild(textBox);
      opt.appendChild(main);
      opt.appendChild(el('span', '', amount));
      li.appendChild(opt);
      voucherList.appendChild(li);
    });
  }
  // A voucher claimed on the Live page, or chosen earlier, stays chosen
  try {
    var claimed = (sessionStorage.getItem('chez-voucher') || '').toUpperCase();
    if (claimed && CHEZ.voucherFor && CHEZ.voucherFor(claimed)) voucher = claimed;
  } catch (e) { /* ignore */ }
  renderVouchers();

  // Typing a code: "Guna" or Enter applies it. True when the box is empty or the code works.
  var codeInput = $('[data-code]');
  var codeMsg = $('[data-code-msg]');
  function codeSays(text, bad) {
    codeMsg.textContent = text;
    codeMsg.hidden = !text;
    codeMsg.classList.toggle('is-error', Boolean(bad));
    codeInput.setAttribute('aria-invalid', String(Boolean(bad)));
  }
  function useCode() {
    var code = codeInput.value.trim().toUpperCase();
    if (!code) return true;
    if (!CHEZ.voucherFor(code)) {
      codeSays('Kod "' + code + '" tidak sah atau sudah tamat.', true);
      return false;
    }
    voucher = code;
    try { sessionStorage.setItem('chez-voucher', code); } catch (e) { /* ignore */ }
    codeInput.value = '';
    renderVouchers();
    render();
    codeSays('Baucar ' + code + ' digunakan' + (voucherOff() ? ': jimat ' + rm(voucherOff()) : '') + '.');
    return true;
  }
  $('[data-code-use]').addEventListener('click', function () {
    if (!codeInput.value.trim()) { codeSays('Masukkan kod baucar dahulu.', true); codeInput.focus(); return; }
    useCode();
  });
  codeInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); useCode(); } // not "Buat Pesanan"
  });
  codeInput.addEventListener('input', function () { codeSays(''); });

  // Referral code: kept for the shop, gives no discount
  try { referralInput.value = sessionStorage.getItem('chez-referral') || ''; } catch (e) { /* ignore */ }
  $('[data-ref-box]').open = Boolean(referralInput.value);
  referralInput.addEventListener('input', function () {
    try { sessionStorage.setItem('chez-referral', referralInput.value.trim().toUpperCase()); } catch (e) { /* ignore */ }
  });

  /* --- Summary and totals --- */
  form.querySelectorAll('[data-sum-toggle]').forEach(function (button) {
    button.addEventListener('click', function () {
      var open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !open;
    });
  });

  function render() {
    var items = cart.items();
    var empty = items.length === 0;
    form.hidden = empty;
    $('[data-checkout-empty]').hidden = !empty;
    if (empty) return;

    var subtotal = cart.subtotal();
    var was = items.reduce(function (s, i) { var p = products[i.id]; return s + (p.was || p.price) * i.qty; }, 0);
    var discount = voucherOff();
    var priced = quote && !quote.error;
    var waiting = !quote && destination();
    var fee = CHEZ.paymentFee.fee;
    var region = addrDone && countrySelect.value === 'MY' ? regionOf(stateSelect.value) : '';
    // Flat postage is known before the server answers (and before there is an address: the area picked)
    var known = priced || (countrySelect.value === 'MY' && !(quote && quote.error));
    var qfee = priced ? shipFee(quote) : !known ? 0
      : region ? (freeShipVoucher() ? 0 : CHEZ.postageFee(stateSelect.value, subtotal)) : zoneFee(zone);
    var total = subtotal - discount + qfee + fee;

    renderShipOptions(region || zone, known ? qfee : null, Boolean(region));
    $('[data-shipping-info]').textContent = quote && quote.error ? quote.error
      : waiting && !known ? 'Mengira kos penghantaran…'
        : !addrDone ? 'Pilih kawasan anda. Kos pos disahkan selepas alamat ditambah.' : '';

    $('[data-sum-products]').textContent = rm(subtotal - discount);
    $('[data-sum-was]').textContent = rm(was);
    $('[data-sum-off-row]').hidden = was === subtotal;
    $('[data-sum-off]').textContent = '-' + rm(was - subtotal);
    $('[data-sum-voucher-row]').hidden = !discount;
    $('[data-sum-voucher]').textContent = '-' + rm(discount);
    var shipText = known ? (qfee === 0 ? 'Percuma' : rm(qfee)) : waiting ? 'Mengira…' : '—';
    $('[data-sum-ship]').textContent = shipText;
    $('[data-sum-ship-fee]').textContent = shipText;
    var regionInfo = REGIONS.filter(function (r) { return r.key === (region || (known ? zone : '')); })[0];
    $('[data-sum-ship-label]').textContent = 'Caj Penghantaran' + (regionInfo ? ' (' + regionInfo.short + ')' : '');
    $('[data-foot-ship]').textContent = !known ? '' : qfee === 0 ? 'Pos percuma' : 'Termasuk pos ' + rm(qfee);
    $('[data-total]').textContent = rm(total);
    bigPrice($('[data-foot-total]'), total);
    $('[data-foot-count]').textContent = cart.count();
    var saved = was - subtotal + discount;
    $('[data-foot-save]').hidden = !saved;
    $('[data-foot-save-text]').textContent = 'Tahniah! Anda telah jimat ' + rm(saved) + ' untuk pesanan ini';

    var showDemo = demo && configState === 'demo';
    if (!payButton.disabled) payButton.textContent = showDemo ? 'Pesanan Demo' : 'Buat Pesanan';
    $('[data-demo-notice]').hidden = !showDemo;
    $('[data-test-notice]').hidden = demo || !testMode;
  }

  document.addEventListener('cart:change', function () { renderItems(); render(); updateQuote(); });
  drawAddress();
  renderItems();
  render();

  // WhatsApp help, with what is in the cart already written
  $('[data-help]').addEventListener('click', function () {
    var lines = cart.items().map(function (i) { return '- ' + i.qty + ' x ' + products[i.id].name + ' (' + products[i.id].size + ')'; });
    this.href = 'https://wa.me/601159500464?text=' + encodeURIComponent('Hi Chez Professional, saya ada masalah untuk bayar di website.\n\nTroli saya:\n' + lines.join('\n'));
  });

  // Back: to the previous page of this site, otherwise to the cart
  $('[data-back]').addEventListener('click', function (e) {
    var fromHere = document.referrer && document.referrer.indexOf(location.origin) === 0;
    if (fromHere && history.length > 1) { e.preventDefault(); history.back(); }
  });

  // Meta Pixel (assets/pixel.js): the buyer has started checkout with these products
  (function () {
    var items = cart.items();
    if (!window.chezPixel || !items.length) return;
    window.chezPixel('InitiateCheckout', {
      content_ids: items.map(function (item) { return item.id; }),
      contents: items.map(function (item) { return { id: item.id, quantity: item.qty }; }),
      content_type: 'product',
      num_items: items.reduce(function (n, item) { return n + item.qty; }, 0),
      value: cart.subtotal() / 100,
      currency: 'MYR'
    });
  })();

  // Ask the order server whether real payment is on. Demo mode only when there is no order server
  // (404) or it says payments are off; if it can't be reached, no order is placed at all.
  function askConfig() {
    return fetch(CHEZ.config.orderApi + '/checkout-config', { cache: 'no-store' }).then(function (res) {
      if (res.status === 404) return { enabled: false };
      if (!res.ok) throw new Error(res.status);
      return res.json();
    });
  }

  var configReady = askConfig()
    .catch(function () { return askConfig(); }) // one more try after a network blip
    .then(function (config) {
      if (config && config.enabled) {
        demo = false;
        testMode = Boolean(config.testMode);
        configState = 'live';
        renderMethods(config.methods, config.banks);
      } else {
        configState = 'demo';
      }
    }, function () {
      configState = 'unreachable';
    })
    .then(function () {
      render();
      quoteKey = '';
      updateQuote();
    });

  /* --- Kaedah Pembayaran: the buyer's pick goes to CHIP, which then offers only that method
     and sends the buyer straight to it (for online banking, to the bank picked here) --- */
  var METHOD_KEY = 'chez-pay-method';
  var BANK_KEY = 'chez-pay-bank';
  var SHOWN = 3;      // options shown before "Lihat semua pilihan"
  var method = '';
  var bank = '';
  var methodsBox = $('[data-methods-box]');
  var methodList = $('[data-methods]');
  var moreButton = $('[data-methods-more]');

  function remembered(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  function remember(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }

  // A logo box; if CHIP's picture doesn't load, a short name instead of an empty box
  function logoBox(cls, srcs, name) {
    var box = el('span', cls + (srcs.length > 1 ? ' is-two' : ''));
    srcs.slice(0, 2).forEach(function (src) {
      var img = el('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', function () {
        img.parentNode.removeChild(img);
        if (!box.querySelector('img') && !box.textContent) box.textContent = name.replace('Google ', 'G ').replace('Apple ', '').split(' (')[0];
      });
      box.appendChild(img);
    });
    return box;
  }

  var payOptions = [];
  var payBanks = null;

  function pickMethod(key) {
    method = key;
    remember(METHOD_KEY, method);
    methodsBox.classList.remove('is-invalid');
    formError.hidden = true;
  }

  function bankByCode(code) {
    return (payBanks || []).filter(function (b) { return b.code === code; })[0] || null;
  }

  function hasBanks() {
    return !!(payBanks && payBanks.length);
  }

  // Online banking row: shows the bank picked (or "Pilih bank anda") and opens the bank list
  function setBankRow(row) {
    var chosen = method === 'fpx' ? bankByCode(bank) : null;
    row.classList.toggle('is-picked', !!chosen);
    row.querySelector('.co-methods__sub').textContent = chosen ? chosen.name : 'Pilih bank anda';
  }

  // One payment option. group: 'pay-method' on the page, 'pay-method-all' in the sheet
  function optionRow(option, group) {
    var li = el('li');
    if (option.key === 'fpx' && hasBanks()) {
      var row = el('button', 'co-methods__opt co-methods__opt--bank');
      row.type = 'button';
      var main = el('span', 'co-methods__main');
      main.appendChild(logoBox('co-methods__logo', option.logos, option.name));
      var text = el('span', 'co-methods__text');
      text.appendChild(el('span', 'co-methods__name', option.name));
      text.appendChild(el('span', 'co-methods__sub'));
      main.appendChild(text);
      row.appendChild(main);
      row.insertAdjacentHTML('beforeend', '<svg class="co-methods__chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 12L10 8L6 4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      setBankRow(row);
      row.addEventListener('click', function () {
        if (group === 'pay-method-all') {
          fromAll = true;
          drawSheet('banks');
          focusSheet();
        } else {
          openPaySheet('banks');
        }
      });
      li.appendChild(row);
      return li;
    }
    // Card and GrabPay look like TikTok Shop: "Tambah Kad Kredit/Debit ›" and "GrabPay  Link ›".
    // Card details and the GrabPay account are entered on CHIP's secure page, so a tap here just picks them.
    var isCard = option.key === 'card';
    var go = isCard ? 'card' : option.key === 'grabpay' ? 'link' : '';
    var label = el('label', 'co-methods__opt' + (go ? ' has-go' : ''));
    var main2 = el('span', 'co-methods__main');
    if (isCard) {
      var cardIcon = el('span', 'co-methods__logo co-methods__logo--card');
      cardIcon.innerHTML = '<svg viewBox="0 0 24 16" width="22" height="15" aria-hidden="true"><rect x="0.75" y="0.75" width="22.5" height="14.5" rx="3" fill="#000"/><rect x="0.75" y="4" width="22.5" height="3" fill="#fff"/><rect x="14" y="10" width="6" height="2" rx="1" fill="#fff"/></svg>';
      main2.appendChild(cardIcon);
      var cardText = el('span', 'co-methods__text');
      cardText.appendChild(el('span', 'co-methods__name', 'Tambah Kad Kredit/Debit'));
      var brands = el('span', 'co-methods__brands');
      option.logos.forEach(function (src) {
        var img = el('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', function () { img.parentNode.removeChild(img); });
        brands.appendChild(img);
      });
      cardText.appendChild(brands);
      cardText.appendChild(el('span', 'co-methods__sub co-methods__when-picked', 'Butiran kad diisi di halaman pembayaran CHIP yang selamat'));
      main2.appendChild(cardText);
    } else {
      main2.appendChild(logoBox('co-methods__logo', option.logos, option.name));
      main2.appendChild(el('span', 'co-methods__name', option.name));
    }
    label.appendChild(main2);
    if (go) {
      var goMark = el('span', 'co-methods__go', go === 'link' ? 'Link' : '');
      goMark.setAttribute('aria-hidden', 'true');
      goMark.insertAdjacentHTML('beforeend', '<svg class="co-methods__chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 12L10 8L6 4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      label.appendChild(goMark);
    }
    var radio = el('input', 'co-radio');
    radio.type = 'radio';
    radio.name = group;
    radio.value = option.key;
    radio.checked = option.key === method;
    if (isCard) radio.setAttribute('aria-label', 'Kad Kredit/Debit');
    radio.addEventListener('change', function () {
      pickMethod(option.key);
      if (group === 'pay-method-all') {
        // choosing one closes the sheet; it then shows in the list on the page
        drawMethods();
        closePaySheet();
      } else {
        var bankRow = methodList.querySelector('.co-methods__opt--bank');
        if (bankRow) setBankRow(bankRow);
      }
    });
    label.appendChild(radio);
    li.appendChild(label);
    return li;
  }

  function renderMethods(options, banks) {
    // Apple Pay only works in Safari on Apple devices
    payOptions = (options || []).filter(function (o) { return o.key !== 'applepay' || window.ApplePaySession; });
    payBanks = banks || null;
    methodsBox.hidden = !payOptions.length;
    if (!payOptions.length) return;
    var keys = payOptions.map(function (o) { return o.key; });
    var last = remembered(METHOD_KEY);
    method = keys.indexOf(last) !== -1 ? last : '';
    var lastBank = bankByCode(remembered(BANK_KEY));
    bank = lastBank && lastBank.online ? lastBank.code : '';
    // online banking only counts as picked together with a bank
    if (method === 'fpx' && hasBanks() && !bank) method = '';
    drawMethods();
  }

  // The first three options, plus the chosen one if it is further down the list
  function drawMethods() {
    var shown = payOptions.filter(function (option, index) { return index < SHOWN || option.key === method; });
    methodList.textContent = '';
    shown.forEach(function (option) {
      methodList.appendChild(optionRow(option, 'pay-method'));
    });

    // Last row: small logos of the options not shown, opening the full list
    var rest = payOptions.filter(function (option) { return shown.indexOf(option) === -1; });
    var mini = $('[data-methods-mini]');
    mini.textContent = '';
    rest.slice(0, 4).forEach(function (option) {
      if (!option.logos[0]) return;
      var img = el('img');
      img.src = option.logos[0];
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', function () { img.parentNode.removeChild(img); });
      mini.appendChild(img);
    });
    moreButton.hidden = !rest.length;
  }

  /* Sheet from the bottom: every payment option ("Lihat semua pilihan"), or the banks for online banking */
  var paySheet = $('[data-pay-sheet]');
  var payBack = $('[data-pay-back]');
  var payAll = $('[data-pay-all]');
  var payTitle = $('[data-pay-title]');
  var payPrev = $('[data-pay-prev]');
  var fromAll = false; // bank list opened from the full list: the back arrow returns there

  function bankRow(b) {
    var li = el('li');
    var label = el('label', 'co-methods__opt' + (b.online ? '' : ' is-offline'));
    var main = el('span', 'co-methods__main');
    main.appendChild(logoBox('co-methods__logo', [b.logo], b.name));
    var text = el('span', 'co-methods__text');
    text.appendChild(el('span', 'co-methods__name', b.name));
    if (!b.online) text.appendChild(el('span', 'co-methods__sub', 'Tidak tersedia buat sementara waktu'));
    main.appendChild(text);
    label.appendChild(main);
    var radio = el('input', 'co-radio');
    radio.type = 'radio';
    radio.name = 'pay-bank';
    radio.value = b.code;
    radio.disabled = !b.online;
    radio.checked = method === 'fpx' && b.code === bank;
    radio.addEventListener('change', function () {
      bank = b.code;
      remember(BANK_KEY, bank);
      pickMethod('fpx');
      drawMethods();
      closePaySheet();
    });
    label.appendChild(radio);
    li.appendChild(label);
    return li;
  }

  function drawSheet(view) {
    payAll.textContent = '';
    payAll.scrollTop = 0;
    if (view === 'banks') {
      payTitle.textContent = 'Pilih Bank';
      payPrev.hidden = !fromAll;
      payBanks.forEach(function (b) { payAll.appendChild(bankRow(b)); });
    } else {
      payTitle.textContent = 'Kaedah Pembayaran';
      payPrev.hidden = true;
      payOptions.forEach(function (option) { payAll.appendChild(optionRow(option, 'pay-method-all')); });
    }
  }

  function focusSheet() {
    var first = payAll.querySelector('input:checked') || payAll.querySelector('input:not(:disabled), button');
    if (first) first.focus({ preventScroll: true });
  }

  function openPaySheet(view) {
    fromAll = false;
    drawSheet(view === 'banks' ? 'banks' : 'all');
    paySheet.hidden = false;
    payBack.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      paySheet.classList.add('is-open');
      payBack.classList.add('is-open');
    });
    setTimeout(focusSheet, 260);
  }

  function closePaySheet() {
    if (paySheet.hidden) return;
    paySheet.classList.remove('is-open');
    payBack.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(function () {
      paySheet.hidden = true;
      payBack.hidden = true;
    }, 250);
    // back to the chosen option on the page, or to the button that opened the sheet
    var back = methodList.querySelector('input:checked') || methodList.querySelector('.co-methods__opt--bank.is-picked');
    (back || moreButton).focus({ preventScroll: true });
  }

  moreButton.addEventListener('click', function () { openPaySheet('all'); });
  $('[data-pay-close]').addEventListener('click', closePaySheet);
  payPrev.addEventListener('click', function () {
    fromAll = false;
    drawSheet('all');
    focusSheet();
  });
  payBack.addEventListener('click', closePaySheet);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closePaySheet();
  });

  /* --- Submit --- */
  function showError(text) {
    formError.textContent = text;
    formError.hidden = false;
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (window.chezStep) window.chezStep('pay'); // funnel: pressed Buat Pesanan
    formError.hidden = true;
    configReady.then(function () { return quoteReady; }).then(function () { submit(); });
  });

  function submit() {
    // a code typed but not applied yet counts too; a wrong one is pointed out before paying
    if (!useCode()) {
      codeInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      codeInput.focus({ preventScroll: true });
      return;
    }

    if (configState === 'unreachable') {
      showError('Tidak dapat menyambung ke sistem pembayaran. Sila semak sambungan internet, muat semula halaman dan cuba lagi.');
      return;
    }

    if (!addrDone || !addressComplete()) {
      addrDone = false;
      drawAddress();
      addrSection.classList.add('is-invalid');
      $('[data-addr-error]').hidden = false;
      addrSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
      addressInputs.forEach(function (input) { if (input.value) checkField(input); });
      openSheet();
      return;
    }

    if (quote && quote.error) {
      showError(quote.error);
      quoteKey = ''; // ask again when the buyer next changes the address or presses Pay
      updateQuote();
      return;
    }

    if (!demo && !methodsBox.hidden && !method) {
      showError('Sila pilih kaedah pembayaran.');
      methodsBox.classList.add('is-invalid');
      methodsBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!demo && method === 'fpx' && hasBanks() && !bank) {
      showError('Sila pilih bank anda.');
      openPaySheet('banks');
      return;
    }

    var details = collect();
    rememberDetails();

    var items = cart.items();
    var shipping = quote || estimate(destination());
    if (shipping.error) {
      showError(shipping.error);
      return;
    }
    var itemNotes = {};
    items.forEach(function (item) {
      var said = (notes[item.id] || '').trim();
      if (said) itemNotes[item.id] = said;
    });
    var referral = referralInput.value.trim().toUpperCase();
    var order = {
      number: 'DEMO-' + String(Date.now()).slice(-6),
      items: items.map(function (item) {
        var p = products[item.id];
        return { name: p.name, size: p.size, qty: item.qty, price: p.price };
      }),
      subtotal: cart.subtotal(),
      voucher: voucher,
      discount: voucherOff(),
      shipping: shipFee(shipping),
      fee: CHEZ.paymentFee.fee,
      total: cart.subtotal() - voucherOff() + shipFee(shipping) + CHEZ.paymentFee.fee,
      shipTo: details
    };

    function remember(summary) {
      try { sessionStorage.setItem('chez-last-order', JSON.stringify(summary)); } catch (e) { /* ignore */ }
    }
    function forgetExtras() {
      try {
        sessionStorage.removeItem(NOTES_KEY);
        sessionStorage.removeItem('chez-referral');
      } catch (e) { /* ignore */ }
    }

    if (demo) {
      remember(order);
      cart.clear();
      forgetExtras();
      window.location.href = 'order-success.html?demo=1';
      return;
    }

    // Live: the order server recalculates prices and shipping, creates the CHIP payment
    // and returns the CHIP checkout page to send the buyer to.
    payButton.disabled = true;
    payButton.textContent = 'Memproses…';
    fetch(CHEZ.config.orderApi + '/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: items, customer: details, voucher: voucher, notes: itemNotes, referral: referral, method: method, bank: method === 'fpx' ? bank : '' })
    })
      .then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
      .then(function (result) {
        if (!result.ok || !result.body.checkoutUrl) {
          var serverError = new Error(result.body.error || '');
          serverError.fromServer = true;
          throw serverError;
        }
        // The cart is only emptied once the thank-you page confirms the payment
        order.number = result.body.orderId;
        order.total = result.body.total;
        if (typeof result.body.shipping === 'number') order.shipping = result.body.shipping;
        if (typeof result.body.discount === 'number') order.discount = result.body.discount;
        remember(order);
        allCart.setPendingOrder({ id: order.number, voucher: voucher || '' }); // if they leave without paying: assets/resume.js
        if (window.chezStep) window.chezStep('gateway'); // funnel: sent to CHIP's payment page
        window.location.href = result.body.checkoutUrl;
      })
      .catch(function (error) {
        showError((error.fromServer && error.message) || 'Maaf, pembayaran tidak dapat dimulakan. Sila cuba lagi sebentar lagi.');
        payButton.disabled = false;
        render();
      });
  }
})();
