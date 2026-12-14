/*
 * Asks EasyParcel for the courier status of parcels that have not reached the buyer yet, and marks
 * an order delivered (delivered_at) once the courier says so. The admin runs this when the Orders,
 * Shipping or Dashboard page opens (POST /api/admin/shipping { action: 'sync' }).
 */
import * as easyparcel from './easyparcel.js';

const DAY = 24 * 3600 * 1000;
// Parcels are followed for 60 days after shipping; each one is asked again after 30 minutes at most
const FOLLOW_DAYS = 60;
const RECHECK_MS = 30 * 60 * 1000;
const PER_CALL = 20;
const MAX_PER_SYNC = 60;

/** Saves one tracking answer. Returns true when the order has just become delivered. */
export async function saveTracking(env, order, result, now = new Date().toISOString()) {
  const delivered = Boolean(result.delivered) && !order.delivered_at;
  await env.DB.prepare(
    'UPDATE orders SET ep_status = COALESCE(?, ep_status, ?), ep_tracked_at = ?, delivered_at = CASE WHEN ? THEN COALESCE(delivered_at, ?) ELSE delivered_at END,' +
    ' shipped_at = CASE WHEN ? THEN COALESCE(shipped_at, ?) ELSE shipped_at END WHERE id = ?'
  ).bind(result.found === false ? null : String(result.status || '').slice(0, 200), String(result.status || '').slice(0, 200), now, delivered ? 1 : 0, now, delivered ? 1 : 0, now, order.id).run();
  return delivered;
}

/** Tracks every open parcel that is due a check. Returns { checked, delivered: [order ids] }. */
export async function syncDelivered(env, { force = false } = {}) {
  const now = new Date();
  const since = new Date(now.getTime() - FOLLOW_DAYS * DAY).toISOString();
  const recheck = force ? now.toISOString() : new Date(now.getTime() - RECHECK_MS).toISOString();
  const { results } = await env.DB.prepare(
    "SELECT id, ep_awb, delivered_at FROM orders WHERE status = 'paid' AND deleted_at IS NULL AND delivered_at IS NULL" +
    " AND ep_awb IS NOT NULL AND ep_awb != '' AND COALESCE(shipped_at, paid_at, created_at) >= ?" +
    ' AND (ep_tracked_at IS NULL OR ep_tracked_at < ?) ORDER BY ep_tracked_at IS NOT NULL, ep_tracked_at LIMIT ' + MAX_PER_SYNC
  ).bind(since, recheck).all();

  const delivered = [];
  const stamp = now.toISOString();
  for (let i = 0; i < results.length; i += PER_CALL) {
    const chunk = results.slice(i, i + PER_CALL);
    const answers = await easyparcel.trackMany(env, chunk.map((o) => o.ep_awb));
    for (const order of chunk) {
      const answer = answers[order.ep_awb];
      if (answer && (await saveTracking(env, order, answer, stamp))) delivered.push(order.id);
    }
  }
  return { checked: results.length, delivered };
}
