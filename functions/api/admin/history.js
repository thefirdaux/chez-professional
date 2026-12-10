/*
 * GET /api/admin/history   every day since the shop's first visit, grouped by month (newest first).
 * Days are Malaysian calendar days. Month visitors are counted once each in that month,
 * so they are lower than the sum of the days. Test payments are left out of orders and sales.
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

  const db = env.DB;
  const [daily, monthly, paid] = await Promise.all([
    db.prepare('SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views GROUP BY day').all(),
    db.prepare('SELECT substr(day, 1, 7) AS month, COUNT(DISTINCT visitor) AS visitors FROM page_views GROUP BY month').all(),
    db.prepare("SELECT paid_at, total FROM orders WHERE status = 'paid' AND (is_test IS NULL OR is_test = 0) AND deleted_at IS NULL AND paid_at IS NOT NULL").all()
  ]);

  const byDay = {};
  const row = (day) => byDay[day] || (byDay[day] = { day, visitors: 0, views: 0, orders: 0, sales: 0 });
  daily.results.forEach((r) => Object.assign(row(r.day), { visitors: r.visitors, views: r.views }));
  paid.results.forEach((o) => {
    const d = row(malaysiaDay(Date.parse(o.paid_at)));
    d.orders += 1;
    d.sales += o.total;
  });

  const today = malaysiaDay(Date.now());
  const first = Object.keys(byDay).sort()[0] || today;
  const months = {};
  const uniques = {};
  monthly.results.forEach((m) => { uniques[m.month] = m.visitors; });
  // Every day from the first one to today, so quiet days show as 0
  for (let t = Date.parse(first + 'T00:00:00Z'); ; t += DAY_MS) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (day > today) break;
    const key = day.slice(0, 7);
    const m = months[key] || (months[key] = { month: key, visitors: uniques[key] || 0, views: 0, orders: 0, sales: 0, days: [] });
    const d = row(day);
    m.views += d.views;
    m.orders += d.orders;
    m.sales += d.sales;
    m.days.unshift(d);
  }

  return json({ months: Object.values(months).sort((a, b) => (a.month < b.month ? 1 : -1)) });
}
