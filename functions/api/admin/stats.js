/*
 * GET /api/admin/stats?days=7|14|21|30|90|month   visitors, sources, sales and top products for the admin.
 * Days are Malaysian calendar days. Test payments are left out of the sales figures.
 * `previous` has the same totals for the period just before (the dashboard's +/- percentages).
 * `breakdown` takes the period's sales down to what is left after CHIP's fees, EasyParcel's fees, vouchers and refunds.
 * days=month is this calendar month so far, compared with the same days of last month.
 */
import { ensureSchema, isConfigured } from '../../_lib/orders.js';
import { requireAdmin } from '../../_lib/access.js';
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { fillPaymentInfo } from './finance.js';
import { visitRows, totalsBy, sumOf, stepCounts } from '../../_lib/visit-stats.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Sales with postage and before vouchers, less CHIP's fees, EasyParcel's fees, vouchers and refunds paid back (sen).
 * A fee that is not known yet (CHIP not asked, parcel not booked) is left out; `known` says how many orders have one.
 */
function salesBreakdown(paid, refunds) {
  const add = (list, of) => list.reduce((sum, row) => sum + (Number(of(row)) || 0), 0);
  const chip = paid.filter((o) => o.chip_fee != null);
  const courier = paid.filter((o) => o.ep_price != null);
  const ids = new Set(paid.map((o) => o.id));
  const back = refunds.filter((r) => ids.has(r.order_id));
  const b = {
    orders: paid.length,
    gross: add(paid, (o) => o.total) + add(paid, (o) => o.discount),
    chip: { known: chip.length, amount: add(chip, (o) => o.chip_fee) },
    courier: { known: courier.length, amount: add(courier, (o) => o.ep_price) },
    vouchers: { orders: paid.filter((o) => o.voucher).length, amount: add(paid, (o) => o.discount) },
    refunds: { orders: new Set(back.map((r) => r.order_id)).size, amount: add(back, (r) => r.amount) }
  };
  b.net = b.gross - b.chip.amount - b.courier.amount - b.vouchers.amount - b.refunds.amount;
  return b;
}

export async function onRequestGet({ request, env, waitUntil }) {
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
  // Visits per day, counted once per finished day (_lib/visit-stats.js), for this period and the one before
  const [allRows, prevPaid, paid, steps, refunds] = await Promise.all([
    visitRows(db, prevSince < since ? prevSince : since),
    db.prepare("SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales FROM orders WHERE status = 'paid' AND (is_test IS NULL OR is_test = 0) AND deleted_at IS NULL AND paid_at >= ? AND paid_at < ?").bind(prevSinceIso, prevUntilIso).first(),
    db.prepare("SELECT id, status, is_test, paid_at, total, items, voucher, discount, ep_price, chip_fee, chip_method, chip_purchase_id FROM orders WHERE status = 'paid' AND (is_test IS NULL OR is_test = 0) AND deleted_at IS NULL AND paid_at >= ?").bind(sinceIso).all(),
    stepCounts(db, since),
    db.prepare("SELECT order_id, amount FROM refunds WHERE status = 'refunded'").all()
  ]);
  // Paid orders whose CHIP fee was never read: ask CHIP for a few after answering, so the next visit has them
  if (waitUntil) waitUntil(fillPaymentInfo(env, paid.results.map((o) => Object.assign({}, o))).catch((error) => console.error('CHIP fees', error.message)));
  const rows = allRows.filter((r) => r.day >= since);
  const prevVisits = sumOf(allRows.filter((r) => r.day >= prevSince && r.day < prevUntil), 'all');
  const totals = sumOf(rows, 'all');
  const checkout = sumOf(rows, 'path', 'Checkout');
  // Add to cart: opened the cart or went straight to checkout (cart views are counted from 10 Dec 2026)
  const cart = sumOf(rows, 'cart');
  const sources = totalsBy(rows, 'source', ['Internal']).map((r) => ({ name: r.name, count: r.visitors }));
  const devices = totalsBy(rows, 'device').map((r) => ({ name: r.name, count: r.visitors }));
  const pages = totalsBy(rows, 'path').map((r) => ({ name: r.name, count: r.views })).sort((a, b) => b.count - a.count);
  const daily = { results: rows.filter((r) => r.kind === 'all').map((r) => ({ day: r.day, views: r.views, visitors: r.visitors })) };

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
      payVisitors: steps.pay,
      gatewayVisitors: steps.gateway,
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
    breakdown: salesBreakdown(paid.results, refunds.results),
    sources,
    devices,
    pages,
    products: Object.values(products).sort((a, b) => b.qty - a.qty || b.sales - a.sales).slice(0, 10)
  });
}
