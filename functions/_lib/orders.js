/*
 * Order rules shared by the checkout, callback and admin endpoints.
 * Prices and shipping always come from products.js, never from the browser.
 */
import { products, paymentFee, states, countries, districts, voucherDiscount, voucherFor } from '../../products.js';
import { paymentInfo } from './chip.js';

export const MAX_QTY = 20;
const MAX_LINES = 20;

export class InputError extends Error {}

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function normalizePhone(value) {
  return text(value, 30).replace(/[\s()-]/g, '');
}

// Mobile numbers per country, after the country code (and Malaysia's leading 0) is removed
const PHONES = {
  MY: { code: '60', pattern: /^1\d{8,9}$/, error: 'Please enter a valid Malaysian mobile number.' },
  SG: { code: '65', pattern: /^[3689]\d{7}$/, error: 'Please enter a valid Singapore phone number (8 digits).' },
  BN: { code: '673', pattern: /^[2-8]\d{6}$/, error: 'Please enter a valid Brunei phone number (7 digits).' }
};

/** The number without its country code, e.g. "+60 12-345 6789" → "123456789". */
/**
 * What is inside a set, for the admin and emails: [{ name, size, qty }] for one order line
 * (qty already multiplied by the line's qty), or null if the line is a single product.
 * Uses products.js as it is now, so a set changed later shows its current bottles.
 */
export function itemParts(line) {
  const p = products[line && line.id];
  if (!p || !Array.isArray(p.parts) || !p.parts.length) return null;
  const counts = {};
  const order = [];
  const add = (id, times) => {
    const part = products[id];
    if (part && Array.isArray(part.parts) && part.parts.length) { part.parts.forEach((inner) => add(inner, times)); return; }
    // shampoo-2 ("280ml x 2 botol") is two bottles of shampoo-1
    const m = /^([a-z]+)-(\d+)$/.exec(id);
    const many = /\sx\s(\d+)\s/.exec(((part && part.size) || '') + ' ');
    if (m && m[2] !== '1' && many && products[m[1] + '-1']) { add(m[1] + '-1', times * Number(many[1])); return; }
    if (!counts[id]) order.push(id);
    counts[id] = (counts[id] || 0) + times;
  };
  p.parts.forEach((id) => add(id, 1));
  return order.map((id) => {
    const part = products[id] || {};
    const size = String(part.size || '').split(' x ')[0];
    return { name: part.name || id, size: /ml$/.test(size) ? size : '', qty: counts[id] * (line.qty || 1) };
  });
}

export function nationalNumber(phone, country = 'MY') {
  const code = PHONES[country] ? PHONES[country].code : '60';
  let digits = normalizePhone(phone).replace(/^\+/, '');
  if (digits.startsWith(code) && digits.length > code.length + 6) digits = digits.slice(code.length);
  return country === 'MY' ? digits.replace(/^0/, '') : digits;
}

// CHIP wants "<country code> <number>", e.g. "+60 123456789"
export function chipPhone(phone, country = 'MY') {
  return '+' + (PHONES[country] ? PHONES[country].code : '60') + ' ' + nationalNumber(phone, country);
}

/** Validates the checkout request and prices it from the official catalogue. */
export function priceOrder(input) {
  const rawItems = Array.isArray(input && input.items) ? input.items : [];
  if (rawItems.length === 0 || rawItems.length > MAX_LINES) throw new InputError('Your cart is empty.');

  const merged = new Map();
  for (const item of rawItems) {
    const id = item && typeof item.id === 'string' ? item.id : '';
    const qty = Number(item && item.qty);
    if (!Object.prototype.hasOwnProperty.call(products, id)) throw new InputError('Unknown product.');
    // put in draft on the admin Products page: no longer sold
    if (products[id].draft) throw new InputError(products[id].name + ' is not available right now. Please remove it from your cart.');
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new InputError('Invalid quantity.');
    merged.set(id, Math.min(MAX_QTY, (merged.get(id) || 0) + qty));
  }

  const customer = readCustomer((input && input.customer) || {});

  const items = [];
  let subtotal = 0;
  for (const [id, qty] of merged) {
    const p = products[id];
    items.push({ id, name: p.name, size: p.size, qty, price: p.price });
    subtotal += p.price * qty;
  }

  // A voucher comes off the products only (see products.js)
  const voucher = text(input && input.voucher, 30).toUpperCase();
  const spec = voucher ? voucherFor(voucher) : null;
  if (voucher && !spec) throw new InputError('Baucar ini tidak sah atau sudah tamat.');
  const discount = spec ? voucherDiscount(voucher, subtotal) : 0;
  // a free-postage voucher: api/checkout.js sets postage to 0 within Malaysia

  // Notes for the seller, one per product on the checkout page ({ id: text }), kept as one text
  const notes = input && input.notes && typeof input.notes === 'object' ? input.notes : {};
  const note = items.map((item) => {
    const said = text(notes[item.id], 200).replace(/\s+/g, ' ');
    return said ? item.name + ' (' + item.size + '): ' + said : '';
  }).filter(Boolean).join('\n').slice(0, 1000);
  // Who referred the buyer (letters, digits and dashes only); gives no discount
  const referral = text(input && input.referral, 30).toUpperCase().replace(/[^A-Z0-9-]/g, '');

  // Postage is added by the caller (see _lib/postage.js), because it comes from EasyParcel
  return { items, customer, subtotal, voucher: spec ? voucher : '', voucherLimit: spec ? spec.limit : null, freeShip: !!(spec && spec.type === 'ship'), discount, fee: paymentFee.fee, feeLabel: paymentFee.label, note, referral };
}

