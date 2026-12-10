/*
 * GET  /api/admin/marketing?days=7|30|90   (signed-in admin only)
 *   Voucher codes (products.js plus the admin's changes) with their use, referral codes typed at checkout,
 *   where visitors came from, the Meta Pixel and what Meta received from it, Meta ad results
 *   (when META_ADS_TOKEN is set, see _lib/meta-ads.js) and the products in the Meta catalogue feed.
 * POST /api/admin/marketing
 *   { action: 'voucher', was?, code, type: 'fixed'|'percent'|'ship', value, start, end, limit, off }   add or change a voucher
 *   { action: 'pause', code, off }   pause or restart one
 *   { action: 'delete', code }       remove one (orders that used it keep the code)
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { getPixelId } from '../../_lib/meta.js';
import { metaAdsReady, adResults, pixelEvents } from '../../_lib/meta-ads.js';
import { loadCatalog, saveCatalog } from '../../_lib/catalog-store.js';
import { catalogRows, productSets, bestSellerIds, BEST_SET } from '../../meta-catalog.csv.js';
import { vouchers, malaysiaToday } from '../../../products.js';
import { guard, readBody, malaysiaMidnight, REAL_PAID } from '../../_lib/admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Active, Paused, Scheduled, Ended or Used up. */
function voucherStatus(v, used, today) {
  if (v.off) return 'Paused';
  if (v.start && today < v.start) return 'Scheduled';
  if (v.end && today > v.end) return 'Ended';
  if (v.limit && used >= v.limit) return 'Used up';
  return 'Active';
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  await loadCatalog(env, true);

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const sinceDay = malaysiaDay(Date.now() - (days - 1) * DAY_MS);
  const today = malaysiaToday();
  const since = malaysiaMidnight(sinceDay);
  const db = env.DB;

  const pixelId = await getPixelId(env);
  const ready = metaAdsReady(env);
  const [voucherRows, usedRows, referralRows, sources, totals, ads, pixel] = await Promise.all([
    db.prepare(`SELECT voucher AS code, COUNT(*) AS orders, COALESCE(SUM(discount), 0) AS discount, COALESCE(SUM(total), 0) AS sales,
        MAX(paid_at) AS last FROM orders WHERE ${REAL_PAID} AND voucher IS NOT NULL AND voucher != '' AND paid_at >= ? GROUP BY voucher`).bind(since).all(),
    // all-time use, counted the same way as the limit at checkout
    db.prepare("SELECT voucher AS code, COUNT(*) AS n FROM orders WHERE status = 'paid' AND voucher IS NOT NULL AND voucher != '' GROUP BY voucher").all(),
    db.prepare(`SELECT referral AS code, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales, MAX(paid_at) AS last
      FROM orders WHERE ${REAL_PAID} AND referral IS NOT NULL AND referral != '' AND paid_at >= ? GROUP BY referral ORDER BY orders DESC, sales DESC LIMIT 50`).bind(since).all(),
    db.prepare("SELECT source AS name, COUNT(DISTINCT visitor) AS visitors, COUNT(*) AS views FROM page_views WHERE day >= ? AND source != 'Internal' GROUP BY source ORDER BY visitors DESC").bind(sinceDay).all(),
    db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales FROM orders WHERE ${REAL_PAID} AND paid_at >= ?`).bind(since).first(),
    ready ? adResults(env, sinceDay, today).catch((error) => ({ error: error.message })) : null,
    ready && pixelId ? pixelEvents(env, pixelId).catch((error) => ({ error: error.message })) : null
  ]);

  const period = {};
  voucherRows.results.forEach((row) => { period[row.code] = row; });
  const used = {};
  usedRows.results.forEach((row) => { used[row.code] = row.n; });
  // Every code the shop has now, then old codes still on orders
  const codes = Object.keys(vouchers).concat(Object.keys(period).filter((code) => !(code in vouchers)));
  const voucherList = codes.map((code) => {
    const v = vouchers[code];
    const p = period[code] || {};
    return Object.assign(v ? { code, type: v.type, value: v.value, start: v.start, end: v.end, limit: v.limit, off: v.off, status: voucherStatus(v, used[code] || 0, today) }
      : { code, type: null, value: null, start: null, end: null, limit: null, off: false, status: 'Removed' }, {
      used: used[code] || 0, orders: p.orders || 0, discount: p.discount || 0, sales: p.sales || 0, last: p.last || null
    });
  });

  let best = [];
  try {
    best = await bestSellerIds(env.DB);
  } catch (error) {
    console.error('Best sellers', error.message);
  }
  return json({
    days,
    since: sinceDay,
    today,
    totals: { orders: (totals && totals.orders) || 0, sales: (totals && totals.sales) || 0 },
    vouchers: voucherList,
    referrals: referralRows.results,
    sources: sources.results,
    meta: { pixelId, adsReady: ready },
    ads,
    pixel,
    catalog: catalogRows().map((r) => ({ id: r.id, title: r.title, price: r.price, sale: r.sale_price, link: r.link, image: r.image_link, group: r.item_group_id })),
    sets: [Object.assign({}, BEST_SET, { ids: best, on: true })].concat(productSets().map((x) => ({ id: x.id, name: x.name, ids: x.ids, on: x.on !== false })))
  });
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function readVoucher(body) {
  const code = String(body.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new Error('Code: 3 to 20 letters or numbers, no spaces.');
  const type = body.type;
  if (!['fixed', 'percent', 'ship'].includes(type)) throw new Error('Choose a voucher type.');
  let value = 0;
  if (type === 'fixed') {
    value = Number(body.value);
    if (!Number.isInteger(value) || value < 1 || value > 100000) throw new Error('Amount: between RM0.01 and RM1,000.');
  } else if (type === 'percent') {
    value = Number(body.value);
    if (!Number.isInteger(value) || value < 1 || value > 100) throw new Error('Percent: a whole number from 1 to 100.');
  }
  const start = body.start ? String(body.start) : null;
  const end = body.end ? String(body.end) : null;
  if ((start && !DAY.test(start)) || (end && !DAY.test(end))) throw new Error('Dates are not valid.');
  if (start && end && end < start) throw new Error('The end date is before the start date.');
  let limit = null;
  if (body.limit !== null && body.limit !== undefined && body.limit !== '') {
    limit = Number(body.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000000) throw new Error('Limit: a whole number, or leave it empty for no limit.');
  }
  return { code, spec: { type, value, start, end, limit, off: !!body.off } };
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);

  const catalog = JSON.parse(JSON.stringify(await loadCatalog(env, true)));
  // The first save copies products.js's list; after that the admin's list is the list
  const list = catalog.vouchers = JSON.parse(JSON.stringify(vouchers));
  const code = String(body.code || '').trim().toUpperCase();
  try {
    if (body.action === 'voucher') {
      const { code: newCode, spec } = readVoucher(body);
      const was = String(body.was || '').toUpperCase();
      if (newCode !== was && list[newCode]) throw new Error('There is already a voucher ' + newCode + '.');
      if (was) delete list[was];
      list[newCode] = spec;
    } else if (body.action === 'pause') {
      if (!list[code]) throw new Error('No voucher ' + code + '.');
      list[code].off = !!body.off;
    } else if (body.action === 'delete') {
      if (!list[code]) throw new Error('No voucher ' + code + '.');
      delete list[code];
    } else if (body.action === 'set') {
      // A product set (Marketing > Catalog): goes into the feed as custom_label_0
      const name = String(body.name || '').trim().replace(/,/g, ' ').slice(0, 40);
      if (name.length < 2) throw new Error('Give the set a name.');
      if (name.toLowerCase() === BEST_SET.name.toLowerCase()) throw new Error('That name is used by the automatic set.');
      const known = catalogRows(null, true).map((r) => r.id);
      const ids = (Array.isArray(body.ids) ? body.ids : []).filter((id) => known.includes(id));
      if (!ids.length) throw new Error('Pick at least one product.');
      catalog.meta = Object.assign({}, catalog.meta);
      const sets = Array.isArray(catalog.meta.sets) ? catalog.meta.sets : [];
      const id = body.id ? String(body.id) : 's' + Date.now().toString(36);
      if (sets.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('There is already a set called ' + name + '.');
      const spec = { id, name, ids, on: body.on !== false };
      const at = sets.findIndex((x) => x.id === id);
      if (at >= 0) sets[at] = spec; else sets.push(spec);
      catalog.meta.sets = sets.slice(0, 20);
    } else if (body.action === 'deleteSet') {
      catalog.meta = Object.assign({}, catalog.meta);
      catalog.meta.sets = (catalog.meta.sets || []).filter((x) => x.id !== String(body.id || ''));
    } else {
      return json({ error: 'Invalid request.' }, 400);
    }
  } catch (error) {
    return json({ error: error.message }, 400);
  }
  await saveCatalog(env.DB, catalog);
  return json({ ok: true });
}
