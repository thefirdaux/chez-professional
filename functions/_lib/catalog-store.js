/*
 * The admin's changes to the catalogue (prices, drafts, added products) and postage (Shipping page), kept in the settings table
 * under 'catalog' and applied to products.js with applyCatalog (see the note there).
 *
 * functions/_middleware.js calls loadCatalog before every API call and every page, so checkout,
 * postage, the Meta feed, product pages and the admin all see the same prices. The copy read is
 * reused for up to 10 seconds per server instance; saving updates it at once.
 */
import { applyCatalog } from '../../products.js';
import { applyPickup } from './easyparcel.js';

const KEY = 'catalog';
// The RM1.00 payment fee moved into the prices (December 2026). Prices saved before that are RM1.00 higher
// when read; once saved again the catalogue carries feeInPrice, so they are never raised twice.
const FEE_IN_PRICE = 100;
const TTL_MS = 10 * 1000;

let current = empty();
let currentRaw = '';
let readAt = 0;

export function empty() {
  return { feeInPrice: true, options: {}, drafts: [], added: [], shipping: {}, vouchers: null, payments: {}, meta: {}, tracking: {} };
}

/** A copy of an option's saved prices with `sen` added to the price. */
const raised = (o, sen) => (o && o.price > 0 ? Object.assign({}, o, { price: o.price + sen }) : o);

function parse(raw) {
  try {
    const cat = raw ? JSON.parse(raw) : {};
    const sen = cat.feeInPrice ? 0 : FEE_IN_PRICE;
    const options = {};
    if (cat.options && typeof cat.options === 'object') Object.keys(cat.options).forEach((id) => { options[id] = raised(cat.options[id], sen); });
    return {
      feeInPrice: true,
      options,
      drafts: Array.isArray(cat.drafts) ? cat.drafts : [],
      added: (Array.isArray(cat.added) ? cat.added : []).map((item) => (item && Array.isArray(item.options)
        ? Object.assign({}, item, { options: item.options.map((o) => raised(o, sen)) }) : item)),
      // postage rates, free-postage amounts and couriers switched off (admin Shipping page)
      shipping: cat.shipping && typeof cat.shipping === 'object' ? cat.shipping : {},
      // voucher codes (admin Marketing page); null until saved once, then products.js's list is replaced
      vouchers: cat.vouchers && typeof cat.vouchers === 'object' ? cat.vouchers : null,
      // payment options hidden at checkout (admin Settings > Payments): { off: ['atome'] }
      payments: cat.payments && typeof cat.payments === 'object' ? cat.payments : {},
      // Meta catalogue (admin Products > Meta Catalog): { off: ['tonic-3'] } options left out of the feed
      meta: cat.meta && typeof cat.meta === 'object' ? cat.meta : {},
      // Settings > Pixel & tracking: { visits: false } stops the built-in visitor counting
      tracking: cat.tracking && typeof cat.tracking === 'object' ? cat.tracking : {}
    };
  } catch (e) {
    console.error('Bad catalog setting', e);
    return empty();
  }
}

/** The catalogue as it is now (already applied to products.js). */
export function currentCatalog() {
  return current;
}

/** Reads the admin's changes and applies them. `fresh` skips the 10-second copy. */
export async function loadCatalog(env, fresh) {
  if (!env || !env.DB) return current;
  if (!fresh && readAt && Date.now() - readAt < TTL_MS) return current;
  let row = null;
  try {
    row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first();
  } catch (e) {
    // no settings table yet (new database): nothing has been changed
  }
  const raw = row ? row.value : '';
  readAt = Date.now();
  if (raw !== currentRaw) {
    currentRaw = raw;
    current = parse(raw);
    applyCatalog(current);
    applyPickup(current.shipping.pickup);
  }
  return current;
}

export async function saveCatalog(db, catalog) {
  const raw = JSON.stringify(catalog);
  await db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(KEY, raw, new Date().toISOString())
    .run();
  currentRaw = raw;
  current = parse(raw);
  readAt = Date.now();
  applyCatalog(current);
  applyPickup(current.shipping.pickup);
  return current;
}
