/*
 * The admin Products page (signed-in admin only).
 *
 * GET  /api/admin/products?days=7|30|90
 *   stock: what is left of each counted item (see _lib/admin.js), lowStock / outOfStock for the dashboard
 *   products: every product page (built-in and added on this page), drafts included, with its options,
 *             prices, units sold (period and all time), stock and status (active, draft, low, out)
 *
 * POST /api/admin/products { action, ... }
 *   stock   { key, count, low? }              a stock count taken now; later paid orders are taken off it
 *   prices  { changes: { id: { price, was } } } prices in sen; was = crossed-out price, or null for none
 *   status  { slugs: [...], status: 'active' | 'draft' }   draft hides a product from the shop and checkout
 *   save    { product: { slug?, name, cat, image, images?, description, highlights, how, status, options: [...] } }
 *           image = main photo; images = up to 7 more photos for the product page gallery; ml = volume, or empty
 *           adds a product (no slug) or changes one added here before
 *   remove  { slug }                          removes a product added here (orders keep their copy)
 *   launch  { slug, at }                      the planned launch of a draft (a date, or null). It is only a reminder in
 *           Notifications: the product stays hidden until its status is set to active
 *   import  { rows: [{ sku, price, was, status, stock }] }  the Import CSV button, one row per option
 * Every change is saved in the catalogue (_lib/catalog-store.js) and shows on the shop at once.
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { pages } from '../../_lib/catalog.js';
import { loadCatalog, saveCatalog } from '../../_lib/catalog-store.js';
import { readLaunches, saveLaunches } from '../../_lib/launches.js';
import { products } from '../../../products.js';
import { guard, readBody, parseItems, malaysiaMidnight, REAL_PAID, stockItems, bottlesIn, DEFAULT_LOW, stockLevels, readStockCounts, saveStockCounts } from '../../_lib/admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const CATEGORIES = ['spray', 'shampoo', 'mask', 'tonic', 'aqua', 'set', 'other'];
// Category of the built-in pages (shop chips: Keratin Spray, Shampoo, Mask, Hair Tonic, Set)
const BUILT_IN_CAT = { 'keratin-spray': 'spray', 'keratin-shampoo': 'shampoo', 'keratin-mask': 'mask', 'hair-tonic': 'tonic', 'aqua-base': 'aqua' };
const MAX_PRICE = 1000000; // RM 10,000
// A photo uploaded on this page (/api/product-image/<id>) or one of the site's own pictures
const PHOTO_PATH = /^\/(api\/product-image\/[a-z0-9]+|assets\/[\w\-./]+)$/i;

class BadInput extends Error {}

function catOf(page) {
  if (page.added) return page.cat || 'other';
  return BUILT_IN_CAT[page.slug] || (/^combo-/.test(page.slug) ? 'set' : 'other');
}

function imageOf(page) {
  if (page.image) return page.image;
  return page.img ? `/assets/shop/${page.img}.jpg` : `/assets/home/live/${page.ids[0]}.jpg`;
}

/** How many of this option can still be sold from the counted stock, or null if a part isn't counted. */
function unitsLeft(id, levels) {
  const need = bottlesIn(id);
  const keys = Object.keys(need);
  if (!keys.length) return null;
  let least = Infinity;
  let low = false;
  for (const key of keys) {
    const level = levels[key];
    if (!level || level.left === null) return null;
    least = Math.min(least, Math.floor(Math.max(0, level.left) / need[key]));
    if (level.status === 'low') low = true;
  }
  return { left: least, low };
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  await loadCatalog(env, true);

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const since = malaysiaMidnight(malaysiaDay(Date.now() - (days - 1) * DAY_MS));

  const [stock, paid] = await Promise.all([
    stockLevels(env.DB),
    env.DB.prepare(`SELECT paid_at, items FROM orders WHERE ${REAL_PAID}`).all()
  ]);
  const levels = {};
  stock.forEach((s) => { levels[s.key] = s; });

  const byId = {};
  paid.results.forEach((order) => {
    const recent = order.paid_at >= since;
    parseItems(order.items).forEach((line) => {
      const row = byId[line.id] || (byId[line.id] = { qty: 0, sales: 0, qtyAll: 0, salesAll: 0 });
      row.qtyAll += line.qty;
      row.salesAll += line.price * line.qty;
      if (recent) { row.qty += line.qty; row.sales += line.price * line.qty; }
    });
  });

  const launches = await readLaunches(env.DB);
  const catalog = await loadCatalog(env);
  const addedBySlug = {};
  catalog.added.forEach((item) => { addedBySlug[item.slug] = item; });

  const listings = pages(true).map((page) => {
    const extra = addedBySlug[page.slug];
    const options = page.ids.map((id) => {
      const p = products[id];
      const s = byId[id] || { qty: 0, sales: 0, qtyAll: 0, salesAll: 0 };
      const fromAdmin = extra && (extra.options || []).filter((o) => o.id === id)[0];
      return {
        id, size: p.size, price: p.price, was: p.was, draft: Boolean(p.draft),
        units: p.units || null, weight: fromAdmin ? fromAdmin.weight || null : null,
        qty: s.qty, sales: s.sales, qtyAll: s.qtyAll, salesAll: s.salesAll
      };
    });
    const sum = (key) => options.reduce((total, o) => total + o[key], 0);
    const left = unitsLeft(page.ids[0], levels);
    const status = page.draft ? 'draft' : left && left.left <= 0 ? 'out' : left && left.low ? 'low' : 'active';
    return {
      slug: page.slug,
      name: page.name,
      cat: catOf(page),
      image: imageOf(page),
      images: extra && Array.isArray(extra.images) ? extra.images : [],
      ml: extra && extra.ml ? extra.ml : null,
      added: Boolean(page.added),
      status,
      launch: page.draft ? launches[page.slug] || null : null,
      stock: left ? left.left : null,
      stockKeys: Object.keys(bottlesIn(page.ids[0])),
      priceFrom: Math.min.apply(null, options.map((o) => o.price)),
      priceTo: Math.max.apply(null, options.map((o) => o.price)),
      options,
      details: extra ? { description: extra.description || '', highlights: extra.highlights || [], how: extra.how || '' } : null,
      qty: sum('qty'),
      sales: sum('sales'),
      qtyAll: sum('qtyAll'),
      salesAll: sum('salesAll')
    };
  });

  return json({
    days,
    categories: CATEGORIES,
    stock,
    lowStock: stock.filter((s) => s.status === 'low' || s.status === 'out').length,
    outOfStock: stock.filter((s) => s.status === 'out').length,
    products: listings
  });
}

