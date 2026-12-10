/*
 * GET /meta-catalog.csv — the product catalogue for Meta (Commerce Manager > Catalogue > Data feed,
 * scheduled daily). One row per option a buyer can pick (spray-1, spray-2, ...), grouped by product
 * page. The ids are the same as the Meta Pixel sends (ViewContent, AddToCart, Purchase), so catalogue
 * ads and Instagram product tags know which product a visitor looked at or bought.
 */
import { pages, SITE, imageFor, titleFor, product, rm } from './_lib/catalog.js';

const COLUMNS = ['id', 'title', 'description', 'availability', 'condition', 'price', 'sale_price', 'link',
  'image_link', 'brand', 'item_group_id', 'google_product_category', 'shipping'];

function cell(value) {
  const text = String(value == null ? '' : value);
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function catalogRows() {
  const rows = [];
  pages().forEach((page) => {
    page.ids.forEach((id) => {
      const p = product(id);
      if (!p || p.draft) return;
      // one line: some feed readers stumble on line breaks inside a cell
      const description = [p.description].concat(p.highlights || []).join(' • ');
      rows.push({
        id,
        title: titleFor(page, id),
        description,
        availability: 'in stock',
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

export async function onRequestGet() {
  const lines = [COLUMNS.join(',')].concat(catalogRows().map((row) => COLUMNS.map((c) => cell(row[c])).join(',')));
  return new Response(lines.join('\n') + '\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
