/*
 * GET /api/admin/finance?month=YYYY-MM   (signed-in admin only; default this month, Malaysian time)
 * Money in and out for the month: products sold, voucher discounts, postage and payment fees the
 * buyers paid, what EasyParcel charged for the couriers, and refunds marked as paid back.
 * Also the last 6 months side by side. Test payments are left out.
 * CHIP's own fees are not known here (they show in the CHIP portal).
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { guard, malaysiaMidnight, REAL_PAID } from '../../_lib/admin.js';

function monthKey(year, month) {
  return year + '-' + String(month).padStart(2, '0');
}

function nextMonth(key) {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  return m === 12 ? monthKey(y + 1, 1) : monthKey(y, m + 1);
}

function previousMonth(key) {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  return m === 1 ? monthKey(y - 1, 12) : monthKey(y, m - 1);
}

async function monthTotals(db, key) {
  const from = malaysiaMidnight(key + '-01');
  const to = malaysiaMidnight(nextMonth(key) + '-01');
  const [orders, refunds] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(subtotal), 0) AS products, COALESCE(SUM(discount), 0) AS discounts,
        COALESCE(SUM(shipping), 0) AS postage, COALESCE(SUM(fee), 0) AS fees, COALESCE(SUM(total), 0) AS collected,
        COALESCE(SUM(ep_price), 0) AS courier, COUNT(ep_order_no) AS parcels
      FROM orders WHERE ${REAL_PAID} AND paid_at >= ? AND paid_at < ?`).bind(from, to).first(),
    db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amount FROM refunds WHERE status = 'refunded' AND updated_at >= ? AND updated_at < ?").bind(from, to).first()
  ]);
  const o = orders || {};
  const refunded = (refunds && refunds.amount) || 0;
  return {
    month: key,
    orders: o.orders || 0,
    products: o.products || 0,
    discounts: o.discounts || 0,
    postage: o.postage || 0,
    fees: o.fees || 0,
    collected: o.collected || 0,
    courier: o.courier || 0,
    parcels: o.parcels || 0,
    refunds: (refunds && refunds.count) || 0,
    refunded,
    net: (o.collected || 0) - (o.courier || 0) - refunded
  };
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const thisMonth = malaysiaDay(Date.now()).slice(0, 7);
  const asked = new URL(request.url).searchParams.get('month') || '';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= thisMonth ? asked : thisMonth;

  const months = [thisMonth];
  for (let i = 1; i < 12; i++) months.push(previousMonth(months[i - 1]));

  const [current, before, history] = await Promise.all([
    monthTotals(env.DB, month),
    monthTotals(env.DB, previousMonth(month)),
    Promise.all(months.slice(0, 6).map((key) => monthTotals(env.DB, key)))
  ]);

  return json({ month, thisMonth, months, current, previous: before, history });
}