/* ---------- Checks ---------- */

function sen(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 100 || n > MAX_PRICE) throw new BadInput(label + ': enter a price from RM1.00.');
  return n;
}

// Crossed-out price: empty for none; otherwise it must be above the price
function wasPrice(value, price, label) {
  if (value === null || value === undefined || value === '' || Number(value) === 0) return null;
  const n = sen(value, label + ' original price');
  if (n <= price) throw new BadInput(label + ': the original price must be higher than the price, or left empty.');
  return n;
}

function text(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
}

function slugify(name) {
  return text(name, 80).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[_\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'product';
}

/* ---------- Changes ---------- */

function setPrices(catalog, changes) {
  const ids = Object.keys(changes || {});
  if (!ids.length) throw new BadInput('Nothing to change.');
  ids.forEach((id) => {
    if (!products[id]) throw new BadInput('Unknown product option ' + id + '.');
    const label = products[id].name + ' (' + products[id].size + ')';
    const price = sen(changes[id].price, label);
    const was = wasPrice(changes[id].was, price, label);
    // added products keep their prices with the product
    const added = catalog.added.filter((item) => (item.options || []).some((o) => o.id === id))[0];
    if (added) {
      added.options.forEach((o) => { if (o.id === id) { o.price = price; o.was = was; } });
    } else {
      catalog.options[id] = { price, was };
    }
  });
}

function setStatus(catalog, slugs, status) {
  if (!['active', 'draft'].includes(status)) throw new BadInput('Unknown status.');
  const all = pages(true);
  const ids = [];
  (Array.isArray(slugs) ? slugs : []).forEach((slug) => {
    const page = all.filter((p) => p.slug === slug)[0];
    if (!page) throw new BadInput('Unknown product.');
    ids.push(...page.ids);
  });
  if (!ids.length) throw new BadInput('Pick a product first.');
  const drafts = new Set(catalog.drafts);
  ids.forEach((id) => (status === 'draft' ? drafts.add(id) : drafts.delete(id)));
  catalog.drafts = Array.from(drafts);
}

function saveProduct(catalog, input) {
  const name = text(input && input.name, 80);
  if (!name) throw new BadInput('Enter the product name.');
  const cat = CATEGORIES.includes(input.cat) ? input.cat : 'other';
  const image = typeof input.image === 'string' && PHOTO_PATH.test(input.image) ? input.image : '';
  if (!image) throw new BadInput('Add a product photo.');
  const images = (Array.isArray(input.images) ? input.images : [])
    .filter((src) => typeof src === 'string' && PHOTO_PATH.test(src) && src !== image)
    .filter((src, i, all) => all.indexOf(src) === i)
    .slice(0, 7);
  const mlRaw = input.ml === undefined || input.ml === null ? '' : String(input.ml).trim();
  const ml = mlRaw === '' ? null : Number(mlRaw);
  if (ml !== null && !(Number.isInteger(ml) && ml >= 1 && ml <= 5000)) throw new BadInput('Volume (ml) must be a whole number from 1 to 5000, or left empty.');
  const rawOptions = Array.isArray(input.options) ? input.options.slice(0, 6) : [];
  if (!rawOptions.length) throw new BadInput('Add at least one option with a price.');

  const existing = input.slug ? catalog.added.filter((item) => item.slug === input.slug)[0] : null;
  if (input.slug && !existing) throw new BadInput('This product can no longer be found. Reload the page.');

  let slug = existing ? existing.slug : slugify(name);
  if (!existing) {
    const taken = new Set(pages(true).map((p) => p.slug));
    let n = 2;
    const stem = slug;
    while (taken.has(slug) || Object.keys(products).some((id) => id.startsWith(slug + '-'))) slug = stem + '-' + n++;
  }

  const usedIds = new Set(existing ? existing.options.map((o) => o.id) : []);
  let next = 1;
  const options = rawOptions.map((o, i) => {
    const size = text(o && o.size, 60);
    if (!size) throw new BadInput('Option ' + (i + 1) + ': enter what the buyer gets, for example "100ml x 1 botol".');
    const label = name + ' (' + size + ')';
    const price = sen(o.price, label);
    const was = wasPrice(o.was, price, label);
    const units = Math.round(Number(o.units) || 1);
    if (units < 1 || units > 20) throw new BadInput(label + ': units must be 1 to 20.');
    const weight = o.weight === '' || o.weight === null || o.weight === undefined ? null : Number(o.weight);
    if (weight !== null && !(weight > 0 && weight <= 30)) throw new BadInput(label + ': weight must be more than 0 and up to 30 kg.');
    // keep an option's id when it is edited, so old orders and the Meta catalogue still match it
    let id = typeof o.id === 'string' && usedIds.has(o.id) ? o.id : '';
    if (!id) {
      while (products[slug + '-' + next] || usedIds.has(slug + '-' + next)) next++;
      id = slug + '-' + next++;
    }
    usedIds.add(id);
    return { id, size, price, was, units, weight };
  });

  const item = {
    slug, name, cat, image, images, ml,
    description: text(input.description, 1500),
    highlights: (Array.isArray(input.highlights) ? input.highlights : String(input.highlights || '').split('\n'))
      .map((h) => text(h, 160)).filter(Boolean).slice(0, 8),
    how: text(input.how, 800),
    options,
    addedAt: existing ? existing.addedAt : new Date().toISOString()
  };
  if (existing) catalog.added = catalog.added.map((a) => (a.slug === slug ? item : a));
  else catalog.added.push(item);

  // status for all its options; ids that were removed from the product leave the draft list too
  const drafts = new Set(catalog.drafts.filter((id) => !existing || !existing.options.some((o) => o.id === id)));
  if (input.status === 'draft') options.forEach((o) => drafts.add(o.id));
  catalog.drafts = Array.from(drafts);
  return slug;
}

function removeProduct(catalog, slug) {
  const item = catalog.added.filter((a) => a.slug === slug)[0];
  if (!item) throw new BadInput('Only products added on this page can be removed.');
  const ids = new Set(item.options.map((o) => o.id));
  catalog.added = catalog.added.filter((a) => a.slug !== slug);
  catalog.drafts = catalog.drafts.filter((id) => !ids.has(id));
}

async function importRows(env, catalog, rows) {
  if (!Array.isArray(rows) || !rows.length) throw new BadInput('The file has no rows.');
  if (rows.length > 300) throw new BadInput('The file has too many rows (300 at most).');
  const changes = {};
  const drafts = [];
  const actives = [];
  const stock = {};
  const all = pages(true);
  rows.forEach((row, i) => {
    const id = text(row && row.sku, 60);
    if (!products[id]) throw new BadInput('Row ' + (i + 2) + ': unknown SKU "' + id + '".');
    if (row.price !== '' && row.price !== undefined && row.price !== null) changes[id] = { price: row.price, was: row.was };
    const status = text(row.status, 10).toLowerCase();
    if (status && !['active', 'draft'].includes(status)) throw new BadInput('Row ' + (i + 2) + ': status must be active or draft.');
    const page = all.filter((p) => p.ids.includes(id))[0];
    if (status === 'draft' && page) drafts.push(page.slug);
    if (status === 'active' && page) actives.push(page.slug);
    if (row.stock !== '' && row.stock !== undefined && row.stock !== null) {
      const keys = Object.keys(bottlesIn(id));
      if (keys.length !== 1) throw new BadInput('Row ' + (i + 2) + ': stock is counted on the single bottles, not on sets.');
      const count = Number(row.stock) * bottlesIn(id)[keys[0]];
      if (!Number.isInteger(count) || count < 0 || count > 100000) throw new BadInput('Row ' + (i + 2) + ': stock must be a whole number.');
      stock[keys[0]] = count;
    }
  });
  if (Object.keys(changes).length) setPrices(catalog, changes);
  if (actives.length) setStatus(catalog, Array.from(new Set(actives)), 'active');
  if (drafts.length) setStatus(catalog, Array.from(new Set(drafts)), 'draft');
  if (Object.keys(stock).length) {
    const counts = await readStockCounts(env.DB);
    const at = new Date().toISOString();
    Object.keys(stock).forEach((key) => {
      counts[key] = { count: stock[key], low: counts[key] && Number.isFinite(counts[key].low) ? counts[key].low : DEFAULT_LOW, at };
    });
    await saveStockCounts(env.DB, counts);
  }
  return { prices: Object.keys(changes).length, stock: Object.keys(stock).length };
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);

  if (body.action === 'stock') {
    if (!stockItems().some((s) => s.key === body.key)) return json({ error: 'Invalid request.' }, 400);
    const count = Number(body.count);
    const low = body.low === undefined || body.low === '' ? DEFAULT_LOW : Number(body.low);
    if (!Number.isInteger(count) || count < 0 || count > 100000) return json({ error: 'Enter how many are in stock (a whole number).' }, 400);
    if (!Number.isInteger(low) || low < 0 || low > 100000) return json({ error: 'Enter the low stock alert as a whole number.' }, 400);
    const counts = await readStockCounts(env.DB);
    counts[body.key] = { count, low, at: new Date().toISOString() };
    await saveStockCounts(env.DB, counts);
    return json({ ok: true, stock: await stockLevels(env.DB) });
  }

  if (body.action === 'launch') {
    if (!pages(true).some((p) => p.slug === body.slug)) return json({ error: 'Unknown product.' }, 400);
    const at = body.at ? Date.parse(body.at) : null;
    if (body.at && !(at > Date.now() - DAY_MS && at < Date.now() + 2 * 365 * DAY_MS)) return json({ error: 'Choose a launch date from today.' }, 400);
    const launches = await readLaunches(env.DB);
    if (at) launches[body.slug] = new Date(at).toISOString(); else delete launches[body.slug];
    await saveLaunches(env.DB, launches);
    return json({ ok: true });
  }

  // Work on a copy of the latest catalogue; it is only saved if every check passes
  const catalog = JSON.parse(JSON.stringify(await loadCatalog(env, true)));
  try {
    let result = {};
    if (body.action === 'prices') setPrices(catalog, body.changes);
    else if (body.action === 'status') setStatus(catalog, body.slugs, body.status);
    else if (body.action === 'save') result.slug = saveProduct(catalog, body.product || {});
    else if (body.action === 'remove') removeProduct(catalog, body.slug);
    else if (body.action === 'import') result = await importRows(env, catalog, body.rows);
    else return json({ error: 'Invalid request.' }, 400);
    await saveCatalog(env.DB, catalog);
    // on sale (or gone): its launch date is over
    const done = body.action === 'status' && body.status === 'active' ? body.slugs : body.action === 'remove' ? [body.slug] : [];
    if (done.length) {
      const launches = await readLaunches(env.DB);
      if (done.some((slug) => launches[slug])) {
        done.forEach((slug) => { delete launches[slug]; });
        await saveLaunches(env.DB, launches);
      }
    }
    return json(Object.assign({ ok: true }, result));
  } catch (error) {
    if (error instanceof BadInput) {
      // the catalogue in memory may have been touched by a failed check: read it again
      await loadCatalog(env, true);
      return json({ error: error.message }, 400);
    }
    throw error;
  }
}
