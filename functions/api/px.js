/*
 * POST /api/px   { e }   counts one Meta Pixel event this site sent (assets/pixel.js, sendBeacon).
 * Shown in admin Settings > Pixel & tracking (Figma 54:220): per event, last 24 h, 7 days and last received.
 * Always answers 204.
 */
import { isBot, malaysiaDay } from '../_lib/visits.js';
import { ensurePixelLog, PIXEL_EVENTS } from '../_lib/meta.js';

const done = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  if (!env.DB) return done();
  const url = new URL(request.url);
  if (request.headers.get('Origin') !== url.origin) return done();
  if (isBot(request.headers.get('User-Agent') || '')) return done();
  let body;
  try {
    body = JSON.parse(await request.text());
  } catch (e) {
    return done();
  }
  const name = body && body.e;
  if (!PIXEL_EVENTS.includes(name)) return done();
  const now = Date.now();
  await ensurePixelLog(env.DB);
  await env.DB.prepare('INSERT INTO pixel_events (day, hour, name, n, last_at) VALUES (?, ?, ?, 1, ?) ON CONFLICT(day, hour, name) DO UPDATE SET n = n + 1, last_at = excluded.last_at')
    .bind(malaysiaDay(now), Math.floor(now / 3600000), name, new Date(now).toISOString())
    .run();
  if (Math.random() < 0.01) await env.DB.prepare('DELETE FROM pixel_events WHERE hour < ?').bind(Math.floor(now / 3600000) - 24 * 90).run();
  return done();
}
