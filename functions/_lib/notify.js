/*
 * Email notifications (admin Settings > Notifications, Figma 56:2), sent through Resend.
 * Needs the Cloudflare secret RESEND_API_KEY and the chezprofessional.com domain verified in Resend.
 * Optional: NOTIFY_FROM (default "Chez Professional <order@chezprofessional.com>").
 *
 * Settings (D1 settings, key 'notify'):
 *   { to: ['a@b.com'], alerts: { paid, awbFailed, creditLow, lowStock }, phone: { same keys }, buyer: { received, shipped } }
 * alerts.* are the Email switches, phone.* the Phone switches (Web Push, _lib/push.js).
 * What was already alerted (credit low, low stock) is kept under 'notify_state' so each alert goes once.
 *
 * Every send* function never throws: a failed email is logged and the order goes on as normal.
 */
import { stockLevels, bottlesIn } from './admin.js';
import { sendPush } from './push.js';
import { itemParts } from './orders.js';

const KEY = 'notify';
const STATE_KEY = 'notify_state';
const SITE = 'https://www.chezprofessional.com';
export const CREDIT_LOW = 5000; // sen

export const DEFAULTS = {
  to: [],
  alerts: { paid: true, awbFailed: true, creditLow: true, lowStock: false },
  phone: { paid: true, awbFailed: true, creditLow: true, lowStock: true },
  buyer: { received: true, shipped: true }
};

export function emailReady(env) {
  return Boolean(env.RESEND_API_KEY);
}

function fromAddress(env) {
  return env.NOTIFY_FROM || 'Chez Professional <order@chezprofessional.com>';
}

async function readSetting(db, key) {
  try {
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
    return row ? JSON.parse(row.value) : null;
  } catch (e) {
    return null;
  }
}

function writeSetting(db, key, value) {
  return db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key, JSON.stringify(value), new Date().toISOString())
    .run();
}

/** The saved notification settings, with defaults for anything not saved yet. */
export async function notifySettings(db) {
  const saved = (await readSetting(db, KEY)) || {};
  return {
    to: Array.isArray(saved.to) ? saved.to.filter((a) => typeof a === 'string') : [],
    alerts: Object.assign({}, DEFAULTS.alerts, saved.alerts),
    phone: Object.assign({}, DEFAULTS.phone, saved.phone),
    buyer: Object.assign({}, DEFAULTS.buyer, saved.buyer)
  };
}

export function saveNotifySettings(db, value) {
  return writeSetting(db, KEY, value);
}

export const validEmail = (a) => typeof a === 'string' && a.length <= 120 && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(a);

/** Sends one email. Throws with Resend's reason if it is refused. */
export async function sendEmail(env, { to, subject, html, text, replyTo }) {
  if (!emailReady(env)) throw new Error('Email is not connected yet (RESEND_API_KEY is missing in Cloudflare).');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ from: fromAddress(env), to: Array.isArray(to) ? to : [to], subject, html, text }, replyTo ? { reply_to: replyTo } : {}))
  });
  if (!res.ok) {
    let reason = res.status + '';
    try { const data = await res.json(); reason = data.message || data.error || reason; } catch (e) { /* keep status */ }
    throw new Error('Resend: ' + reason);
  }
  return res.json().catch(() => ({}));
}

