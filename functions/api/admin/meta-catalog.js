/*
 * GET /api/admin/meta-catalog  (signed-in admin only): the Products > Meta Catalog tab (Figma 15:515).
 * Every option in /meta-catalog.csv with its price, availability and a status: Meta's own review
 * status when META_ADS_TOKEN can read the catalogue, otherwise the shop's own checks (picture,
 * description, price). Also Meta's feeds and their uploads (Sync log) when they can be read.
 *
 * POST { action: 'select', off: [ids] }  options left out of the feed (at least one stays in)
 * POST { action: 'sync' }                asks Meta to read the feed now (needs the token and a feed)
 */
import { isConfigured } from '../../_lib/orders.js';
import { requireAdmin } from '../../_lib/access.js';
import { json } from '../../_lib/http.js';
import { catalogRows, unitsLeftById } from '../../meta-catalog.csv.js';
import { SITE } from '../../_lib/catalog.js';
import { loadCatalog, saveCatalog } from '../../_lib/catalog-store.js';
import { ensureAuditLog } from './_middleware.js';
import { metaAdsReady, catalogStatus, feedUploads, uploadFeed } from '../../_lib/meta-ads.js';

const FEED_URL = SITE + '/meta-catalog.csv';

// Meta writes prices as "RM38.00" or "MYR38.00": just the number, in sen
function sen(text) {
  const n = String(text || '').replace(/[^\d.]/g, '');
  return n ? Math.round(Number(n) * 100) : null;
}

async function imageOk(env, origin, path, seen) {
  if (!path.startsWith('/assets/')) return true;
  if (!(path in seen)) {
    seen[path] = env.ASSETS
      ? env.ASSETS.fetch(new Request(origin + path, { method: 'HEAD' })).then((r) => r.ok, () => true)
      : Promise.resolve(true);
  }
  return seen[path];
}

export async function onRequestGet({ request, env }) {
  if (!isConfigured(env)) return json({ error: 'Orders are not set up yet.' }, 503);
  const admin = await requireAdmin(request, env);
  if (admin.error) return json({ error: admin.error }, admin.status);

  const origin = new URL(request.url).origin;
  let left = {};
  try {
    left = await unitsLeftById(env.DB);
  } catch (error) {
    console.error('Stock', error.message);
  }

  let meta = null;
  let metaError = null;
  if (metaAdsReady(env)) {
    try {
      meta = await catalogStatus(env);
    } catch (error) {
      metaError = error.message;
    }
  }
  const metaItems = {};
  ((meta && meta.items) || []).forEach((item) => { metaItems[item.id] = item; });

  const seen = {};
  const rows = await Promise.all(catalogRows(left, true).map(async (r) => {
    const price = sen(r.sale_price || r.price);
    const problems = [];
    if (!(await imageOk(env, origin, r.image_link.replace(SITE, ''), seen))) problems.push('Missing image');
    if (!r.description || r.description.length < 20) problems.push('Missing description');
    if (!price) problems.push('No price');
    const m = metaItems[r.id] || null;
    let status;
    if (r.off) status = { text: 'Not sent', tone: 'muted' };
    else if (problems.length) status = { text: problems[0], tone: 'down' };
    else if (!m) status = meta ? { text: 'Not in Meta yet', tone: 'wait' } : { text: 'Ready', tone: 'up' };
    else if (m.errors.length || m.review === 'rejected') status = { text: m.errors[0] || 'Rejected', tone: 'down' };
    else if (sen(m.sale || m.price) !== price) status = { text: 'Price mismatch', tone: 'down' };
    else if (m.review === 'approved') status = { text: 'Approved', tone: 'up' };
    else status = { text: 'Pending review', tone: 'wait' };
    return {
      id: r.id, title: r.title, group: r.item_group_id, price, was: r.sale_price ? sen(r.price) : null,
      left: r.id in left ? left[r.id] : null, availability: r.availability, image: r.image_link,
      link: r.link, off: r.off, problems, status
    };
  }));

  const feed = meta && meta.feeds && meta.feeds[0] ? meta.feeds[0] : null;
  let uploads = [];
  if (feed) {
    try {
      uploads = await feedUploads(env, feed.id);
    } catch (error) {
      console.error('Feed uploads', error.message);
    }
  }
  let changes = [];
  try {
    await ensureAuditLog(env.DB);
    changes = (await env.DB.prepare("SELECT at, area, action, target, ok FROM audit_log WHERE area IN ('products', 'meta-catalog', 'product-image') ORDER BY id DESC LIMIT 30").all()).results;
  } catch (error) {
    console.error('Audit log', error.message);
  }
  const sent = rows.filter((r) => !r.off);
  return json({
    feedUrl: FEED_URL,
    connected: !!(meta && meta.catalog),
    tokenSet: metaAdsReady(env),
    metaError,
    catalog: meta ? meta.catalog : null,
    feed,
    uploads,
    changes,
    totals: {
      all: rows.length,
      sent: sent.length,
      approved: meta ? sent.filter((r) => r.status.text === 'Approved').length : null,
      errors: sent.filter((r) => r.status.tone === 'down').length,
      outOfStock: sent.filter((r) => r.availability === 'out of stock').length
    },
    rows
  });
}

export async function onRequestPost({ request, env }) {
  if (!isConfigured(env)) return json({ error: 'Orders are not set up yet.' }, 503);
  const admin = await requireAdmin(request, env);
  if (admin.error) return json({ error: admin.error }, admin.status);
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: 'Invalid request.' }, 400);
  }

  if (body && body.action === 'select') {
    const ids = catalogRows(null, true).map((r) => r.id);
    const off = Array.isArray(body.off) ? body.off.filter((id) => ids.includes(id)) : null;
    if (!off) return json({ error: 'Invalid request.' }, 400);
    if (off.length === ids.length) return json({ error: 'Keep at least one product in the catalogue.' }, 400);
    const catalog = JSON.parse(JSON.stringify(await loadCatalog(env, true)));
    catalog.meta = Object.assign({}, catalog.meta, { off });
    await saveCatalog(env.DB, catalog);
    return json({ ok: true, off });
  }

  if (body && body.action === 'sync') {
    if (!metaAdsReady(env)) return json({ error: 'Connect Meta first (add META_ADS_TOKEN in Cloudflare).' }, 400);
    try {
      const meta = await catalogStatus(env);
      const feed = meta.feeds && meta.feeds[0];
      if (!feed) return json({ error: 'The catalogue has no data feed yet. Add ' + FEED_URL + ' as a scheduled feed in Commerce Manager.' }, 400);
      await uploadFeed(env, feed.id, FEED_URL);
      return json({ ok: true });
    } catch (error) {
      return json({ error: 'Meta: ' + error.message }, 502);
    }
  }
  return json({ error: 'Invalid request.' }, 400);
}
