/*
 * Live video (corner preview + full-screen TikTok Live style viewer) and the AI chat.
 * Shared by the Keratin Spray landing page (keratin-spray.html) and the Kedai Rasmi page (shop.html).
 * Needs products.js and cart.js loaded first, and the live markup (#live-viewer, [data-livepip], #page-chat).
 */

/* ---------- Live video: corner preview + full-screen TikTok Live style viewer ---------- */
(function () {
  var pip = document.querySelector('[data-livepip]');
  var viewer = document.getElementById('live-viewer');
  if (!pip || !viewer || typeof viewer.showModal !== 'function') return;
  var CHEZ = window.CHEZ || {};

  // Postage from the admin Shipping page (products.js), e.g. post('west') → "RM6"
  var SHIP = CHEZ.shipping || { flat: { west: 600, east: 1500, labuan: 1500 }, free: {} };
  function post(zone) {
    var sen = SHIP.flat[zone];
    return sen === 0 ? 'percuma' : 'RM' + (sen % 100 ? (sen / 100).toFixed(2) : sen / 100);
  }
  function eastZones() { return SHIP.flat.labuan === SHIP.flat.east ? 'Sabah, Sarawak dan Labuan' : 'Sabah dan Sarawak'; }
  function labuanNote() { return SHIP.flat.labuan === SHIP.flat.east ? '' : ' (Labuan ' + post('labuan') + ')'; }
  function freeNote() {
    var names = { west: 'Semenanjung', east: 'Sabah & Sarawak', labuan: 'Labuan' };
    var parts = ['west', 'east', 'labuan'].filter(function (z) { return SHIP.free && SHIP.free[z] != null; }).map(function (z) {
      return names[z] + ' untuk belian RM' + (SHIP.free[z] / 100) + ' ke atas';
    });
    return parts.length ? '\nPos percuma: ' + parts.join(', ') + '.' : '';
  }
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
  // The X in the viewer takes the visitor to the shop page (client request); on the shop page itself it just closes
  var closeX = viewer.querySelector('.lp-live__close');
  if (closeX && !/^\/shop(\.html)?\/?$/.test(location.pathname)) {
    closeX.addEventListener('click', function () { window.location.href = '/shop'; });
  }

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
  // While the viewer sends likes the love bar takes the place of the '4.8 · 3k+ sold' line,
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
    if (window.chezShare) {
      window.chezShare({ title: 'Chez Professional Keratin Spray', text: 'Tonton Live Leave In Keratin Spray Chez Professional.', url: url }); // share.js
    } else if (navigator.share) {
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
    viewer.querySelector('[data-live-sheet-img]').src = '/assets/home/live/' + id + '.jpg';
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
      b.querySelector('img').src = '/assets/home/live/' + id + '.jpg';
      b.querySelector('[data-live-opt-ml]').textContent = f.size.replace('ml', ' ml');
    });
    viewer.querySelectorAll('.lp-live__zoom-slide img').forEach(function (img, i) {
      img.src = '/assets/home/live/' + key + '-' + (i + 1) + '-large.jpg?v=2';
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
    if (sheetMode !== 'cart') { location.href = '/checkout'; return; }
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
    return '/assets/home/live/shop/g' + best + '.svg';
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
      img.src = item.src || ('/assets/home/live/shop/' + item.img);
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
      var addImg = el('img'); addImg.src = '/assets/home/live/shop/addcart.svg'; addImg.alt = ''; addImg.width = 32; addImg.height = 32;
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
        location.href = '/checkout';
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

  // Troli in a half-screen window over the live video: the cart page (/cart?in=live) in a frame.
  // A fresh frame each time, so it always shows the cart as it is now; Checkout leaves the live for /checkout.
  var cartSheet = viewer.querySelector('[data-live-cart]');
  var cartBackdrop = viewer.querySelector('[data-live-cart-close]');
  if (cartSheet && cartBackdrop) {
    var openCart = function () {
      cartSheet.textContent = '';
      var frame = document.createElement('iframe');
      frame.src = '/cart?in=live';
      frame.title = 'Troli';
      cartSheet.appendChild(frame);
      cartSheet.hidden = cartBackdrop.hidden = false;
      requestAnimationFrame(function () { requestAnimationFrame(function () { viewer.classList.add('is-cart-open'); }); });
    };
    var closeCart = function () {
      viewer.classList.remove('is-cart-open');
      setTimeout(function () {
        if (viewer.classList.contains('is-cart-open')) return;
        cartSheet.hidden = cartBackdrop.hidden = true;
        cartSheet.textContent = '';
      }, 300);
    };
    viewer.querySelectorAll('[data-live-cart-open]').forEach(function (link) {
      link.addEventListener('click', function (event) { event.preventDefault(); openCart(); });
    });
    cartBackdrop.addEventListener('click', closeCart);
    window.addEventListener('message', function (event) {
      if (event.origin === location.origin && event.data && event.data.chez === 'cart-close') closeCart();
    });
    viewer.addEventListener('cancel', function (event) {
      if (viewer.classList.contains('is-cart-open')) { event.preventDefault(); closeCart(); }
    });
    viewer.addEventListener('close', function () { viewer.classList.remove('is-cart-open'); cartSheet.hidden = cartBackdrop.hidden = true; cartSheet.textContent = ''; });
  }
})();

// Chez Professional AI chat, TikTok style. It opens from "Tanya kami tentang produk" in the live viewer,
// and from the round chat button under the floating live video on the page (same chat, its own window).
// No paid AI service: each question is matched against the answer library below, in the browser.
(function () {
  var viewer = document.getElementById('live-viewer');
  var pageChat = document.getElementById('page-chat');
  if (!viewer && !pageChat) return;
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
    { q: [W.ship, W.east], a: function () { return 'Pos ke ' + eastZones() + ': ' + post('east') + ' satu pesanan' + labuanNote() + ', sampai dalam 3 hingga 7 hari bekerja 📦' + freeNote(); } },
    { q: [W.east], a: function () { return 'Ya, kami hantar ke Sabah, Sarawak dan Labuan. Pos ' + post('east') + ' satu pesanan' + labuanNote() + ', 3 hingga 7 hari bekerja.' + freeNote(); } },
    { q: [W.abroad], a: 'Buat masa ini kami hanya hantar dalam Malaysia. Singapura dan Brunei akan dibuka tidak lama lagi.' },
    { q: [W.ship], a: function () { return 'Kos pos satu kadar setiap pesanan:\n• Semenanjung: ' + post('west') + ' (1 hingga 3 hari bekerja)\n• ' + eastZones() + ': ' + post('east') + ' (3 hingga 7 hari bekerja)' + (labuanNote() ? '\n• Labuan: ' + post('labuan') : '') + '\nPesanan dipos dalam 1 hingga 2 hari bekerja selepas bayaran disahkan, melalui J&T Express.' + freeNote(); } },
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

  if (viewer) mount(viewer, viewer.querySelector('[data-live-ask]'), false);

  // Page chat: the same chat window in its own dialog, opened by the button under the floating live video
  // (or the Chat button on product pages, whose dialog already holds the chat window)
  var chatBtn = document.querySelector('[data-chat-open]');
  var srcPanel = viewer && viewer.querySelector('[data-live-ai]');
  var srcBackdrop = viewer && viewer.querySelector('[data-live-ai-close]');
  var ready = pageChat && pageChat.querySelector('[data-live-ai]');
  if (pageChat && chatBtn && (ready || (srcPanel && srcBackdrop)) && typeof pageChat.showModal === 'function') {
    if (!ready) {
      pageChat.appendChild(srcBackdrop.cloneNode(true));
      pageChat.appendChild(srcPanel.cloneNode(true));
    }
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