/* ---------- Layout ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rm = (sen) => 'RM ' + (Number(sen || 0) / 100).toFixed(2);

function page(title, bodyHtml) {
  return '<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:Inter,Arial,sans-serif;color:#161823">' +
    '<div style="max-width:560px;margin:0 auto;padding:24px 16px">' +
    '<p style="margin:0 0 16px;font-size:15px;font-weight:700">Chez Professional</p>' +
    '<div style="background:#fff;border-radius:14px;padding:24px">' +
    '<h1 style="margin:0 0 14px;font-size:18px">' + esc(title) + '</h1>' + bodyHtml + '</div>' +
    '<p style="margin:16px 0 0;font-size:12px;color:#6b7280">Chez Professional · chezprofessional.com</p>' +
    '</div></body></html>';
}

const button = (href, label) => '<p style="margin:20px 0 0"><a href="' + esc(href) + '" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#fe2c55;color:#fff;font-size:14px;font-weight:600;text-decoration:none">' + esc(label) + '</a></p>';

function itemsOf(order) {
  try { return JSON.parse(order.items) || []; } catch (e) { return []; }
}

function itemsTable(order) {
  const rows = itemsOf(order).map((l) => '<tr><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px">' + esc(l.name) + (l.size ? ' (' + esc(l.size) + ')' : '') + ' × ' + esc(l.qty) +
    (itemParts(l) || []).map((p) => '<br><span style="color:#6b7280;font-size:13px">· ' + esc(p.name) + (p.size ? ' (' + esc(p.size) + ')' : '') + ' × ' + p.qty + '</span>').join('') +
    '</td><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;text-align:right">' + rm(l.price * l.qty) + '</td></tr>').join('');
  const line = (label, value, bold) => '<tr><td style="padding:6px 0;font-size:14px' + (bold ? ';font-weight:700' : ';color:#4b5563') + '">' + label + '</td><td style="padding:6px 0;font-size:14px;text-align:right' + (bold ? ';font-weight:700' : '') + '">' + value + '</td></tr>';
  return '<table style="width:100%;border-collapse:collapse">' + rows +
    (order.shipping != null ? line('Pos', order.shipping ? rm(order.shipping) : 'Percuma') : '') +
    line('Jumlah', rm(order.total), true) + '</table>';
}

function itemsText(order) {
  return itemsOf(order).map((l) => '- ' + l.name + (l.size ? ' (' + l.size + ')' : '') + ' x ' + l.qty + '  ' + rm(l.price * l.qty) +
    (itemParts(l) || []).map((p) => '\n    · ' + p.name + (p.size ? ' (' + p.size + ')' : '') + ' x ' + p.qty).join('')).join('\n') + '\nJumlah: ' + rm(order.total);
}

/* ---------- Alerts to the shop ---------- */
/** An alert by email (alerts[kind]) and/or to phones (phone[kind]). `push`: { title, body, url, tag }. */
async function alertShop(env, kind, subject, html, text, push, settings) {
  try {
    const s = settings || await notifySettings(env.DB);
    const jobs = [];
    if (emailReady(env) && s.to.length && s.alerts[kind]) {
      jobs.push(sendEmail(env, { to: s.to, subject, html, text }).catch((e) => console.error('Alert email', kind, e.message)));
    }
    if (push && s.phone[kind]) jobs.push(sendPush(env, push));
    await Promise.all(jobs);
  } catch (error) {
    console.error('Alert', kind, error.message);
  }
}

