/*
 * The shop's product pages for the server: the Meta catalogue feed (/meta-catalog.csv) and the
 * share preview of each product page (/shop/<name>). Prices, names and descriptions come from
 * products.js; the page list below must match the items in shop-data.js (slug, name, variants).
 */
import { products } from '../../products.js';

export const SITE = 'https://www.chezprofessional.com';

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

export function pageBySlug(slug) {
  return PAGES.filter((p) => p.slug === slug)[0] || null;
}

// The picture of one option: the 1/2/3 bottle shots (1024 x 1024), otherwise the shop photo (600 x 600)
export function imageFor(page, id) {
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