/** Checks the delivery address only (used to quote postage before the rest is filled in). */
export function readDestination(c) {
  const open = countries.filter((x) => x[3]);
  const country = open.some((x) => x[0] === c.country) ? c.country : (c.country ? null : 'MY');
  if (!country) throw new InputError('We deliver to ' + open.map((x) => x[1]).join(', ') + ' only.');
  const postcode = text(c.postcode, 12).toUpperCase().replace(/\s/g, '');
  let state = text(c.state, 40);
  if (country === 'MY') {
    if (!/^\d{5}$/.test(postcode)) throw new InputError('Please enter a 5-digit postcode.');
    if (!states.some((s) => s[0] === state)) throw new InputError('Please select your state.');
  } else if (country === 'SG') {
    if (!/^\d{6}$/.test(postcode)) throw new InputError('Please enter a 6-digit postal code.');
    state = '';
  } else {
    if (!/^[A-Z]{2}\d{4}$/.test(postcode)) throw new InputError('Please enter a postcode like BS8811.');
    if (!districts.includes(state)) throw new InputError('Please select your district.');
  }
  return { country, postcode, state };
}

function readCustomer(c) {
  const destination = readDestination(c);
  const customer = Object.assign({
    name: text(c.name, 80),
    phone: normalizePhone(c.phone),
    email: text(c.email, 120),
    address1: text(c.address1, 120),
    address2: text(c.address2, 120),
    city: text(c.city, 60) || (destination.country === 'SG' ? 'Singapore' : '')
  }, destination);
  if (customer.name.length < 2) throw new InputError('Please enter your full name.');
  const phone = PHONES[customer.country];
  if (!phone.pattern.test(nationalNumber(customer.phone, customer.country))) throw new InputError(phone.error);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new InputError('Please enter a valid email.');
  if (!customer.address1) throw new InputError('Please enter your address.');
  if (!customer.city) throw new InputError('Please enter your city.');
  // Numbers outside Malaysia are kept with their country code, so they can be dialled as shown
  if (customer.country !== 'MY') customer.phone = '+' + phone.code + nationalNumber(customer.phone, customer.country);
  return customer;
}

/** Order numbers like CP261021-7K3Q: date plus 4 random characters. */
export function newOrderId(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const date = String(now.getUTCFullYear()).slice(2) + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate());
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  let suffix = '';
  for (const b of bytes) suffix += alphabet[b % alphabet.length];
  return 'CP' + date + '-' + suffix;
}

// Set once the tables exist. The promise itself is not kept between requests: Cloudflare drops a
// promise a request started if that request ends first, and later requests would wait on it forever.
let schemaReady = false;

const LATER_COLUMNS = [
  'fee INTEGER NOT NULL DEFAULT 0',
  // CHIP payment page (for payment reminders) and when the admin last sent one
  'chip_checkout_url TEXT', 'reminded_at TEXT', 'cancelled_at TEXT', 'cancel_reason TEXT', 'delivered_at TEXT',
  'voucher TEXT', 'discount INTEGER NOT NULL DEFAULT 0',
  'country TEXT', 'ship_cost INTEGER', 'ship_service TEXT', 'ship_courier TEXT',
  // EasyParcel shipment (see _lib/easyparcel.js)
  'ep_order_no TEXT', 'ep_courier TEXT', 'ep_price INTEGER', 'ep_paid_at TEXT',
  'ep_awb TEXT', 'ep_awb_link TEXT', 'ep_tracking_url TEXT', 'ep_status TEXT', 'ep_lock INTEGER',
  // the pickup / drop-off date chosen when booking (YYYY-MM-DD)
  'ep_collect TEXT',
  // how the buyer paid and CHIP's fee (sen), from the CHIP purchase (admin Finance page)
  'chip_method TEXT', 'chip_fee INTEGER',
  // From the checkout page: notes for the seller and the referral code
  'note TEXT', 'referral TEXT',
  // Removed from the admin list (test orders, own bookings). Kept in the database so a mistake can be undone.
  'deleted_at TEXT',
  // The last EasyParcel booking error, cleared once a booking goes through (the dashboard's "AWB failed")
  'ep_error TEXT',
  // Where the buyer came from (Facebook, TikTok, Google…), from their page views that day: see _lib/visits.js orderSource
  'source TEXT',
  // When the courier status was last asked from EasyParcel (see _lib/tracking.js)
  'ep_tracked_at TEXT'
];