/** A new paid order: to the shop (alerts.paid) and an order summary to the buyer (buyer.received). */
export async function notifyPaid(env, orderId) {
  try {
    const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first();
    if (!order || order.status !== 'paid') return;
    const s = await notifySettings(env.DB);
    const admin = SITE + '/admin/?order=' + encodeURIComponent(order.id);
    const test = order.is_test ? ' (test payment)' : '';
    const items = itemsOf(order).map((l) => l.qty + '× ' + l.name).join(', ');
    await alertShop(env, 'paid',
      'New order ' + order.id + ' · ' + rm(order.total) + test,
      page('New paid order' + test, '<p style="margin:0 0 12px;font-size:14px;color:#4b5563">' + esc(order.id) + ' · ' + esc(order.name) + ' · ' + esc(order.phone) + '<br>' +
        esc([order.city, order.state].filter(Boolean).join(', ')) + '</p>' + itemsTable(order) + button(admin, 'Open in the admin')),
      'New paid order ' + order.id + test + '\n' + order.name + ' · ' + order.phone + '\n\n' + itemsText(order) + '\n\n' + admin,
      { title: 'New order · ' + rm(order.total) + test, body: order.id + ' · ' + order.name + '\n' + items, url: '/admin/?order=' + encodeURIComponent(order.id), tag: 'order-' + order.id },
      s);
    if (emailReady(env) && s.buyer.received && order.email) {
      const link = SITE + '/order-success?order=' + encodeURIComponent(order.id);
      await sendEmail(env, {
        to: order.email,
        replyTo: s.to[0],
        subject: 'Pesanan ' + order.id + ' diterima · Chez Professional',
        html: page('Terima kasih, pesanan anda diterima!', '<p style="margin:0 0 12px;font-size:14px;color:#4b5563">Hai ' + esc(order.name) + ', bayaran untuk pesanan <b>' + esc(order.id) + '</b> telah disahkan. Kami akan pos secepat mungkin dan hantar nombor tracking bila parcel dihantar.</p>' +
          itemsTable(order) + '<p style="margin:14px 0 0;font-size:13px;color:#4b5563">Dihantar ke: ' + esc([order.address1, order.address2, order.postcode, order.city, order.state].filter(Boolean).join(', ')) + '</p>' + button(link, 'Lihat pesanan')),
        text: 'Hai ' + order.name + ', bayaran untuk pesanan ' + order.id + ' telah disahkan.\n\n' + itemsText(order) + '\n\nLihat pesanan: ' + link
      }).catch((e) => console.error('Buyer received email', e.message));
    }
    await checkLowStock(env, order, s);
  } catch (error) {
    console.error('notifyPaid', orderId, error.message);
  }
}

/** Auto-book could not book a courier (alerts.awbFailed). */
export function notifyAwbFailed(env, order, reason) {
  return alertShop(env, 'awbFailed', 'AWB not booked for ' + order.id,
    page('AWB booking failed', '<p style="margin:0;font-size:14px;color:#4b5563">Order <b>' + esc(order.id) + '</b> (' + esc(order.name) + ') was paid, but EasyParcel could not book a courier:</p><p style="margin:12px 0 0;font-size:14px">' + esc(reason) + '</p>' + button(SITE + '/admin/#orders', 'Book it in the admin')),
    'Order ' + order.id + ' was paid, but EasyParcel could not book a courier: ' + reason + '\n' + SITE + '/admin/#orders',
    { title: 'AWB not booked · ' + order.id, body: String(reason).slice(0, 140), url: '/admin/?order=' + encodeURIComponent(order.id), tag: 'awb-' + order.id });
}

/** EasyParcel credit is low after a booking (alerts.creditLow), at most once a day. */
export async function notifyCredit(env, balance) {
  try {
    if (balance == null || balance >= CREDIT_LOW) return;
    const state = (await readSetting(env.DB, STATE_KEY)) || {};
    if (state.creditAt && Date.now() - Date.parse(state.creditAt) < 24 * 3600 * 1000) return;
    state.creditAt = new Date().toISOString();
    await writeSetting(env.DB, STATE_KEY, state);
    await alertShop(env, 'creditLow', 'EasyParcel credit is low: ' + rm(balance),
      page('EasyParcel credit is low', '<p style="margin:0;font-size:14px;color:#4b5563">Only <b>' + rm(balance) + '</b> is left. Couriers can’t be booked once it runs out.</p>' + button('https://app.easyparcel.com/my/en/', 'Top up credit')),
      'EasyParcel credit is low: ' + rm(balance) + '. Top up at https://app.easyparcel.com/my/en/',
      { title: 'EasyParcel credit is low', body: 'Only ' + rm(balance) + ' left. Top up before it runs out.', url: '/admin/?open=shipping', tag: 'credit' });
  } catch (error) {
    console.error('notifyCredit', error.message);
  }
}

