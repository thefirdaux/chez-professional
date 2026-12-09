/*
 * GET /api/admin/customers   (signed-in admin only)
 * Buyers grouped by phone number (or email when there is no phone), from real paid orders:
 * latest name and address state, number of orders, total spent, first and last order.
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { guard, malaysiaMidnight, REAL_PAID } from '../../_lib/admin.js';

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const { results } = await env.DB.prepare(
    `SELECT id, name, phone, email, city, state, country, total, paid_at FROM orders WHERE ${REAL_PAID} ORDER BY paid_at LIMIT 20000`
  ).all();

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
  });

  const list = Object.values(people).sort((a, b) => (a.last < b.last ? 1 : -1));
  const monthStart = malaysiaMidnight(malaysiaDay(Date.now()).slice(0, 7) + '-01');
  const spent = list.reduce((sum, p) => sum + p.spent, 0);
  return json({
    summary: {
      customers: list.length,
      repeat: list.filter((p) => p.orders > 1).length,
      newThisMonth: list.filter((p) => p.first >= monthStart).length,
      averageSpend: list.length ? Math.round(spent / list.length) : 0
    },
    customers: list
  });
}
