/*
 * GET /api/admin/customers   (signed-in admin only)
 * Buyers grouped by phone number (or email when there is no phone), from real paid orders:
 * latest name and address state, number of orders, total spent, first and last order,
 * a tag (VIP, New or Regular), the last 5 orders with where they are, the share refunded and
 * the products bought most.
 *   VIP: 3 or more orders, or RM300 or more in all. New: one order, in the last 30 days.
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { guard, malaysiaMidnight, REAL_PAID } from '../../_lib/admin.js';

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const { results } = await env.DB.prepare(
    `SELECT id, name, phone, email, city, state, country, total, paid_at, items, shipped_at, delivered_at, ep_status FROM orders WHERE ${REAL_PAID} ORDER BY paid_at LIMIT 20000`
  ).all();
  // Orders with a refund paid back (no refunds table yet on a new database)
  const refunded = new Set();
  try {
    const rows = await env.DB.prepare("SELECT order_id FROM refunds WHERE status = 'refunded'").all();
    rows.results.forEach((r) => refunded.add(r.order_id));
  } catch (e) { /* none yet */ }
  const stage = (o) => (refunded.has(o.id) ? 'Refunded' : o.delivered_at || /deliver/i.test(o.ep_status || '') ? 'Completed' : o.shipped_at ? 'Shipped' : 'To ship');

  const people = {};
  results.forEach((o) => {
    // The same number typed as 012… or +6012… is one person
    let digits = (o.phone || '').replace(/\D/g, '');
    if (/^0/.test(digits) && (!o.country || o.country === 'MY')) digits = '6' + digits;
    const key = digits || (o.email || '').toLowerCase() || o.id;
    const p = people[key] || (people[key] = { key, orders: 0, spent: 0, first: o.paid_at, last: o.paid_at, orderIds: [] });
    p.name = o.name;
    p.phone = o.phone;
    p.email = o.email || p.email || null;
    p.city = o.city;
    p.state = o.state;
    p.country = o.country;
    p.whatsapp = digits || null;
    p.orders += 1;
    p.spent += o.total;
    p.last = o.paid_at;
    p.lastOrder = o.id;
    p.orderIds.push(o.id);
    p.recent = [{ id: o.id, total: o.total, at: o.paid_at, stage: stage(o) }].concat(p.recent || []).slice(0, 5);
    p.returned = (p.returned || 0) + (refunded.has(o.id) ? 1 : 0);
    const bought = p.bought || (p.bought = {});
    let items = [];
    try { items = JSON.parse(o.items) || []; } catch (e) { /* skip */ }
    items.forEach((item) => {
      const k = item.id || item.name;
      const b = bought[k] || (bought[k] = { id: item.id || null, name: item.name, size: item.size, qty: 0 });
      b.qty += item.qty;
    });
  });
  const newSince = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  Object.values(people).forEach((p) => {
    p.tag = p.orders >= 3 || p.spent >= 30000 ? 'VIP' : p.orders === 1 && p.first >= newSince ? 'New' : 'Regular';
    p.products = Object.values(p.bought).sort((a, b) => b.qty - a.qty).slice(0, 3);
    delete p.bought;
  });

  const list = Object.values(people).sort((a, b) => (a.last < b.last ? 1 : -1));
  const monthStart = malaysiaMidnight(malaysiaDay(Date.now()).slice(0, 7) + '-01');
  const spent = list.reduce((sum, p) => sum + p.spent, 0);
  return json({
    summary: {
      customers: list.length,
      repeat: list.filter((p) => p.orders > 1).length,
      newThisMonth: list.filter((p) => p.first >= monthStart).length,
      vip: list.filter((p) => p.tag === 'VIP').length,
      averageSpend: list.length ? Math.round(spent / list.length) : 0
    },
    customers: list
  });
}
