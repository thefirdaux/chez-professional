/*
 * GET /api/admin/notifications   (signed-in admin only)
 * The admin's notification centre (the bell): things that need doing now, and what happened in the
 * last 14 days, newest first. Read only; which ones were seen is kept in the admin's own browser.
 *
 * { now, action: [{ kind, title, body, count?, target }], events: [{ kind, at, title, body, order? }] }
 */
import { json } from '../../_lib/http.js';
import { readLaunches } from '../../_lib/launches.js';
import { pages } from '../../_lib/catalog.js';
import { guard, REAL_PAID, stockLevels } from '../../_lib/admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const rm = (sen) => 'RM ' + (sen / 100).toFixed(2);
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'A buyer';

function itemsText(text) {
  try {
    const items = JSON.parse(text);
    if (!Array.isArray(items) || !items.length) return '';
    const n = items.reduce((a, i) => a + (Number(i.qty) || 1), 0);
    return n + (n === 1 ? ' item' : ' items');
  } catch (e) {
    return '';
  }
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const db = env.DB;
  const now = Date.now();
  const since = new Date(now - 14 * DAY_MS).toISOString();
  const live = '(is_test IS NULL OR is_test = 0) AND deleted_at IS NULL';

  const [paid, unpaid, awb, shipped, delivered, refunds, stock] = await Promise.all([
    db.prepare(`SELECT id, paid_at AS at, total, name, items FROM orders WHERE ${REAL_PAID} AND paid_at >= ? ORDER BY paid_at DESC LIMIT 40`).bind(since).all(),
    // checkouts not paid after 30 minutes, from the last 3 days
    db.prepare(`SELECT id, created_at AS at, total, name FROM orders WHERE status = 'pending' AND ${live} AND created_at >= ? AND created_at <= ? ORDER BY created_at DESC LIMIT 20`)
      .bind(new Date(now - 3 * DAY_MS).toISOString(), new Date(now - 30 * 60 * 1000).toISOString()).all(),
    db.prepare(`SELECT id, name, ep_error FROM orders WHERE ${REAL_PAID} AND shipped_at IS NULL AND ep_error IS NOT NULL AND ep_error != ''`).all(),
    db.prepare(`SELECT id, shipped_at AS at, name, ep_courier FROM orders WHERE ${REAL_PAID} AND shipped_at >= ? ORDER BY shipped_at DESC LIMIT 20`).bind(since).all(),
    db.prepare(`SELECT id, delivered_at AS at, name FROM orders WHERE ${REAL_PAID} AND delivered_at >= ? ORDER BY delivered_at DESC LIMIT 20`).bind(since).all(),
    db.prepare(`SELECT r.id, r.order_id, r.created_at AS at, r.status, r.amount, o.name FROM refunds r LEFT JOIN orders o ON o.id = r.order_id
      WHERE r.created_at >= ? ORDER BY r.created_at DESC LIMIT 20`).bind(since).all().catch(() => ({ results: [] })),
    stockLevels(db).catch(() => [])
  ]);

  // Needs doing now
  const toShip = await db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE ${REAL_PAID} AND shipped_at IS NULL`).first();
  const action = [];
  if (toShip && toShip.n) action.push({ kind: 'ship', title: toShip.n + (toShip.n === 1 ? ' order' : ' orders') + ' to ship', body: 'Paid and waiting for a courier.', count: toShip.n, target: 'ship' });
  awb.results.forEach((o) => action.push({ kind: 'awb', title: 'AWB failed · ' + o.id, body: String(o.ep_error).slice(0, 120), target: 'order', order: o.id }));
  const open = await db.prepare("SELECT COUNT(*) AS n FROM refunds WHERE status IN ('open', 'approved')").first().catch(() => null);
  if (open && open.n) action.push({ kind: 'refund', title: open.n + (open.n === 1 ? ' refund request' : ' refund requests') + ' open', body: 'Pay it back in the CHIP portal, then mark it Refunded.', count: open.n, target: 'refund' });
  stock.filter((s) => s.status === 'low' || s.status === 'out').forEach((s) => action.push({
    kind: 'stock',
    title: s.status === 'out' ? s.name + ' is out of stock' : s.name + ': ' + s.left + ' left',
    body: s.status === 'out' ? 'Buyers can still order it. Restock or update the count.' : 'At or below the low-stock level (' + s.low + ').',
    target: 'stock'
  }));

  const launches = await readLaunches(db).catch(() => ({}));
  pages(true).filter((p) => p.draft && launches[p.slug] && Date.parse(launches[p.slug]) <= now).forEach((p) => action.push({
    kind: 'launch', title: p.name + ' is ready to launch', body: 'Its launch time has come. Buyers can order it after you press Launch.', target: 'product', slug: p.slug
  }));

  // What happened
  const events = [];
  paid.results.forEach((o) => events.push({ kind: 'paid', at: o.at, order: o.id, title: 'New order · ' + rm(o.total), body: first(o.name) + ' paid for ' + (itemsText(o.items) || 'an order') + ' · ' + o.id }));
  unpaid.results.forEach((o) => events.push({ kind: 'unpaid', at: o.at, order: o.id, title: 'Not paid yet · ' + rm(o.total), body: first(o.name) + ' reached checkout but has not paid · ' + o.id }));
  shipped.results.forEach((o) => events.push({ kind: 'shipped', at: o.at, order: o.id, title: 'Shipped', body: o.id + ' to ' + first(o.name) + (o.ep_courier ? ' with ' + String(o.ep_courier).replace(/\s*\([^)]*\)|\s*Sdn\.?\s*Bhd\.?|\s*Berhad/gi, '').trim() : '') }));
  delivered.results.forEach((o) => events.push({ kind: 'delivered', at: o.at, order: o.id, title: 'Delivered', body: o.id + ' reached ' + first(o.name) }));
  refunds.results.forEach((r) => events.push({ kind: 'refund', at: r.at, order: r.order_id, title: 'Refund request · ' + rm(r.amount), body: first(r.name) + ' · ' + r.order_id }));
  const notice = await db.prepare("SELECT value FROM settings WHERE key = 'notice'").first().then((r) => (r ? JSON.parse(r.value) : null)).catch(() => null);
  if (notice && notice.at >= since) events.push({ kind: 'notice', at: notice.at, title: notice.title, body: notice.body });
  events.sort((a, b) => (a.at < b.at ? 1 : -1));

  return json({ now: new Date(now).toISOString(), action, events: events.slice(0, 60) });
}
