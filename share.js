/* Kongsi sheet: a bottom sheet (Instagram "Send to" style) with the link to copy on top and the
   apps to share to underneath. window.chezShare({ title, text, url }) opens it.
   Used by the home page header, the live video, Kedai Rasmi and the product pages. */
(function () {
  'use strict';

  var CSS = '' +
    '.chs{position:fixed;inset:0;z-index:2147483000;width:100%;max-width:none;height:100%;max-height:none;margin:0;padding:0;border:0;background:none;overflow:visible;display:flex;align-items:flex-end;justify-content:center;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}' +
    '.chs:not([open]){display:none}.chs::backdrop{background:transparent}' +
    '.chs__shade{position:absolute;inset:0 0 -300px;background:rgba(0,0,0,.4);opacity:0;transition:opacity .25s ease}' +
    '.chs__panel{position:relative;width:100%;max-width:480px;padding:20px 0 calc(20px + env(safe-area-inset-bottom));border-radius:28px 28px 0 0;background:#fff;color:#000;transform:translateY(calc(100% + 320px));transition:transform .35s cubic-bezier(.32,.72,0,1)}' +
    // iPhone Safari keeps fixed things above its floating bar: the white and the shade carry on underneath it
    '.chs__panel::after{content:"";position:absolute;left:0;right:0;top:100%;height:300px;background:#fff}' +
    '.chs.is-open .chs__shade{opacity:1}.chs.is-open .chs__panel{transform:none}' +
    '.chs__head{position:relative;display:flex;align-items:center;justify-content:center;height:40px;padding:0 20px}' +
    '.chs__title{margin:0;font-size:20px;line-height:24px;font-weight:700;letter-spacing:-.3px}' +
    '.chs__close{position:absolute;right:20px;top:0;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:#f2f2f2;color:#3a3a3c;cursor:pointer}' +
    '.chs__link{display:flex;align-items:center;gap:10px;margin:20px 20px 0;padding:12px 14px;border-radius:16px;background:#f5f5f7}' +
    '.chs__link-icon{flex:none;color:#6e6e73}' +
    '.chs__url{flex:1;min-width:0;font-size:14px;line-height:20px;color:#1d1d1f;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}' +
    '.chs__line{height:1px;margin:20px 20px 0;background:#e5e5ea}' +
    '.chs__apps{display:flex;gap:4px;margin:0;padding:18px 12px 4px;overflow-x:auto;list-style:none;scrollbar-width:none;-webkit-overflow-scrolling:touch}' +
    '.chs__apps::-webkit-scrollbar{display:none}' +
    '.chs__apps li{flex:none}' +
    '.chs__app{display:flex;flex-direction:column;align-items:center;gap:8px;width:76px;padding:0;border:0;background:none;color:#3a3a3c;font:inherit;font-size:13px;line-height:16px;text-align:center;text-decoration:none;cursor:pointer}' +
    '.chs__dot{display:grid;place-items:center;width:60px;height:60px;border-radius:50%;color:#fff}' +
    '.chs__dot svg{display:block}' +
    '.chs__dot.is-done svg{animation:chs-pop .3s ease}@keyframes chs-pop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.15)}100%{transform:none;opacity:1}}' +
    '.chs__close:focus-visible,.chs__app:focus-visible{outline:2px solid #0071e3;outline-offset:2px}' +
    '.chs__panel:focus{outline:none}' +
    '@media (prefers-reduced-motion:reduce){.chs__shade,.chs__panel{transition:none}.chs__dot.is-done svg{animation:none}}';

  var ICON = {
    link: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1-1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.2 7.8c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.9 4.5 3.9 2.2.9 2.7.7 3.1.6.5 0 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3-1.8-.9c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.3 0-.4.1-.5l.4-.5.3-.4v-.4l-.9-2z" fill="currentColor"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M21.5 4.2 2.9 11.4c-.9.4-.9 1.4 0 1.7l4.6 1.5 1.8 5.5c.2.7 1 .8 1.5.4l2.6-2.2 4.8 3.6c.6.4 1.4.1 1.6-.6l3-14.2c.2-.9-.6-1.5-1.3-.9zM9.6 14.3l8.1-6.6-6.4 7.6-.3 3.1-1.4-4.1z" fill="currentColor"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M13.6 21v-7.6h2.6l.4-3h-3V8.5c0-.9.2-1.5 1.5-1.5h1.6V4.3c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.5V21h3.1z" fill="currentColor"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z" fill="currentColor"/></svg>',
    email: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    done: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    more: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><circle cx="6" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="18" cy="12" r="2" fill="currentColor"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
  };

  var sheet, panel, urlBox, appsList, lastFocus, current, copyTimer;

  function build() {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    // A <dialog> opened with showModal, so it also shows above the full-screen live video (itself a dialog)
    sheet = document.createElement('dialog');
    sheet.className = 'chs';
    sheet.innerHTML =
      '<div class="chs__shade" data-chs-close></div>' +
      '<div class="chs__panel" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="chs-title">' +
        '<div class="chs__head"><h2 class="chs__title" id="chs-title">Kongsi</h2>' +
        '<button class="chs__close" type="button" data-chs-close aria-label="Tutup">' + ICON.close + '</button></div>' +
        '<div class="chs__link"><span class="chs__link-icon">' + ICON.link.replace('width="26" height="26"', 'width="20" height="20"') + '</span>' +
        '<span class="chs__url" data-chs-url></span></div>' +
        '<div class="chs__line"></div>' +
        '<ul class="chs__apps" data-chs-apps></ul>' +
      '</div>';
    document.body.appendChild(sheet);
    panel = sheet.querySelector('.chs__panel');
    urlBox = sheet.querySelector('[data-chs-url]');
    appsList = sheet.querySelector('[data-chs-apps]');

    sheet.addEventListener('click', function (event) {
      if (event.target.closest('[data-chs-close]')) close();
    });
    sheet.addEventListener('cancel', function (event) { event.preventDefault(); close(); }); // Esc
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      area.remove();
      if (ok) resolve(); else reject(new Error('copy failed'));
    });
  }

  // "Salin pautan": copies the link; its label says "Disalin ✓" for a moment
  function copy(event) {
    var button = event && event.currentTarget;
    var label = button && button.querySelector('.chs__label');
    var dot = button && button.querySelector('.chs__dot');
    copyText(current.url).then(function () {
      if (!label || !dot) return;
      // Copied: the link icon turns into a tick, then back after a moment
      dot.innerHTML = ICON.done;
      dot.classList.add('is-done');
      label.textContent = 'Disalin';
      button.setAttribute('aria-label', 'Pautan disalin');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(function () {
        dot.innerHTML = ICON.link;
        dot.classList.remove('is-done');
        label.textContent = 'Salin pautan';
        button.removeAttribute('aria-label');
      }, 2200);
    }, function () {
      // Copying is blocked here: select the link so the visitor can copy it themselves
      var range = document.createRange();
      range.selectNodeContents(urlBox);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
  }

  function app(label, color, icon, href, onClick) {
    var li = document.createElement('li');
    var node = document.createElement(href ? 'a' : 'button');
    node.className = 'chs__app';
    if (href) { node.href = href; node.target = '_blank'; node.rel = 'noopener'; }
    else node.type = 'button';
    node.innerHTML = '<span class="chs__dot" style="background:' + color + '">' + icon + '</span><span class="chs__label">' + label + '</span>';
    if (onClick) node.addEventListener('click', onClick);
    if (href) node.addEventListener('click', function () { setTimeout(close, 300); });
    li.appendChild(node);
    appsList.appendChild(li);
  }

  function fillApps() {
    var url = current.url;
    var line = (current.text ? current.text + ' ' : '') + url;
    var u = encodeURIComponent(url);
    appsList.textContent = '';
    app('Salin pautan', '#3b82f6', ICON.link, null, copy);
    app('WhatsApp', '#25d366', ICON.whatsapp, 'https://wa.me/?text=' + encodeURIComponent(line));
    app('Telegram', '#2aabee', ICON.telegram, 'https://t.me/share/url?url=' + u + (current.text ? '&text=' + encodeURIComponent(current.text) : ''));
    app('Facebook', '#1877f2', ICON.facebook, 'https://www.facebook.com/sharer/sharer.php?u=' + u);
    app('X', '#000', ICON.x, 'https://x.com/intent/post?url=' + u + (current.text ? '&text=' + encodeURIComponent(current.text) : ''));
    app('Emel', '#8e8e93', ICON.email, 'mailto:?subject=' + encodeURIComponent(current.title || 'Chez Professional') + '&body=' + encodeURIComponent(line));
    if (navigator.share) {
      app('Lagi', '#e5e5ea;color:#1d1d1f', ICON.more, null, function () {
        navigator.share({ title: current.title, text: current.text, url: url }).catch(function () {});
      });
    }
  }

  function open(options) {
    if (!sheet) build();
    current = {
      title: options && options.title || document.title,
      text: options && options.text || '',
      url: options && options.url || location.origin + location.pathname
    };
    urlBox.textContent = current.url; // the full link
    fillApps();
    lastFocus = document.activeElement;
    if (!sheet.open) sheet.showModal();
    requestAnimationFrame(function () {
      sheet.classList.add('is-open');
      panel.focus({ preventScroll: true }); // the sheet itself, so no focus ring shows on the X
    });
  }

  function close() {
    if (!sheet || !sheet.open || !sheet.classList.contains('is-open')) return;
    sheet.classList.remove('is-open');
    setTimeout(function () { if (!sheet.classList.contains('is-open')) sheet.close(); }, 300);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  window.chezShare = open;
})();