/** After a paid order: items it used that are now at or below their low-stock level (alerts.lowStock). */
async function checkLowStock(env, order, s) {
  const byEmail = emailReady(env) && s.to.length && s.alerts.lowStock;
  if ((!byEmail && !s.phone.lowStock) || order.is_test) return;
  const used = {};
  itemsOf(order).forEach((l) => Object.keys(bottlesIn(l.id)).forEach((k) => { used[k] = true; }));
  const low = (await stockLevels(env.DB)).filter((i) => used[i.key] && (i.status === 'low' || i.status === 'out'));
  if (!low.length) return;
  const state = (await readSetting(env.DB, STATE_KEY)) || {};
  state.stock = state.stock || {};
  const today = new Date().toISOString().slice(0, 10);
  const fresh = low.filter((i) => state.stock[i.key] !== today);
  if (!fresh.length) return;
  fresh.forEach((i) => { state.stock[i.key] = today; });
  await writeSetting(env.DB, STATE_KEY, state);
  const list = fresh.map((i) => esc(i.name) + (i.size ? ' ' + esc(i.size) : '') + ': <b>' + Math.max(0, i.left) + ' left</b>').join('<br>');
  const plain = fresh.map((i) => i.name + ': ' + Math.max(0, i.left) + ' left').join('\n');
  await alertShop(env, 'lowStock', 'Low stock: ' + fresh.map((i) => i.name).join(', '),
    page('Low stock', '<p style="margin:0;font-size:14px;color:#4b5563">' + list + '</p>' + button(SITE + '/admin/?open=products', 'Open Products')),
    'Low stock:\n' + plain,
    { title: 'Low stock', body: plain, url: '/admin/?open=products', tag: 'stock' }, s);
}

/** The AWB is booked: courier and tracking to the buyer (buyer.shipped). */
export async function notifyShipped(env, orderId) {
  try {
    if (!emailReady(env)) return;
    const s = await notifySettings(env.DB);
    if (!s.buyer.shipped) return;
    const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first();
    if (!order || !order.email || !order.ep_awb || order.is_test) return;
    const track = order.ep_tracking_url || SITE + '/order-success?order=' + encodeURIComponent(order.id);
    await sendEmail(env, {
      to: order.email,
      replyTo: s.to[0],
      subject: 'Pesanan ' + order.id + ' dalam perjalanan · Chez Professional',
      html: page('Pesanan anda dalam perjalanan', '<p style="margin:0 0 12px;font-size:14px;color:#4b5563">Hai ' + esc(order.name) + ', pesanan <b>' + esc(order.id) + '</b> telah diserahkan kepada kurier.</p>' +
        '<p style="margin:0;font-size:14px">Kurier: <b>' + esc(order.ep_courier || '-') + '</b><br>Nombor tracking: <b>' + esc(order.ep_awb) + '</b></p>' + button(track, 'Jejak parcel')),
      text: 'Hai ' + order.name + ', pesanan ' + order.id + ' telah diserahkan kepada kurier.\nKurier: ' + (order.ep_courier || '-') + '\nNombor tracking: ' + order.ep_awb + '\nJejak: ' + track
    });
  } catch (error) {
    console.error('notifyShipped', orderId, error.message);
  }
}

/** Settings > Notifications > Send test email. */
export async function sendTest(env, to) {
  return sendEmail(env, {
    to,
    subject: 'Test email from your Chez Professional admin',
    html: page('Email notifications work', '<p style="margin:0;font-size:14px;color:#4b5563">This is a test from Settings → Notifications. Alerts you switched on will arrive at this address.</p>'),
    text: 'Email notifications work. This is a test from Settings > Notifications.'
  });
}

/** The owner's "Forgot your password?" email. The address is always the real site, never the one a request names. */
export function sendResetLink(env, to, token) {
  const link = SITE + '/admin/#reset/' + token;
  return sendEmail(env, {
    to,
    subject: 'Choose a new Seller Center password',
    html: page('Choose a new password', '<p style="margin:0;font-size:14px;line-height:1.6">Someone asked for a new password for the Chez Professional Seller Center. The link works once, for 30 minutes. If it was not you, ignore this email: nothing has changed.</p>' + button(link, 'Choose a new password')),
    text: 'Choose a new password for the Chez Professional Seller Center: ' + link + '\nThe link works once, for 30 minutes. If it was not you, ignore this email: nothing has changed.'
  });
}
