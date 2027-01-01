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
 *   { action: 'tracking', visits }      Settings > Pixel & tracking (Figma 54:220): visitor counting on/off
 *   { action: 'tiktokPixel', pixelId }  saves the TikTok Pixel ID ('' removes it)
 *   { action: 'notify', to: [emails], alerts: {...}, buyer: {...} }  Settings > Notifications (Figma 56:2)
 *   { action: 'testEmail' }             sends a test email to the saved addresses
 *   { action: 'pushSubscribe', subscription, label }  this phone or browser gets phone notifications (Figma 58:2)
 *   { action: 'pushRemove', id }        stops them for one device
 *   { action: 'pushTest' }              sends a test notification to every device
 *   { action: 'announce', title, body }  the owner's message to every phone, also kept in the bell for 14 days
 *   { action: 'testChip' }              checks the CHIP keys work (balance and payment methods)
 *   { action: 'shipping', pickup: { name, phone, address1, address2, postcode, city, state },
 *     courier, off: [names], autoBook }  Settings > Shipping (Figma 54:2): pickup address, couriers, Auto-book
 */
import { isConfigured } from '../../_lib/orders.js';
import { requireAdmin } from '../../_lib/access.js';
import { json } from '../../_lib/http.js';
import { paymentMethods, balance } from '../../_lib/chip.js';
import { chipMethods, optionsFor, hiddenOptions, forgetChipMethods } from '../../_lib/payment.js';
import { loadCatalog, saveCatalog } from '../../_lib/catalog-store.js';
import { metaAdsReady } from '../../_lib/meta-ads.js';
import { ensureAuditLog } from './_middleware.js';
import { vapidKeys, listDevices, addDevice, removeDevice, sendPush } from '../../_lib/push.js';
import { notifySettings, saveNotifySettings, emailReady, validEmail, sendTest, DEFAULTS, CREDIT_LOW } from '../../_lib/notify.js';
import { easyParcelReady, isDemo, SHIP_FROM, pickupStates } from '../../_lib/easyparcel.js';
import { COURIERS, courierKey } from './shipments.js';
import { shipping, countries } from '../../../products.js';
import { getPixelId, setPixelId, validPixelId, pixelEventStats, getTiktokId, setTiktokId, validTiktokId } from '../../_lib/meta.js';

function masked(id) {
  return id && id.length > 12 ? id.slice(0, 8) + '…' + id.slice(-4) : id || '';
}

