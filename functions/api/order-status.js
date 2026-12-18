/*
 * GET /api/order-status?order=CP261021-7K3Q
 * Used by the thank-you page. If the callback has not arrived yet, asks CHIP directly.
 * Returns no personal details.
 */
import { ensureSchema, isConfigured, applyPaidPurchase } from '../_lib/orders.js';
import { getPurchase } from '../_lib/chip.js';
import { json } from '../_lib/http.js';
import { autoBookPaid } from '../_lib/auto-book.js';
import { notifyPaid } from '../_lib/notify.js';

export async function onRequestGet({ request, env, waitUntil }) {
  const id = new URL(request.url).searchParams.get('order') || '';
  if (!/^CP\d{6}-[A-Z0-9]{4}$/.test(id)) return json({ error: 'Order not found.' }, 404);
  if (!isConfigured(env)) return json({ error: 'Not available.' }, 503);

  await ensureSchema(env.DB);
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
  if (!order) return json({ error: 'Order not found.' }, 404);

  let status = order.status;
  if ((status === 'pending' || status === 'cancelled') && order.chip_purchase_id) {
    try {
      const purchase = await getPurchase(env, order.chip_purchase_id);
      const applied = await applyPaidPurchase(env, order, purchase);
      if (applied) {
        status = 'paid';
        if (applied === 'new' && waitUntil) waitUntil(Promise.all([notifyPaid(env, order.id), autoBookPaid(env, order.id)]));
      }
    } catch (error) {
      console.error(error);
    }
  }
  // What was bought (no personal details), for the Meta Pixel purchase event
  let items = [];
  try {
    items = JSON.parse(order.items).map((item) => ({ id: item.id, quantity: item.qty, price: item.price }));
  } catch (e) { /* none */ }
  return json({ order: order.id, status, total: order.total, items });
}
