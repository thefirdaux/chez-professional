/*
 * Shared by the admin's Products, Shipping, Finance, Marketing and Customers pages:
 * the sign-in check, the "real paid order" filter and the stock counts.
 */
import { ensureSchema, isConfigured } from './orders.js';
import { requireAdmin } from './access.js';
import { json } from './http.js';
import { products } from '../../products.js';

/** Paid, not a test payment, not deleted from the admin list. */
export const REAL_PAID = "status = 'paid' AND (is_test IS NULL OR is_test = 0) AND deleted_at IS NULL";

/** Returns a response to send back when the request may not go on, otherwise null. */
export async function guard(request, env) {
  if (!isConfigured(env)) return json({ error: 'Orders are not set up yet.' }, 503);
  const admin = await requireAdmin(request, env);
  if (admin.error) return json({ error: admin.error }, admin.status);
  await ensureSchema(env.DB);
  return null;
}

export async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : null;
  } catch (e) {
    return null;
  }
}

export function parseItems(text) {
  try {
    const items = JSON.parse(text);
    return Array.isArray(items) ? items : [];
  } catch (e) {
    return [];
  }
}

/** Midnight in Malaysia (UTC+8) at the start of a YYYY-MM-DD day, as an ISO time in UTC. */
export function malaysiaMidnight(day) {
  return new Date(Date.parse(day + 'T00:00:00Z') - 8 * 60 * 60 * 1000).toISOString();
}

/* ---------- Stock ---------- */

// The bottles that are counted. Each shop option uses some of them: spray-2 is two sprays,
// a set is one of each of its parts (see `parts` in products.js).
const BUILT_IN_STOCK = [
  { key: 'spray', name: 'Keratin Spray Leave In', size: '135ml', image: '/assets/home/live/spray-1.jpg' },
  { key: 'shampoo', name: 'Keratin Treatment Shampoo', size: '280ml', image: '/assets/home/live/shampoo-1.jpg' },
  { key: 'mask', name: 'Keratin Treatment Mask', size: '280ml', image: '/assets/home/live/mask-1.jpg' },
  { key: 'tonic', name: 'Root Booster Hair Tonic', size: '135ml', image: '/assets/home/live/tonic-1.jpg' },
  { key: 'aqua', name: 'Aqua Base Styling Hydration', size: '1 unit', image: '/assets/shop/aqua.jpg' }
];

/** The counted items: the built-in bottles, then each product added on the admin Products page (counted as one item). */
export function stockItems() {
  const seen = {};
  const added = [];
  Object.keys(products).forEach((id) => {
    const p = products[id];
    if (!p.added || seen[p.added]) return;
    seen[p.added] = true;
    added.push({ key: p.added, name: p.name, size: '', image: p.image || '/assets/favicon-192.png', added: true });
  });
  return BUILT_IN_STOCK.concat(added);
}
export const DEFAULT_LOW = 10;
const STOCK_KEY = 'stock';

/** { spray: 2, ... }: bottles one unit of this shop option uses. */
export function bottlesIn(id) {
  const p = products[id];
  if (p && p.added) return { [p.added]: p.units || 1 };
  if (p && p.parts) {
    const out = {};
    p.parts.forEach((part) => {
      const inner = bottlesIn(part);
      Object.keys(inner).forEach((k) => { out[k] = (out[k] || 0) + inner[k]; });
    });
    return out;
  }
  const m = /^([a-z]+)-(\d+)$/.exec(id || '');
  return m && BUILT_IN_STOCK.some((s) => s.key === m[1]) ? { [m[1]]: Number(m[2]) } : {};
}

/** The counts the admin entered: { spray: { count, at, low } }. */
export async function readStockCounts(db) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(STOCK_KEY).first();
  try {
    return row ? JSON.parse(row.value) || {} : {};
  } catch (e) {
    return {};
  }
}

export async function saveStockCounts(db, counts) {
  return db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(STOCK_KEY, JSON.stringify(counts), new Date().toISOString())
    .run();
}

/**
 * Stock left of each item: the count the admin entered, less the bottles in real paid orders since then.
 * Items never counted have `left: null` (not tracked).
 */
export async function stockLevels(db) {
  const counts = await readStockCounts(db);
  const items = stockItems();
  const since = items.map((s) => counts[s.key] && counts[s.key].at).filter(Boolean).sort()[0];
  const sold = {};
  if (since) {
    const { results } = await db.prepare(`SELECT paid_at, items FROM orders WHERE ${REAL_PAID} AND paid_at >= ?`).bind(since).all();
    results.forEach((order) => {
      parseItems(order.items).forEach((line) => {
        const bottles = bottlesIn(line.id);
        Object.keys(bottles).forEach((key) => {
          const c = counts[key];
          if (c && order.paid_at >= c.at) sold[key] = (sold[key] || 0) + bottles[key] * (line.qty || 0);
        });
      });
    });
  }
  return items.map((item) => {
    const c = counts[item.key];
    const low = c && Number.isFinite(c.low) ? c.low : DEFAULT_LOW;
    if (!c) return Object.assign({}, item, { left: null, low, counted: null, countedAt: null, soldSince: 0, status: 'untracked' });
    const left = c.count - (sold[item.key] || 0);
    return Object.assign({}, item, {
      left,
      low,
      counted: c.count,
      countedAt: c.at,
      soldSince: sold[item.key] || 0,
      status: left <= 0 ? 'out' : left <= low ? 'low' : 'ok'
    });
  });
}
