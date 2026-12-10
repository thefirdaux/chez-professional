/*
 * Cookie-free visitor counting for the admin analytics.
 * Nothing personal is stored: a visitor is a hash of (day, IP, browser) made with a
 * server secret, so it changes every day and can't be turned back into an IP address.
 */
const encoder = new TextEncoder();

/** The Malaysian calendar date (UTC+8) for a time, as YYYY-MM-DD. */
export function malaysiaDay(ms) {
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const PAGES = {
  '/': 'Home',
  '/index.html': 'Home',
  '/shop': 'Shop',
  '/shop.html': 'Shop',
  '/cart': 'Cart',
  '/cart.html': 'Cart',
  '/checkout': 'Checkout',
  '/checkout.html': 'Checkout',
  '/order-success': 'Thank you',
  '/order-success.html': 'Thank you'
};

/** The page name for a path: the list above, or 'Product' for a shop product page (/shop/<slug>). */
export function pageName(path) {
  const clean = String(path || '').split('?')[0].replace(/\/$/, '') || '/';
  if (PAGES[clean]) return PAGES[clean];
  return /^\/shop\/[a-z0-9-]{1,60}$/.test(clean) ? 'Product' : null;
}

const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp\/|telegram|headless|lighthouse|curl|wget|python|monitor/i;

export function isBot(userAgent) {
  return !userAgent || BOTS.test(userAgent);
}

export function deviceOf(userAgent) {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(userAgent)) return 'Tablet';
  if (/Mobi|iPhone|iPod|Android/i.test(userAgent)) return 'Phone';
  return 'Computer';
}

const NAMED = [
  ['WhatsApp', /whatsapp|wa\.me/i],
  ['TikTok', /tiktok|musical_ly|bytedance/i],
  ['Instagram', /instagram/i],
  ['Facebook', /facebook|fb\.me|\bfb\b|FBAN|FBAV|FB_IAB/i],
  ['Google', /google\./i],
  ['Other search', /bing\.|yahoo\.|duckduckgo|ecosia/i]
];

/** Where the visit came from: a utm_source tag, an in-app browser, or the referring site. */
export function sourceOf({ utm, referrer, userAgent, siteHost }) {
  for (const [name, pattern] of NAMED) if (utm && pattern.test(utm)) return name;
  if (utm) return 'Other';
  for (const [name, pattern] of NAMED.slice(0, 4)) if (pattern.test(userAgent || '')) return name;
  let host = '';
  try { host = referrer ? new URL(referrer).hostname : ''; } catch (e) { host = ''; }
  if (!host) return 'Direct';
  if (host === siteHost || host.endsWith('.' + siteHost.replace(/^www\./, ''))) return 'Internal';
  for (const [name, pattern] of NAMED) if (pattern.test(host)) return name;
  return 'Other websites';
}

export async function visitorId(secret, day, ip, userAgent) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(day + '|' + ip + '|' + userAgent));
  return Array.from(new Uint8Array(sig).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Where a buyer came from, worked out at checkout without cookies: an in-app browser (Facebook,
 * Instagram, TikTok) says so itself; otherwise the first outside source in this visitor's page views
 * today or yesterday (the same day-based visitor id as the page view counter). 'Direct' if none.
 */
export async function orderSource(db, secret, ip, userAgent, siteHost) {
  const own = sourceOf({ utm: '', referrer: '', userAgent, siteHost });
  if (own !== 'Direct' && own !== 'Internal') return own;
  const now = Date.now();
  try {
    for (const at of [now, now - DAY_MS]) {
      const day = malaysiaDay(at);
      const row = await db.prepare("SELECT source FROM page_views WHERE day = ? AND visitor = ? AND source NOT IN ('Direct', 'Internal') ORDER BY at LIMIT 1")
        .bind(day, await visitorId(secret, day, ip, userAgent)).first();
      if (row && row.source) return row.source;
    }
  } catch (error) {
    console.error('Order source', error.message);
  }
  return 'Direct';
}
