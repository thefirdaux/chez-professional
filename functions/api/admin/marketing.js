/*
 * GET /api/admin/marketing?days=7|30|90   (signed-in admin only)
 * Voucher codes (from products.js) and how often each was used, referral codes typed at checkout,
 * where visitors came from, and the Meta Pixel ID. Real paid orders only.
 */
import { json } from '../../_lib/http.js';
import { malaysiaDay } from '../../_lib/visits.js';
import { getPixelId } from '../../_lib/meta.js';
import { vouchers } from '../../../products.js';
import { guard, malaysiaMidnight, REAL_PAID } from '../../_lib/admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const sinceDay = malaysiaDay(Date.now() - (days - 1) * DAY_MS);
  const since = malaysiaMidnight(sinceDay);
  const db = env.DB;

  const [voucherRows, referralRows, sources, totals, pixelId] = await Promise.all([
    db.prepare(`SELECT voucher AS code, COUNT(*) AS orders, COALESCE(SUM(discount), 0) AS discount, COALESCE(SUM(total), 0) AS sales,
        MAX(paid_at) AS last FROM orders WHERE ${REAL_PAID} AND voucher IS NOT NULL AND voucher != '' AND paid_at >= ? GROUP BY voucher`).bind(since).all(),
    db.prepare(`SELECT referral AS code, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales, MAX(paid_at) AS last
      FROM orders WHERE ${REAL_PAID} AND referral IS NOT NULL AND referral != '' AND paid_at >= ? GROUP BY referral ORDER BY orders DESC, sales DESC LIMIT 50`).bind(since).all(),
    db.prepare("SELECT source AS name, COUNT(DISTINCT visitor) AS visitors, COUNT(*) AS views FROM page_views WHERE day >= ? AND source != 'Internal' GROUP BY source ORDER BY visitors DESC").bind(sinceDay).all(),
    db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales FROM orders WHERE ${REAL_PAID} AND paid_at >= ?`).bind(since).first(),
    getPixelId(env)
  ]);

  // Every code in products.js, used or not, plus any old code still on orders
  const used = {};
  voucherRows.results.forEach((row) => { used[row.code] = row; });
  const codes = Object.keys(vouchers).concat(Object.keys(used).filter((code) => !(code in vouchers)));
  const voucherList = codes.map((code) => Object.assign(
    { code, value: vouchers[code] == null ? null : vouchers[code], active: code in vouchers, orders: 0, discount: 0, sales: 0, last: null },
    used[code] || {}
  ));

  return json({
    days,
    totals: { orders: (totals && totals.orders) || 0, sales: (totals && totals.sales) || 0 },
    vouchers: voucherList,
    referrals: referralRows.results,
    sources: sources.results,
    meta: { pixelId }
  });
}
