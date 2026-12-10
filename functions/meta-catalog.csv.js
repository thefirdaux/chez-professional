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
import { stockLevels, bottlesIn } from './_lib/admin.js';

const COLUMNS = ['id', 'title', 'description', 'availability', 'condition', 'price', 'sale_price', 'link',
  'image_link', 'brand', 'item_group_id', 'google_product_category', 'shipping'];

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

/** The feed rows. `left` is unitsLeftById(); `all` keeps the options switched off (marked off: true). */
export function catalogRows(left, all) {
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
        shipping: 'MY::Standard:6.00 MYR'
      });
    });
  });
  return rows;
}

export async function onRequestGet({ env }) {
  let left = null;
  try {
    if (env && env.DB) left = await unitsLeftById(env.DB);
  } catch (error) {
    console.error('Feed stock', error.message);
  }
  const lines = [COLUMNS.join(',')].concat(catalogRows(left).map((row) => COLUMNS.map((c) => cell(row[c])).join(',')));
  return new Response(lines.join('\n') + '\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
