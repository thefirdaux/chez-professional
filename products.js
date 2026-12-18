/*
 * Product catalogue: the one place to change names, prices and descriptions.
 * Prices are in sen (RM42.90 = 4290). `was` is the crossed-out original price, or null:
 * the price before the November 2026 change, as the client gave it.
 *
 * This file is shared: the browser uses it to show prices, and the order server
 * (functions/api/checkout.js) imports the same file to calculate what the buyer pays.
 * The server never trusts prices sent from the browser.
 */
// `sold`: how many the client has sold on TikTok Shop, shown on the product's cards as the client gives it
var SHAMPOO = {
  sold: '2.8k',
  eyebrow: 'KERATIN SHAMPOO & MASK',
  description: 'Direka untuk menyuburkan dan menjaga rambut anda. Formula ini membantu meningkatkan kelembapan, memperbaiki struktur rambut dan mengurangkan kekakuan akibat air laut.',
  highlights: ['Tanpa SLS. Tanpa Paraben. Lembut pada rambut dan kulit kepala', 'Meningkatkan kelembapan', 'Memperbaiki struktur rambut', 'Mengurangkan kekakuan akibat air laut']
};
var MASK = {
  sold: '2.4k',
  eyebrow: 'KERATIN SHAMPOO & MASK',
  description: 'Melembapkan rambut kering dan rapuh secara mendalam untuk helaian yang lebih lembut dan sihat. Menggantikan protein keratin untuk membaiki kerosakan akibat peluntur, pewarna rambut dan alat penggayaan panas. Menguatkan setiap helai untuk mengurangkan rambut patah dan bercabang, sambil melicinkan rambut kembang dan kusut supaya lebih mudah digayakan.',
  highlights: ['Tanpa SLS. Tanpa Paraben. Lembut pada rambut dan kulit kepala', 'Melembapkan rambut kering dan rapuh secara mendalam', 'Menggantikan protein keratin', 'Mengurangkan rambut patah dan bercabang', 'Melicinkan rambut kembang dan kusut']
};
var SPRAY = {
  sold: '3k',
  eyebrow: 'KERATIN SPRAY',
  description: 'Rambut lebih mudah diurus dengan kelembapan berpanjangan, perlindungan haba dan tambahan keratin. Rambut anda jadi lebih lembut, sihat dan mudah digayakan.',
  highlights: ['Rambut lebih mudah dikawal dan diurus', 'Kelembapan tambahan untuk rambut anda', 'Melindungi daripada haba pengering rambut dan pelurus rambut', 'Diperkaya dengan protein keratin']
};
var TONIC = {
  sold: '1.9k',
  eyebrow: 'HAIR TONIC',
  description: 'Mengandungi bahan seperti ginseng, biotin dan mentol untuk membantu menyuburkan akar rambut, menyegarkan kulit kepala dan menyokong pertumbuhan rambut yang sihat.',
  highlights: ['Dengan ginseng, biotin dan mentol', 'Menyuburkan akar rambut', 'Menyegarkan kulit kepala', 'Kulit kepala kekal segar sepanjang hari, walaupun di bawah tudung']
};

var AQUA = {
  eyebrow: 'AQUA BASE',
  description: 'Produk penggayaan berasaskan air dengan pegangan kuat yang mengekalkan gaya rambut anda kemas dan terbentuk, dan mudah dicuci dengan air.',
  highlights: ['Pegangan kuat untuk penampilan kemas dan terbentuk', 'Formula berasaskan air untuk kegunaan harian', 'Mudah dibilas: tanggal dengan air sahaja']
};

function product(name, size, price, was, info, extra) {
  var p = { name: name, size: size, price: price, was: was, sold: info.sold || null, eyebrow: info.eyebrow, description: info.description, highlights: info.highlights };
  for (var key in extra) p[key] = extra[key];
  return p;
}

