/*
 * GET /meta-catalog.csv — the product catalogue for Meta (Commerce Manager > Catalogue > Data feed,
 * scheduled daily). One row per option a buyer can pick (spray-1, spray-2, ...), grouped by product
 * page. The ids are the same as the Meta Pixel sends (ViewContent, AddToCart, Purchase), so catalogue
 * ads and Instagram product tags know which product a visitor looked at or bought.
 * Options switched off on the admin's Meta Catalog tab are left out; availability follows the
 * stock counted on the Products page (an uncounted option is "in stock").
 */
import { pages, SITE, imageFor, titleFor, product, rm } from './_lib/catalog.js';
import { currentCatalog } from './_lib/catalog-store.js';
import { stockLevels, bottlesIn, REAL_PAID, parseItems } from './_lib/admin.js';

const COLUMNS = ['id', 'title', 'description', 'availability', 'condition', 'price', 'sale_price', 'link',
  'image_link', 'brand', 'item_group_id', 'google_product_category', 'shipping', 'custom_label_0'];

// The automatic product set: the options that sold most in the last 7 days (up to 6)
export const BEST_SET = { id: 'best', name: 'Best sellers this week', auto: true };

/** Product sets made on the admin Marketing > Catalog tab: [{ id, name, ids, on }]. */
export function productSets() {
  const sets = (currentCatalog().meta || {}).sets;
  return Array.isArray(sets) ? sets.filter((s) => s && s.id && s.name && Array.isArray(s.ids)) : [];
}

/** The option ids that sold most in the last 7 days (paid, real orders). */
export async function bestSellerIds(db) {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { results } = await db.prepare(`SELECT items FROM orders WHERE ${REAL_PAID} AND paid_at >= ?`).bind(since).all();
  const units = {};
  results.forEach((o) => parseItems(o.items).forEach((l) => { units[l.id] = (units[l.id] || 0) + (l.qty || 0); }));
  return Object.keys(units).filter((id) => product(id)).sort((a, b) => units[b] - units[a]).slice(0, 6);
}

/** custom_label_0 for one option: the names of the switched-on sets it is in (Meta filters on this). */
function setLabel(id, best) {
  const names = [];
  if (best && best.includes(id)) names.push(BEST_SET.name);
  productSets().forEach((s) => { if (s.on !== false && s.ids.includes(id)) names.push(s.name); });
  return names.join(', ').slice(0, 100);
}

function cell(value) {
  const text = String(value == null ? '' : value);
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/** Options the admin left out of the feed. */
export function feedOff() {
  const off = (currentCatalog().meta || {}).off;
  return Array.isArray(off) ? off : [];
}

/** How many of each option can be sold now ({ id: n }); options with an uncounted bottle are left out. */
export async function unitsLeftById(db) {
  const levels = {};
  (await stockLevels(db)).forEach((s) => { levels[s.key] = s; });
  const left = {};
  pages().forEach((page) => page.ids.forEach((id) => {
    const need = bottlesIn(id);
    const keys = Object.keys(need);
    if (!keys.length || keys.some((k) => !levels[k] || levels[k].left === null)) return;
    left[id] = Math.min.apply(null, keys.map((k) => Math.floor(Math.max(0, levels[k].left) / need[k])));
  }));
  return left;
}

/**
 * The feed rows. `left` is unitsLeftById(); `all` keeps the options switched off (marked off: true);
 * `best` is bestSellerIds() for the product set label.
 */
export function catalogRows(left, all, best) {
  const rows = [];
  const off = feedOff();
  pages().forEach((page) => {
    page.ids.forEach((id) => {
      const p = product(id);
      if (!p || p.draft) return;
      if (!all && off.includes(id)) return;
      // one line: some feed readers stumble on line breaks inside a cell
      const description = [p.description].concat(p.highlights || []).join(' • ');
      rows.push({
        id,
        title: titleFor(page, id),
        description,
        availability: left && left[id] === 0 ? 'out of stock' : 'in stock',
        off: off.includes(id),
        condition: 'new',
        // Meta: `price` is the normal price, `sale_price` the price paid now
        price: rm(p.was || p.price) + ' MYR',
        sale_price: p.was ? rm(p.price) + ' MYR' : '',
        link: `${SITE}/shop/${page.slug}`,
        image_link: SITE + imageFor(page, id),
        brand: 'Chez Professional',
        item_group_id: page.slug,
        google_product_category: 'Health & Beauty > Personal Care > Hair Care',
        shipping: 'MY::Standard:6.00 MYR',
        custom_label_0: setLabel(id, best)
      });
    });
  });
  return rows;
}

export async function onRequestGet({ env }) {
  let left = null;
  let best = null;
  try {
    if (env && env.DB) [left, best] = await Promise.all([unitsLeftById(env.DB), bestSellerIds(env.DB)]);
  } catch (error) {
    console.error('Feed stock', error.message);
  }
  const lines = [COLUMNS.join(',')].concat(catalogRows(left, false, best).map((row) => COLUMNS.map((c) => cell(row[c])).join(',')));
  return new Response(lines.join('\n') + '\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
