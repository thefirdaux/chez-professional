/*
 * GET /api/admin/settings  (signed-in admin only)
 * What the Settings page shows: the CHIP payment setup (and the payment methods CHIP has
 * switched on), whether EasyParcel is set up, and the postage rules from products.js.
 * EasyParcel's live connection and credit come from /api/admin/shipping { action: 'status' }.
 *
 * Also: the payment options buyers see (and which the admin hid), the CHIP webhook address,
 * when things last happened (sync log), whether Meta Ads is connected, and the audit log.
 *
 * POST /api/admin/settings
 *   { action: 'metaPixel', pixelId }   saves the Meta Pixel ID ('' removes it)
 *   { action: 'payments', off: [keys] } hides payment options at checkout (at least one stays on)
 *   { action: 'testChip' }              checks the CHIP keys work (balance and payment methods)
 */
import { isConfigured } from '../../_lib/orders.js';
import { requireAdmin } from '../../_lib/access.js';
import { json } from '../../_lib/http.js';
import { paymentMethods, balance } from '../../_lib/chip.js';
import { chipMethods, optionsFor, hiddenOptions, forgetChipMethods } from '../../_lib/payment.js';
import { loadCatalog, saveCatalog } from '../../_lib/catalog-store.js';
import { metaAdsReady } from '../../_lib/meta-ads.js';
import { ensureAuditLog } from './_middleware.js';
import { easyParcelReady, isDemo, SHIP_FROM } from '../../_lib/easyparcel.js';
import { shipping, countries } from '../../../products.js';
import { getPixelId, setPixelId, validPixelId } from '../../_lib/meta.js';

function masked(id) {
  return id && id.length > 12 ? id.slice(0, 8) + '…' + id.slice(-4) : id || '';
}

export async function onRequestGet({ request, env }) {
  if (!isConfigured(env)) return json({ error: 'Orders are not set up yet.' }, 503);
  const admin = await requireAdmin(request, env);
  if (admin.error) return json({ error: admin.error }, admin.status);

  let methods = null;
  try {
    methods = await paymentMethods(env);
  } catch (error) {
    console.error(error.message);
  }

  let options = null;
  try {
    const hidden = hiddenOptions();
    options = optionsFor(await chipMethods(env), true).map((o) => ({ key: o.key, name: o.name, logos: o.logos, on: !hidden.includes(o.key) }));
  } catch (error) {
    console.error(error.message);
  }

  // When things last happened (sync log); each read on its own so one missing column can't stop the rest
  const db = env.DB;
  const one = (sql) => db.prepare(sql).first().then((r) => (r && r.at) || null, () => null);
  const [lastPaid, lastBooked, lastShipped, catalogAt, pixelAt] = await Promise.all([
    one("SELECT MAX(paid_at) AS at FROM orders WHERE status = 'paid'"),
    one('SELECT MAX(ep_paid_at) AS at FROM orders'),
    one('SELECT MAX(shipped_at) AS at FROM orders'),
    one("SELECT updated_at AS at FROM settings WHERE key = 'catalog'"),
    one("SELECT updated_at AS at FROM settings WHERE key = 'meta_pixel_id'")
  ]);
  let audit = [];
  try {
    await ensureAuditLog(db);
    audit = (await db.prepare('SELECT at, area, action, target, ok FROM audit_log ORDER BY id DESC LIMIT 100').all()).results;
  } catch (error) {
    console.error('Audit log', error.message);
  }
  const origin = new URL(request.url).origin;

  return json({
    site: origin,
    webhook: origin + '/api/chip-callback',
    sync: { lastPaid, lastBooked, lastShipped, catalogAt, pixelAt },
    audit,
    adsReady: metaAdsReady(env),
    shipFromPhone: '0' + SHIP_FROM.phone,
    chip: { connected: true, testMode: env.CHIP_TEST_MODE === '1', brand: masked(env.CHIP_BRAND_ID), secretSet: !!env.CHIP_SECRET_KEY, methods, options },
    easyparcel: {
      configured: easyParcelReady(env),
      demo: isDemo(env),
      shipFrom: [SHIP_FROM.address1, SHIP_FROM.address2, SHIP_FROM.postcode + ' ' + SHIP_FROM.city].join(', ')
    },
    postage: { flat: shipping.flat, courier: shipping.courier, countries: countries.filter((c) => c[3]).map((c) => c[1]) },
    meta: { pixelId: await getPixelId(env) }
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
  if (body && body.action === 'testChip') {
    const started = Date.now();
    try {
      const [money, methods] = await Promise.all([balance(env), paymentMethods(env)]);
      return json({ ok: true, ms: Date.now() - started, testMode: env.CHIP_TEST_MODE === '1', methods: methods.length, available: money.available });
    } catch (error) {
      return json({ ok: false, error: error.message });
    }
  }
  if (body && body.action === 'payments') {
    const keys = Array.isArray(body.off) ? body.off.filter((k) => typeof k === 'string' && k.length < 30) : null;
    if (!keys) return json({ error: 'Invalid request.' }, 400);
    let shown = [];
    try {
      shown = optionsFor(await chipMethods(env), true).map((o) => o.key);
    } catch (e) { /* CHIP not reachable: still save */ }
    if (shown.length && shown.every((k) => keys.includes(k))) return json({ error: 'Keep at least one payment method on.' }, 400);
    const catalog = JSON.parse(JSON.stringify(await loadCatalog(env, true)));
    catalog.payments = Object.assign({}, catalog.payments, { off: keys });
    await saveCatalog(env.DB, catalog);
    forgetChipMethods();
    return json({ ok: true, off: keys });
  }
  if (!body || body.action !== 'metaPixel') return json({ error: 'Invalid request.' }, 400);
  const id = String(body.pixelId || '').replace(/\s/g, '');
  if (id && !validPixelId(id)) return json({ error: 'A Meta Pixel ID is 15 or 16 digits. Copy it from Meta Events Manager.' }, 400);
  await setPixelId(env, id);
  return json({ ok: true, pixelId: id || null });
}
