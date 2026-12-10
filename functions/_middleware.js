/*
 * Runs before every request.
 * 1. API calls and pages: loads the admin's catalogue changes (prices, drafts, added products) so
 *    every price the server works out matches the admin (see _lib/catalog-store.js).
 * 2. Shop pages (HTML): writes those changes into the page as window.CHEZ_CATALOG before any script
 *    runs (products.js applies it), and updates prices written in the page text, marked
 *    data-cp="spray-1 price int" (see priceText in _lib/catalog.js).
 *    Postage written in the text is marked data-cs (see shipText), from the admin Shipping page.
 *    These pages are always fetched fresh, so a price change shows on the next visit.
 */
import { loadCatalog, currentCatalog } from './_lib/catalog-store.js';
import { priceText, shipText } from './_lib/catalog.js';

function isPage(path) {
  if (path.startsWith('/admin') || path.startsWith('/api/')) return false;
  return !/\.[a-z0-9]+$/i.test(path) || /\.html$/i.test(path);
}

// JSON that is safe inside <script>
function scriptJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const path = new URL(request.url).pathname;
  const page = request.method === 'GET' && isPage(path);
  const needsCatalog = page || path.startsWith('/api/') || path === '/meta-catalog.csv';

  if (needsCatalog) {
    try {
      await loadCatalog(env);
    } catch (error) {
      console.error('Catalog not loaded', error);
    }
  }
  if (!page) return next();

  // Ask for the whole page (no "not changed" answer), because the prices in it may have changed
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const response = await next(new Request(request, { headers }));
  if (!(response.headers.get('Content-Type') || '').includes('text/html')) return response;

  const out = new Response(response.body, response);
  out.headers.delete('ETag');
  out.headers.delete('Last-Modified');
  out.headers.set('Cache-Control', 'no-cache');
  const catalog = currentCatalog();
  return new HTMLRewriter()
    .on('head', {
      element(el) {
        el.prepend(`<script>window.CHEZ_CATALOG=${scriptJson(catalog)};</script>`, { html: true });
      }
    })
    .on('[data-cs]', {
      element(el) {
        const text = shipText(el.getAttribute('data-cs'));
        if (text === '') el.remove();
        else if (text !== null) {
          el.setInnerContent(text);
          el.removeAttribute('hidden');
        }
      }
    })
    // "Pos RM6 ke Semenanjung" in the search and share descriptions
    .on('meta[name="description"], meta[property="og:description"]', {
      element(el) {
        const content = el.getAttribute('content') || '';
        if (/Pos RM\d/.test(content)) el.setAttribute('content', content.replace(/Pos RM\d+(\.\d\d)?/, 'Pos ' + shipText('west int')));
      }
    })
    .on('[data-cp]', {
      element(el) {
        const text = priceText(el.getAttribute('data-cp'));
        if (text !== null) el.setInnerContent(text, { html: true });
      }
    })
    .transform(out);
}
