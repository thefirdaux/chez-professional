/*
 * GET  /api/admin/products?days=7|30|90   (signed-in admin only)
 *   stock: bottles left of each item (see _lib/admin.js), lowStock / outOfStock counts for the dashboard
 *   products: every shop listing with its options, prices (from products.js), units sold and sales in the
 *             period and all time (real paid orders only)
 * POST /api/admin/products { action: 'stock', key, count, low? }
 *   records a stock count taken now; later paid orders are taken off it
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { PAGES } from '../../_lib/catalog.js';
import { products } from '../../../products.js';
import { guard, readBody, parseItems, malaysiaMidnight, REAL_PAID, STOCK_ITEMS, DEFAULT_LOW, stockLevels, readStockCounts, saveStockCounts } from '../../_lib/admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const since = malaysiaMidnight(malaysiaDay(Date.now() - (days - 1) * DAY_MS));

  const [stock, paid] = await Promise.all([
    stockLevels(env.DB),
    env.DB.prepare(`SELECT paid_at, items FROM orders WHERE ${REAL_PAID}`).all()
  ]);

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

  const listings = PAGES.map((page) => {
    const options = page.ids.map((id) => {
      const p = products[id];
      const s = byId[id] || { qty: 0, sales: 0, qtyAll: 0, salesAll: 0 };
      return { id, size: p.size, price: p.price, was: p.was, qty: s.qty, sales: s.sales, qtyAll: s.qtyAll, salesAll: s.salesAll };
    });
    const sum = (key) => options.reduce((total, o) => total + o[key], 0);
    return {
      slug: page.slug,
      name: page.name,
      image: page.img ? `/assets/shop/${page.img}.jpg` : `/assets/home/live/${page.ids[0]}.jpg`,
      priceFrom: Math.min.apply(null, options.map((o) => o.price)),
      options,
      qty: sum('qty'),
      sales: sum('sales'),
      qtyAll: sum('qtyAll'),
      salesAll: sum('salesAll')
    };
  });

  return json({
    days,
    stock,
    lowStock: stock.filter((s) => s.status === 'low' || s.status === 'out').length,
    outOfStock: stock.filter((s) => s.status === 'out').length,
    products: listings
  });
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  if (!body || body.action !== 'stock' || !STOCK_ITEMS.some((s) => s.key === body.key)) return json({ error: 'Invalid request.' }, 400);
  const count = Number(body.count);
  const low = body.low === undefined || body.low === '' ? DEFAULT_LOW : Number(body.low);
  if (!Number.isInteger(count) || count < 0 || count > 100000) return json({ error: 'Enter how many are in stock (a whole number).' }, 400);
  if (!Number.isInteger(low) || low < 0 || low > 100000) return json({ error: 'Enter the low stock alert as a whole number.' }, 400);

  const counts = await readStockCounts(env.DB);
  counts[body.key] = { count, low, at: new Date().toISOString() };
  await saveStockCounts(env.DB, counts);
  return json({ ok: true, stock: await stockLevels(env.DB) });
}
