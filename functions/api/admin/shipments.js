/*
 * GET /api/admin/shipments?days=7|30|90   (signed-in admin only)
 * The Shipping page (Figma 14:203): couriers (on/off), postage zones and rates, the AWB batch
 * (parcels to book, print or hand over), bookings that failed, couriers used and postage totals.
 * EasyParcel's credit comes from /api/admin/shipping { action: 'status' }.
 *
 * POST /api/admin/shipments
 *   rates    { rates: { west, east, labuan }, free: { west, east, labuan } }  sen; free null = never free
 *   courier  { name, on }                                                     switch a courier on or off
 * Saved with the catalogue (settings 'catalog', key shipping), so checkout and every page use them at once.
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { guard, readBody, malaysiaMidnight } from '../../_lib/admin.js';
import { loadCatalog, saveCatalog } from '../../_lib/catalog-store.js';
import { shipping } from '../../../products.js';

// Couriers EasyParcel offers in Malaysia, listed on the Shipping page even before one is used
export const COURIERS = ['J&T Express', 'Pos Laju', 'Ninja Van', 'DHL eCommerce', 'Flash Express', 'City-Link Express', 'SPX Express', 'Best Express'];
export const courierKey = (name) => {
  const k = String(name || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/\b(sdn\.?\s*bhd\.?|berhad|bhd\.?)/g, '')
    .replace(/[^a-z0-9]/g, '').replace(/express$/, '');
  // EasyParcel names Pos Laju several ways (Poslaju, Pos Malaysia)
  return /^pos(laju|malaysia)/.test(k) ? 'poslaju' : k;
};
const key = courierKey;
const ZONES = ['west', 'east', 'labuan'];

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN = "status = 'paid' AND deleted_at IS NULL AND shipped_at IS NULL";

function shipment(o) {
  return {
    id: o.id, name: o.name, state: o.state, country: o.country, paid_at: o.paid_at, shipped_at: o.shipped_at,
    courier: o.ep_courier || o.ship_courier || null, awb: o.ep_awb || null, awb_link: o.ep_awb_link || null,
    tracking_url: o.ep_tracking_url || null, tracking: o.ep_status || null, booked: Boolean(o.ep_order_no),
    charged: o.shipping || 0, cost: o.ep_price == null ? null : o.ep_price, error: o.ep_error || null, is_test: Boolean(o.is_test),
    // as the Orders page has them, so the same Book courier and Print AWB code works on these
    status: o.status, printed_at: o.printed_at || null, delivered_at: o.delivered_at || null, ep_order_no: o.ep_order_no || null,
    ep_awb: o.ep_awb || null, ep_awb_link: o.ep_awb_link || null, ep_status: o.ep_status || null, collect: o.ep_collect || null
  };
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  // the latest rates and couriers, not this server's 10-second copy
  await loadCatalog(env, true);

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const since = malaysiaMidnight(malaysiaDay(Date.now() - (days - 1) * DAY_MS));
  const db = env.DB;

  const handedSince = new Date(Date.now() - 14 * DAY_MS).toISOString();
  const [open, recent, handed] = await Promise.all([
    db.prepare(`SELECT * FROM orders WHERE ${OPEN} ORDER BY paid_at`).all(),
    db.prepare("SELECT * FROM orders WHERE status = 'paid' AND deleted_at IS NULL AND (is_test IS NULL OR is_test = 0) AND paid_at >= ? ORDER BY paid_at DESC").bind(since).all(),
    // Shipped in the last 14 days and not delivered yet: still in the AWB batch until the courier has it
    db.prepare("SELECT * FROM orders WHERE status = 'paid' AND deleted_at IS NULL AND shipped_at >= ? AND delivered_at IS NULL ORDER BY shipped_at DESC").bind(handedSince).all()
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

  // Every known courier, plus any other the shop has booked, with what it carried in the period
  const names = COURIERS.slice();
  Object.keys(couriers).concat(shipping.courier).forEach((name) => { if (!names.some((n) => key(n) === key(name))) names.push(name); });
  const courierList = names.map((name) => {
    const used = Object.values(couriers).filter((c) => key(c.name) === key(name));
    return {
      name,
      on: !shipping.off.some((off) => key(off) === key(name)),
      main: key(name) === key(shipping.courier),
      parcels: used.reduce((n, c) => n + c.parcels, 0),
      cost: used.reduce((n, c) => n + c.cost, 0)
    };
  });

  return json({
    days,
    batch: waiting.concat(handed.results.filter((o) => !/deliver/i.test(o.ep_status || '')).map(shipment)),
    rates: { flat: shipping.flat, free: shipping.free },
    courierList,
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

function readSen(value, label, allowEmpty) {
  if (allowEmpty && (value === null || value === undefined || value === '')) return null;
  const sen = Number(value);
  if (!Number.isInteger(sen) || sen < 0 || sen > 100000) throw new Error(label + ': enter an amount between RM0 and RM1,000.');
  return sen;
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);

  const catalog = JSON.parse(JSON.stringify(await loadCatalog(env, true)));
  const ship = catalog.shipping = Object.assign({}, catalog.shipping);
  const NAMES = { west: 'Peninsular Malaysia', east: 'Sabah & Sarawak', labuan: 'Labuan' };
  try {
    if (body.action === 'rates') {
      const rates = {};
      const free = {};
      ZONES.forEach((zone) => {
        rates[zone] = readSen(body.rates && body.rates[zone], NAMES[zone] + ' rate', false);
        const above = readSen(body.free && body.free[zone], NAMES[zone] + ' free above', true);
        if (above === 0) throw new Error(NAMES[zone] + ': leave Free above empty for no free postage.');
        free[zone] = above;
      });
      ship.rates = rates;
      ship.free = free;
    } else if (body.action === 'courier') {
      if (typeof body.name !== 'string' || !body.name || body.name.length > 60) return json({ error: 'Invalid request.' }, 400);
      const off = (Array.isArray(ship.off) ? ship.off : []).filter((n) => key(n) !== key(body.name));
      if (!body.on) off.push(body.name);
      ship.off = off;
    } else if (body.action === 'default') {
      // Booked first. One of the known couriers, or one the shop has booked before
      if (typeof body.name !== 'string' || !body.name || body.name.length > 60) return json({ error: 'Invalid request.' }, 400);
      const known = COURIERS.some((n) => key(n) === key(body.name)) || await env.DB.prepare('SELECT 1 FROM orders WHERE ep_courier = ? LIMIT 1').bind(body.name).first();
      if (!known) return json({ error: 'This courier is not known.' }, 400);
      if ((ship.off || []).some((n) => key(n) === key(body.name))) return json({ error: 'Turn this courier on first.' }, 400);
      ship.courier = body.name;
    } else {
      return json({ error: 'Invalid request.' }, 400);
    }
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  await saveCatalog(env.DB, catalog);
  return json({ ok: true, rates: { flat: shipping.flat, free: shipping.free }, off: shipping.off });
}