/** Creates the orders table on first use, so no separate migration step is needed. */
export async function ensureSchema(db) {
  if (schemaReady) return;
  {
    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL,
        chip_purchase_id TEXT,
        items TEXT NOT NULL,
        subtotal INTEGER NOT NULL,
        shipping INTEGER NOT NULL,
        fee INTEGER NOT NULL DEFAULT 0,
        total INTEGER NOT NULL,
        name TEXT, phone TEXT, email TEXT,
        address1 TEXT, address2 TEXT, postcode TEXT, city TEXT, state TEXT,
        is_test INTEGER,
        paid_at TEXT, printed_at TEXT, shipped_at TEXT
      )`),
      db.prepare('CREATE INDEX IF NOT EXISTS orders_chip ON orders (chip_purchase_id)'),
      db.prepare('CREATE INDEX IF NOT EXISTS orders_status ON orders (status, created_at)'),
      db.prepare('CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL)'),
      db.prepare('CREATE INDEX IF NOT EXISTS login_failures_at ON login_failures (at)'),
      db.prepare(`CREATE TABLE IF NOT EXISTS page_views (
        at INTEGER NOT NULL,
        day TEXT NOT NULL,
        path TEXT NOT NULL,
        source TEXT NOT NULL,
        device TEXT NOT NULL,
        visitor TEXT NOT NULL
      )`),
      db.prepare('CREATE INDEX IF NOT EXISTS page_views_day ON page_views (day)'),
      db.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)'),
      // Refund requests the admin logs (from WhatsApp for now); the money itself is refunded in the CHIP portal
      // Ad spend typed in the admin (Analytics > Ad return), for channels Meta can't be read for
      db.prepare(`CREATE TABLE IF NOT EXISTS ad_spend (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT NOT NULL,
        start_day TEXT NOT NULL,
        end_day TEXT NOT NULL,
        amount INTEGER NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS refunds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        status TEXT NOT NULL,
        amount INTEGER NOT NULL,
        reason TEXT,
        note TEXT
      )`)
    ]).then(async () => {
      // Columns added after the table was first created
      for (const column of LATER_COLUMNS) {
        await db.prepare('ALTER TABLE orders ADD COLUMN ' + column).run().catch((error) => {
          if (!/duplicate column/i.test(String(error && error.message))) throw error;
        });
      }
    });
    schemaReady = true;
  }
}

/**
 * Marks an order paid if the CHIP purchase really is paid for this order's exact amount.
 * Safe to call more than once (CHIP may resend callbacks). Returns 'new' when this call marked it paid.
 */
export async function applyPaidPurchase(env, order, purchase) {
  if (order.status === 'paid') return true;
  const details = purchase.purchase || {};
  const matches =
    purchase.status === 'paid' &&
    purchase.id === order.chip_purchase_id &&
    purchase.reference === order.id &&
    details.currency === 'MYR' &&
    Number(details.total) === Number(order.total) &&
    (!env.CHIP_BRAND_ID || purchase.brand_id === env.CHIP_BRAND_ID);
  if (!matches) return false;
  const info = paymentInfo(purchase);
  const result = await env.DB.prepare("UPDATE orders SET status = 'paid', paid_at = ?, is_test = ?, chip_method = ?, chip_fee = ? WHERE id = ? AND status != 'paid'")
    .bind(new Date().toISOString(), purchase.is_test ? 1 : 0, info.method || null, info.fee, order.id)
    .run();
  // 'new' only for the call that marked it paid (callback and thank-you page can race), so emails go once
  if (!(result.meta && result.meta.changes === 1)) return true;
  if (!purchase.is_test) await closeEarlierTries(env.DB, order);
  return 'new';
}

/**
 * Every press of Buat Pesanan makes an order, so a buyer who tries again leaves unpaid ones behind.
 * Once one is paid, the same buyer's other unpaid orders (same phone or email, from the 7 days before it) move
 * to Cancelled with the reason, so nobody reminds a buyer who has paid. The admin can restore them, and one
 * that CHIP later reports paid still becomes paid. Never stops the payment itself from being recorded.
 */
async function closeEarlierTries(db, order) {
  try {
    const since = new Date(Date.parse(order.created_at) - 7 * 86400000).toISOString();
    await db.prepare(`UPDATE orders SET status = 'cancelled', cancelled_at = ?, cancel_reason = ?
      WHERE id != ? AND status IN ('pending', 'failed') AND deleted_at IS NULL AND created_at >= ? AND (phone = ? OR LOWER(email) = LOWER(?))`)
      .bind(new Date().toISOString(), 'Buyer paid in order ' + order.id, order.id, since, order.phone, order.email).run();
  } catch (error) {
    console.error('Earlier tries of', order.id, error);
  }
}

export function isConfigured(env) {
  return Boolean(env.DB && env.CHIP_SECRET_KEY && env.CHIP_BRAND_ID);
}
