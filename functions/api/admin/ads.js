/*
 * Analytics > Ad return (ROAS)   (signed-in admin only)
 * GET  /api/admin/ads?days=7|14|21|30|90|month
 *   Ad spend for the period (Meta read live when META_ADS_TOKEN is set, otherwise what was typed in),
 *   the paid orders that came from each ad channel (orders.source, see _lib/visits.js orderSource),
 *   and the return: sales from ads ÷ ad spend, and all shop sales ÷ ad spend.
 * POST /api/admin/ads
 *   { action: 'add', channel, start, end, amount (sen), note? }   ad spend typed in
 *   { action: 'delete', id }
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { visitRows, totalsBy } from '../../_lib/visit-stats.js';
import { metaAdsReady, adResults } from '../../_lib/meta-ads.js';
import { guard, readBody, malaysiaMidnight, REAL_PAID } from '../../_lib/admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Ad channels and the visit sources that count as coming from them
export const CHANNELS = {
  Meta: ['Facebook', 'Instagram'],
  TikTok: ['TikTok'],
  Google: ['Google'],
  Other: []
};

const dayNumber = (day) => Math.round(Date.parse(day + 'T00:00:00Z') / DAY_MS);

function period(param) {
  const now = Date.now();
  const today = malaysiaDay(now);
  const requested = Number(param);
  const days = param === 'month' ? Number(today.slice(8, 10)) : [7, 14, 21, 30, 90].includes(requested) ? requested : 30;
  const list = [];
  for (let i = days - 1; i >= 0; i--) list.push(malaysiaDay(now - i * DAY_MS));
  return { days, list, since: list[0], until: today };
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const p = period(new URL(request.url).searchParams.get('days'));
  const db = env.DB;
  const ready = metaAdsReady(env);

  const [entries, orders, visits, tracked, meta] = await Promise.all([
    db.prepare('SELECT id, channel, start_day AS start, end_day AS "end", amount, note FROM ad_spend ORDER BY start_day DESC, id DESC LIMIT 200').all(),
    db.prepare(`SELECT paid_at, total, source FROM orders WHERE ${REAL_PAID} AND paid_at >= ?`).bind(malaysiaMidnight(p.since)).all(),
    visitRows(db, p.since).then((rows) => ({ results: totalsBy(rows, 'source').map((r) => ({ source: r.name, visitors: r.visitors })) })),
    // the first order that has a source: orders before it can't be told apart
    db.prepare(`SELECT MIN(created_at) AS first FROM orders WHERE source IS NOT NULL`).first(),
    ready ? adResults(env, p.since, p.until).catch((error) => ({ error: error.message })) : null
  ]);

  // Spend per channel per day
  const index = {};
  p.list.forEach((day, i) => { index[day] = i; });
  const spend = {};
  Object.keys(CHANNELS).forEach((c) => { spend[c] = p.list.map(() => 0); });
  const metaLive = !!(meta && !meta.error);
  if (metaLive) (meta.days || []).forEach((d) => { if (d.day in index) spend.Meta[index[d.day]] += d.spend; });
  entries.results.forEach((e) => {
    if (e.channel === 'Meta' && metaLive) return; // Meta's own numbers are used instead
    const total = dayNumber(e.end) - dayNumber(e.start) + 1;
    if (!(e.channel in spend) || total < 1) return;
    for (let n = dayNumber(e.start); n <= dayNumber(e.end); n++) {
      const day = new Date(n * DAY_MS).toISOString().slice(0, 10);
      if (day in index) spend[e.channel][index[day]] += e.amount / total;
    }
  });

  // Paid orders per channel and per day
  const channelOf = {};
  Object.keys(CHANNELS).forEach((c) => CHANNELS[c].forEach((s) => { channelOf[s] = c; }));
  const sales = {};
  const count = {};
  Object.keys(CHANNELS).forEach((c) => { sales[c] = 0; count[c] = 0; });
  const daily = p.list.map((day) => ({ day, spend: 0, sales: 0, adSales: 0 }));
  let allSales = 0;
  let allOrders = 0;
  orders.results.forEach((o) => {
    const day = malaysiaDay(Date.parse(o.paid_at));
    allSales += o.total;
    allOrders += 1;
    if (day in index) daily[index[day]].sales += o.total;
    const c = channelOf[o.source];
    if (!c) return;
    sales[c] += o.total;
    count[c] += 1;
    if (day in index) daily[index[day]].adSales += o.total;
  });
  const visitors = {};
  visits.results.forEach((v) => { const c = channelOf[v.source]; if (c) visitors[c] = (visitors[c] || 0) + v.visitors; });

  const channels = Object.keys(CHANNELS).map((name) => {
    const s = Math.round(spend[name].reduce((a, b) => a + b, 0));
    return {
      name,
      live: name === 'Meta' && metaLive,
      spend: s,
      visitors: visitors[name] || 0,
      orders: count[name],
      sales: sales[name],
      roas: s ? Math.round(sales[name] / s * 100) / 100 : null
    };
  }).filter((c) => c.spend || c.orders || c.name !== 'Other');
  p.list.forEach((day, i) => { daily[i].spend = Math.round(Object.keys(spend).reduce((a, c) => a + spend[c][i], 0)); });

  const totalSpend = channels.reduce((a, c) => a + c.spend, 0);
  const adSales = channels.reduce((a, c) => a + c.sales, 0);
  const adOrders = channels.reduce((a, c) => a + c.orders, 0);
  return json({
    days: p.days,
    since: p.since,
    until: p.until,
    tracking: (tracked && tracked.first) || null,
    meta: { ready, live: metaLive, error: meta && meta.error ? meta.error : null,
      // what Meta itself counts (its pixel and its attribution window)
      reported: metaLive ? { purchases: meta.purchases, value: meta.value, roas: meta.roas } : null },
    totals: {
      spend: totalSpend,
      adSales,
      adOrders,
      sales: allSales,
      orders: allOrders,
      roas: totalSpend ? Math.round(adSales / totalSpend * 100) / 100 : null,
      blended: totalSpend ? Math.round(allSales / totalSpend * 100) / 100 : null,
      perOrder: totalSpend && adOrders ? Math.round(totalSpend / adOrders) : null
    },
    channels,
    daily,
    entries: entries.results
  });
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const body = await readBody(request);
  if (!body) return json({ error: 'Nothing was sent.' }, 400);

  if (body.action === 'delete') {
    const id = Number(body.id);
    if (!Number.isInteger(id)) return json({ error: 'Not found.' }, 400);
    await env.DB.prepare('DELETE FROM ad_spend WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  if (body.action === 'add') {
    const channel = String(body.channel || '');
    if (!(channel in CHANNELS)) return json({ error: 'Choose where the ads ran.' }, 400);
    const start = String(body.start || '');
    const end = String(body.end || start);
    if (!DAY.test(start) || !DAY.test(end)) return json({ error: 'Choose the dates the money was spent.' }, 400);
    if (end < start) return json({ error: 'The end date is before the start date.' }, 400);
    if (dayNumber(end) - dayNumber(start) > 366) return json({ error: 'Up to one year at a time.' }, 400);
    const amount = Number(body.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000000) return json({ error: 'Amount: between RM0.01 and RM1,000,000.' }, 400);
    const note = String(body.note || '').trim().slice(0, 80) || null;
    await env.DB.prepare('INSERT INTO ad_spend (channel, start_day, end_day, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(channel, start, end, amount, note, new Date().toISOString()).run();
    return json({ ok: true });
  }
  return json({ error: 'Unknown action.' }, 400);
}
