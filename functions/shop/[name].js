/*
 * /shop/<name> — a product page. Serves shop-product.html (filled in the browser by produk.js) with
 * the product's own title, description, picture and price in the page head, so a shared link
 * (WhatsApp, Facebook, Instagram, Telegram) shows that product, and Meta can match the page to
 * its catalogue item.
 */
import { pageBySlug, SITE, imageFor, product, rm } from '../_lib/catalog.js';

function attr(text) {
  return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  if (url.pathname.endsWith('/')) return Response.redirect(url.origin + url.pathname.replace(/\/+$/, '') + url.search, 301);
  const page = await env.ASSETS.fetch(new URL('/shop-product', url));
  const item = pageBySlug(String(params.name || ''));
  if (!item || !page.ok) return page; // unknown name: produk.js sends the visitor to /shop

  const id = item.ids[0];
  const p = product(id);
  const title = `${item.name} | Kedai Rasmi Chez Professional`;
  const description = p.description;
  const image = SITE + imageFor(item, id);
  const link = `${SITE}/shop/${item.slug}`;
  const tags = [
    `<meta property="og:title" content="${attr(item.name)}">`,
    `<meta property="og:description" content="${attr(description)}">`,
    `<meta property="og:url" content="${attr(link)}">`,
    `<meta property="og:image" content="${attr(image)}">`,
    `<meta property="product:price:amount" content="${rm(p.price)}">`,
    `<meta property="product:price:currency" content="MYR">`,
    `<meta property="product:availability" content="in stock">`,
    `<meta property="product:brand" content="Chez Professional">`,
    `<meta property="product:retailer_item_id" content="${attr(id)}">`,
    `<link rel="canonical" href="${attr(link)}">`
  ].join('\n  ');

  return new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', { element(el) { el.setAttribute('content', description); } })
    .on('meta[property="og:image"]', { element(el) { el.remove(); } })
    .on('head', { element(el) { el.append('\n  ' + tags + '\n', { html: true }); } })
    .transform(page);
}
