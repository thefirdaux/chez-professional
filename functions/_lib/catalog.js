/*
 * The shop's product pages for the server: the Meta catalogue feed (/meta-catalog.csv) and the
 * share preview of each product page (/shop/<name>). Prices, names and descriptions come from
 * products.js; the page list below must match the items in shop-data.js (slug, name, variants).
 * Products added on the admin Products page are added to the list by pages(); drafts are left out.
 */
import { products, shipping } from '../../products.js';
import { currentCatalog } from './catalog-store.js';

export const SITE = 'https://www.chezprofessional.com';

// The shop's own product pages, as built (before the admin's changes)
export const PAGES = [
  { slug: 'keratin-spray', name: 'Leave In Keratin Spray 135ml', ids: ['spray-1', 'spray-2', 'spray-3'] },
  { slug: 'keratin-shampoo', name: 'Keratin Treatment Shampoo 280ml', ids: ['shampoo-1', 'shampoo-2', 'shampoo-3'] },
  { slug: 'keratin-mask', name: 'Keratin Treatment Mask 280ml', ids: ['mask-1', 'mask-2', 'mask-3'] },
  { slug: 'hair-tonic', name: 'Root Booster Hair Tonic 135ml', ids: ['tonic-1', 'tonic-2', 'tonic-3'] },
  { slug: 'aqua-base', name: 'Aqua Base Styling Hydration', ids: ['aqua-1', 'aqua-2', 'aqua-3'], img: 'aqua' },
  { slug: 'combo-keratin', name: '[Combo 1] Keratin Treatment Set', ids: ['keratin-set'], img: 'set-keratin' },
  { slug: 'combo-scalp', name: '[Combo 2] Scalp Treatment Set', ids: ['scalp-set'], img: 'set-scalp' },
  { slug: 'combo-full', name: '[Combo 3] 4 Routine Treatment Set', ids: ['full-set'], img: 'set-full' }
];

/**
 * Every product page with the admin's changes: built-in pages, then the ones added on the admin
 * Products page (each with `image`, `cat` and `added: true`). A page is a draft when all its options are.
 * Drafts are left out unless `withDrafts`.
 */
export function pages(withDrafts) {
  const added = currentCatalog().added.map((item) => ({
    slug: item.slug, name: item.name, cat: item.cat || 'other', image: item.image || null, added: true,
    ids: (item.options || []).map((o) => o.id).filter((id) => products[id])
  })).filter((page) => page.ids.length);
  return PAGES.concat(added)
    .map((page) => Object.assign({}, page, { draft: page.ids.every((id) => !products[id] || products[id].draft) }))
    .filter((page) => withDrafts || !page.draft);
}

export function pageBySlug(slug, withDrafts) {
  return pages(withDrafts).filter((p) => p.slug === slug)[0] || null;
}

// The picture of one option: the 1/2/3 bottle shots (1024 x 1024), otherwise the shop photo (600 x 600),
// or for products added on the admin page, the photo uploaded there
export function imageFor(page, id) {
  if (page.image) return page.image;
  if (/^(spray|shampoo|mask|tonic)-[123]$/.test(id)) return `/assets/home/live/${id}-large.jpg`;
  return `/assets/shop/${page.img}.jpg`;
}

// "Leave In Keratin Spray 135ml (2 botol)"; sets keep their own name
export function titleFor(page, id) {
  const p = products[id];
  if (p.combo || page.ids.length === 1) return page.name;
  const count = p.size.split(' x ')[1] || p.size;
  return `${page.name} (${count})`;
}

export function product(id) {
  return products[id];
}

export function rm(sen) {
  return (sen / 100).toFixed(2);
}

/**
 * Text for a price written into a page (data-cp="<ids> <what> <style>", see functions/_middleware.js):
 *   ids    one or more option ids, comma separated (spray-1 or keratin-set,scalp-set,full-set)
 *   what   price | was (crossed-out price) | save (was - price) | maxsave (biggest saving of the ids)
 *   style  int "RM39" (RM39.50 when not whole) | dec "RM39.00" | sp "RM 39.00" | big "<small>RM</small>162<i>.</i><small>00</small>"
 * Returns null when it can't be worked out (unknown id, no crossed-out price), so the page keeps its own text.
 */
export function priceText(spec) {
  const [idList, what, style] = String(spec || '').trim().split(/\s+/);
  const ids = String(idList || '').split(',').filter(Boolean);
  if (!ids.length || ids.some((id) => !products[id])) return null;
  const saving = (p) => (p.was ? p.was - p.price : 0);
  let sen;
  if (what === 'price') sen = products[ids[0]].price;
  else if (what === 'was') sen = products[ids[0]].was;
  else if (what === 'save') sen = saving(products[ids[0]]);
  else if (what === 'maxsave') sen = Math.max(...ids.map((id) => saving(products[id])));
  if (!(sen > 0)) return null;
  const whole = Math.floor(sen / 100);
  const cents = String(sen % 100).padStart(2, '0');
  if (style === 'big') return `<small>RM</small>${whole}<i>.</i><small>${cents}</small>`;
  if (style === 'sp') return `RM ${whole}.${cents}`;
  if (style === 'dec') return `RM${whole}.${cents}`;
  return cents === '00' ? `RM${whole}` : `RM${whole}.${cents}`;
}

function rmText(sen, style) {
  const whole = Math.floor(sen / 100);
  const cents = String(sen % 100).padStart(2, '0');
  if (style === 'sp') return `RM ${whole}${cents === '00' ? '' : '.' + cents}`;
  if (style === 'dec') return `RM${whole}.${cents}`;
  return cents === '00' ? `RM${whole}` : `RM${whole}.${cents}`;
}

/**
 * Postage written in page text, marked data-cs="<spec>", from the admin Shipping page (plain text).
 *   west|east|labuan [int|dec|sp]  the zone's flat fee, e.g. "RM6"
 *   eastline                       "RM15 Sabah, Sarawak & Labuan", or each with its own fee when they differ
 *   eastzones                      "Sabah, Sarawak & Labuan" or "Sabah & Sarawak" (when Labuan has its own fee)
 *   labuanline                     "Labuan : RM10.00 setiap pesanan." when Labuan has its own fee, else ''
 *   freeline                       a sentence on free postage, or '' when there is none (the element is removed)
 */
export function shipText(spec) {
  const [what, style] = String(spec || '').trim().split(/\s+/);
  const flat = shipping.flat;
  if (what === 'west' || what === 'east' || what === 'labuan') return rmText(flat[what], style);
  const same = flat.labuan === flat.east;
  if (what === 'eastline') {
    return same ? `${rmText(flat.east, style)} Sabah, Sarawak & Labuan` : `${rmText(flat.east, style)} Sabah & Sarawak · ${rmText(flat.labuan, style)} Labuan`;
  }
  if (what === 'labuanline') return same ? '' : `Labuan : ${rmText(flat.labuan, 'dec')} setiap pesanan.`;
  if (what === 'eastzones') return same ? 'Sabah, Sarawak & Labuan' : 'Sabah & Sarawak';
  if (what === 'freeline') {
    const names = { west: 'Semenanjung', east: 'Sabah & Sarawak', labuan: 'Labuan' };
    const parts = ['west', 'east', 'labuan'].filter((z) => shipping.free[z] != null).map((z) => `${names[z]} untuk belian ${rmText(shipping.free[z], 'int')} ke atas`);
    return parts.length ? 'Pos percuma: ' + parts.join(', ') + '.' : '';
  }
  return null;
}
