/*
 * GET  /api/admin/orders?status=paid|pending|shipped|all   list orders (newest first)
 * POST /api/admin/orders  { id, action: 'printed' | 'shipped' | 'unshipped' | 'delivered' | 'undelivered' | 'reminded' | 'cancel' | 'restore' | 'delete', reason? }
 *   cancel only works on unpaid orders (pending or failed) and keeps the optional reason. If CHIP later reports it paid, it becomes paid again.
 *   restore puts a cancelled order back to waiting for payment.
 *   delete hides the order from every list and from the sales numbers (deleted_at); the row itself stays.
 * Both require a signed-in admin (see _lib/access.js and login.js).
 */
import { ensureSchema, isConfigured, itemParts } from '../../_lib/orders.js';
import { currentUser, requireAdmin } from '../../_lib/access.js';
import { forPacker } from '../../_lib/accounts.js';
import { json } from '../../_lib/http.js';
import { easyParcelReady, isDemo } from '../../_lib/easyparcel.js';

const VIEWS = {
  paid: "status = 'paid' AND shipped_at IS NULL AND deleted_at IS NULL",
  shipped: "status = 'paid' AND shipped_at IS NOT NULL AND deleted_at IS NULL",
  pending: "status = 'pending' AND deleted_at IS NULL",
  all: 'deleted_at IS NULL'
};

async function guard(request, env) {
  if (!isConfigured(env)) return json({ error: 'Orders are not set up yet.' }, 503);
  const admin = await requireAdmin(request, env);
  if (admin.error) return json({ error: admin.error }, admin.status);
  await ensureSchema(env.DB);
  return null;
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const { role } = await currentUser(request, env);

  const view = new URL(request.url).searchParams.get('status') || 'paid';
  const where = VIEWS[view] || VIEWS.paid;
  const { results } = await env.DB.prepare(`SELECT * FROM orders WHERE ${where} ORDER BY created_at DESC LIMIT ${view === 'all' ? 1000 : 200}`).all();
  // sets carry `parts` (what is inside), so the admin shows each bottle to pack
  let orders = results.map((order) => Object.assign({}, order, { items: JSON.parse(order.items).map((line) => Object.assign({}, line, { parts: itemParts(line) })) }));
  // A packer gets the paid orders to send and what left in the last 7 days, without amounts
  const week = new Date(Date.now() - 7 * 86400000).toISOString();
  if (role === 'packer') orders = orders.filter((o) => o.status === 'paid' && (!o.shipped_at || o.shipped_at >= week)).map(forPacker);
  return json({ easyparcel: { enabled: easyParcelReady(env), demo: isDemo(env) }, orders });
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: 'Invalid request.' }, 400);
  }
  const now = new Date().toISOString();
  const updates = {
    printed: ['UPDATE orders SET printed_at = ? WHERE id = ?', now],
    shipped: ['UPDATE orders SET shipped_at = ? WHERE id = ?', now],
    unshipped: ['UPDATE orders SET shipped_at = ? WHERE id = ?', null],
    reminded: ['UPDATE orders SET reminded_at = ? WHERE id = ?', now],
    delivered: ['UPDATE orders SET delivered_at = ? WHERE id = ? AND shipped_at IS NOT NULL', now],
    undelivered: ['UPDATE orders SET delivered_at = ? WHERE id = ?', null],
    restore: ["UPDATE orders SET status = 'pending', cancelled_at = ? WHERE id = ? AND status = 'cancelled'", null],
    delete: ['UPDATE orders SET deleted_at = ? WHERE id = ?', now]
  };
  if (body && body.action === 'cancel' && typeof body.id === 'string') {
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) || null : null;
    await env.DB.prepare("UPDATE orders SET status = 'cancelled', cancelled_at = ?, cancel_reason = ? WHERE id = ? AND status IN ('pending', 'failed')")
      .bind(now, reason, body.id).run();
    return json({ ok: true });
  }
  const update = updates[body && body.action];
  if (!update || typeof body.id !== 'string') return json({ error: 'Invalid request.' }, 400);

  await env.DB.prepare(update[0]).bind(update[1], body.id).run();
  return json({ ok: true });
}
