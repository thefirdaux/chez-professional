/*
 * Meta Pixel ID for Facebook and Instagram ads tracking. The admin sets it on the Settings page;
 * it is kept in D1 (table settings) and read by every page through /api/site-config.
 */
import { ensureSchema } from './orders.js';

const KEY = 'meta_pixel_id';

/** A Meta Pixel (dataset) ID is 15 or 16 digits. */
export function validPixelId(value) {
  return typeof value === 'string' && /^\d{15,16}$/.test(value);
}

export async function getPixelId(env) {
  if (!env.DB) return null;
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first();
    const id = row ? JSON.parse(row.value) : null;
    return validPixelId(id) ? id : null;
  } catch (error) {
    return null; // no settings table yet
  }
}

export async function setPixelId(env, id) {
  await ensureSchema(env.DB);
  if (!id) return env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(KEY).run();
  return env.DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(KEY, JSON.stringify(id), new Date().toISOString())
    .run();
}

/* ---------- Events the site sent (Settings > Pixel & tracking) ---------- */
export const PIXEL_EVENTS = ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Purchase'];

let logReady = null;
export function ensurePixelLog(db) {
  if (!logReady) {
    logReady = db.prepare('CREATE TABLE IF NOT EXISTS pixel_events (day TEXT NOT NULL, hour INTEGER NOT NULL, name TEXT NOT NULL, n INTEGER NOT NULL, last_at TEXT NOT NULL, PRIMARY KEY (day, hour, name))')
      .run().catch((error) => { logReady = null; throw error; });
  }
  return logReady;
}

/** Per event: how many in the last 24 hours and 7 days, and when the last one came. */
export async function pixelEventStats(db) {
  await ensurePixelLog(db);
  const hour = Math.floor(Date.now() / 3600000);
  const rows = (await db.prepare('SELECT name, SUM(CASE WHEN hour > ? THEN n ELSE 0 END) AS d1, SUM(CASE WHEN hour > ? THEN n ELSE 0 END) AS d7, MAX(last_at) AS last FROM pixel_events GROUP BY name')
    .bind(hour - 24, hour - 24 * 7).all()).results;
  return PIXEL_EVENTS.map((name) => {
    const r = rows.find((x) => x.name === name) || {};
    return { name, d1: r.d1 || 0, d7: r.d7 || 0, last: r.last || null };
  });
}

/* ---------- TikTok Pixel ---------- */
const TIKTOK_KEY = 'tiktok_pixel_id';

/** A TikTok Pixel ID: 20 capital letters and digits (e.g. C4ABCDEFGHIJKLMNOPQR). */
export function validTiktokId(value) {
  return typeof value === 'string' && /^[A-Z0-9]{18,24}$/.test(value);
}

export async function getTiktokId(env) {
  if (!env.DB) return null;
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(TIKTOK_KEY).first();
    const id = row ? JSON.parse(row.value) : null;
    return validTiktokId(id) ? id : null;
  } catch (error) {
    return null;
  }
}

export async function setTiktokId(env, id) {
  await ensureSchema(env.DB);
  if (!id) return env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(TIKTOK_KEY).run();
  return env.DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(TIKTOK_KEY, JSON.stringify(id), new Date().toISOString())
    .run();
}
