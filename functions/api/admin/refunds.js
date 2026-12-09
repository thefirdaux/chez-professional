/*
 * Refund requests the admin keeps track of (buyers ask on WhatsApp for now; see refund-policy.html).
 * The money itself is paid back in the CHIP portal; this list is the record and the dashboard's count.
 *
 * GET  /api/admin/refunds                  the latest 100 requests, newest first, and how many are still open
 * POST /api/admin/refunds { action: 'add', orderId, amount?, reason? }   amount in sen, defaults to the order total
 * POST /api/admin/refunds { action: 'status', id, status, note? }        open | approved | refunded | rejected
 */
import { json } from '../../_lib/http.js';
import { guard, readBody } from '../../_lib/admin.js';

const STATUSES = ['open', 'approved', 'refunded', 'rejected'];

function text(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

async function list(db) {
  const [rows, open] = await Promise.all([
    db.prepare(`SELECT r.*, o.name, o.phone, o.total AS order_total, o.paid_at
      FROM refunds r LEFT JOIN orders o ON o.id = r.order_id ORDER BY r.created_at DESC LIMIT 100`).all(),
    db.prepare("SELECT COUNT(*) AS count FROM refunds WHERE status IN ('open', 'approved')").first()
  ]);
  return { refunds: rows.results, open: (open && open.count) || 0 };
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  return json(await list(env.DB));
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);
  const now = new Date().toISOString();

  if (body.action === 'add') {
    const orderId = text(body.orderId, 40).toUpperCase();
    const order = orderId && await env.DB.prepare("SELECT id, total, status FROM orders WHERE id = ? AND deleted_at IS NULL").bind(orderId).first();
    if (!order) return json({ error: 'No order with that number. Copy it from the Orders page (for example CP261209-H98Y).' }, 404);
    if (order.status !== 'paid') return json({ error: 'Only paid orders can be refunded.' }, 400);
    const amount = body.amount === undefined || body.amount === '' || body.amount === null ? order.total : Math.round(Number(body.amount));
    if (!Number.isInteger(amount) || amount <= 0 || amount > order.total) return json({ error: 'The refund must be more than RM 0 and no more than the order total.' }, 400);
    await env.DB.prepare('INSERT INTO refunds (order_id, created_at, updated_at, status, amount, reason) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(order.id, now, now, 'open', amount, text(body.reason, 300) || null)
      .run();
    return json(Object.assign({ ok: true }, await list(env.DB)));
  }

  if (body.action === 'status') {
    const id = Number(body.id);
    if (!Number.isInteger(id) || !STATUSES.includes(body.status)) return json({ error: 'Invalid request.' }, 400);
    const note = body.note === undefined ? null : text(body.note, 300);
    await env.DB.prepare('UPDATE refunds SET status = ?, updated_at = ?, note = COALESCE(?, note) WHERE id = ?')
      .bind(body.status, now, note, id)
      .run();
    return json(Object.assign({ ok: true }, await list(env.DB)));
  }

  return json({ error: 'Invalid request.' }, 400);
}
