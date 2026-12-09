/*
 * GET /api/admin/shipments?days=7|30|90   (signed-in admin only)
 * The Shipping page: what is waiting to be booked or picked up, bookings that failed,
 * recent shipments, couriers used, and postage charged against what the couriers cost.
 * EasyParcel's credit comes from /api/admin/shipping { action: 'status' }.
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { guard, malaysiaMidnight } from '../../_lib/admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN = "status = 'paid' AND deleted_at IS NULL AND shipped_at IS NULL";

function shipment(o) {
  return {
    id: o.id, name: o.name, state: o.state, country: o.country, paid_at: o.paid_at, shipped_at: o.shipped_at,
    courier: o.ep_courier || o.ship_courier || null, awb: o.ep_awb || null, awb_link: o.ep_awb_link || null,
    tracking_url: o.ep_tracking_url || null, tracking: o.ep_status || null, booked: Boolean(o.ep_order_no),
    charged: o.shipping || 0, cost: o.ep_price == null ? null : o.ep_price, error: o.ep_error || null, is_test: Boolean(o.is_test)
  };
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const since = malaysiaMidnight(malaysiaDay(Date.now() - (days - 1) * DAY_MS));
  const db = env.DB;

  const [open, recent] = await Promise.all([
    db.prepare(`SELECT * FROM orders WHERE ${OPEN} ORDER BY paid_at`).all(),
    db.prepare("SELECT * FROM orders WHERE status = 'paid' AND deleted_at IS NULL AND (is_test IS NULL OR is_test = 0) AND paid_at >= ? ORDER BY paid_at DESC").bind(since).all()
  ]);

  const waiting = open.results.map(shipment);
  const toBook = waiting.filter((s) => !s.booked && !s.error);
  const failed = waiting.filter((s) => !s.booked && s.error);
  const noAwb = waiting.filter((s) => s.booked && !s.awb_link && !s.awb);
  const toPickUp = waiting.filter((s) => s.booked);

  // Couriers and postage over the period (booked parcels only, test payments left out)
  const couriers = {};
  let charged = 0;
  let cost = 0;
  let parcels = 0;
  recent.results.forEach((o) => {
    if (!o.ep_order_no) return;
    parcels += 1;
    charged += o.shipping || 0;
    cost += o.ep_price || 0;
    const name = o.ep_courier || 'Other';
    const c = couriers[name] || (couriers[name] = { name, parcels: 0, cost: 0 });
    c.parcels += 1;
    c.cost += o.ep_price || 0;
  });

  return json({
    days,
    counts: {
      toBook: toBook.length,
      failed: failed.length + noAwb.length,
      toPickUp: toPickUp.length,
      shipped: recent.results.filter((o) => o.shipped_at).length
    },
    failed: failed.concat(noAwb.map((s) => Object.assign({}, s, { error: 'Booked, but EasyParcel has not sent the AWB yet.' }))),
    waiting,
    shipments: recent.results.filter((o) => o.ep_order_no || o.shipped_at).slice(0, 50).map(shipment),
    couriers: Object.values(couriers).sort((a, b) => b.parcels - a.parcels),
    postage: { parcels, charged, cost }
  });
}
