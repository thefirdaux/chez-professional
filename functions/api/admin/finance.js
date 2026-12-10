/*
 * Finance page (Figma 14:387).
 * GET /api/admin/finance?month=YYYY-MM   (signed-in admin only; default this month, Malaysian time)
 * `chip`: CHIP balance now and the month's CHIP turnover and fees (null if CHIP can't be reached).
 * `transactions`: the month's CHIP payments (paid and failed) and refunds paid back.
 * `issues`: reconciliation, CHIP against the orders: payments CHIP has but the order doesn't,
 *   amounts that differ, the month's totals not matching, refunds not paid back yet.
 * POST { action: 'markPaid', id }  checks the order's CHIP payment and marks it paid if CHIP says so.
 *
 * Money in and out for the month: products sold, voucher discounts, postage and payment fees the
 * buyers paid, what EasyParcel charged for the couriers, and refunds marked as paid back.
 * Also the last 6 months side by side. Test payments are left out.
 * CHIP's own fees are not known here (they show in the CHIP portal).
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { guard, readBody, malaysiaMidnight, REAL_PAID } from '../../_lib/admin.js';
import { applyPaidPurchase } from '../../_lib/orders.js';
import * as chip from '../../_lib/chip.js';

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

  const from = malaysiaMidnight(month + '-01');
  const to = malaysiaMidnight(nextMonth(month) + '-01');
  const testMode = env.CHIP_TEST_MODE === '1';
  const [chipData, transactions, issues] = await Promise.all([
    chipNumbers(env, from, to),
    monthTransactions(env, from, to),
    openIssues(env, month, from, to, testMode)
  ]);
  if (chipData) {
    // CHIP's month total against the orders paid in the month (test payments only count in test mode)
    const orders = await env.DB.prepare("SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS n FROM orders WHERE status = 'paid' AND deleted_at IS NULL AND paid_at >= ? AND paid_at < ? AND COALESCE(is_test, 0) = ?")
      .bind(from, to, testMode ? 1 : 0).first();
    const diff = chipData.turnover.amount - ((orders && orders.total) || 0);
    if (diff !== 0) {
      issues.push({ type: 'totals', title: monthName(month) + ' \u00b7 CHIP ' + money(chipData.turnover.amount), text: 'Orders paid add up to ' + money((orders && orders.total) || 0) + ' (' + (diff > 0 ? 'CHIP has ' : 'orders have ') + money(Math.abs(diff)) + ' more)' });
    }
  }
  return json({ month, thisMonth, months, current, previous: before, history, chip: chipData, testMode, transactions, issues });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (key) => MONTHS[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
const money = (sen) => 'RM ' + (sen / 100).toFixed(2);

async function chipNumbers(env, from, to) {
  try {
    const [bal, turn] = await Promise.all([
      chip.balance(env),
      chip.turnover(env, Math.floor(Date.parse(from) / 1000), Math.floor(Date.parse(to) / 1000))
    ]);
    return { balance: bal, turnover: turn };
  } catch (error) {
    console.error('CHIP numbers', error.message);
    return null;
  }
}

/** Fetches how the buyer paid and CHIP's fee for paid orders that don't have them yet (a few per visit). */
async function fillPaymentInfo(env, rows, issues) {
  const missing = rows.filter((o) => o.status === 'paid' && o.chip_purchase_id && o.chip_method == null).slice(0, 10);
  await Promise.all(missing.map(async (o) => {
    try {
      const purchase = await chip.getPurchase(env, o.chip_purchase_id);
      const info = chip.paymentInfo(purchase);
      o.chip_method = info.method || '';
      o.chip_fee = info.fee;
      await env.DB.prepare('UPDATE orders SET chip_method = ?, chip_fee = ? WHERE id = ?').bind(o.chip_method, info.fee, o.id).run();
      const charged = purchase.purchase && Number(purchase.purchase.total);
      if (issues && Number.isFinite(charged) && charged !== o.total) {
        issues.push({ type: 'amount', id: o.id, title: o.id + ' \u00b7 ' + money(o.total), text: 'CHIP charged ' + money(charged) + ', differs by ' + money(Math.abs(charged - o.total)) });
      }
    } catch (error) {
      console.error('CHIP purchase', o.id, error.message);
    }
  }));
}

