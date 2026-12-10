/*
 * Payment methods for the checkout page's "Kaedah Pembayaran" list (Figma node 357:1273).
 * CHIP says which methods the brand can take right now (GET /payment_methods/); they are grouped
 * here into the options the buyer picks from. The chosen option becomes the CHIP purchase's
 * payment_method_whitelist, and the buyer is sent straight to it with ?preferred= on CHIP's
 * checkout_url (for online banking, straight to the bank they picked), as CHIP's own
 * WooCommerce plugin does.
 */
import { currentCatalog } from './catalog-store.js';

const API = 'https://gate.chip-in.asia/api/v1';
const HOST = 'https://gate.chip-in.asia';
// Which FPX banks are up right now ("A" = online), as CHIP's WooCommerce plugin asks
const FPX_STATUS = 'https://api.chip-in.asia/health_check/fpx_b2c';

// In the order shown. `codes` are CHIP's method codes; an option shows if CHIP has any of them.
// `preferred` builds the ?query that takes the buyer straight to that method on CHIP's page.
export const OPTIONS = [
  { key: 'duitnow', name: 'DuitNow QR', codes: ['dnqr', 'duitnow_qr', 'razer_duitnow'], logo: '/static/images/icon-duitnow_qr.svg',
    preferred: (codes) => ({ preferred: codes.includes('dnqr') ? 'dnqr' : codes[0] }) },
  { key: 'fpx', name: 'DuitNow Pay (Online Banking)', codes: ['fpx'], logo: '/static/images/logo-fpx.svg',
    preferred: (codes, bank) => (bank ? { preferred: 'fpx', fpx_bank_code: bank } : { preferred: 'fpx' }) },
  { key: 'tng', name: 'Touch ’n Go eWallet', codes: ['razer_tng'], logo: '/static/images/icon-razer_tng.svg',
    preferred: () => ({ preferred: 'razer_tng', razer_bank_code: 'TNG-EWALLET' }) },
  { key: 'card', name: 'Kad Kredit / Debit', codes: ['visa', 'mastercard', 'maestro'], logo: ['/static/images/icon-visa.svg', '/static/images/icon-mastercard.svg'],
    preferred: () => null },
  { key: 'shopeepay', name: 'ShopeePay', codes: ['shopee_pay', 'razer_shopeepay'], logo: '/static/images/icon-razer_shopeepay.svg',
    preferred: (codes) => ({ preferred: codes[0], razer_bank_code: 'ShopeePay' }) },
  { key: 'grabpay', name: 'GrabPay', codes: ['razer_grabpay'], logo: '/static/images/icon-razer_grabpay.svg',
    preferred: () => ({ preferred: 'razer_grabpay', razer_bank_code: 'GrabPay' }) },
  { key: 'maybankqr', name: 'Maybank QRPay', codes: ['razer_maybankqr'], logo: '/static/images/icon-razer_maybankqr.svg',
    preferred: () => ({ preferred: 'razer_maybankqr', razer_bank_code: 'MB2U_QRPay-Push' }) },
  { key: 'ewallet', name: 'E-dompet', codes: ['razer'], logo: '/static/images/icon-razer.svg', preferred: () => null },
  { key: 'atome', name: 'Atome (Bayar Kemudian)', codes: ['razer_atome'], logo: '/static/images/icon-razer_atome.svg',
    preferred: () => ({ preferred: 'razer_atome', razer_bank_code: 'Atome' }) },
  { key: 'googlepay', name: 'Google Pay', codes: ['mpgs_google_pay'], logo: null, preferred: () => ({ preferred: 'mpgs_google_pay' }) },
  { key: 'applepay', name: 'Apple Pay', codes: ['mpgs_apple_pay'], logo: null, preferred: () => ({ preferred: 'mpgs_apple_pay' }) }
];

// FPX banks for personal accounts, with the codes CHIP uses (from CHIP's WooCommerce plugin)
export const FPX_BANKS = [
  ['MB2U0227', 'Maybank2u'], ['BCBB0235', 'CIMB Bank'], ['PBB0233', 'Public Bank'], ['RHB0218', 'RHB Bank'],
  ['HLB0224', 'Hong Leong Bank'], ['AMBB0209', 'AmBank'], ['BIMB0340', 'Bank Islam'], ['BKRM0602', 'Bank Rakyat'],
  ['BSN0601', 'BSN'], ['BMMB0341', 'Bank Muamalat'], ['ABB0233', 'Affin Bank'], ['ABMB0212', 'Alliance Bank'],
  ['AGRO01', 'AGRONet'], ['KFH0346', 'KFH'], ['MBSB001', 'MBSB Bank'], ['OCBC0229', 'OCBC Bank'],
  ['HSBC0223', 'HSBC Bank'], ['SCB0216', 'Standard Chartered'], ['UOB0226', 'UOB Bank'], ['BOCM01', 'Bank of China'],
  ['MBB0228', 'Maybank2E']
];

// CHIP's lists rarely change; keep the methods for 10 minutes and the bank status for 3, per worker instance
let cached = null;
let cachedAt = 0;
let banksCached = null;
let banksAt = 0;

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

/** For tests: forget the cached lists. */
export function forgetChipMethods() {
  cached = null;
  banksCached = null;
}

/** The FPX banks with CHIP's logo and whether each is online now (all online if CHIP can't be asked). */
export async function fpxBanks() {
  if (!banksCached || Date.now() - banksAt > 180000) {
    let status = null;
    try {
      const res = await fetch(FPX_STATUS);
      if (res.ok) status = await res.json();
    } catch (error) {
      console.error('FPX bank status failed:', error.message);
    }
    banksCached = FPX_BANKS.map(([code, name]) => ({
      code,
      name,
      logo: HOST + '/static/images/fpx/' + code + '.png',
      online: !status || !status[code] || status[code] === 'A'
    }));
    banksAt = Date.now();
  }
  return banksCached;
}

/** Option keys the admin hid at checkout (Settings > Payments). */
export function hiddenOptions() {
  const off = (currentCatalog().payments || {}).off;
  return Array.isArray(off) ? off.filter((k) => typeof k === 'string') : [];
}

/**
 * The options the buyer can pick, each with the CHIP codes it allows and its logos.
 * `all` also returns the ones the admin hid (for the Settings page).
 */
export function optionsFor(chip, all) {
  const hidden = all ? [] : hiddenOptions();
  return OPTIONS.filter((option) => !hidden.includes(option.key)).map((option) => {
    const codes = option.codes.filter((code) => chip.codes.includes(code));
    if (!codes.length) return null;
    const fromChip = codes.map((code) => (chip.logos[code] || [])[0]).filter(Boolean);
    const logos = option.logo ? [].concat(option.logo).map((path) => HOST + path) : fromChip;
    return { key: option.key, name: option.name, codes, logos, preferred: option.preferred };
  }).filter(Boolean).filter((option, index, all) => {
    // CHIP's general e-wallet option only when no e-wallet is listed on its own
    const WALLETS = ['tng', 'shopeepay', 'grabpay', 'maybankqr'];
    return option.key !== 'ewallet' || !all.some((o) => WALLETS.includes(o.key));
  });
}

/** CHIP's checkout_url, sent straight to the picked method (and bank) when there is one. */
export function checkoutUrlFor(url, option, bank) {
  const query = option ? option.preferred(option.codes, bank) : null;
  if (!query) return url;
  return url + (url.includes('?') ? '&' : '?') + new URLSearchParams(query).toString();
}