// A set's `parts` are the single bottles it holds: the home page adds up their prices to show the saving.
var products = {
  'shampoo-1': product('Keratin Treatment Shampoo', '280ml x 1 botol', 3900, 6200, SHAMPOO),
  'shampoo-2': product('Keratin Treatment Shampoo', '280ml x 2 botol', 7600, 12400, SHAMPOO),
  'shampoo-3': product('Keratin Treatment Shampoo', '280ml x 3 botol', 11300, 18600, SHAMPOO),
  'mask-1': product('Keratin Treatment Mask', '280ml x 1 botol', 3900, 6500, MASK),
  'mask-2': product('Keratin Treatment Mask', '280ml x 2 botol', 7600, 13000, MASK),
  'mask-3': product('Keratin Treatment Mask', '280ml x 3 botol', 11300, 19500, MASK),
  'spray-1': product('Keratin Spray Leave In', '135ml x 1 botol', 3600, 5200, SPRAY),
  'spray-2': product('Keratin Spray Leave In', '135ml x 2 botol', 7000, 10400, SPRAY),
  'spray-3': product('Keratin Spray Leave In', '135ml x 3 botol', 10100, 15600, SPRAY),
  'tonic-1': product('Root Booster Hair Tonic', '135ml x 1 botol', 4000, 5800, TONIC),
  'tonic-2': product('Root Booster Hair Tonic', '135ml x 2 botol', 7700, 11600, TONIC),
  'tonic-3': product('Root Booster Hair Tonic', '135ml x 3 botol', 11100, 17400, TONIC),
  'aqua-1': product('Aqua Base Styling Hydration', '1 unit', 3100, 4500, AQUA),
  'aqua-2': product('Aqua Base Styling Hydration', '2 unit', 6000, 9000, AQUA),
  'aqua-3': product('Aqua Base Styling Hydration', '3 unit', 8600, 13500, AQUA),
  'keratin-set': product('Pakej Keratin Treatment', '280ml x 2 + 135ml x 1 botol', 11200, 17900, {
    eyebrow: 'PAKEJ KERATIN TREATMENT',
    description: 'Rutin keratin yang lengkap: Keratin Treatment Shampoo dan Mask untuk membersih dan membaiki, diikuti Keratin Spray Leave In untuk kelembapan berpanjangan, perlindungan haba dan penggayaan yang lebih mudah.',
    highlights: ['Tanpa SLS. Tanpa Paraben. Lembut pada rambut dan kulit kepala', 'Keratin Treatment Shampoo 280ml', 'Keratin Treatment Mask 280ml', 'Keratin Spray Leave In 135ml']
  }, { combo: true, parts: ['shampoo-1', 'mask-1', 'spray-1'] }),
  'scalp-set': product('Pakej Scalp Treatment', '280ml x 2 + 135ml x 1 botol', 11200, 18500, {
    eyebrow: 'PAKEJ SCALP TREATMENT',
    description: 'Jaga rambut dan kulit kepala serentak: Keratin Treatment Shampoo dan Mask untuk rambut yang lebih lembut dan kuat, serta Root Booster Hair Tonic dengan ginseng, biotin dan mentol untuk menyuburkan akar rambut.',
    highlights: ['Tanpa SLS. Tanpa Paraben. Lembut pada rambut dan kulit kepala', 'Keratin Treatment Shampoo 280ml', 'Keratin Treatment Mask 280ml', 'Root Booster Hair Tonic 135ml']
  }, { combo: true, parts: ['shampoo-1', 'mask-1', 'tonic-1'] }),
  // The whole 4-step routine. `was` is the four bottles' original prices added up (62 + 65 + 58 + 52).
  'full-set': product('Pakej Lengkap 4 Langkah', '280ml x 2 + 135ml x 2 botol', 14700, 23700, {
    eyebrow: 'PAKEJ LENGKAP 4 LANGKAH',
    description: 'Keempat-empat langkah rutin Chez Professional dalam satu pakej: Keratin Treatment Shampoo dan Mask untuk membersih dan membaiki, Root Booster Hair Tonic untuk kulit kepala dan akar rambut, dan Keratin Spray Leave In untuk kelembapan dan perlindungan haba. Lebih jimat daripada membeli satu-satu.',
    highlights: ['Tanpa SLS. Tanpa Paraben. Lembut pada rambut dan kulit kepala', 'Keratin Treatment Shampoo 280ml', 'Keratin Treatment Mask 280ml', 'Root Booster Hair Tonic 135ml', 'Keratin Spray Leave In 135ml']
  }, { combo: true, parts: ['shampoo-1', 'mask-1', 'tonic-1', 'spray-1'] })
};

