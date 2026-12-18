/*
 * Visit counts per day for the admin (Dashboard, Analytics, Marketing, Ad return), read cheaply.
 *
 * Counting straight from page_views reads every page view in the period on each admin request, and
 * the database's free plan allows only so many reads a day. So each finished day (yesterday and
 * before) is counted once and kept in visit_stats; only today is counted live.
 *
 * A visitor id is made from the day, the IP and the browser (_lib/visits.js), so the same person
 * on two days has two ids: visitors over several days are the sum of each day's visitors, exactly
 * as COUNT(DISTINCT visitor) over the whole period gave.
 *
 * visit_stats rows: (day, kind, name, views, visitors), kind is
 *   'all' (name '')            every page view that day (always written, even 0, so the day is known done)
 *   'source' / 'device' / 'path'  per source, device and page name
 *   'cart' (name '')           visitors who opened the cart or the checkout
 */
import { malaysiaDay } from './visits.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// Set once the table and indexes exist. A promise is not kept between requests: Cloudflare drops one
// that a request started if that request ends first.
let tableReady = false;

async function ensureTable(db) {
  if (tableReady) return;
  await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS visit_stats (
        day TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
        views INTEGER NOT NULL, visitors INTEGER NOT NULL,
        PRIMARY KEY (day, kind, name)
      )`),
      // lets the checkout's source lookup and the old-row clean-up find rows without reading the whole table
      db.prepare('CREATE INDEX IF NOT EXISTS page_views_day_visitor ON page_views (day, visitor)'),
      db.prepare('CREATE INDEX IF NOT EXISTS page_views_at ON page_views (at)')
  ]);
  tableReady = true;
}

const nextDay = (day) => new Date(Date.parse(day + 'T00:00:00Z') + DAY_MS).toISOString().slice(0, 10);

/** Counts the days from..until (inclusive) straight from page_views, as visit_stats rows. */
async function countDays(db, from, until) {
  const [all, source, device, path, cart] = await Promise.all([
    db.prepare('SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND day <= ? GROUP BY day').bind(from, until).all(),
    db.prepare('SELECT day, source AS name, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND day <= ? GROUP BY day, source').bind(from, until).all(),
    db.prepare('SELECT day, device AS name, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND day <= ? GROUP BY day, device').bind(from, until).all(),
    db.prepare('SELECT day, path AS name, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND day <= ? GROUP BY day, path').bind(from, until).all(),
    db.prepare("SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE day >= ? AND day <= ? AND path IN ('Cart', 'Checkout') GROUP BY day").bind(from, until).all()
  ]);
  const rows = [];
  const seen = {};
  all.results.forEach((r) => { seen[r.day] = true; rows.push({ day: r.day, kind: 'all', name: '', views: r.views, visitors: r.visitors }); });
  // quiet days get an 'all' row of 0 too
  for (let day = from; day <= until; day = nextDay(day)) if (!seen[day]) rows.push({ day, kind: 'all', name: '', views: 0, visitors: 0 });
  source.results.forEach((r) => rows.push({ day: r.day, kind: 'source', name: r.name, views: r.views, visitors: r.visitors }));
  device.results.forEach((r) => rows.push({ day: r.day, kind: 'device', name: r.name, views: r.views, visitors: r.visitors }));
  path.results.forEach((r) => rows.push({ day: r.day, kind: 'path', name: r.name, views: r.views, visitors: r.visitors }));
  cart.results.forEach((r) => rows.push({ day: r.day, kind: 'cart', name: '', views: r.views, visitors: r.visitors }));
  return rows;
}

/**
 * The visit_stats rows for every day from `since` to today. Finished days come from visit_stats
 * (counted and saved the first time they are asked for); today is counted live.
 * since: 'YYYY-MM-DD', or null for every day since the first page view.
 */
export async function visitRows(db, since) {
  await ensureTable(db);
  const today = malaysiaDay(Date.now());
  if (!since) {
    // the first day with a page view (read from the day index, not the whole table)
    const first = await db.prepare('SELECT MIN(day) AS day FROM page_views').first();
    since = (first && first.day) || today;
  }
  const yesterday = malaysiaDay(Date.now() - DAY_MS);
  let saved = [];
  if (since <= yesterday) {
    saved = (await db.prepare('SELECT day, kind, name, views, visitors FROM visit_stats WHERE day >= ? AND day <= ?').bind(since, yesterday).all()).results;
    const done = {};
    saved.forEach((r) => { if (r.kind === 'all') done[r.day] = true; });
    let from = null;
    let until = null;
    for (let day = since; day <= yesterday; day = nextDay(day)) {
      if (done[day]) continue;
      if (!from) from = day;
      until = day;
    }
    if (from) {
      const fresh = (await countDays(db, from, until)).filter((r) => !done[r.day]);
      for (let i = 0; i < fresh.length; i += 50) {
        await db.batch(fresh.slice(i, i + 50).map((r) => db.prepare(
          'INSERT OR REPLACE INTO visit_stats (day, kind, name, views, visitors) VALUES (?, ?, ?, ?, ?)'
        ).bind(r.day, r.kind, r.name, r.views, r.visitors)));
      }
      saved = saved.concat(fresh);
    }
  }
  const live = since <= today ? await countDays(db, today, today) : [];
  return saved.concat(live);
}

/** Adds up rows of one kind by name: [{ name, views, visitors }], most visitors first. */
export function totalsBy(rows, kind, skip) {
  const out = {};
  rows.forEach((r) => {
    if (r.kind !== kind || (skip && skip.includes(r.name))) return;
    const t = out[r.name] || (out[r.name] = { name: r.name, views: 0, visitors: 0 });
    t.views += r.views;
    t.visitors += r.visitors;
  });
  return Object.values(out).sort((a, b) => b.visitors - a.visitors || b.views - a.views);
}

/** Views and visitors of one kind and name added up, e.g. ('all', '') or ('path', 'Checkout'). */
export function sumOf(rows, kind, name) {
  let views = 0;
  let visitors = 0;
  rows.forEach((r) => { if (r.kind === kind && r.name === (name || '')) { views += r.views; visitors += r.visitors; } });
  return { views, visitors };
}

/*
 * Steps inside the checkout page, for the funnel: one row per visitor, day and step, so pressing twice
 * counts once and page views stay as they are.
 *   'pay' pressed Buat Pesanan, 'gateway' the order was made and the buyer was sent to CHIP to pay
 */
export const STEPS = ['pay', 'gateway'];
let stepsReady = false;

async function ensureSteps(db) {
  if (stepsReady) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS checkout_steps (day TEXT NOT NULL, step TEXT NOT NULL, visitor TEXT NOT NULL, PRIMARY KEY (day, step, visitor))').run();
  stepsReady = true;
}

export async function recordStep(db, day, visitor, step) {
  await ensureSteps(db);
  await db.prepare('INSERT OR IGNORE INTO checkout_steps (day, step, visitor) VALUES (?, ?, ?)').bind(day, step, visitor).run();
}

/**
 * Buyers per step from the day `since` (Malaysia) on: { pay, gateway }, each counted once a day.
 * Steps are only recorded from 18 Dec 2026, and a browser can block them, but every order made also
 * proves both steps: it is saved when Buat Pesanan goes through, and has a CHIP purchase once the buyer
 * was sent to pay. So each day takes the larger of the two counts. Deleted and test orders are left out.
 */
export async function stepCounts(db, since) {
  await ensureSteps(db);
  const sinceIso = new Date(Date.parse(since + 'T00:00:00Z') - 8 * 60 * 60 * 1000).toISOString(); // midnight in Malaysia
  const [steps, orders] = await Promise.all([
    db.prepare('SELECT day, step, COUNT(*) AS n FROM checkout_steps WHERE day >= ? GROUP BY day, step').bind(since).all(),
    db.prepare('SELECT created_at, id, phone, chip_purchase_id FROM orders WHERE created_at >= ? AND (is_test IS NULL OR is_test = 0) AND deleted_at IS NULL').bind(sinceIso).all()
  ]);
  const days = {};
  const of = (day) => days[day] || (days[day] = { pay: 0, gateway: 0, payBuyers: new Set(), gatewayBuyers: new Set() });
  steps.results.forEach((r) => { if (STEPS.includes(r.step)) of(r.day)[r.step] = r.n; });
  orders.results.forEach((o) => {
    const day = of(malaysiaDay(Date.parse(o.created_at)));
    const buyer = String(o.phone || '').replace(/\D/g, '').slice(-9) || o.id; // 012… and 6012… are the same phone
    day.payBuyers.add(buyer);
    if (o.chip_purchase_id) day.gatewayBuyers.add(buyer);
  });
  const out = { pay: 0, gateway: 0 };
  Object.values(days).forEach((d) => {
    const gateway = Math.max(d.gateway, d.gatewayBuyers.size);
    out.gateway += gateway;
    out.pay += Math.max(d.pay, d.payBuyers.size, gateway);
  });
  return out;
}