async function pushInfo(db) {
  try {
    return { publicKey: (await vapidKeys(db)).publicKey, devices: await listDevices(db) };
  } catch (error) {
    console.error('Push info', error.message);
    return { publicKey: null, devices: [] };
  }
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
    audit = (await db.prepare('SELECT at, area, action, target, ok, who FROM audit_log ORDER BY id DESC LIMIT 100').all()).results;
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
      shipFrom: [SHIP_FROM.address1, SHIP_FROM.address2, SHIP_FROM.postcode + ' ' + SHIP_FROM.city].join(', '),
      pickup: Object.assign({}, SHIP_FROM, { phone: '0' + SHIP_FROM.phone }),
      states: pickupStates(),
      autoBook: (await loadCatalog(env)).shipping.autoBook === true,
      // the default and the ones turned off may be couriers that are not in the usual list
      couriers: [shipping.courier].concat(shipping.off).reduce((names, name) => (names.some((n) => courierKey(n) === courierKey(name)) ? names : names.concat(name)), COURIERS).map((name) => ({ name, on: !shipping.off.some((o) => courierKey(o) === courierKey(name)), main: courierKey(name) === courierKey(shipping.courier) }))
    },
    postage: { flat: shipping.flat, free: shipping.free, courier: shipping.courier, countries: countries.filter((c) => c[3]).map((c) => c[1]) },
    meta: { pixelId: await getPixelId(env), events: await pixelEventStats(db).catch(() => []) },
    notify: Object.assign(await notifySettings(db), { ready: emailReady(env), creditLow: CREDIT_LOW }),
    push: await pushInfo(db),
    tracking: { visits: (await loadCatalog(env)).tracking.visits !== false, tiktokPixelId: await getTiktokId(env) }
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
  if (body && body.action === 'shipping') {
    const p = body.pickup || {};
    const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
    const pickup = {
      name: text(p.name, 60), address1: text(p.address1, 100), address2: text(p.address2, 100),
      city: text(p.city, 50), postcode: text(p.postcode, 5), state: text(p.state, 6),
      phone: String(p.phone || '').replace(/\D/g, '').replace(/^60/, '').replace(/^0/, '')
    };
    if (!pickup.name || !pickup.address1 || !pickup.city) return json({ error: 'Pickup address: fill in the sender name, address and city.' }, 400);
    if (!/^\d{5}$/.test(pickup.postcode)) return json({ error: 'Pickup address: the postcode is 5 digits.' }, 400);
    if (!pickupStates().some((s) => s[0] === pickup.state)) return json({ error: 'Pickup address: choose a state.' }, 400);
    if (!/^1\d{7,9}$/.test(pickup.phone)) return json({ error: 'Pickup phone: enter a Malaysian mobile number, e.g. 011-5950 0464.' }, 400);
    const off = Array.isArray(body.off) ? body.off.filter((n) => typeof n === 'string' && n.length <= 60) : [];
    const courier = typeof body.courier === 'string' ? body.courier : shipping.courier;
    if (!COURIERS.concat(shipping.courier).some((n) => courierKey(n) === courierKey(courier))) return json({ error: 'Choose the courier to book first.' }, 400);
    if (off.some((n) => courierKey(n) === courierKey(courier))) return json({ error: 'The default courier has to stay ticked.' }, 400);
    const catalog = JSON.parse(JSON.stringify(await loadCatalog(env, true)));
    catalog.shipping = Object.assign({}, catalog.shipping, { pickup, courier, off, autoBook: body.autoBook === true });
    await saveCatalog(env.DB, catalog);
    return json({ ok: true });
  }
  if (body && body.action === 'notify') {
    const to = (Array.isArray(body.to) ? body.to : []).map((a) => String(a).trim().toLowerCase()).filter(Boolean);
    if (to.length > 3) return json({ error: 'Up to 3 email addresses.' }, 400);
    const bad = to.find((a) => !validEmail(a));
    if (bad) return json({ error: bad + ' is not an email address.' }, 400);
    const pick = (given, defaults) => {
      const out = {};
      Object.keys(defaults).forEach((k) => { out[k] = given && typeof given[k] === 'boolean' ? given[k] : defaults[k]; });
      return out;
    };
    const value = { to: Array.from(new Set(to)), alerts: pick(body.alerts, DEFAULTS.alerts), phone: pick(body.phone, DEFAULTS.phone), buyer: pick(body.buyer, DEFAULTS.buyer) };
    await saveNotifySettings(env.DB, value);
    return json(Object.assign({ ok: true }, value));
  }
  if (body && body.action === 'pushSubscribe') {
    try {
      const row = await addDevice(env.DB, body.subscription, body.label);
      return json({ ok: true, id: row.id, push: await pushInfo(env.DB) });
    } catch (error) {
      return json({ error: error.message }, 400);
    }
  }
  if (body && body.action === 'pushRemove') {
    const id = Number(body.id);
    if (!Number.isInteger(id)) return json({ error: 'Invalid request.' }, 400);
    await removeDevice(env.DB, id);
    return json({ ok: true, push: await pushInfo(env.DB) });
  }
  if (body && body.action === 'pushTest') {
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isInteger) : null;
    const result = await sendPush(env, { title: 'Chez Professional', body: 'Phone notifications work. New orders will show here.', url: '/admin/?open=settings', tag: 'test' }, ids);
    if (!result.sent && !result.failed && !result.removed) return json({ error: 'No device has phone notifications on yet.' }, 400);
    return json({ ok: true, sent: result.sent, failed: result.failed, removed: result.removed, errors: result.errors.slice(0, 3), push: await pushInfo(env.DB) });
  }
  if (body && body.action === 'announce') {
    if (admin.user.role !== 'owner') return json({ error: 'Only the store owner can do this.' }, 403);
    const line = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
    const notice = { title: line(body.title, 100), body: line(body.body, 400), at: new Date().toISOString() };
    if (!notice.title || !notice.body) return json({ error: 'Write a title and a message.' }, 400);
    await env.DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
      .bind('notice', JSON.stringify(notice), notice.at).run();
    const result = await sendPush(env, { title: notice.title, body: notice.body, url: '/admin/', tag: 'notice' });
    return json({ ok: true, sent: result.sent, failed: result.failed, removed: result.removed, errors: result.errors.slice(0, 3) });
  }
  if (body && body.action === 'testEmail') {
    const s = await notifySettings(env.DB);
    if (!s.to.length) return json({ error: 'Save an email address first.' }, 400);
    try {
      await sendTest(env, s.to);
      return json({ ok: true, to: s.to });
    } catch (error) {
      return json({ error: error.message }, 502);
    }
  }
  if (body && body.action === 'tracking') {
    const catalog = JSON.parse(JSON.stringify(await loadCatalog(env, true)));
    catalog.tracking = Object.assign({}, catalog.tracking, { visits: body.visits !== false });
    await saveCatalog(env.DB, catalog);
    return json({ ok: true });
  }
  if (body && body.action === 'tiktokPixel') {
    const tid = String(body.pixelId || '').replace(/\s/g, '').toUpperCase();
    if (tid && !validTiktokId(tid)) return json({ error: 'A TikTok Pixel ID is about 20 letters and digits. Copy it from TikTok Events Manager.' }, 400);
    await setTiktokId(env, tid);
    return json({ ok: true, pixelId: tid || null });
  }
  if (!body || body.action !== 'metaPixel') return json({ error: 'Invalid request.' }, 400);
  const id = String(body.pixelId || '').replace(/\s/g, '');
  if (id && !validPixelId(id)) return json({ error: 'A Meta Pixel ID is 15 or 16 digits. Copy it from Meta Events Manager.' }, 400);
  await setPixelId(env, id);
  return json({ ok: true, pixelId: id || null });
}