// Which products appear in each shop grid on the home page, in order
var shops = {
  keratin: ['shampoo-1', 'shampoo-3', 'mask-1', 'mask-3'],
  spray: ['spray-1', 'spray-3'],
  tonic: ['tonic-1', 'tonic-3'],
  aqua: ['aqua-1'],
  combos: ['keratin-set', 'scalp-set', 'full-set']
};

// Postage in sen. Within Malaysia the buyer pays one flat fee per order, whatever is in it (since
// 27 November 2026): `flat.west` to Peninsular Malaysia, `flat.east` to Sabah, Sarawak and Labuan.
// The shop books `courier` through EasyParcel; if it can't take a parcel, the cheapest other courier.
// Abroad the buyer pays EasyParcel's rate, and if EasyParcel can't be reached is asked to try again.
// `flat.labuan` is Labuan's own fee (the same as Sabah and Sarawak unless the admin changes it).
// `free`: per zone, the products total (sen) from which postage is free; null means never free.
// `off`: couriers the admin switched off on the Shipping page, never booked or offered.
// The admin changes all of these on the Shipping page (catalog.shipping, see applyCatalog).
var shipping = {
  flat: { west: 600, east: 1500, labuan: 1500 },
  free: { west: null, east: null, labuan: null },
  courier: 'J&T Express',
  off: []
};

/** The postage zone of a Malaysian state: 'west' (Peninsular), 'east' (Sabah, Sarawak) or 'labuan'. */
function zoneOf(stateName) {
  if (/labuan/i.test(stateName || '')) return 'labuan';
  var state = states.filter(function (s) { return s[0] === stateName; })[0];
  return state && state[1] === 'east' ? 'east' : 'west';
}

/** Postage in sen within Malaysia for a products total (sen): the zone's flat fee, or 0 above its free amount. */
function postageFee(stateName, subtotal) {
  var zone = zoneOf(stateName);
  var free = shipping.free[zone];
  return free != null && subtotal >= free ? 0 : shipping.flat[zone];
}

// Countries the shop delivers to: code, name, phone country code, open for orders.
// Singapore and Brunei stay closed until CHIP card payments are approved, because FPX and
// DuitNow QR only work with Malaysian banks. Set the last value to true to open them.
var countries = [['MY', 'Malaysia', '60', true], ['SG', 'Singapore', '65', false], ['BN', 'Brunei', '673', false]];

// Brunei districts (Singapore has none)
var districts = ['Brunei-Muara', 'Belait', 'Tutong', 'Temburong'];

// Each product as the client packs it, used to price and book couriers through EasyParcel:
// weight in kg (packaging included) and box size in cm, length x width x height.
// The admin can still change the weight before booking.
var SINGLE = { weight: 0.5, box: [15, 10, 5] };
// Two bottles, packed like the client's combo box (1kg, 15x10x10)
var DUO = { weight: 1, box: [15, 10, 10] };
var BUNDLE = { weight: 1.5, box: [15, 15, 10] };
var parcels = {
  'shampoo-1': SINGLE, 'mask-1': SINGLE, 'spray-1': SINGLE, 'tonic-1': SINGLE, 'aqua-1': SINGLE,
  'shampoo-2': DUO, 'mask-2': DUO, 'spray-2': DUO, 'tonic-2': DUO, 'aqua-2': DUO,
  'shampoo-3': BUNDLE, 'mask-3': BUNDLE, 'spray-3': BUNDLE, 'tonic-3': BUNDLE, 'aqua-3': BUNDLE,
  // Three bottles, so packed like a bundle until the client gives the real size
  'keratin-set': BUNDLE, 'scalp-set': BUNDLE,
  // Four bottles: a guess until the client gives the real weight and box size
  'full-set': { weight: 2, box: [20, 15, 10] }
};

