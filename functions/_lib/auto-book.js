/*
 * Booking a courier for a paid order, used by the admin (Book courier) and, when
 * Settings > Shipping > "Auto-book AWB when an order is paid" is on, straight after CHIP confirms payment.
 */
import * as easyparcel from './easyparcel.js';
import { malaysiaDay } from './visits.js';
import { currentCatalog, loadCatalog } from './catalog-store.js';
import { notifyShipped, notifyCredit, notifyAwbFailed } from './notify.js';

const LOCK_MS = 60 * 1000;

export class BookingBusyError extends Error {}

/** Books the courier (paid from EasyParcel credit) and saves it on the order. */
export async function bookOrder(env, order, { serviceId, weight, collectDate }, waitUntil) {
  const today = malaysiaDay(Date.now());
  const day = typeof collectDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(collectDate) && collectDate >= today ? collectDate : today;

  // Only one booking per order, even if the button is pressed twice
  const now = Date.now();
  const lock = await env.DB.prepare('UPDATE orders SET ep_lock = ? WHERE id = ? AND ep_order_no IS NULL AND (ep_lock IS NULL OR ep_lock < ?)')
    .bind(now, order.id, now - LOCK_MS)
    .run();
  if (!lock.meta || lock.meta.changes !== 1) throw new BookingBusyError('This order is already booked or being booked.');

  let shipment;
  try {
    shipment = await easyparcel.book(env, order, { serviceId, weight, box: easyparcel.parcelBox(JSON.parse(order.items)), collectDate: day });
  } catch (error) {
    // EasyParcel refused it, so nothing was booked and it can be tried again straight away
    // and the reason is kept for the dashboard's "AWB failed" card
    if (error instanceof easyparcel.EasyParcelError) {
      const reason = error instanceof easyparcel.NotConnectedError ? null : String(error.message || 'Booking failed').slice(0, 300);
      await env.DB.prepare('UPDATE orders SET ep_lock = NULL, ep_error = COALESCE(?, ep_error) WHERE id = ?').bind(reason, order.id).run();
    } else {
      await env.DB.prepare('UPDATE orders SET ep_lock = NULL WHERE id = ?').bind(order.id).run();
    }
    throw error;
  }
  await env.DB.prepare('UPDATE orders SET ep_order_no = ?, ep_courier = ?, ep_price = ?, ep_paid_at = ?, ep_collect = ?, ep_lock = NULL, ep_error = NULL WHERE id = ?')
    .bind(shipment.shipmentNo || 'booked', shipment.courier, shipment.price, new Date().toISOString(), day, order.id)
    .run();
  await env.DB.prepare('UPDATE orders SET ep_awb = ?, ep_awb_link = ?, ep_tracking_url = ? WHERE id = ?')
    .bind(shipment.awb, shipment.awbLink, shipment.trackingUrl, order.id)
    .run();
  // Emails (Settings > Notifications): tracking to the buyer, and a warning if the credit is now low
  const after = Promise.all([
    notifyShipped(env, order.id),
    easyparcel.balance(env).then((b) => notifyCredit(env, b), () => {})
  ]);
  if (waitUntil) waitUntil(after); else await after;
  return shipment;
}

/** Whether Auto-book is switched on (Settings > Shipping). */
export function autoBookOn() {
  const ship = currentCatalog().shipping || {};
  return ship.autoBook === true;
}

/**
 * Called once an order has just been marked paid. If Auto-book is on, books the first courier
 * EasyParcel offers (the shop's courier first, then the cheapest) at the order's own weight.
 * Never throws: a failure is left on the order for the admin, like a failed Book courier.
 */
export async function autoBookPaid(env, orderId) {
  try {
    await loadCatalog(env, true);
    if (!autoBookOn() || !easyparcel.easyParcelReady(env)) return;
    const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first();
    if (!order || order.status !== 'paid' || order.ep_order_no || order.deleted_at) return;
    // A test payment must never spend real EasyParcel credit
    if (order.is_test && !easyparcel.isDemo(env)) return;
    const items = JSON.parse(order.items);
    const weight = easyparcel.parcelWeight(items);
    const rates = await easyparcel.quote(env, order, weight, easyparcel.parcelBox(items));
    if (!rates.length) {
      await env.DB.prepare('UPDATE orders SET ep_error = ? WHERE id = ?').bind('Auto-book: no courier could take this parcel.', order.id).run();
      await notifyAwbFailed(env, order, 'No courier could take this parcel.');
      return;
    }
    await bookOrder(env, order, { serviceId: rates[0].serviceId, weight });
  } catch (error) {
    console.error('Auto-book', orderId, error && error.message);
    try {
      await env.DB.prepare('UPDATE orders SET ep_error = COALESCE(ep_error, ?) WHERE id = ? AND ep_order_no IS NULL')
        .bind('Auto-book failed: ' + String((error && error.message) || 'unknown error').slice(0, 250), orderId).run();
    } catch (e) { /* nothing more to do */ }
    try {
      const order = await env.DB.prepare('SELECT id, name FROM orders WHERE id = ?').bind(orderId).first();
      if (order) await notifyAwbFailed(env, order, String((error && error.message) || 'unknown error'));
    } catch (e) { /* nothing more to do */ }
  }
}
