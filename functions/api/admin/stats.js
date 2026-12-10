/*
 * GET /api/admin/stats?days=7|14|21|30|90|month   visitors, sources, sales and top products for the admin.
 * Days are Malaysian calendar days. Test payments are left out of the sales figures.
 * `previous` has the same totals for the period just before (the dashboard's +/- percentages).
 * days=month is this calendar month so far, compared with the same days of last month.
 */
import { ensureSchema, isConfigured } from '../../_lib/orders.js';
import { requireAdmin } from '../../_lib/access.js';
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function onRequestGet({ request, env }) {
  if (!isConfigured(env)) return json({ error: 'Orders are not set up yet.' }, 503);
  const admin = await requireAdmin(request, env);
  if (admin.error) return json({ error: admin.error }, admin.status);
  await ensureSchema(env.DB);

  const param = new URL(request.url).searchParams.get('days');
  const isMonth = param === 'month';
  const now = Date.now();
  const today = malaysiaDay(now);
  const requested = Number(param);
  const days = isMonth ? Number(today.slice(8, 10)) : [7, 14, 21, 30, 90].includes(requested) ? requested : 30;
  const dayList = [];
  for (let i = days - 1; i >= 0; i--) dayList.push(malaysiaDay(now - i * DAY_MS));
  const since = dayList[0];
  // Midnight in Malaysia (UTC+8) at the start of the first day, as an ISO time in UTC
  const sinceIso = new Date(Date.parse(since + 'T00:00:00Z') - 8 * 60 * 60 * 1000).toISOString();

  // The period before: the same number of days just before, or for a month the 1st of last month up to the same date
  let prevSince = malaysiaDay(now - (2 * days - 1) * DAY_MS);
  let prevUntil = since;
  if (isMonth) {
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    prevSince = py + '-' + String(pm).padStart(2, '0') + '-01';
    prevUntil = malaysiaDay(Date.parse(prevSince + 'T00:00:00Z') + Math.min(days, lastDay) * DAY_MS);
  }
  const prevSinceIso = new Date(Date.parse(prevSince + 'T00:00:00Z') - 8 * 60 * 60 * 1000).toISOString();
  const prevUntilIso = new Date(Date.parse(prevUntil + 'T00:00:00Z') - 8 * 60 * 60 * 1000).toISOString();

  const db = env.DB;
  const [prevVisits, prevPaid] = await Promise.all([
    db.prepare('SELECT COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND day < ?').bind(prevSince, prevUntil).first(),
    db.prepare("SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales FROM orders WHERE status = 'paid' AND (is_test IS NULL OR is_test = 0) AND deleted_at IS NULL AND paid_at >= ? AND paid_at < ?").bind(prevSinceIso, prevUntilIso).first()
  ]);
  const [daily, totals, sources, devices, pages, checkout, cart, paid] = await Promise.all([
    db.prepare('SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? GROUP BY day').bind(since).all(),
    db.prepare('SELECT COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ?').bind(since).first(),
    db.prepare("SELECT source AS name, COUNT(DISTINCT visitor) AS count FROM page_views WHERE day >= ? AND source != 'Internal' GROUP BY source ORDER BY count DESC").bind(since).all(),
    db.prepare('SELECT device AS name, COUNT(DISTINCT visitor) AS count FROM page_views WHERE day >= ? GROUP BY device ORDER BY count DESC').bind(since).all(),
    db.prepare('SELECT path AS name, COUNT(*) AS count FROM page_views WHERE day >= ? GROUP BY path ORDER BY count DESC').bind(since).all(),
    db.prepare("SELECT COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND path = 'Checkout'").bind(since).first(),
    // Add to cart: opened the cart or went straight to checkout (cart views are counted from 10 Dec 2026)
    db.prepare("SELECT COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND path IN ('Cart', 'Checkout')").bind(since).first(),
    db.prepare("SELECT paid_at, total, items FROM orders WHERE status = 'paid' AND (is_test IS NULL OR is_test = 0) AND deleted_at IS NULL AND paid_at >= ?").bind(sinceIso).all()
  ]);

  const byDay = {};
  dayList.forEach((day) => { byDay[day] = { day, visitors: 0, views: 0, orders: 0, sales: 0 }; });
  daily.results.forEach((row) => { if (byDay[row.day]) Object.assign(byDay[row.day], { visitors: row.visitors, views: row.views }); });

  const products = {};
  let orders = 0;
  let sales = 0;
  paid.results.forEach((order) => {
    const day = malaysiaDay(Date.parse(order.paid_at));
    if (byDay[day]) { byDay[day].orders += 1; byDay[day].sales += order.total; }
    orders += 1;
    sales += order.total;
    let items = [];
    try { items = JSON.parse(order.items); } catch (e) { /* skip unreadable */ }
    items.forEach((item) => {
      const key = item.id || item.name;
      const p = products[key] || (products[key] = { id: item.id || null, name: item.name, size: item.size, qty: 0, sales: 0 });
      p.qty += item.qty;
      p.sales += item.price * item.qty;
    });
  });

  const visitors = (totals && totals.visitors) || 0;
  return json({
    days,
    range: isMonth ? 'month' : String(days),
    since,
    daily: dayList.map((day) => byDay[day]),
    totals: {
      visitors,
      views: (totals && totals.views) || 0,
      checkoutVisitors: (checkout && checkout.visitors) || 0,
      cartVisitors: (cart && cart.visitors) || 0,
      orders,
      sales,
      averageOrder: orders ? Math.round(sales / orders) : 0,
      conversion: visitors ? orders / visitors : 0
    },
    previous: {
      visitors: (prevVisits && prevVisits.visitors) || 0,
      orders: (prevPaid && prevPaid.orders) || 0,
      sales: (prevPaid && prevPaid.sales) || 0
    },
    sources: sources.results,
    devices: devices.results,
    pages: pages.results,
    products: Object.values(products).sort((a, b) => b.qty - a.qty || b.sales - a.sales).slice(0, 10)
  });
}
