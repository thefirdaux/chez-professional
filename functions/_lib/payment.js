/*
 * Payment methods for the checkout page's "Kaedah pembayaran" list.
 * CHIP says which methods the brand can take right now (GET /payment_methods/); they are grouped
 * here into the options the buyer picks from. The chosen option becomes the CHIP purchase's
 * payment_method_whitelist, so CHIP's page only offers that method (e.g. the bank list for FPX).
 */
const API = 'https://gate.chip-in.asia/api/v1';
const HOST = 'https://gate.chip-in.asia';

// In the order shown. `codes` are CHIP's method codes; an option shows if CHIP has any of them.
export const OPTIONS = [
  { key: 'fpx', name: 'Perbankan Dalam Talian (FPX)', note: 'Semua bank utama Malaysia', codes: ['fpx'], logo: '/static/images/logo-fpx.svg' },
  { key: 'duitnow', name: 'DuitNow QR', note: 'Imbas dengan aplikasi bank atau e-dompet', codes: ['duitnow_qr', 'razer_duitnow', 'dnqr'], logo: '/static/images/icon-duitnow_qr.svg' },
  { key: 'card', name: 'Kad Kredit / Debit', note: 'Visa, Mastercard', codes: ['visa', 'mastercard', 'maestro'], logo: ['/static/images/icon-visa.svg', '/static/images/icon-mastercard.svg'] },
  { key: 'tng', name: 'Touch ’n Go eWallet', codes: ['razer_tng'], logo: '/static/images/icon-razer_tng.svg' },
  { key: 'shopeepay', name: 'ShopeePay', codes: ['razer_shopeepay', 'shopee_pay'], logo: '/static/images/icon-razer_shopeepay.svg' },
  { key: 'grabpay', name: 'GrabPay', codes: ['razer_grabpay'], logo: '/static/images/icon-razer_grabpay.svg' },
  { key: 'maybankqr', name: 'Maybank QRPay', codes: ['razer_maybankqr'], logo: '/static/images/icon-razer_maybankqr.svg' },
  { key: 'ewallet', name: 'E-dompet', note: 'Touch ’n Go, ShopeePay, GrabPay dan lain-lain', codes: ['razer'], logo: '/static/images/icon-razer.svg' },
  { key: 'atome', name: 'Atome', note: 'Beli sekarang, bayar kemudian dalam 3 bayaran', codes: ['razer_atome'], logo: '/static/images/icon-razer_atome.svg' },
  { key: 'applepay', name: 'Apple Pay', codes: ['mpgs_apple_pay'], logo: null },
  { key: 'googlepay', name: 'Google Pay', codes: ['mpgs_google_pay'], logo: null }
];

// CHIP's list rarely changes; keep it for 10 minutes per worker instance
let cached = null;
let cachedAt = 0;

/** The method codes CHIP will take for this brand, with its logos: { codes: [], logos: { code: [urls] } }. */
export async function chipMethods(env) {
  if (cached && cached.brand === env.CHIP_BRAND_ID && Date.now() - cachedAt < 600000) return cached;
  const query = new URLSearchParams({ brand_id: env.CHIP_BRAND_ID, currency: 'MYR', amount: '1000' });
  const res = await fetch(API + '/payment_methods/?' + query, { headers: { Authorization: 'Bearer ' + env.CHIP_SECRET_KEY } });
  if (!res.ok) throw new Error('CHIP payment methods failed: ' + res.status);
  const data = await res.json();
  const logos = {};
  Object.keys(data.logos || {}).forEach((code) => {
    // Paths are relative to CHIP's host; some are a blank placeholder, which is left out
    logos[code] = [].concat(data.logos[code]).filter((path) => typeof path === 'string' && !/transparent|\.gif$/i.test(path))
      .map((path) => new URL(path, HOST).toString());
  });
  cached = { brand: env.CHIP_BRAND_ID, codes: data.available_payment_methods || [], logos };
  cachedAt = Date.now();
  return cached;
}

/** For tests: forget the cached list. */
export function forgetChipMethods() {
  cached = null;
}

/** The options the buyer can pick, each with the CHIP codes it allows and its logos. */
export function optionsFor(chip) {
  return OPTIONS.map((option) => {
    const codes = option.codes.filter((code) => chip.codes.includes(code));
    if (!codes.length) return null;
    const fromChip = codes.map((code) => (chip.logos[code] || [])[0]).filter(Boolean);
    const logos = option.logo ? [].concat(option.logo).map((path) => HOST + path) : fromChip;
    return { key: option.key, name: option.name, note: option.note || '', codes, logos };
  }).filter(Boolean).filter((option, index, all) => {
    // CHIP's general e-wallet option only when no e-wallet is listed on its own
    const WALLETS = ['tng', 'shopeepay', 'grabpay', 'maybankqr'];
    return option.key !== 'ewallet' || !all.some((o) => WALLETS.includes(o.key));
  });
}