// Voucher codes buyers can pick at checkout (any letter case). The discount comes off the products only,
// never off postage. The admin edits them on the Marketing page (catalog.vouchers).
//   type   'fixed' (value = sen off), 'percent' (value = % off the products) or 'ship' (free postage in Malaysia)
//   start, end   first and last day it works, 'YYYY-MM-DD' Malaysia time, or null
//   limit  most paid orders that can use it, or null (checked by the server at checkout)
//   off    true when the admin paused it
var vouchers = { HELLOCHEZ: { type: 'fixed', value: 300, start: null, end: null, limit: null, off: false } };

function malaysiaToday(now) {
  return new Date((now || Date.now()) + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/** The voucher for this code if it works today (not paused, within its dates), else null. */
function voucherFor(code, now) {
  var key = String(code || '').trim().toUpperCase();
  var v = Object.prototype.hasOwnProperty.call(vouchers, key) ? vouchers[key] : null;
  if (!v || v.off) return null;
  var today = malaysiaToday(now);
  if ((v.start && today < v.start) || (v.end && today > v.end)) return null;
  return v;
}

/** The discount in sen a voucher code gives on this product subtotal (0 for free postage or an unknown code). */
function voucherDiscount(code, subtotal) {
  var v = voucherFor(code);
  if (!v || !(subtotal > 0)) return 0;
  if (v.type === 'percent') return Math.min(subtotal, Math.round(subtotal * v.value / 100));
  if (v.type === 'fixed') return Math.min(v.value, subtotal);
  return 0;
}

// Payment processing fee in sen. Since December 2026 it is 0: the RM1.00 that was its own line at checkout
// is now inside every price (the admin's saved prices too, see FEE_IN_PRICE in functions/_lib/catalog-store.js).
var paymentFee = { label: 'Payment processing fee', fee: 0 };

var states = [
  ['Johor', 'west'], ['Kedah', 'west'], ['Kelantan', 'west'], ['Melaka', 'west'],
  ['Negeri Sembilan', 'west'], ['Pahang', 'west'], ['Perak', 'west'], ['Perlis', 'west'],
  ['Pulau Pinang', 'west'], ['Selangor', 'west'], ['Terengganu', 'west'],
  ['W.P. Kuala Lumpur', 'west'], ['W.P. Putrajaya', 'west'],
  ['Sabah', 'east'], ['Sarawak', 'east'], ['W.P. Labuan', 'east']
];

// Checkout asks the order server at this path whether online payment is switched on.
// Until the CHIP keys are added in Cloudflare (or on hosts without the server), it runs in demo mode.
var config = { orderApi: '/api' };

function formatRM(sen) {
  return 'RM' + (sen / 100).toFixed(2);
}

/*
 * Changes made on the admin Products page, on top of this file: new prices, products put in draft
 * (hidden from the shop, can't be bought) and products added there. They are kept in the database
 * (settings key 'catalog'); the server applies them on each request (functions/_lib/catalog-store.js)
 * and pages get them as window.CHEZ_CATALOG, written into the page by functions/_middleware.js.
 *   options: { 'spray-1': { price: 3900, was: 5200 } }   prices in sen, was = crossed-out price or null
 *   drafts:  ['aqua-1', 'aqua-2', 'aqua-3']               option ids in draft
 *   added:   [{ slug, name, cat, image, description, highlights, how, options: [{ id, size, price, was, units, weight }] }]
 * applyCatalog always starts again from this file's own values, so it can be applied many times.
 */
var BUILT_IN = JSON.stringify({ products: products, parcels: parcels, shipping: shipping, vouchers: vouchers });

function applyCatalog(catalog) {
  var cat = catalog && typeof catalog === 'object' ? catalog : {};
  var base = JSON.parse(BUILT_IN);
  Object.keys(products).forEach(function (id) { delete products[id]; });
  Object.keys(parcels).forEach(function (id) { delete parcels[id]; });
  Object.keys(base.products).forEach(function (id) { products[id] = base.products[id]; });
  Object.keys(base.parcels).forEach(function (id) { parcels[id] = base.parcels[id]; });

  (Array.isArray(cat.added) ? cat.added : []).forEach(function (item) {
    if (!item || !Array.isArray(item.options)) return;
    item.options.forEach(function (o) {
      // never replace a product from this file
      if (!o || typeof o.id !== 'string' || base.products[o.id] || !(o.price > 0)) return;
      var units = Math.max(1, Math.round(Number(o.units) || 1));
      products[o.id] = product(item.name, String(o.size || ''), Math.round(o.price), o.was > o.price ? Math.round(o.was) : null, {
        eyebrow: String(item.name || '').toUpperCase(), description: item.description || '', highlights: item.highlights || []
      }, { added: item.slug, units: units, image: item.image || null });
      var box = units >= 3 ? BUNDLE : units === 2 ? DUO : SINGLE;
      parcels[o.id] = { weight: Number(o.weight) > 0 ? Number(o.weight) : box.weight, box: box.box };
    });
  });

  var prices = cat.options && typeof cat.options === 'object' ? cat.options : {};
  Object.keys(prices).forEach(function (id) {
    var o = prices[id];
    if (!products[id] || !o) return;
    if (o.price > 0) products[id].price = Math.round(o.price);
    if ('was' in o) products[id].was = o.was > products[id].price ? Math.round(o.was) : null;
  });

  (Array.isArray(cat.drafts) ? cat.drafts : []).forEach(function (id) {
    if (products[id]) products[id].draft = true;
  });

  // Postage from the Shipping page: rates and free-from amounts per zone, couriers switched off
  shipping.flat = base.shipping.flat;
  shipping.free = base.shipping.free;
  shipping.off = base.shipping.off;
  shipping.courier = base.shipping.courier;
  var ship = cat.shipping && typeof cat.shipping === 'object' ? cat.shipping : {};
  ['west', 'east', 'labuan'].forEach(function (zone) {
    var rate = ship.rates && ship.rates[zone];
    if (typeof rate === 'number' && rate >= 0 && rate <= 100000) shipping.flat[zone] = Math.round(rate);
    var free = ship.free && ship.free[zone];
    if (typeof free === 'number' && free > 0) shipping.free[zone] = Math.round(free);
  });
  if (Array.isArray(ship.off)) shipping.off = ship.off.filter(function (n) { return typeof n === 'string'; });
  // the courier booked first (Settings > Shipping)
  if (typeof ship.courier === 'string' && ship.courier && ship.courier.length <= 60) shipping.courier = ship.courier;

  // Vouchers from the Marketing page replace this file's list once the admin has saved any
  Object.keys(vouchers).forEach(function (code) { delete vouchers[code]; });
  var list = cat.vouchers && typeof cat.vouchers === 'object' ? cat.vouchers : base.vouchers;
  var day = /^\d{4}-\d{2}-\d{2}$/;
  Object.keys(list).forEach(function (code) {
    var v = list[code];
    if (!/^[A-Z0-9]{3,20}$/.test(code) || !v || ['fixed', 'percent', 'ship'].indexOf(v.type) < 0) return;
    var value = v.type === 'ship' ? 0 : Math.round(Number(v.value) || 0);
    if (v.type !== 'ship' && !(value > 0 && (v.type !== 'percent' || value <= 100))) return;
    vouchers[code] = {
      type: v.type, value: value,
      start: day.test(v.start) ? v.start : null, end: day.test(v.end) ? v.end : null,
      limit: v.limit > 0 ? Math.round(v.limit) : null, off: !!v.off
    };
  });
  return products;
}

if (typeof window !== 'undefined' && window.CHEZ_CATALOG) applyCatalog(window.CHEZ_CATALOG);

export { products, shops, shipping, paymentFee, states, countries, districts, config, formatRM, parcels, voucherDiscount, voucherFor, malaysiaToday, vouchers, applyCatalog, zoneOf, postageFee };

if (typeof window !== 'undefined') {
  window.CHEZ = { products: products, shops: shops, shipping: shipping, paymentFee: paymentFee, states: states, countries: countries, districts: districts, config: config, formatRM: formatRM, voucherDiscount: voucherDiscount, voucherFor: voucherFor, vouchers: vouchers, zoneOf: zoneOf, postageFee: postageFee };
}
