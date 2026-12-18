/*
 * POST /api/track   { path, ref, utm }   records one page view for the admin analytics.
 * or { step: 'pay' | 'gateway' }, a step inside the checkout page (_lib/visit-stats.js).
 * Sent by assets/track.js with navigator.sendBeacon; always answers 204.
 */
import { ensureSchema } from '../_lib/orders.js';
import { currentCatalog } from '../_lib/catalog-store.js';
import { recordStep, STEPS } from '../_lib/visit-stats.js';
import { pageName, isBot, deviceOf, sourceOf, visitorId, malaysiaDay } from '../_lib/visits.js';

const done = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  if (!env.DB) return done();
  // switched off in Settings > Pixel & tracking
  if (currentCatalog().tracking.visits === false) return done();
  const url = new URL(request.url);
  if (request.headers.get('Origin') !== url.origin) return done();
  // previews share the live database: our own testing there is not a visit
  if (url.hostname.endsWith('.pages.dev')) return done();
  const userAgent = request.headers.get('User-Agent') || '';
  if (isBot(userAgent)) return done();

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return done();
  }
  const step = body && STEPS.includes(body.step) ? body.step : null;
  const page = body && body.step ? null : pageName(body && body.path);
  if (!step && !page) return done();

  const now = Date.now();
  const day = malaysiaDay(now);
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const secret = env.ADMIN_PASSWORD || env.CHIP_SECRET_KEY || 'chez-professional';
  if (step) {
    await recordStep(env.DB, day, await visitorId(secret, day, ip, userAgent), step);
    return done();
  }
  const source = sourceOf({
    utm: String(body.utm || '').slice(0, 40),
    referrer: String(body.ref || '').slice(0, 300),
    userAgent,
    siteHost: url.hostname
  });

  await ensureSchema(env.DB);
  await env.DB.prepare('INSERT INTO page_views (at, day, path, source, device, visitor) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(now, day, page, source, deviceOf(userAgent), await visitorId(secret, day, ip, userAgent))
    .run();
  // Keep a little over a year of history
  if (Math.random() < 0.01) {
    await env.DB.prepare('DELETE FROM page_views WHERE at < ?').bind(now - 400 * 24 * 60 * 60 * 1000).run();
  }
  return done();
}