async function monthTransactions(env, from, to) {
  const [orders, refunds] = await Promise.all([
    env.DB.prepare(`SELECT id, created_at, paid_at, status, total, is_test, chip_purchase_id, chip_method, chip_fee, name FROM orders
      WHERE deleted_at IS NULL AND chip_purchase_id IS NOT NULL AND status IN ('paid', 'failed') AND COALESCE(paid_at, created_at) >= ? AND COALESCE(paid_at, created_at) < ?
      ORDER BY COALESCE(paid_at, created_at) DESC LIMIT 500`).bind(from, to).all(),
    env.DB.prepare(`SELECT r.id, r.order_id, r.updated_at, r.amount, o.chip_purchase_id, o.chip_method, o.is_test, o.name FROM refunds r LEFT JOIN orders o ON o.id = r.order_id
      WHERE r.status = 'refunded' AND r.updated_at >= ? AND r.updated_at < ? ORDER BY r.updated_at DESC`).bind(from, to).all()
  ]);
  await fillPaymentInfo(env, orders.results);
  const rows = orders.results.map((o) => ({
    at: o.paid_at || o.created_at, chipId: o.chip_purchase_id, order: o.id, name: o.name, method: o.chip_method || null,
    amount: o.total, fee: o.chip_fee == null ? null : o.chip_fee, status: o.status === 'paid' ? 'success' : 'failed', test: Boolean(o.is_test)
  })).concat(refunds.results.map((r) => ({
    at: r.updated_at, chipId: r.chip_purchase_id, order: r.order_id, name: r.name, method: r.chip_method || null,
    amount: r.amount, fee: null, status: 'refund', test: Boolean(r.is_test)
  })));
  return rows.sort((a, b) => (a.at < b.at ? 1 : -1));
}

async function openIssues(env, month, from, to, testMode) {
  const issues = [];
  // Orders still unpaid here, 15 minutes to 7 days old: has CHIP got the money? (missed callback)
  const now = Date.now();
  const unpaid = await env.DB.prepare(`SELECT * FROM orders WHERE deleted_at IS NULL AND chip_purchase_id IS NOT NULL AND status IN ('pending', 'failed')
    AND created_at >= ? AND created_at < ? ORDER BY created_at DESC LIMIT 8`)
    .bind(new Date(now - 7 * 86400000).toISOString(), new Date(now - 15 * 60000).toISOString()).all();
  await Promise.all(unpaid.results.map(async (o) => {
    try {
      const purchase = await chip.getPurchase(env, o.chip_purchase_id);
      if (purchase.status === 'paid') {
        issues.push({ type: 'unpaid', id: o.id, title: o.id + ' \u00b7 ' + money(o.total), text: 'Paid in CHIP, still ' + (o.status === 'failed' ? 'failed' : 'unpaid') + ' here' });
      }
    } catch (error) {
      console.error('CHIP purchase', o.id, error.message);
    }
  }));
  // Paid orders of the month whose CHIP amount was never checked
  const paid = await env.DB.prepare(`SELECT id, status, total, chip_purchase_id, chip_method FROM orders WHERE deleted_at IS NULL AND status = 'paid'
    AND chip_purchase_id IS NOT NULL AND chip_method IS NULL AND paid_at >= ? AND paid_at < ? LIMIT 10`).bind(from, to).all();
  await fillPaymentInfo(env, paid.results, issues);
  // Refund requests waiting more than 3 days
  const waiting = await env.DB.prepare("SELECT order_id, amount, status, created_at FROM refunds WHERE status IN ('open', 'approved') AND created_at < ? ORDER BY created_at")
    .bind(new Date(now - 3 * 86400000).toISOString()).all();
  waiting.results.forEach((r) => {
    issues.push({ type: 'refund', id: r.order_id, title: r.order_id + ' \u00b7 ' + money(r.amount), text: r.status === 'approved' ? 'Refund approved, not paid back in CHIP yet' : 'Refund request waiting for a decision' });
  });
  return issues;
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const body = await readBody(request);
  if (body && body.action === 'debugTmp') {
    const out = {};
    try {
      const pu = await chip.getPurchase(env, body.chipId);
      out.keys = Object.keys(pu); out.td = pu.transaction_data; out.payment = pu.payment; out.status = pu.status; out.is_test = pu.is_test;
    } catch (e) { out.err = e.message; }
    try {
      const q = new URLSearchParams({ currency: 'MYR', from: String(body.from), to: String(body.to) });
      const res = await fetch('https://gate.chip-in.asia/api/v1/account/json/turnover/?' + q, { headers: { Authorization: 'Bearer ' + env.CHIP_SECRET_KEY } });
      out.turn = [res.status, await res.text()];
    } catch (e) { out.terr = e.message; }
    return json(out);
  }
  if (!body || body.action !== 'markPaid' || typeof body.id !== 'string') return json({ error: 'Invalid request.' }, 400);
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(body.id).first();
  if (!order || !order.chip_purchase_id) return json({ error: 'Order not found.' }, 404);
  if (order.status === 'paid') return json({ ok: true, status: 'paid' });
  const purchase = await chip.getPurchase(env, order.chip_purchase_id);
  if (purchase.status !== 'paid') return json({ error: 'CHIP does not show this payment as paid (status: ' + purchase.status + ').' }, 400);
  if (!(await applyPaidPurchase(env, order, purchase))) {
    return json({ error: 'CHIP has a payment, but its amount or reference does not match this order. Check it in the CHIP portal.' }, 400);
  }
  return json({ ok: true, status: 'paid' });
}
