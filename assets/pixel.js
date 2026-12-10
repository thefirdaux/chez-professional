/*
 * Meta Pixel (Facebook and Instagram ads). Loads only when an ID is set on the admin's Settings page
 * (read from /api/site-config) and never on localhost. Sends PageView on every page; the pages send
 * ViewContent, AddToCart, InitiateCheckout and Purchase through window.chezPixel(name, params, options).
 *
 * Each event sent is also counted on this site (/api/px) for the admin's Settings > Pixel & tracking.
 * If a TikTok Pixel ID is set too, the same events go to TikTok (Purchase as CompletePayment).
 *
 * options.eventID  lets Meta recognise the same event sent twice
 * options.once     a key; the event is sent only once on this browser (the Purchase uses the order number)
 */
(function () {
  var queue = [];
  var ready = false;
  var enabled = false;
  var tiktok = false;
  var TIKTOK_NAMES = { ViewContent: 'ViewContent', AddToCart: 'AddToCart', InitiateCheckout: 'InitiateCheckout', Purchase: 'CompletePayment' };

  function count(name) {
    try {
      var body = JSON.stringify({ e: name });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/px', new Blob([body], { type: 'text/plain' }));
      else fetch('/api/px', { method: 'POST', body: body, keepalive: true });
    } catch (e) { /* counting is optional */ }
  }

  function tiktokParams(p) {
    p = p || {};
    var out = { currency: p.currency || 'MYR', content_type: 'product' };
    if (typeof p.value === 'number') out.value = p.value;
    if (Array.isArray(p.contents)) {
      out.contents = p.contents.map(function (c) { return { content_id: String(c.id), quantity: c.quantity || 1, content_name: p.content_name }; });
    } else if (Array.isArray(p.content_ids)) {
      out.contents = p.content_ids.map(function (id) { return { content_id: String(id), content_name: p.content_name }; });
    }
    return out;
  }

  function sentBefore(key) {
    try { return !!localStorage.getItem('chez-pixel:' + key); } catch (e) { return false; }
  }

  function remember(key) {
    try { localStorage.setItem('chez-pixel:' + key, String(Date.now())); } catch (e) { /* ignore */ }
  }

  function send(name, params, options) {
    options = options || {};
    if (options.once && sentBefore(options.once)) return;
    if (enabled) {
      window.fbq('track', name, params || {}, options.eventID ? { eventID: options.eventID } : undefined);
      count(name);
    }
    if (tiktok && TIKTOK_NAMES[name]) window.ttq.track(TIKTOK_NAMES[name], tiktokParams(params), options.eventID ? { event_id: options.eventID } : undefined);
    if (options.once) remember(options.once);
  }

  window.chezPixel = function (name, params, options) {
    if (!ready) queue.push([name, params, options]);
    else if (enabled || tiktok) send(name, params, options);
  };

  function finish(pixelId, tiktokId) {
    ready = true;
    enabled = !!pixelId;
    tiktok = !!tiktokId;
    if (tiktok) {
      /* TikTok's standard base code */
      !function (w, d, t) {
        w.TiktokAnalyticsObject = t; var ttq = w[t] = w[t] || [];
        ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
        ttq.setAndDefer = function (t, e) { t[e] = function () { t.push([e].concat(Array.prototype.slice.call(arguments, 0))); }; };
        for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);
        ttq.instance = function (t) { for (var e = ttq._i[t] || [], n = 0; n < ttq.methods.length; n++) ttq.setAndDefer(e, ttq.methods[n]); return e; };
        ttq.load = function (e, n) {
          var r = 'https://analytics.tiktok.com/i18n/pixel/events.js';
          ttq._i = ttq._i || {}; ttq._i[e] = []; ttq._i[e]._u = r; ttq._t = ttq._t || {}; ttq._t[e] = +new Date; ttq._o = ttq._o || {}; ttq._o[e] = n || {};
          var s = d.createElement('script'); s.type = 'text/javascript'; s.async = !0; s.src = r + '?sdkid=' + e + '&lib=' + t;
          var f = d.getElementsByTagName('script')[0]; f.parentNode.insertBefore(s, f);
        };
        ttq.load(tiktokId);
        ttq.page();
      }(window, document, 'ttq');
    }
    if (enabled) {
      /* Meta's standard base code */
      !function (f, b, e, v, n, t, s) {
        if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
        if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
        t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
      }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      window.fbq('init', pixelId);
      window.fbq('track', 'PageView');
      count('PageView');
    }
    if (enabled || tiktok) {
      queue.forEach(function (event) { send(event[0], event[1], event[2]); });
    }
    queue = [];
  }

  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return finish(null);
  fetch('/api/site-config')
    .then(function (res) { return res.ok ? res.json() : {}; })
    .then(function (config) { finish(config && config.metaPixelId, config && config.tiktokPixelId); }, function () { finish(null); });
})();
