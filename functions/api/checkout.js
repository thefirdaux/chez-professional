/*
 * POST /api/checkout
 * Body: { items: [{ id, qty }], customer: { name, phone, email, address1, address2, postcode, city, state, country }, voucher?, notes?: { id: text }, referral?,
 *        method?: a payment option key from _lib/payment.js (CHIP then offers only that method),
 *        bank?: an FPX bank code when method is 'fpx' (the buyer goes straight to that bank) }
 * Prices the order from products.js and postage from EasyParcel (_lib/postage.js), stores it,
 * creates a CHIP purchase and returns its payment page.
 */
import { priceOrder, InputError, newOrderId, ensureSchema, isConfigured, chipPhone } from '../_lib/orders.js';
import { createPurchase } from '../_lib/chip.js';
import { json } from '../_lib/http.js';
import { postageFor, PostageUnavailable } from '../_lib/postage.js';
import { chipMethods, optionsFor, checkoutUrlFor, FPX_BANKS } from '../_lib/payment.js';
import { orderSource } from '../_lib/visits.js';

/**
 * The payment option the buyer picked, or null to let CHIP offer every method (no option sent,
 * or CHIP's list couldn't be read). Throws InputError if that option or bank isn't available.
 */
async function paymentChoice(env, key, bank) {
  if (!key) return null;
  let options;
  try {
    options = optionsFor(await chipMethods(env));
  } catch (error) {
    console.error(error.message);
    return null;
  }
  const option = options.filter((o) => o.key === key)[0];
  if (!option) throw new InputError('Kaedah pembayaran ini tidak tersedia sekarang. Sila pilih kaedah lain.');
  if (bank && (key !== 'fpx' || !FPX_BANKS.some(([code]) => code === bank))) throw new InputError('Sila pilih bank anda sekali lagi.');
  return { option, bank: key === 'fpx' ? bank : '' };
}

/**
 * The products as CHIP lines. CHIP has no voucher field (total_discount_override is display-only),
 * so a voucher is a `discount` on single units, dearest first, each on a line of its own.
 */
export function productLines(order) {
  let left = order.discount || 0;
  const cut = order.items.map(() => []);
  order.items.map((item, i) => i).sort((a, b) => order.items[b].price - order.items[a].price).forEach((i) => {
    const item = order.items[i];
    while (left > 0 && cut[i].length < item.qty) {
      const off = Math.min(left, item.price);
      cut[i].push(off);
      left -= off;
    }
  });
  const lines = [];
  order.items.forEach((item, i) => {
    const name = item.name + ' (' + item.size + ')';
    if (item.qty > cut[i].length) lines.push({ name, quantity: String(item.qty - cut[i].length), price: item.price });
    cut[i].forEach((off) => lines.push({ name, quantity: '1', price: item.price, discount: off }));
  });
  return lines;
}

export async function onRequestPost({ request, env }) {
  if (!isConfigured(env)) return json({ error: 'Online payment is not available yet.' }, 503);

  let input;
  try {
    input = await request.json();
  } catch (e) {
    return json({ error: 'Invalid request.' }, 400);
  }

  let order;
  let choice;
  try {
    order = priceOrder(input);
    choice = await paymentChoice(env, typeof input.method === 'string' ? input.method : '', typeof input.bank === 'string' ? input.bank : '');
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, 400);
    throw error;
  }

  await ensureSchema(env.DB);
  const c = order.customer;
  let postage;
  try {
    postage = await postageFor(env, c, order.items, order.subtotal);
  } catch (error) {
    if (error instanceof PostageUnavailable) return json({ error: error.message }, 503);
    throw error;
  }
  if (order.freeShip && c.country === 'MY') postage.fee = 0;
  order.total = order.subtotal - order.discount + postage.fee + order.fee;

  // A voucher with a usage limit stops once that many paid orders have used it
  if (order.voucher && order.voucherLimit) {
    const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE voucher = ? AND status = 'paid'").bind(order.voucher).first();
    if (used && used.n >= order.voucherLimit) return json({ error: 'Baucar ' + order.voucher + ' sudah habis digunakan.' }, 400);
  }

  const id = newOrderId();
  const source = await orderSource(env.DB, env.ADMIN_PASSWORD || env.CHIP_SECRET_KEY || 'chez-professional',
    request.headers.get('CF-Connecting-IP') || '', request.headers.get('User-Agent') || '', new URL(request.url).hostname);
  await env.DB.prepare(
    `INSERT INTO orders (id, created_at, status, items, subtotal, voucher, discount, shipping, fee, total,
       name, phone, email, address1, address2, postcode, city, state, country, ship_cost, ship_service, ship_courier, note, referral, source)
     VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, new Date().toISOString(), JSON.stringify(order.items), order.subtotal, order.voucher || null, order.discount, postage.fee, order.fee, order.total,
      c.name, c.phone, c.email, c.address1, c.address2, c.postcode, c.city, c.state,
      c.country, postage.cost, postage.serviceId, postage.courier, order.note || null, order.referral || null, source)
    .run();

  const origin = new URL(request.url).origin;
  const street = [c.address1, c.address2].filter(Boolean).join(', ').slice(0, 128);

  try {
    const purchase = await createPurchase(env, {
      brand_id: env.CHIP_BRAND_ID,
      reference: id,
      send_receipt: true,
      creator_agent: 'chezprofessional-web',
      client: {
        email: c.email,
        phone: chipPhone(c.phone, c.country),
        full_name: c.name,
        street_address: street,
        city: c.city,
        zip_code: c.postcode,
        state: c.state,
        country: c.country,
        shipping_street_address: street,
        shipping_city: c.city,
        shipping_zip_code: c.postcode,
        shipping_state: c.state,
        shipping_country: c.country
      },
      purchase: {
        currency: 'MYR',
        language: 'en',
        products: productLines(order).concat([
          { name: 'Shipping (' + postage.label + ')', quantity: '1', price: postage.fee }
        ], order.fee ? [{ name: order.feeLabel, quantity: '1', price: order.fee }] : [])
      },
      success_redirect: origin + '/order-success?order=' + id,
      failure_redirect: origin + '/checkout?payment=failed',
      cancel_redirect: origin + '/checkout?payment=cancelled',
      success_callback: origin + '/api/chip-callback',
      ...(choice ? { payment_method_whitelist: choice.option.codes } : {})
    });
    const checkoutUrl = choice ? checkoutUrlFor(purchase.checkout_url, choice.option, choice.bank) : purchase.checkout_url;
    await env.DB.prepare('UPDATE orders SET chip_purchase_id = ?, chip_checkout_url = ? WHERE id = ?').bind(purchase.id, purchase.checkout_url || null, id).run();
    return json({ orderId: id, checkoutUrl, total: order.total, shipping: postage.fee, discount: order.discount });
  } catch (error) {
    console.error(error);
    await env.DB.prepare("UPDATE orders SET status = 'failed' WHERE id = ?").bind(id).run();
    return json({ error: 'Could not start the payment. Please try again.' }, 502);
  }
}
