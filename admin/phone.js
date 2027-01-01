/*
 * The Seller Center, with Chez's orders, products and colours: the phone design (Figma "Seller Centre - Mobile") below
 * 1000px, and from 1000px the same pages with a sidebar (deskView, names that start with dk).
 * Styles: phone.css and desk.css. Pictures: admin/phone/.
 *
 * admin.js signs in and loads the orders. It hands over here through a bridge (ChezPhone.attach): the signed-in
 * requests, the orders, and the windows that do real work (booking a courier, printing AWBs, the WhatsApp reminder,
 * the invoice), so each of those exists only once.
 * The earlier design for computers (admin.js, admin.css) opens from Settings, More Tools, for what is only there:
 * products from a file, product sets, TikTok Pixel, older reports. It stays until the tab is closed or "New design" is pressed.
 *
 * Pages are kept in the address after #, such as #orders/toship or #settings/staff. Money from the server is in sen.
 * Everything typed by buyers or staff goes through esc() before it is put in a page.
 */
window.ChezPhone = (() => {
  'use strict';
  const media = window.matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)');
  const $ = (s, root = document) => root.querySelector(s);
  const IMG = '/admin/phone/';
  const icons = {
    home: '<path d="M3.750 10.625 12 3.750l8.250 6.875v9.625H3.750z"/>',
    orders: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
    products: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
    finance: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M15 15h3"/>',
    shield: '<path d="M12 3.500 5 6v5.500c0 4.300 2.900 7.300 7 9 4.100-1.700 7-4.700 7-9V6zM9 12l2.200 2.200L15.200 10"/>',
    more: '<path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2.2" fill="var(--off-white)"/><circle cx="15" cy="16" r="2.2" fill="var(--off-white)"/>',
    shipping: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7.5" cy="17.5" r="1.8" fill="var(--off-white)"/><circle cx="17" cy="17.5" r="1.8" fill="var(--off-white)"/>',
    marketing: '<path d="M4 10v4h3l9 4V6l-9 4zM19 10v4M8 14l1 5h2l-1-4"/>',
    catalog: '<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/>',
    analytics: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
    customers: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 5a3 3 0 0 1 0 6M17.500 14.500c2.200.7 3.500 2.700 3.500 5.500"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>',
    logout: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
    refresh: '<path d="M19 12a7 7 0 1 1-2-5M19 4v4h-4"/>',
    print: '<path d="M7 8V4h10v4M7 17H4V9h16v8h-3M7 14h10v6H7z"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="m14 6-6 6 6 6"/>',
    next: '<path d="m10 6 6 6-6 6"/>',
    low: '<path d="M12 4 3 20h18zM12 10v5M12 17.500v.1"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
    tablet: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M11 18h2"/>',
    computer: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
    clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3 2"/>',
    mail: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="m4 8 8 6 8-6"/>',
    refund: '<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10H8"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  };
  const solids = {
    shipping: '<path d="M2.130 9.210c0-1.170.950-2.130 2.120-2.130h14.880c1.170 0 2.120.960 2.120 2.130v13.460h-7.790a4.250 4.250 0 0 0-8.500 0h-.710a2.130 2.130 0 0 1-2.120-2.130z"/><path d="M22.950 12.040h3.540c.710 0 1.420.360 1.770.950l3.260 4.680c.240.350.350.760.350 1.170v1.700c0 1.170-.950 2.130-2.120 2.130a4.250 4.250 0 0 0-6.800-2.840z"/><circle cx="9.210" cy="23.660" r="2.830"/><circle cx="25.500" cy="23.660" r="2.830"/>',
    marketing: '<path d="M3.540 13.460c0-1.170.960-2.130 2.130-2.130h7.080l12.040-6.370v21.250l-12.040-6.380H5.670a2.130 2.130 0 0 1-2.130-2.120zM7.080 21.960h4.960l1.560 5.950a1.460 1.460 0 0 1-1.420 1.840H9.920c-.690 0-1.280-.460-1.420-1.130zM26.920 11.050a4.680 4.680 0 0 1 0 9.070z"/>',
    catalog: '<rect x="4.250" y="4.250" width="11.330" height="11.330" rx="3.120"/><rect x="18.420" y="4.250" width="11.330" height="11.330" rx="3.120"/><rect x="4.250" y="18.420" width="11.330" height="11.330" rx="3.120"/><rect x="18.420" y="18.420" width="11.330" height="11.330" rx="3.120"/>',
    analytics: '<rect x="4.250" y="17" width="6.800" height="12.750" rx="2.130"/><rect x="13.600" y="10.630" width="6.800" height="19.120" rx="2.130"/><rect x="22.950" y="4.250" width="6.800" height="25.500" rx="2.130"/>',
    customers: '<circle cx="12.750" cy="10.630" r="5.240"/><path d="M2.830 26.630c0-4.950 4.400-8.500 9.920-8.500s9.920 3.550 9.920 8.500c0 .950-.750 1.700-1.700 1.700H4.530c-.950 0-1.700-.750-1.700-1.700z"/><circle cx="24.080" cy="12.320" r="3.970"/><path d="M24.930 28.330h4.540c.950 0 1.700-.750 1.700-1.700 0-4.250-3.120-7.080-7.090-7.080-.850 0-1.550.140-2.260.280a8.700 8.700 0 0 1 3.110 8.500z"/>',
    staff: '<circle cx="14.170" cy="10.340" r="5.520"/><path d="M3.540 26.630c0-5.100 4.680-8.500 10.630-8.500 2.410 0 4.530.570 6.230 1.560l-2.690 2.980 4.110 5.660H5.240c-.950 0-1.700-.750-1.700-1.700z"/><path d="m20.970 24.370 3.540 3.540 6.370-7.080" fill="none" stroke="currentColor" stroke-width="3.120" stroke-linecap="round" stroke-linejoin="round"/>',
    settings: '<path d="M4.250 10.630h25.500M4.250 23.380h25.500" stroke="currentColor" stroke-width="3.120" stroke-linecap="round"/><circle cx="21.960" cy="10.630" r="4.960"/><circle cx="12.040" cy="23.380" r="4.960"/>',
    logout: '<path d="M19.130 5.670H9.210a3.540 3.540 0 0 0-3.540 3.540v15.580a3.540 3.540 0 0 0 3.540 3.540h9.920M14.170 17h15.580M24.080 22.670 29.750 17l-5.670-5.670" fill="none" stroke="currentColor" stroke-width="3.120" stroke-linecap="round" stroke-linejoin="round"/>',
    bell: '<path d="M5.660 26.870v-2.830h2.820V14.120a8.500 8.500 0 0 1 6.360-8.220V4.900a2.130 2.130 0 0 1 4.250 0v1a8.500 8.500 0 0 1 6.350 8.220v9.920h2.830v2.830zM14.130 28.280h5.670a2.830 2.830 0 0 1-5.670 0z"/>',
    orders: '<path d="M9.900 4.200h2.400a3.300 3.300 0 0 1 3.200-2.400h3a3.300 3.300 0 0 1 3.200 2.400h2.400a4 4 0 0 1 4 4v19.600a4 4 0 0 1-4 4H9.900a4 4 0 0 1-4-4V8.200a4 4 0 0 1 4-4z"/><path d="M11.500 15h11M11.500 21.500h7" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/>',
    low: '<path d="M17 3.500a2.800 2.800 0 0 1 2.450 1.420l11.900 21.200A2.800 2.800 0 0 1 28.900 30.300H5.100a2.800 2.800 0 0 1-2.450-4.180l11.900-21.200A2.800 2.800 0 0 1 17 3.500z"/><path d="M17 12.500v7.500M17 25.200v.1" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
    launch: '<path d="M8 3.500a1.600 1.600 0 0 1 3.200 0V5h11.600V3.500a1.600 1.600 0 0 1 3.200 0V5h1a4 4 0 0 1 4 4v3H3V9a4 4 0 0 1 4-4h1zM3 15h28v12a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="m12.200 22.800 3.400 3.300 6.200-6.400" fill="none" stroke="#fff" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/>',
    credit: '<path d="M5.500 7.500H26a3 3 0 0 1 3 3V12H7a1.200 1.200 0 0 0 0 2.400h23a2 2 0 0 1 2 2V27a3 3 0 0 1-3 3H6.500A3.500 3.500 0 0 1 3 26.500V10a2.500 2.500 0 0 1 2.500-2.500z"/><circle cx="25" cy="22" r="2.200" fill="#fff"/>',
    update: '<path d="m17 2.500 3.300 9.700 9.700 3.300-9.700 3.300L17 28.500l-3.300-9.700L4 15.500l9.700-3.300zM28 23l1.300 3.200 3.200 1.300-3.200 1.300L28 32l-1.300-3.200-3.200-1.300 3.200-1.300z"/>',
    mail: '<path d="M3 10.200A4.200 4.200 0 0 1 7.200 6h19.600a4.200 4.200 0 0 1 4.200 4.200v.500l-14 8.200-14-8.200zM3 14l13.200 7.700a1.600 1.600 0 0 0 1.600 0L31 14v9.800a4.200 4.200 0 0 1-4.200 4.200H7.200A4.200 4.200 0 0 1 3 23.800z"/>',
    lock: '<path d="M9.500 14v-3.500a7.500 7.500 0 0 1 15 0V14h.500a3.500 3.500 0 0 1 3.500 3.500v10A3.500 3.500 0 0 1 25 31H9a3.500 3.500 0 0 1-3.500-3.500v-10A3.500 3.500 0 0 1 9 14zm3.200 0h8.600v-3.500a4.300 4.300 0 0 0-8.600 0z"/>',
    chat: '<path d="M17 4c8 0 14 5.300 14 12s-6 12-14 12c-1.500 0-3-.200-4.300-.600L5.500 30.500l1.400-6A11.200 11.200 0 0 1 3 16C3 9.300 9 4 17 4z"/>',
  };
  Object.assign(icons, {
    dots: '<path d="M6 12h.010M12 12h.010M18 12h.010" stroke-width="3.200"/>', search: '<circle cx="11" cy="11" r="6.500"/><path d="m20 20-4.200-4.200"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', chat: '<path d="M12 4c5 0 9 3.400 9 7.600s-4 7.600-9 7.600c-1 0-2-.100-2.800-.400L4.500 20.500l1-3.900A7 7 0 0 1 3 11.600C3 7.400 7 4 12 4z"/>', history: '<path d="M4.500 12a7.500 7.500 0 1 0 2.300-5.400L4.500 9M4.500 4.500V9H9M12 8v4.500l3 1.800"/>',
    edit: '<path d="m4 20 1-4.500L16.500 4 20 7.500 8.500 19z"/>', shop: '<path d="M5 11v9h14v-9M3.5 8.500 5 4h14l1.500 4.500a2.800 2.800 0 0 1-5.600 0 2.900 2.900 0 0 1-5.800 0 2.800 2.800 0 0 1-5.600 0zM10 20v-5h4v5"/>', globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5.500 5 11.500 0 17-5-5.500-5-11.500 0-17z"/>', sliders: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', camera: '<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.400"/>', tag: '<path d="M3.500 11V3.500H11l9.500 9.500-7.500 7.500z"/><circle cx="7.500" cy="7.500" r="1"/>', bag: '<path d="M5 8h14l1 12.500H4zM8.500 10.500V7a3.500 3.500 0 0 1 7 0v3.500"/>', star: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.900-5.200 2.900 1-5.900-4.300-4.100 5.900-.800z"/>', lock: '<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>', send: '<path d="M20.500 3.500 10 14M20.500 3.500 14 20.500 10 14 3.500 10z"/>', list: '<path d="M8.500 6H20M8.500 12H20M8.500 18H20M4 6h.010M4 12h.010M4 18h.010"/>', shield: '<path d="M12 3.500 19 6v5.500c0 4.500-3 7.600-7 9-4-1.400-7-4.500-7-9V6z"/>', target: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.010"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c0-4 3.300-6.500 7.500-6.500s7.500 2.500 7.500 6.500"/>', pin: '<path d="M12 21c4.500-5 7-8.300 7-11.500a7 7 0 0 0-14 0C5 12.700 7.500 16 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  });
  const grounds = {
    '': '<path d="M0 30C70-2 150 4 220 14C290 24 350 18 402 2V122H0Z" fill="#D9B397"/><path d="M0 44C80 26 160 28 235 36C310 44 352 40 402 24V122H0Z" fill="#CDA087"/><path d="M150 122C210 78 310 64 402 58V122Z" fill="#C4957A"/>',
    violet: '<path d="M0 40C70-4 150 6 220 20C290 34 350 24 402 2V414H0Z" fill="#483ED0"/><path d="M0 54C80 32 160 36 235 46C310 56 352 50 402 30V414H0Z" fill="#3F35BD"/><path d="M0 250C90 190 250 160 402 130V414H0Z" fill="#352BA6"/><path d="M0 345C120 300 280 280 402 262V414H0Z" fill="#2B228C"/>',
  };
  const solid = (id) => `<svg viewBox="0 0 34 34" width="34" height="34" fill="currentColor" aria-hidden="true">${solids[id]}</svg>`;
  const icon = (id) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[id]}</svg>`;

  // ---------- The data ----------
  let B = null; // the bridge to admin.js
  let user = { username: '', name: '', role: 'owner' };
  let started = false; // orders have been loaded: signed in
  const kept = {}; // answers of the server by name: { at, data, busy, failed }
  const sources = {
    week: 'stats?days=7', month: 'stats?days=30', products: 'products?days=30', shipments: 'shipments?days=30', finance: 'finance', refunds: 'refunds',
    thisMonth: 'stats?days=month', quarter: 'stats?days=90', adsWeek: 'ads?days=7', adsMonth: 'ads?days=month', adsQuarter: 'ads?days=90', // for the periods on a wide screen
    marketing: 'marketing?days=30', catalog: 'meta-catalog', history: 'history', ads: 'ads?days=30', settings: 'settings', staff: 'staff', news: 'notifications', customers: 'customers',
  };
  const call = (path, body) => B.request(`/api/admin/${path}`, body ? 'POST' : 'GET', body);
  // What the server said, or null while it is being asked; the page is drawn again when it answers
  const data = (name) => {
    const k = kept[name] ||= { at: 0, data: null, busy: false, failed: '' };
    if (!k.at && !k.busy) {
      k.busy = true;
      (name === 'parcel' ? call('shipping', { action: 'status' }) : call(sources[name])).then((answer) => { k.data = answer; k.failed = ''; }, (error) => {
        k.failed = error.message;
        if (error.status === 401) B.signedOut();
      }).then(() => { k.at = Date.now(); k.busy = false; later(); });
    }
    return k.data;
  };
  const sameAs = { month: ['thisMonth', 'quarter'], ads: ['adsWeek', 'adsMonth', 'adsQuarter'] }; // other periods of the same numbers
  const stale = (...names) => (names.length ? names.flatMap((n) => [n, ...(sameAs[n] || [])]) : Object.keys(kept)).forEach((n) => { if (kept[n]) kept[n].at = 0; });
  const waiting = (name) => `<p class="ap-none">${kept[name]?.failed ? esc(kept[name].failed) : 'Loading…'}</p>`;

  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const amount = (sen) => `RM ${((sen || 0) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const whole = (sen) => `RM ${Math.round((sen || 0) / 100).toLocaleString('en-MY')}`;
  const count = (n) => Number(n || 0).toLocaleString('en-MY');
  const plural = (n, word) => `${count(n)} ${n === 1 ? word : word.endsWith('s') ? `${word}es` : `${word}s`}`;
  const people_ = (n) => (n === 1 ? '1 person' : `${n} people`);
  const part = (n, all) => (all ? `${(n / all * 100).toFixed(1).replace('.0', '')}%` : '0%');
  // Days and times are Malaysia's, wherever the phone is
  const KL = 8 * 36e5;
  const inMalaysia = (at) => new Date((typeof at === 'number' ? at : Date.parse(at)) + KL); // read with the getUTC… functions
  const show_ = (at, how) => inMalaysia(at).toLocaleDateString('en-GB', { timeZone: 'UTC', ...how });
  const isoDay = (at) => inMalaysia(at).toISOString().slice(0, 10);
  const today = () => isoDay(Date.now());
  const short = (at) => show_(at, { day: 'numeric', month: 'short' });
  const day = (at) => show_(at, { day: 'numeric', month: 'short', year: 'numeric' });
  const long = (at) => `${show_(at, { weekday: 'long' })}, ${show_(at, { day: 'numeric', month: 'long' })}`;
  const clock = (at) => inMalaysia(at).toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).replace(/\s/, ' ');
  const time24 = (at) => inMalaysia(at).toISOString().slice(11, 16);
  const moment = (at) => `${isoDay(at) === today() ? 'today' : isoDay(at) === isoDay(Date.now() - 864e5) ? 'yesterday' : day(at)}, ${time24(at)}`;
  const noon = (iso) => `${iso}T04:00:00Z`; // a day such as 2026-12-29 as a moment in that day in Malaysia
  const initials = (name) => (String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase();
  const callName = (p) => p.name || p.username || 'Owner';

  const roles = { owner: 'Owner', manager: 'Manager', packer: 'Packer' };
  const isPacker = () => user.role === 'packer';
  const isOwner = () => user.role === 'owner';
  const allowed = (id, sub) => (isPacker() ? id === 'orders' || (id === 'settings' && ['password', 'name'].includes(sub)) : !(id === 'settings' && ['staff', 'email'].includes(sub)) || isOwner());

  // ---------- Orders ----------
  const stages = { unpaid: 'Unpaid', toship: 'To Ship', shipped: 'Shipped', completed: 'Completed', cancelled: 'Cancelled' };
  const all = () => B.orders();
  const stage = (o) => { const t = B.tabOf(o); return t === 'paid' ? 'toship' : t; };
  const inStage = (id) => all().filter((o) => stage(o) === id);
  const find = (id) => all().find((o) => o.id === id);
  const units = (o) => o.items.reduce((n, l) => n + l.qty, 0);
  const awbOf = (o) => o.ep_awb || '';
  const refundOpen = (o) => Boolean(B.refunds().open[o.id]);

  // ---------- Products ----------
  const LOW = 10;
  const list = () => data('products')?.products || [];
  const product = (slug) => list().find((p) => p.slug === slug);
  const productOf = (optionId) => list().find((p) => p.options.some((o) => o.id === optionId));
  const photo = (optionId) => esc(productOf(optionId)?.image || B.productImage(optionId));
  const onSale = (p) => p.status !== 'draft';
  const ready = (p) => !onSale(p) && Boolean(p.launch) && Date.parse(p.launch) <= Date.now(); // the launch time has come
  const lowStock = () => (data('products')?.stock || []).filter((s) => s.left !== null && s.left <= (s.low ?? LOW));

  const filter = { find: '', stage: 'all', day: '', page: 0, products: 'all', shipping: 'courier', marketing: 'pixel', analytics: 'sales', finance: 'all', tag: 'All', news: 'all', alerts: 'alerts' };
  const PAGE = 20;
  const ticked = new Set();
  // Printing many AWB from Orders. now: { n, total, last } while they are prepared; done: what came out of it;
  // seen: an order was pressed, so it shows beside the list instead of the ticked ones
  const batch = { now: null, done: null, seen: false };
  const unpick = () => { ticked.clear(); batch.done = null; batch.seen = false; };
  let busy = false;
  let covered = false; // the balance is hidden with the eye
  let allDays = false; // Daily numbers: every month instead of the last five days
  let site = null; // the website's own pages, read for Domain and SEO: { at, pages, sitemap, robots }

  // ---------- Pieces ----------
  const developer = (text) => `https://wa.me/60176748362?text=${encodeURIComponent(`Hi FIRDAUX, this is Chez Professional. ${text}`)}`;
  const contact = (text, look = 'ap-button', label = 'Contact developer') => `<a class="${look}" href="${esc(developer(text))}" target="_blank" rel="noopener">${label}</a>`;
  const chevron = '<svg class="ap-go" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1 1 6 6-6 6"/></svg>';
  const ground = (look = '', height = 122) => `<svg class="ap-ground" viewBox="0 0 402 ${height}" preserveAspectRatio="none" aria-hidden="true"${look ? ` style="height:${height}px"` : ''}>${grounds[look]}</svg>`;
  // name: [from the right edge, from the bottom of the picture, width], measured in the frames
  const arts = { analytics: [14, 7, 198], products: [14, 0, 184], shipping: [14, 20, 187], customers: [14, 22, 171], integrations: [12, 32, 123], notifications: [16, 30, 106] };
  const hasDot = () => newsList().some((n) => !n.read);
  const bellButton = () => `<button class="ap-bell${hasDot() ? ' has-dot' : ''}" type="button" data-bell aria-label="Notifications">${solid('bell').replaceAll('"34"', '"26"')}</button>`;
  const barButton = (id, label, attr) => `<button type="button" ${attr} aria-label="${label}">${icon(id)}</button>`;
  const dots = (entries) => { // the round button with three dots, and what it opens: [icon, label, attributes, href]
    const items = entries.filter(Boolean);
    return items.length ? `<button class="ap-round" type="button" data-dots aria-label="More for this page" aria-expanded="false">${icon('dots')}</button><div class="ap-menu" hidden>${items.map(([i, label, attr, href]) => (href ? `<a href="${href}" ${attr}>${icon(i)}${label}</a>` : `<button type="button" ${attr}>${icon(i)}${label}</button>`)).join('')}</div>` : '';
  };
  const apBar = (title, back, actions) => `<div class="ad-bar"><div>${back ? `<a class="ap-round ap-back" href="${back}" aria-label="Back">${icon('back')}</a>` : ''}<b aria-hidden="true">${title}</b><div class="ad-actions">${actions}</div></div></div>`;
  const plainHead = (title, over, actions, look = '') => `<header class="ap-plain ${look}"><p>${over}</p><h1>${title}</h1></header>${apBar(title, '', actions)}`;
  // A page with a picture. tall: its own full picture; blue: Meta's colour, only for Meta's pages
  const page = (title, { art = '', tall = false, blue = false, back = '#home', actions = '' }, inside) => {
    const [right, bottom, width] = arts[art] || [];
    const picture = tall ? `<img class="ap-art" src="${IMG}admin-art-${art}.svg" alt=""><img class="ap-front" src="${IMG}admin-art-${art}-front.svg" alt="">`
      : `${ground()}${art ? `<img class="ap-art" src="${IMG}admin-art-${art}.svg" alt="" style="right:${right}px;bottom:${bottom}px;width:${width}px">` : ''}`;
    return `<header class="ap-cover${tall ? ' is-tall' : ''}${blue ? ' is-blue' : ''}">${picture}<h1>${title}</h1></header>${apBar(title, back, actions)}<div class="ap-paper">${inside}</div>`;
  };
  const apTabs = (entries, now, attr) => `<div class="ap-tabs" role="group">${entries.map(([id, label]) => `<button type="button" ${attr}="${id}" aria-pressed="${id === now}">${label}</button>`).join('')}</div>`;
  const apChips = (entries, now, attr) => `<div class="ap-chips" role="group">${entries.map(([id, label, n]) => `<button type="button" ${attr}="${id}" aria-pressed="${id === now}">${label}${n === undefined ? '' : ` <span>${n}</span>`}</button>`).join('')}</div>`;
  const dot = (look, text) => `<span class="ap-state"><i class="ap-dot ${look}"></i>${text}</span>`;
  // lead('Your products', dot, [lines], button, grey words; long: only two lines until MORE is pressed)
  const lead = (title, state_, lines, button = '', words = '', long_ = false) => `<section class="ap-sum"><div><h2>${title}</h2>${state_}</div>${lines.map((l) => `<p>${l}</p>`).join('')}${button}${words ? `<p class="ap-words${long_ ? ' ap-more' : ''}">${long_ ? `<span>${words}</span><button type="button" data-unfold>MORE</button>` : words}</p>` : ''}</section>`;
  const panel = (title, right, inside, look = '') => `<section class="ap-panel ${look}"><div class="ap-line"><h2>${title}</h2>${right || ''}</div>${inside}</section>`;
  const tag = (text, look = '') => `<b class="ap-tag ${look}">${text}</b>`;
  const circle = (inside, look = '') => `<i class="ap-circle ${look}">${inside}</i>`;
  // A row: what is left, name, small text, what is right, and what the row does (attributes of a button, or href). bare: no arrow
  const row = (left, name, small, right, attr, href, bare) => {
    const inside = `${left}<span class="ap-mid"><span><strong>${name}</strong>${small ? `<small>${small}</small>` : ''}</span>${right || ''}${(attr || href) && !bare ? chevron : ''}</span>`;
    return `<li>${href ? `<a href="${href}" ${attr || ''}>${inside}</a>` : attr ? `<button type="button" ${attr}>${inside}</button>` : `<div>${inside}</div>`}</li>`;
  };
  const rows = (entries) => `<ul class="ap-rows">${entries.join('')}</ul>`;
  const flip = (on, label, attr, off = '') => `<button class="ap-switch" type="button" role="switch" aria-checked="${Boolean(on)}" aria-label="${label}" ${attr} ${off}></button>`;
  const apSearch = (label, hint = 'Search') => `<label class="ap-search">${icon('search')}<span class="sr-only">${label}</span><input type="search" data-find placeholder="${hint}" value="${esc(filter.find)}" autocomplete="off" enterkeyhint="search"></label>`;
  const apPager = (from, n, total) => (total > PAGE ? `<div class="ap-pages"><p>${from + 1}–${from + n} of ${total}</p><div><button type="button" data-page-step="-1" aria-label="Newer"${from ? '' : ' disabled'}>${icon('back')}</button><button type="button" data-page-step="1" aria-label="Older"${from + n < total ? '' : ' disabled'}>${icon('next')}</button></div></div>` : '');
  const cut = (found) => { // the part of a list on the open page of it
    filter.page = Math.max(0, Math.min(filter.page, Math.ceil(found.length / PAGE) - 1));
    const from = filter.page * PAGE;
    return [found.slice(from, from + PAGE), from];
  };
  const end = (strong, tag_ = '') => `<span class="ap-end"><strong>${strong}</strong>${tag_}</span>`;
  const stageLooks = { unpaid: 'is-amber', toship: 'is-violet', shipped: 'is-blue', completed: 'is-green', cancelled: 'is-red' };
  const apStage = (o) => tag(stages[stage(o)], stageLooks[stage(o)]);
  const growth = (now, before) => { if (!before) return now ? 'New' : '–'; const c = Math.round((now - before) / before * 100); return `${c > 0 ? '+' : ''}${c}%`; };
  const words = (typed_) => { const w = typed_.trim().toLowerCase(); return (...texts) => !w || texts.join(' ').toLowerCase().includes(w); };

  // Say connected only when the connection really works
  const links = () => {
    const s = data('settings');
    const ep = s?.easyparcel?.configured ? data('parcel') : null;
    return {
      known: Boolean(s), chip: Boolean(s?.chip?.connected), test: Boolean(s?.chip?.testMode),
      parcel: Boolean(ep?.connected), parcelDemo: Boolean(s?.easyparcel?.demo), parcelKeys: Boolean(s?.easyparcel?.configured), credit: ep?.connected ? ep.balance : null, pixel: s?.meta?.pixelId || '',
    };
  };

  // ---------- Home and Orders ----------
  const homePage = () => {
    const w = data('week');
    const t = w?.totals;
    const p = w?.previous;
    const l = links();
    const days = w?.daily || [];
    const best = Math.max(...days.map((d) => d.sales), 1);
    const failed = all().filter(B.awbFailed).length;
    const needs = [['truck-fast', 'To Ship', inStage('toship').length, '#orders/toship', ''], ['wallet-refund', 'Refund', Object.keys(B.refunds().open).length, '#finance/refund', '#4a2c20'],
      ['box-alert', 'Low Stock', data('products') ? lowStock().length : '–', '#products/low', '#c26b12'], ['printer-alert', 'AWB Failed', failed, '#shipping/awb', '#b3261e']];
    const perOrder = (x) => (x?.orders ? x.sales / x.orders : 0);
    const per = (x) => (x?.visitors ? x.orders / x.visitors : 0);
    const three = [['payments', 'chip', 'CHIP', 'Payments', l.chip && !l.test, l.chip && l.test ? 'Testing' : ''], ['shipping', 'easyparcel', 'EasyParcel', 'Shipping', l.parcel && !l.parcelDemo, l.parcel && l.parcelDemo ? 'Demo' : ''], ['pixel', 'meta', 'Meta Pixel', 'Tracking', Boolean(l.pixel), '']];
    return `${plainHead(`Hi, ${esc(callName(user))}`, long(Date.now()), `<div class="ap-round" style="background:#fff">${bellButton()}</div><a class="ap-face" href="#settings/name" aria-label="Your account">${esc(initials(callName(user))[0])}</a>`)}
      <div class="ap-home">
        <section class="ap-sales"><div><h2>Sales Performance</h2><a href="#analytics">Last 7 days ${chevron.replace('ap-go', '')}</a></div>
          <p>Revenue</p><strong>${t ? amount(t.sales) : 'RM –'}</strong><p><b>${t ? growth(t.sales, p.sales) : '–'}</b> vs previous 7 days</p>
          <div class="ap-week" role="group" aria-label="Sales per day">${days.map((d) => { const text = `${short(noon(d.day))}: ${amount(d.sales)}, ${plural(d.orders, 'order')}`; return `<button type="button" data-tip="${text}" aria-label="${text}"><i style="--h:${d.sales / best * 100}%"></i>${show_(noon(d.day), { weekday: 'short' })}</button>`; }).join('')}</div>
          <dl>${[['Orders', t ? count(t.orders) : '–', t?.orders, p?.orders], ['Average Order', t ? amount(perOrder(t)) : '–', perOrder(t), perOrder(p)], ['Conversion', t?.visitors ? part(t.orders, t.visitors) : '–', per(t), per(p)]].map(([label, value, a, b]) => `<div><dt>${label}</dt><dd>${value}</dd><dd>${growth(a, b)}</dd></div>`).join('')}</dl></section>
        <section><div class="ap-line"><h2>Needs attention</h2></div><div class="ap-card ap-needs">${needs.map(([i, label, n, href, colour]) => `<a href="${href}"><i style="--icon:url(${IMG}icon-${i}.svg)${colour ? `;background:${colour}` : ''}"></i><strong>${n}</strong>${label}</a>`).join('')}</div></section>
        <section><div class="ap-line"><h2>Recent Orders</h2><a href="#orders">See all</a></div><div class="ap-card">${all().length ? rows(all().slice(0, 3).map((o) => row(circle(esc(initials(o.name))), esc(o.name), o.id, end(amount(o.total), apStage(o)), `data-order="${esc(o.id)}"`, '', true))) : '<p class="ap-none">No orders yet</p>'}</div></section>
        <section><div class="ap-line"><h2>Top Products</h2><a href="#products">See all</a></div>${w?.products?.length ? `<ul class="ap-shelf">${w.products.slice(0, 8).map((x, i) => `<li><button type="button" data-product="${esc(productOf(x.id)?.slug || '')}"><img src="${photo(x.id)}" alt="" loading="lazy"><b>${i + 1}</b><strong>${esc(x.name)}</strong><small>${esc(x.size)}</small><p>${count(x.qty)} Sold <b>${amount(x.sales)}</b></p></button></li>`).join('')}</ul>` : `<p class="ap-none">${w ? 'Nothing sold in the last 7 days' : 'Loading…'}</p>`}</section>
        <section><div class="ap-line"><h2>Integrations</h2></div><ul class="ap-three">${three.map(([to, i, name, small, on, word]) => `<li><a href="#settings/${to}"><i class="ap-tile"><img src="${IMG}admin-${i}.svg" alt=""></i><strong>${name}</strong><small>${small}</small><span class="ap-state ${on ? 'is-linked' : ''}"><i class="ap-dot ${on ? 'is-on' : word ? 'is-warm' : ''}"></i>${on ? 'Connected' : word || (l.known ? 'Not linked' : 'Checking')}</span></a></li>`).join('')}</ul>
          <p class="ap-note">Contact your developer to connect an integration or add a new one</p></section></div>`;
  };
  // To Ship: orders are ticked, then printed together, as in TikTok Shop and Shopee. Ticks count on every page of the list
  const picks = () => filter.stage === 'toship' && !isPacker();
  const picked = () => (picks() && ticked.size ? orderResults().filter((o) => ticked.has(o.id)) : []);
  const groupsOf = (some) => { // what can be printed, what has no courier yet, and what went wrong
    const rest = some.filter((o) => !B.canPrint(o));
    return { ready: some.filter(B.canPrint), none: rest.filter((o) => !o.ep_order_no && !B.awbFailed(o)), failed: rest.filter((o) => o.ep_order_no || B.awbFailed(o)) };
  };
  const awbState = (o) => (B.canPrint(o) ? [B.awbFailed(o) ? 'AWB coming' : 'AWB ready', ''] : o.ep_order_no || B.awbFailed(o) ? ['AWB failed', 'is-wrong'] : ['Not booked', 'is-none']);
  const tickBox = (o) => `<label class="ap-pick-one"><input class="ap-tick" type="checkbox" value="${esc(o.id)}" data-tick${ticked.has(o.id) ? ' checked' : ''}${batch.now ? ' disabled' : ''} aria-label="Select ${esc(o.id)}, ${esc(o.name)}"></label>`;
  // Rows for the orders that stay behind: [icon, title, small text, button label, button attributes, red]
  const leftRows = ({ none, failed }) => [
    none.length && ['shipping', none.length === 1 ? '1 order has no courier yet' : `${none.length} orders have no courier yet`, none.some(B.canBook) ? 'Book a courier, then print' : B.easyparcel().enabled ? 'Test orders cannot be booked' : 'EasyParcel is not connected', none.some(B.canBook) && 'Book Courier', 'data-pick-book="none"'],
    ...(failed.length > 3 ? [['low', `${failed.length} AWB failed`, `${failed.slice(0, 3).map((o) => esc(o.id)).join(', ')} and ${failed.length - 3} more`, failed.some(B.canBook) && 'Book Again', 'data-pick-book="failed"', true]]
      : failed.map((o) => ['low', '1 AWB failed', `${esc(o.id)} · ${esc(o.ep_error || 'Open EasyParcel to find this parcel')}`, 'View', `data-order="${esc(o.id)}"`, true])),
  ].filter(Boolean);
  const doneRows = (d) => { // after printing: what needs a hand
    const open_ = (ids) => ids.map(find).filter((o) => o && stage(o) === 'toship');
    const late = open_(d.skipped.map(([id]) => id));
    const stuck = open_(d.stuck);
    return [
      late.length && ['low', late.length === 1 ? '1 AWB did not come' : `${late.length} AWB did not come`, esc(late.length === 1 ? `${late[0].id} · ${d.skipped.find(([id]) => id === late[0].id)[1]}` : late.map((o) => o.id).join(', ')), 'Print Again', 'data-pick-again', true],
      stuck.length && ['low', stuck.length === 1 ? '1 order not moved to Shipped' : `${stuck.length} orders not moved to Shipped`, `${stuck.map((o) => esc(o.id)).join(', ')} · Already printed`, 'Mark as Shipped', 'data-pick-ship', true],
      ...leftRows(groupsOf(open_(d.left))),
    ].filter(Boolean);
  };
  const progress = () => `<span class="ap-batch"><b data-batch-text>Preparing AWB ${batch.now.n} of ${batch.now.total}</b><i><i data-batch-fill style="width:${batch.now.n / batch.now.total * 100}%"></i></i></span>`;
  const showProgress = () => {
    const { n, total, last } = batch.now;
    document.querySelectorAll('[data-batch-text]').forEach((x) => { x.textContent = `Preparing AWB ${n} of ${total}`; });
    document.querySelectorAll('[data-batch-fill]').forEach((x) => { x.style.width = `${n / total * 100}%`; });
    document.querySelectorAll('[data-batch-count]').forEach((x) => { x.textContent = `${n} of ${total}`; });
    document.querySelectorAll('[data-batch-last]').forEach((x) => { x.textContent = last; });
  };
  // The bar over the list: tick them all, or what is ticked now
  const pickBar = (found) => {
    const n = found.filter((o) => ticked.has(o.id)).length;
    const every = n === found.length;
    const desk_ = wide.matches;
    const ready_ = desk_ ? found.filter((o) => ticked.has(o.id) && B.canPrint(o)).length : 0;
    return `<div class="ap-picks${n ? ' is-on' : ''}"><label><input class="ap-tick" type="checkbox" data-tick-every${n ? ' checked' : ''}${batch.now ? ' disabled' : ''}>${batch.now && desk_ ? progress() : `<b>${!n ? `Select all ${plural(found.length, 'order')}` : desk_ ? `${plural(n, 'order')} selected` : every ? `All ${plural(n, 'order')} selected` : `${n} of ${found.length} selected`}</b>`}</label>${batch.now ? '' : `${n ? '<button type="button" data-pick-clear>Clear</button>' : ''}${desk_ && batch.seen && (n || batch.done) ? '<button type="button" data-pick-summary>Summary</button>' : ''}${desk_ ? dkBtn(ready_ ? `Print ${ready_} AWB` : 'Print AWB', `data-pick-print${ready_ ? '' : ' disabled'}`, { i: 'print', look: n ? 'is-main' : '' }) : ''}`}</div>`;
  };
  const apLeft = (entries) => rows(entries.map(([i, title, small, label, attr, red]) => row(circle(icon(i), red ? 'is-red' : ''), title.replace(/ orders? (?=have|has|not)/, ' '), small, label ? `<button class="ap-small" type="button" ${attr}>${label.replace(/ (Courier|as Shipped)$/, '').replace('Mark', 'Move')}</button>` : '')));
  // The bar at the bottom of a phone, in the place of the main pages
  const markPicked = () => {
    const some = where()[0] === 'orders' ? picked() : [];
    const all_ = $('[data-tick-every]');
    if (all_) all_.indeterminate = some.length > 0 && some.length < orderResults().length;
    const bar = $('.ap-print');
    const on_ = !wide.matches && where()[0] === 'orders' && picks() && Boolean(some.length || batch.now);
    bar.hidden = !on_;
    $('.ad-tabs').classList.toggle('is-away', on_);
    if (!on_) { bar.innerHTML = ''; return; }
    const { ready } = groupsOf(some);
    const others = some.length - ready.length;
    const late = ready.filter(B.awbFailed).length;
    bar.innerHTML = batch.now ? progress() : `<p><b>${some.length} selected</b><small>${others ? `${others} cannot print yet` : late ? `${late} AWB still coming` : 'All AWB ready'}</small></p><button class="ap-button" type="button" data-pick-print${ready.length ? '' : ' disabled'}>${icon('print')}${ready.length ? `Print ${ready.length} AWB` : 'Print AWB'}</button>`;
  };
  const orderCard = (o) => {
    const tick = picks();
    const s = stage(o);
    const done = { unpaid: 0, toship: 1, shipped: 2, completed: 3, cancelled: 0 }[s];
    return `<li${tick ? ' class="is-pick"' : ''}>${tick ? tickBox(o) : ''}<button class="ap-order" type="button" data-order="${esc(o.id)}"><span><img src="${photo(o.items[0]?.id)}" alt="" loading="lazy"><span class="ap-who"><strong>${esc(o.name)}</strong><small>${esc(o.id)}${o.is_test ? ' · Test' : ''}</small><small>${plural(units(o), 'item')} · ${clock(o.created_at)}</small></span>${isPacker() ? '' : `<span class="ap-cost">${amount(o.total)}</span>`}${chevron}</span>
      <span class="ap-steps" aria-hidden="true">${[1, 2, 3].map((n) => `<i${n <= done ? ' class="is-on"' : ''}></i>`).join('')}</span><span class="ap-foot"><b${done ? '' : ' class="is-grey"'}>${s === 'toship' && o.printed_at ? 'Packed' : stages[s]}</b>${tick ? (([text, look]) => `<span class="${look}">${look ? text.replace('Not booked', 'No courier yet') : `${esc(B.courierOf(o) || 'EasyParcel')} · ${text}`}</span>`)(awbState(o)) : s === 'toship' && B.awbFailed(o) ? 'AWB failed' : `${esc(B.courierOf(o) || 'EasyParcel')} · AWB ${esc(awbOf(o) || '-')}`}</span></button></li>`;
  };
  const orderResults = () => {
    const has = words(filter.find);
    return all().filter((o) => (filter.stage === 'all' || stage(o) === filter.stage) && (!filter.day || isoDay(o.created_at) === filter.day) && has(o.id, o.name, o.phone, o.email || '', awbOf(o), o.city || ''));
  };
  const orderList = () => {
    const found = orderResults();
    if (!found.length) return `<p class="ap-none">${filter.day ? `No orders on ${long(noon(filter.day))}.` : 'No orders found.'}</p>`;
    const [some, from] = cut(found);
    const groups = new Map();
    for (const o of some) groups.set(isoDay(o.created_at), [...(groups.get(isoDay(o.created_at)) || []), o]);
    const left = leftRows(groupsOf(picked()));
    return `${picks() ? pickBar(found) + (left.length && !batch.now ? `<div class="ap-pick-left">${apLeft(left)}</div>` : '') : ''}${[...groups].map(([d, orders]) => `<section><div class="ap-line"><h2>${long(noon(d))}</h2><small>${plural(orders.length, 'order')}</small></div><ul>${orders.map(orderCard).join('')}</ul></section>`).join('')}${apPager(from, some.length, found.length)}`;
  };
  const ordersPage = (sub) => {
    if (isPacker()) return packerOrders();
    const now = inMalaysia(Date.now());
    const monday = Date.now() - ((now.getUTCDay() + 6) % 7) * 864e5;
    const with_ = new Set(all().map((o) => isoDay(o.created_at)));
    const week = Array.from({ length: 7 }, (_, i) => isoDay(monday + i * 864e5));
    return `${plainHead('Orders', show_(Date.now(), { month: 'long', year: 'numeric' }), `<div class="ap-pillbar" style="background:#fff">${barButton('download', 'Download orders as CSV', 'data-csv')}${picks() ? '' : barButton('print', 'Print AWB', 'data-go="#orders/toship"')}${bellButton()}</div>`, picks() ? '' : 'is-three')}
      <div class="ap-days" role="group" aria-label="Orders of one day">${week.map((d) => `<button type="button" data-day="${d}" aria-pressed="${(filter.day || today()) === d}" class="${d === today() ? 'is-today' : ''}${with_.has(d) ? ' has-orders' : ''}" aria-label="${long(noon(d))}">${'SMTWTFS'[new Date(noon(d)).getUTCDay()]}<b>${Number(d.slice(8))}</b></button>`).join('')}</div>
      ${apSearch('Search order, name, phone or tracking')}
      ${apChips([['all', 'All', all().length], ...Object.keys(stages).map((id) => [id, stages[id], inStage(id).length])], filter.stage, 'data-stage')}
      <div class="ap-orders" id="results">${orderList()}</div>`;
  };
  // A packer's only list: what to send, and what was sent today
  const packerOrders = () => {
    const todo = inStage('toship');
    const sent = all().filter((o) => o.shipped_at && isoDay(o.shipped_at) === today());
    return `${plainHead(`Hi, ${esc(callName(user))}`, long(Date.now()), `<div class="ap-pillbar" style="background:#fff">${barButton('print', 'Print AWB', 'data-print-ready')}</div>`)}
      <div class="ap-orders"><section><div class="ap-line"><h2>To ship</h2><small>${plural(todo.length, 'order')}</small></div>${todo.length ? `<ul>${todo.map(orderCard).join('')}</ul>` : '<p class="ap-none">Nothing to pack right now</p>'}</section>
      <section><div class="ap-line"><h2>Shipped today</h2><small>${plural(sent.length, 'parcel')}</small></div>${sent.length ? `<ul>${sent.map(orderCard).join('')}</ul>` : '<p class="ap-none">No parcels yet</p>'}</section></div>`;
  };

  // ---------- Products ----------
  const productTag = (p) => (ready(p) ? tag('Ready to launch', 'is-main') : !onSale(p) ? tag('Draft', 'is-amber') : p.status === 'out' ? tag('Out of stock', 'is-red') : p.status === 'low' ? tag('Low stock', 'is-amber') : tag('Active', 'is-green'));
  const stockText = (p) => (p.stock === null ? 'Stock not counted' : `${count(p.stock)} in stock`);
  const spread = (p) => (p.priceTo > p.priceFrom ? `${amount(p.priceFrom)} – ${amount(p.priceTo)}` : amount(p.priceFrom));
  const and = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
  const launchDay = (iso, more = {}) => show_(iso, { day: 'numeric', month: 'short', year: 'numeric', ...more });
  const isLow = (p) => onSale(p) && p.stock !== null && p.stockKeys.some((k) => lowStock().some((s) => s.key === k));
  const productGroup = (id) => list().filter({ all: () => true, active: (p) => onSale(p) && p.status !== 'out', draft: (p) => !onSale(p), out: (p) => p.status === 'out', low: isLow }[id]);
  const productList = () => {
    const has = words(filter.find);
    const found = productGroup(filter.products).filter((p) => has(p.name, p.slug, B.catNames[p.cat] || '', ...p.options.map((o) => `${o.id} ${o.size}`)));
    return found.length ? rows(found.map((p) => row(`<img class="ap-photo" src="${esc(p.image)}" alt="">`, esc(p.name), `${spread(p)}<br>${stockText(p)}`, `<span class="ap-end">${productTag(p)}</span>`, `data-product="${esc(p.slug)}"`))).replace('ap-rows', 'ap-rows ap-list-products') : '<p class="ap-none">No products found.</p>';
  };
  const productsPage = () => {
    const head = (inside) => page('Products', { art: 'products', back: '', actions: `<div class="ap-round">${bellButton()}</div>` }, inside);
    if (!data('products')) return head(waiting('products'));
    const names = { all: 'All', active: 'Active', draft: 'Draft', out: 'Out of Stock', low: 'Low Stock' };
    const sale = list().filter(onSale);
    const drafts = list().filter((p) => !onSale(p));
    const draftLine = (p) => `${esc(p.name)}: ${ready(p) ? 'ready to launch' : p.launch ? `launch on ${launchDay(p.launch)}` : 'draft'}`;
    const saleLine = sale.length <= 4 ? `${and(sale.map((p) => esc(p.name)))}: on sale` : `${sale.length} products on sale`;
    return head(`${lead('Your products', dot('is-on', `${productGroup('active').length} active`), [sale.length ? saleLine : 'Nothing on sale', ...(drafts.length ? drafts.slice(0, 3).map(draftLine) : ['All products can be ordered'])])}
      <div class="ap-onpage">${apSearch('Search name or code')}${apChips(Object.keys(names).map((id) => [id, names[id], productGroup(id).length]), filter.products, 'data-products')}</div>
      ${panel(filter.products === 'all' ? 'All products' : names[filter.products], isOwner() ? '<button class="ap-small is-main" type="button" data-add-product>+ Add product</button>' : `<span>${plural(list().length, 'product')}</span>`, `<div id="results">${productList()}</div>`)}`);
  };

  // ---------- Finance ----------
  const payIcons = (method) => { const n = B.methodName(method); return /QR/i.test(n) ? 'qr' : /Card/i.test(n) ? 'card' : /wallet/i.test(n) ? 'wallet' : 'bank'; };
  const payTags = { success: ['Success', 'is-green'], failed: ['Failed', 'is-red'], refund: ['Refund', ''] };
  const refundTags = { open: ['New', 'is-amber'], approved: ['Approved', 'is-violet'], refunded: ['Refunded', 'is-green'], rejected: ['Rejected', ''] };
  const payments = (kind) => (data('finance')?.transactions || []).filter((t) => kind === 'all' || t.status === kind);
  const PORTAL = 'https://portal.chip-in.asia/';
  const paymentList = () => {
    if (filter.finance === 'withdraw') return `<section class="ap-panel"><p class="ap-none">Withdrawals are made and listed in CHIP, not here.</p><a class="ap-button is-soft" href="${PORTAL}" target="_blank" rel="noopener noreferrer">Open CHIP</a></section>`;
    if (!data('finance')) return waiting('finance');
    const asked = filter.finance === 'refund' ? data('refunds')?.refunds || [] : [];
    const refunds = asked.length ? panel('Refund requests', `<span>${asked.filter((r) => ['open', 'approved'].includes(r.status)).length} open</span>`, rows(asked.slice(0, 30).map((r) => row(circle(esc(initials(r.name))), esc(r.name), `${esc(r.order_id)} · ${short(r.created_at)}`, end(amount(r.amount), tag(...(refundTags[r.status] || [r.status]))), `data-refund="${r.id}"`, '', true)))) : '';
    const issues = filter.finance === 'all' && data('finance').issues.length ? panel('Check these', `<span>${data('finance').issues.length}</span>`, rows(data('finance').issues.map((x) => row(circle(icon('low')), esc(x.title), esc(x.text), '', x.id ? `data-issue="${esc(x.id)}"` : '')))) : '';
    const found = payments(filter.finance);
    if (!found.length) return `${issues}${refunds || '<section class="ap-panel"><p class="ap-none">No transactions this month.</p></section>'}`;
    const [some, from] = cut(found);
    const groups = new Map();
    for (const t of some) groups.set(isoDay(t.at), [...(groups.get(isoDay(t.at)) || []), t]);
    return `${issues}${refunds}${[...groups].map(([d, group]) => `<section class="ap-panel"><div class="ap-line"><h2>${day(noon(d))}</h2><small>${plural(group.length, 'payment')}</small></div>${rows(group.map((t) => row(circle(`<img src="${IMG}icon-pay-${payIcons(t.method)}.svg" alt="">`), esc(t.order), `${esc(B.methodName(t.method))} · ${time24(t.at)}${t.test ? ' · Test' : ''}`, end(amount(t.amount), tag(...(payTags[t.status] || [esc(t.status)]))), `data-order="${esc(t.order)}"`)))}</section>`).join('')}${apPager(from, some.length, found.length)}`;
  };
  const financePage = () => {
    const f = data('finance');
    const l = links();
    const hide = (text) => (covered ? 'RM ••••' : text);
    const chip = f?.chip?.balance;
    const month = show_(Date.now(), { month: 'short' });
    const tabs_ = [['all', 'All'], ['withdraw', 'Withdraw'], ['success', 'Success'], ['failed', 'Failed'], ['refund', 'Refund']];
    const size = { withdraw: undefined, refund: Math.max(payments('refund').length, (data('refunds')?.refunds || []).length) };
    return `<header class="ap-money">${ground('violet', 414)}<img class="ap-art" src="${IMG}admin-art-finance.svg" alt="">
        <span class="ap-chip"><img src="${IMG}admin-chip.svg" alt=""><b>CHIP</b></span><h1>Finance</h1>
        <div class="ap-have"><img class="ap-front" src="${IMG}admin-art-finance-front.svg" alt=""><p>Available balance<button type="button" data-cover aria-label="${covered ? 'Show' : 'Hide'} the balance" aria-pressed="${covered}">${icon('eye')}</button>${dot(l.chip && !l.test ? 'is-on' : 'is-warm', !l.known ? 'Checking' : l.test ? 'Test mode' : 'Live mode')}</p><strong>${chip ? hide(amount(chip.available)) : '-'}</strong><p>${chip ? 'Ready to withdraw' : 'The balance is shown in CHIP'}</p></div>
        <div class="ap-pay"><button class="ap-button" type="button" data-payout>Withdraw</button><button class="ap-round" type="button" data-month aria-label="This month's numbers">${icon('history')}</button><a class="ap-round" href="#settings/payments" aria-label="CHIP settings">${icon('sliders')}</a></div>
        <dl><div><dt>${chip ? 'Pending Settlement' : `Received (${month})`}</dt><dd>${f ? hide(amount(chip ? chip.pending : f.current.collected)) : '-'}</dd></div><div><dt>Refund (${month})</dt><dd>${f ? hide(amount(f.current.refunded)) : '-'}</dd></div></dl></header>
      ${apBar('Finance', '', `<div class="ap-pillbar">${barButton('download', 'Download transactions as CSV', 'data-csv')}${bellButton()}</div>`)}
      <div class="ap-paper is-list">${apChips(tabs_.map(([id, name]) => [id, name, id in size ? size[id] : payments(id).length]), filter.finance, 'data-finance')}<div id="results">${paymentList()}</div></div>`;
  };

  // ---------- Shipping ----------
  const mark = (name) => ({ 'J&T': 'J&amp;T', Pos: 'PL', Ninja: 'NV', DHL: 'DHL', Flash: 'FE', City: 'CL', SPX: 'SPX', Shopee: 'SPX', Best: 'BE', Lazada: 'LEX' }[Object.keys({ 'J&T': 1, Pos: 1, Ninja: 1, DHL: 1, Flash: 1, City: 1, SPX: 1, Shopee: 1, Best: 1, Lazada: 1 }).find((k) => name.startsWith(k))] || esc(initials(name)));
  const parcelState = (o) => (o.delivered_at ? 'Delivered' : o.shipped_at ? 'Shipped' : B.awbFailed(o) ? 'Failed' : o.ep_order_no ? 'Booked' : 'To book');
  const parcelLooks = { 'To book': 'is-amber', Failed: 'is-red', Booked: 'is-violet', Shipped: 'is-blue', Delivered: 'is-green' };
  const parcels = () => { // everything to send, and what was sent in the last 14 days
    const since = new Date(Date.now() - 14 * 864e5).toISOString();
    return [...inStage('toship'), ...all().filter((o) => ['shipped', 'completed'].includes(stage(o)) && o.shipped_at >= since)];
  };
  const toBook = () => inStage('toship').filter((o) => !o.ep_order_no);
  const parcelList = (found) => {
    if (!found.length) return '<p class="ap-none">No parcels yet.</p>';
    const [some, from] = cut(found);
    return `<ul class="ap-rows">${some.map((o) => {
      const s = parcelState(o);
      const small = s === 'Failed' ? esc(o.ep_error || 'The AWB is not ready') : [esc(B.courierOf(o)), awbOf(o) ? `AWB ${esc(awbOf(o))}` : 'Not booked'].filter(Boolean).join(' · ');
      return `<li><div><input class="ap-tick" type="checkbox" value="${esc(o.id)}" data-tick${ticked.has(o.id) ? ' checked' : ''} aria-label="Select ${esc(o.id)}"><button class="ap-mid" type="button" data-order="${esc(o.id)}"><span><strong>${esc(o.name)}</strong><small>${esc(o.id)} · ${small}</small></span>${tag(s, parcelLooks[s])}</button></div></li>`;
    }).join('')}</ul>${apPager(from, some.length, found.length)}`;
  };
  const zones = [['west', 'Peninsular Malaysia'], ['east', 'Sabah &amp; Sarawak'], ['labuan', 'Labuan']];
  const shownParcels = () => (filter.shipping === 'pickup' ? toBook() : parcels());
  const shippingPage = () => {
    const d = data('shipments');
    const l = links();
    const linked = dot(l.parcel ? 'is-on' : '', !l.known ? 'Checking' : l.parcel ? (l.parcelDemo ? 'Demo' : 'Connected') : 'Not connected');
    const pages_ = {
      courier: () => {
        if (!d) return waiting('shipments');
        const on = d.courierList.filter((c) => c.on);
        return `${lead('EasyParcel', linked, [`Couriers on: ${on.length} of ${d.courierList.length}`, `Postage: ${amount(d.postage.cost)} for ${plural(d.postage.parcels, 'parcel')}`], '<a class="ap-button" href="#settings/shipping">EasyParcel settings</a>', 'Turn on the couriers you want to use for your parcels.')}
        ${panel('Couriers', `<span>${on.length} on</span>`, rows(d.courierList.map((c) => row(`<i class="ap-circle is-square">${mark(c.name)}</i>`, esc(c.name), c.parcels ? `${plural(c.parcels, 'parcel')} · ${amount(c.cost)} postage` : 'Not used yet', c.main ? tag('Default', 'is-beige') : setMain(c, 'ap-small') + flip(c.on, esc(c.name), `data-courier="${esc(c.name)}"`)))))}`;
      },
      zones: () => {
        if (!d) return waiting('shipments');
        const { flat, free } = d.rates;
        return `${lead('Postage for buyers', dot('is-on', 'Active'), [`Peninsular Malaysia: ${amount(flat.west)}`, flat.east === flat.labuan ? `Sabah, Sarawak &amp; Labuan: ${amount(flat.east)}` : `Sabah &amp; Sarawak: ${amount(flat.east)}, Labuan: ${amount(flat.labuan)}`], isOwner() ? '<button class="ap-button" type="button" data-rates>Edit rates</button>' : '', 'Buyers pay this postage at Checkout.')}
        ${panel('Zones &amp; Rates', '<span>3 zones</span>', rows(zones.map(([id, name]) => row('', name, `Free above: ${free[id] ? amount(free[id]) : '-'}`, end(amount(flat[id]))))))}`;
      },
      awb: () => {
        const found = parcels();
        const n = (s) => found.filter((o) => parcelState(o) === s).length;
        return `${lead('Print AWB', dot(ticked.size ? 'is-on' : '', `${ticked.size} selected`), [`Parcels: ${found.length}`, `Booked: ${n('Booked')} · Shipped: ${n('Shipped')} · Delivered: ${n('Delivered')}${n('Failed') ? ` · Failed: ${n('Failed')}` : ''}`], '<button class="ap-button" type="button" data-print-awb>Print AWB</button>', 'Tick the parcels, then print their AWB together. Printed parcels move to Shipped.')}
        ${panel('Parcels', found.length ? `<button type="button" data-tick-all>${found.every((o) => ticked.has(o.id)) ? 'Clear all' : 'Select all'}</button>` : '', `<div id="results">${parcelList(found)}</div>`)}`;
      },
      pickup: () => {
        const wait = toBook();
        const from = data('settings')?.easyparcel?.pickup;
        const can = wait.some(B.canBook);
        return `${lead('Pick up', dot(wait.length ? 'is-warm' : '', `${wait.length} to book`), [`Parcels to book: ${wait.length}`, `Pickup address: ${from ? esc([from.city, stateName(from.state)].filter(Boolean).join(', ')) : '-'}`], `<button class="ap-button" type="button" data-book-many ${can ? '' : 'disabled'}>Schedule pickup</button>`, !wait.length ? 'Schedule pickup books the courier for all parcels at once.' : can ? 'Tick the parcels to book, or leave them all unticked to book every one.' : 'Connect EasyParcel first to book a courier here.')}
        ${panel('Parcels', '', `<div id="results">${wait.length ? parcelList(wait) : '<p class="ap-none"><b>No parcels to book</b>Paid orders that still need a courier show here.</p>'}</div>`)}`;
      },
    };
    return page('Shipping', { art: 'shipping', actions: dots([['download', 'Download as CSV', 'data-csv'], ['print', 'Print AWB', 'data-go="#shipping/awb"'], ['sliders', 'EasyParcel settings', '', '#settings/shipping']]) }, `${apTabs([['courier', 'Courier'], ['zones', 'Zones &amp; Rates'], ['awb', 'AWB Batch'], ['pickup', 'Pickup']], filter.shipping, 'data-shipping')}${pages_[filter.shipping]()}`);
  };
  const stateName = (code) => (data('settings')?.easyparcel?.states || []).find((s) => s[0] === code)?.[1] || '';

  // ---------- Marketing ----------
  const pixelDoes = [['analytics', 'See which ads bring sales', 'Match each order to the ad it came from'], ['history', 'Bring visitors back', 'Show ads to people who viewed a product or left the cart'], ['customers', 'Find new buyers', 'Reach people who are similar to your customers'], ['target', 'Get more from your ad budget', 'Meta shows ads to people more likely to buy']];
  const events = { PageView: ['Page View', 'A page is opened'], ViewContent: ['View Content', 'A product page is opened'], AddToCart: ['Add to Cart', 'A product is added to the cart'], InitiateCheckout: ['Initiate Checkout', 'The Checkout page is opened'], Purchase: ['Purchase', 'An order is paid'] };
  const pixelEvents = () => data('settings')?.meta?.events || [];
  const pixelRecords = () => panel('What it records', '<span>Last 7 days</span>', rows(Object.entries(events).map(([id, [a, b]]) => { const e = pixelEvents().find((x) => x.name === id); return row('', a, b, `<span class="ap-end"><small>${e && links().pixel ? count(e.d7) : '-'}</small></span>`); })));
  const pixelLead = (chat) => {
    const id = links().pixel;
    const got = pixelEvents().reduce((n, e) => n + e.d7, 0);
    return lead('Facebook &amp; Instagram Ads', dot(id ? 'is-on' : '', id ? 'On' : 'Not set up'), [`Pixel ID: ${esc(id || '-')}`, `Events received: ${id ? `${count(got)} in the last 7 days` : '-'}`], id ? `<a class="ap-button" href="https://business.facebook.com/events_manager2/list/pixel/${encodeURIComponent(id)}" target="_blank" rel="noopener noreferrer">Open Events Manager</a>` : contact('Please help me set up Meta Pixel on the website.', 'ap-button', `${chat ? icon('chat') : ''}Contact developer`),
      id ? 'The pixel is on the website and tells Meta what visitors do.' : 'The website is ready for Meta Pixel. It starts once your Pixel ID is added in Integrations.');
  };
  const voucherText = (v) => (v.type === 'percent' ? `${v.value}% off` : v.type === 'ship' ? 'Free postage' : `${amount(v.value)} off`);
  const voucherWhen = (v) => (v.start || v.end ? [v.start && `from ${short(noon(v.start))}`, v.end && `until ${short(noon(v.end))}`].filter(Boolean).join(' ') : 'Ongoing');
  const sharePages = () => [['/', 'Homepage'], ['/shop', 'Shop'], ...list().filter(onSale).map((p) => [`/shop/${p.slug}`, p.name])];
  const sharePlaces = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['whatsapp', 'WhatsApp'], ['email', 'Email']];
  const share = { page: '/', posted: 'facebook' };
  const SITE = 'https://www.chezprofessional.com';
  const shareLink = () => `${SITE}${share.page}?utm_source=${share.posted}`;
  const sourceIcon = (name) => ({ facebook: 'facebook', instagram: 'instagram', tiktok: 'tiktok', google: 'google', direct: 'direct' }[String(name).toLowerCase()] || (/\./.test(name) ? 'websites' : 'other'));
  const sourceBars = (entries, total) => (!entries ? waiting('month') : !total ? '<p class="ap-sub">Not counted yet</p>' : `<ul class="ap-bars">${entries.map(({ name, count: n }) => `<li><img class="ap-mark" src="${IMG}admin-from-${sourceIcon(name)}.svg" alt=""><p>${esc(name)}<small style="margin-left:auto">${count(n)} · ${part(n, total)}</small></p><i>${n ? `<i style="width:${n / entries[0].count * 100}%"></i>` : ''}</i></li>`).join('')}</ul>`);
  const marketingPage = () => {
    const titles = { pixel: 'Meta Pixel', catalog: 'Catalog', vouchers: 'Vouchers', campaigns: 'Campaigns' };
    const m = data('marketing');
    const id = links().pixel;
    const adsReady = Boolean(m?.meta?.adsReady);
    const pages_ = {
      pixel: () => `${pixelLead(true)}
        ${panel('What Meta Pixel does', '', `<p class="ap-sub">A small code on the website that tells Meta what visitors do after they see your ad.</p>${rows(pixelDoes.map(([i, a, b]) => row(circle(icon(i)), a, b)))}`)}
        ${pixelRecords()}
        ${id ? '' : panel('How to set it up', '', rows([['Find your Pixel ID', 'In Meta Events Manager. Never share your password'], ['Add it in Integrations', 'Settings, Meta Pixel. Your developer can help'], ['Check that events arrive', 'The numbers above start to count'], ['Start your ads', 'Choose Purchase as the goal']].map(([a, b], i) => row(circle(i + 1), a, b))))}`,
      catalog: () => {
        if (!m) return waiting('marketing');
        const ads = [['Retargeting cart viewers', 'Show items left in the cart (Add to Cart, No Purchase)', 'AddToCart'], ['Retarget past buyers', 'Suggest repeat purchase to people who bought (Purchase)', 'Purchase'], ['Browse-based suggestions', 'Recommend similar products to people who viewed one (View Content)', 'ViewContent']];
        return `${lead('Catalogue ads', dot(id ? 'is-on' : '', id ? 'Ready' : 'Needs Meta Pixel'), [`Product sets: ${m.sets.length}`, `Dynamic Ads: ${id ? 'pixel is on' : 'needs Meta Pixel'}`], '<a class="ap-button" href="https://business.facebook.com/commerce" target="_blank" rel="noopener noreferrer">Open Commerce Manager</a>', 'Meta uses your product list to make ads for each buyer.')}
          ${panel('Product sets', '', `${rows(m.sets.map((s) => row('', esc(s.name), `${s.auto ? 'Automatic · ' : ''}${plural(s.ids.length, 'product')}`, dot(s.on ? 'is-on' : '', s.on ? 'In the feed' : 'Off'))))}<p class="ap-note">Each set is written in the feed as custom_label_0. In Commerce Manager, make a product set with the filter “Custom label 0 contains” and the set name, then use it in catalogue ads.</p>`, 'is-noted')}
          ${panel('Dynamic Ads (retargeting)', '', `${rows(ads.map(([a, b, e]) => { const got = pixelEvents().find((x) => x.name === e)?.d7; return row('', a, b, dot(id && got ? 'is-on' : '', !id ? 'Pixel off' : got ? 'Ready' : 'No events yet')); }))}<p class="ap-note">These ads are made and paid for in Ads Manager, never from here. The status shows whether the pixel is ready for them.</p>`, 'is-noted')}
          ${panel('Campaigns using catalog', '', `<p class="ap-sub">${adsReady ? 'Shown in Ads Manager' : 'Meta Ads is not connected yet'}</p>`, 'is-noted')}`;
      },
      vouchers: () => {
        if (!m) return waiting('marketing');
        const active = m.vouchers.filter((v) => v.status === 'Active');
        const add = (k) => m.vouchers.reduce((n, v) => n + v[k], 0);
        return `${lead('Discounts for buyers', dot(active.length ? 'is-on' : '', `${active.length} active`), [`Used: ${add('used')}, Orders: ${add('orders')}`, `Sales: ${amount(add('sales'))} in the last 30 days`], '<button class="ap-button" type="button" data-voucher-new>Create voucher</button>', 'Buyers see active vouchers at Checkout and tap one to use it.')}
          ${panel('Your vouchers', '<span>Last 30 days</span>', m.vouchers.map((v) => `<article class="ap-voucher"><div><p><strong>${esc(v.code)}</strong><small>${voucherText(v)} · ${v.off ? 'Paused' : voucherWhen(v)}${v.limit ? ` · Limit ${count(v.limit)}` : ''}</small></p>${tag(esc(v.status), v.status === 'Active' ? 'is-green' : /schedul/i.test(v.status) ? 'is-amber' : '')}</div>
            <dl class="ap-boxes is-three">${[['Used', count(v.used)], ['Orders', count(v.orders)], ['Sales', amount(v.sales)]].map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>
            <div class="ap-two"><button class="ap-button is-soft" type="button" data-voucher-edit="${esc(v.code)}" aria-label="Edit ${esc(v.code)}"><img src="${IMG}admin-edit.svg" alt="" width="18" height="18">Edit</button><button class="ap-button is-soft" type="button" data-voucher-toggle="${esc(v.code)}" aria-label="${v.off ? 'Activate' : 'Pause'} ${esc(v.code)}"><img src="${IMG}admin-${v.off ? 'play' : 'pause'}.svg" alt="" width="18" height="18">${v.off ? 'Activate' : 'Pause'}</button></div></article>`).join('') || '<p class="ap-none">No vouchers yet.</p>')}
          ${panel('How vouchers work', '', rows([['tag', 'One voucher per order', 'Buyers cannot use two together'], ['clock', 'Start and end by themselves', 'Set the dates when you create one'], ['customers', 'Usage limit', 'Stops after that many paid orders'], ['list', 'Old orders stay the same', 'Changing a voucher never changes a placed order']].map(([i, a, b]) => row(circle(icon(i)), a, b))))}`;
      },
      campaigns: () => {
        const s = data('month');
        const select = (name, entries) => `<select data-share="${name}">${entries.map(([value, label]) => `<option value="${esc(value)}"${value === share[name] ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
        return `${lead('Ads and visitors', dot(adsReady ? 'is-on' : '', adsReady ? 'Linked' : 'Not linked'), [`Meta campaigns: ${adsReady && m.ads?.campaigns ? m.ads.campaigns.length : '-'}`, `Visitors: ${s?.totals.visitors ? count(s.totals.visitors) : '-'} in the last 30 days`], '<a class="ap-button" href="https://adsmanager.facebook.com/" target="_blank" rel="noopener noreferrer">Open Ads Manager</a>', 'Read only here: change budgets and ads in Ads Manager.')}
          ${panel('Meta campaigns', '', `<p class="ap-sub">${adsReady ? 'See each campaign in Ads Manager, or on a computer in Marketing.' : 'Meta Ads is not connected yet'}</p>`, 'is-noted')}
          ${panel('Where visitors come from', '', sourceBars(s?.sources, s?.totals.visitors))}
          ${panel('Share Link', '', `<div class="ap-share"><label>Page${select('page', sharePages())}</label><label>Posted${select('posted', sharePlaces)}</label><div><input id="share-link" value="${esc(shareLink())}" readonly aria-label="Link to share"><button class="ap-small is-main" type="button" data-copy="${esc(shareLink())}">Copy</button></div></div><p class="ap-note">Links made here show under their own name in “Where visitors come from”.</p>`, 'is-noted ad-share')}`;
      },
    };
    return page(titles[filter.marketing], { art: filter.marketing, tall: true, blue: ['pixel', 'catalog'].includes(filter.marketing), actions: dots([['add', 'Create voucher', 'data-voucher-new'], ['download', 'Download vouchers as CSV', 'data-csv'], ['catalog', 'Meta Catalog', '', '#catalog']]) }, `${apTabs(Object.entries(titles), filter.marketing, 'data-marketing')}${pages_[filter.marketing]()}`);
  };
  const toneDots = { up: 'is-on', wait: 'is-warm', down: 'is-red' };
  const catalogPage = () => {
    const c = data('catalog');
    const head = (inside) => page('Meta Catalog', { art: 'catalog', tall: true, blue: true, actions: dots([['refresh', 'Sync now', 'data-sync'], ['globe', 'Open Feed', 'target="_blank"', '/meta-catalog.csv'], ['marketing', 'Catalogue ads', '', '#marketing/catalog']]) }, inside);
    if (!c) return head(waiting('catalog'));
    const t = c.totals;
    return head(`${lead('Meta Commerce Catalog', dot(c.connected ? 'is-on' : 'is-warm', c.connected ? 'Connected' : 'Feed ready'), [`Product sent: ${t.sent}/${t.all}, Errors: ${t.errors}`, `Approved by Meta: ${t.approved === null ? '- · Needs Meta connected' : t.approved}`], c.connected ? '<button class="ap-button" type="button" data-sync>Sync Now</button>' : '<button class="ap-button" type="button" data-copy="' + esc(c.feedUrl) + '">Copy feed link</button>', `Feed: ${esc(c.feedUrl.replace('https://', ''))}. Meta reads it on the schedule set in Commerce Manager. Meta’s own review status (Approved/Rejected) shows here once Meta is connected. Until then the status is the shop’s own check of each item.`, true)}
      ${panel('Product status', '<a href="/meta-catalog.csv" target="_blank" rel="noopener">Open Feed</a>', rows(c.rows.map((r) => row(`<img class="ap-photo" src="${esc(r.image)}" alt="">`, esc(r.title), `${r.was ? `<s>${amount(r.was)}</s> ` : ''}${amount(r.price)} · ${r.availability === 'in stock' ? 'In Stock' : 'Out of Stock'}${r.problems.length ? `<br>${esc(r.problems.map((x) => x.text || x).join(', '))}` : ''}`, dot(toneDots[r.status.tone] || '', esc(r.status.text))))))}`);
  };

  // ---------- Analytics: the last 30 days, in five tabs ----------
  const box4 = (entries) => `<dl class="ap-boxes">${entries.map(([name, n, text]) => `<div><dt>${name}</dt><dd>${n}</dd><dd>${text}</dd></div>`).join('')}</dl>`;
  const barRow = (left, name, right, width) => `<li>${left}<p>${name}<small style="margin-left:auto">${right}</small></p><i>${width ? `<i style="width:${width}%"></i>` : ''}</i></li>`;
  const chart = (days) => { // sales per day, one column each
    const top = Math.max(...days.map((d) => d.sales)) / 100;
    const step = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000].find((s) => s * 3 >= top) || Math.ceil(top / 3);
    const every = Math.ceil(days.length / 5);
    return `<div class="ad-chart" role="group" aria-label="Sales per day"><div class="ad-grid" aria-hidden="true">${[3, 2, 1, 0].map((k) => `<span>${(k * step).toLocaleString('en-MY')}</span>`).join('')}</div>
      <div class="ad-plot">${days.map((d) => { const text = `${short(noon(d.day))}: ${amount(d.sales)}, ${plural(d.orders, 'order')}`; return `<button type="button" class="is-bar" style="--h:${d.sales / 100 / (step * 3) * 100}%" data-tip="${text}" aria-label="${text}"><i></i></button>`; }).join('')}</div>
      <div class="ad-days" aria-hidden="true">${days.map((d, i) => `<span>${(days.length - 1 - i) % every ? '' : short(noon(d.day))}</span>`).join('')}</div></div>`;
  };
  const dayTable = (days) => `<table class="ap-table"><thead><tr><th scope="col">Day</th><th scope="col">Visitors</th><th scope="col">Orders</th><th scope="col">Sales</th></tr></thead><tbody>${days.map((d) => `<tr><th scope="row">${short(noon(d.day))}</th><td>${count(d.visitors)}</td><td>${count(d.orders)}</td><td>${whole(d.sales)}</td></tr>`).join('')}</tbody></table>`;
  // Total sales down to what is left: [name, small text, sen or null when not known yet, is it the total]
  const breakdownPanel = (b) => (b ? panel('Sales breakdown', '<span>Last 30 days</span>', breakdownList(b, 'ap-facts is-money')) : '');
  const breakdownList = (b, look) => {
    const orders = plural(b.orders, 'order');
    const known = (fee, all, some) => (!b.orders ? 'No orders yet' : fee.known < b.orders ? `${some} ${fee.known} of ${orders}` : all);
    const less = b.gross - b.net;
    const cut_ = (n) => (n ? `−${amount(n)}` : amount(0));
    const waits = b.chip.known < b.orders || b.courier.known < b.orders;
    const list = [['Total sales', 'With postage, before vouchers', amount(b.gross)],
      ['CHIP fees', known(b.chip, 'Taken from each payment', 'Known for'), b.orders && !b.chip.known ? '-' : cut_(b.chip.amount)],
      ['EasyParcel fees', known(b.courier, 'Every order booked', 'Booked for'), b.orders && !b.courier.known ? '-' : cut_(b.courier.amount)],
      ['Vouchers', `Used on ${plural(b.vouchers.orders, 'order')}`, cut_(b.vouchers.amount)],
      b.refunds.amount && ['Refunds', `Paid back on ${plural(b.refunds.orders, 'order')}`, cut_(b.refunds.amount)],
      ['Net sales', waits ? 'Before the fees not known yet' : 'After everything above', amount(b.net), true],
      ['Taken off', b.gross ? `Net sales is ${part(b.net, b.gross)} of total sales` : 'Percent of total sales', b.gross ? part(less, b.gross) : '-']].filter(Boolean);
    return `<dl class="${look}">${list.map(([name, text, n, total]) => `<div${total ? ' class="is-total"' : ''}><dt>${name}<small>${text}</small></dt><dd>${n}</dd></div>`).join('')}</dl>`;
  };
  const monthCards = (months) => months.map((m, i) => `<details${i ? '' : ' open'}><summary>${icon('next')}<strong>${show_(noon(`${m.month}-15`), { month: 'long', year: 'numeric' })}</strong><small>${whole(m.sales)} · ${plural(m.orders, 'order')} · ${plural(m.visitors, 'visitor')}</small></summary><div>${dayTable(m.days)}</div></details>`).join('');
  const funnelSteps = (t) => [['Visits', t.visitors], ['Add to cart', t.cartVisitors], ['Checkout', t.checkoutVisitors], ['Clicked Place order', t.payVisitors], ['Reached payment page', t.gatewayVisitors], ['Purchase', t.orders]];
  const deviceRing = (devices) => { // [the circle and its list, how many visitors]
    const look = { Phone: 'phone', Computer: 'computer', Tablet: 'tablet' };
    const total = devices.reduce((n, d) => n + d.count, 0);
    let from = 0;
    const ring = devices.map((d) => { // the circle is 100 long
      const size = d.count / total * 100; const at = from; from += size;
      return `<circle class="is-${look[d.name] || 'tablet'}" cx="20" cy="20" r="15.915" pathLength="100" stroke-dasharray="${Math.max(size - (d.count < total ? 1 : 0), 0.5)} 100" stroke-dashoffset="${-at}"/>`;
    }).join('');
    return [`<div class="ap-devices"><div class="ap-ring"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15.915"/>${ring}</svg><p><strong>${total ? count(total) : '-'}</strong>visitors</p></div>
            <ul>${devices.map((d) => `<li><i class="is-${look[d.name] || 'tablet'}"></i>${esc(d.name)}<span>${count(d.count)} · ${part(d.count, total)}</span></li>`).join('')}</ul></div>`, total];
  };
  const analyticsPage = () => {
    const s = data('month');
    const head = (inside) => page('Analytics', { art: 'analytics', actions: dots([['add', 'Add a spend', 'data-spend'], ['orders', 'Orders', '', '#orders'], ['send', 'Share a link', '', '#marketing/campaigns']]) }, `${apTabs([['sales', 'Sales'], ['visitors', 'Visitors'], ['sources', 'Sources'], ['funnel', 'Funnel'], ['ads', 'Ads']], filter.analytics, 'data-analytics')}${inside}`);
    if (!s) return head(waiting('month'));
    const t = s.totals;
    const days = s.daily;
    const range = `${short(noon(days[0].day))} - ${short(noon(days[days.length - 1].day))}`;
    const lead30 = (lines, ...more) => lead('Last 30 days', `<span class="ap-state">${range}</span>`, lines, ...more);
    const rate = t.visitors ? part(t.orders, t.visitors) : '-';
    const pages_ = {
      sales: () => {
        const best = days.reduce((a, b) => (b.sales > a.sales ? b : a));
        const months = allDays ? data('history')?.months : null;
        return `${lead30([`Sales: ${amount(t.sales)}, Orders: ${count(t.orders)}`, best.sales ? `Best day: ${short(noon(best.day))} · ${amount(best.sales)}` : 'No sales yet'])}
          ${panel('Sales per day', '', `${box4([['Sales', whole(t.sales), `${growth(t.sales, s.previous.sales)} vs the 30 days before`], ['Orders', count(t.orders), `${growth(t.orders, s.previous.orders)} vs the 30 days before`], ['Average order', amount(t.averageOrder), 'per paid order'], ['Conversion', rate, 'orders ÷ visitors']])}${chart(days)}`)}
          ${breakdownPanel(s.breakdown)}
          ${panel('Top products', '', s.products.length ? rows(s.products.slice(0, 5).map((p) => row(`<img class="ap-photo is-small" src="${photo(p.id)}" alt="">`, esc(p.name), `${esc(p.size)} · ${count(p.qty)} Sold`, end(amount(p.sales)), `data-product="${esc(productOf(p.id)?.slug || '')}"`, '', true))) : '<p class="ap-none">Nothing sold yet.</p>')}
          ${panel('Daily numbers', `<button type="button" data-all-days>${allDays ? 'Show less' : 'See all'}</button>`, allDays ? (months ? `<div class="ap-months ad-months ap-side">${monthCards(months)}</div>` : waiting('history')) : dayTable(days.slice(-5).reverse()))}`;
      },
      visitors: () => {
        const most = Math.max(...days.map((d) => d.visitors));
        const busy_ = days.findIndex((d) => d.visitors === most);
        const counted = days.filter((d) => d.visitors).length || 1;
        const views = s.pages.reduce((n, p) => n + p.count, 0);
        const text = (d) => `${short(noon(d.day))}: ${plural(d.visitors, 'visitor')}, ${plural(d.views, 'page view')}`;
        if (!t.visitors) return lead30(['Visitors: -, Page views: -', 'Not counted yet']);
        return `${lead30([`Visitors: ${count(t.visitors)}, Page views: ${count(t.views)}`, `Busiest day: ${short(noon(days[busy_].day))} · ${plural(most, 'visitor')}`])}
          ${panel('Visitors per day', '', `${box4([['Visitors', count(t.visitors), 'counted once a day'], ['Page views', count(t.views), `${(t.views / t.visitors).toFixed(1)} per visitor`], ['Average a day', count(Math.round(t.visitors / counted)), 'visitors'], ['Busiest day', short(noon(days[busy_].day)), plural(most, 'visitor')]])}
            <div class="ap-columns" role="group" aria-label="Visitors per day">${days.map((d, i) => `<button type="button" style="--h:${d.visitors / most * 100}%" class="${i === busy_ ? 'is-most' : ''}" data-tip="${text(d)}" aria-label="${text(d)}"><i></i></button>`).join('')}</div><p class="ap-dates" aria-hidden="true">${[0, 10, 20, 29].filter((i) => days[i]).map((i) => `<span>${short(noon(days[i].day))}</span>`).join('')}</p>`)}
          ${panel('Pages viewed', `<span>${plural(t.views, 'page view')}</span>`, `<ul class="ap-bars is-ranked">${s.pages.map((p, i) => barRow(`<b>${i + 1}</b>`, esc(p.name), `${count(p.count)} · ${part(p.count, Math.max(views, t.views))}`, p.count / (s.pages[0].count || 1) * 100)).join('')}</ul>`)}`;
      },
      sources: () => {
        const [ring, total] = deviceRing(s.devices);
        return `${lead30(total ? [`Top source: ${esc(s.sources[0].name)} · ${part(s.sources[0].count, t.visitors)}`, `Top device: ${esc(s.devices[0].name)} · ${part(s.devices[0].count, total)}`] : ['Top source: -', 'Top device: -'])}
          ${panel('Where visitors come from', '', sourceBars(s.sources, t.visitors))}
          ${panel('Devices', '', ring, 'is-noted')}`;
      },
      funnel: () => {
        const steps = funnelSteps(t);
        return `${lead30([`Visits: ${count(t.visitors)}, Purchases: ${count(t.orders)}`, `Conversion rate: ${rate}`])}
          ${panel('Conversion funnel', '', `<ul class="ap-bars">${steps.map(([name, n]) => barRow('', name, `${count(n)} · ${part(n, t.visitors)}`, t.visitors ? Math.min(n / t.visitors * 100, 100) : 0)).join('')}</ul>
          <p class="ap-note">Visitors are counted once a day. Purchase: paid orders, test payments left out.</p>`, 'is-noted')}`;
      },
      ads: () => {
        const a = data('ads');
        if (!a) return waiting('ads');
        const times = (n) => (n === null || n === undefined ? '-' : `${n.toFixed(1)}x`);
        const icons_ = { Meta: 'meta', TikTok: 'from-tiktok', Google: 'from-google' };
        return `${lead30([`Sales from ads: ${whole(a.totals.adSales)}`, `Ad spend: ${whole(a.totals.spend)}`], '<button class="ap-button" type="button" data-spend>Add a spend</button>', `Orders are matched to the ad channel the buyer came from. “All sales ÷ ad spend” counts every paid order, including buyers who saw an ad and came back later. ${a.meta.live ? 'Meta’s spend is read from Meta by itself.' : 'Meta is typed in for now; once the Meta ads key is added it is read by itself.'}`, true)}
          ${panel('Ad return (ROAS)', '', `${box4([['Ad spend', whole(a.totals.spend), a.meta.live ? 'Meta and what you entered' : 'From what you entered'], ['Sales from ads', whole(a.totals.adSales), 'From matched orders'], ['ROAS', times(a.totals.roas), a.totals.roas === null ? 'Add a spend to see it' : 'Sales from ads ÷ ad spend'], ['All sales ÷ ad spend', times(a.totals.blended), `${whole(a.totals.sales)} total sales`]])}
          <ul class="ap-ads">${a.channels.map((c) => `<li><img src="${IMG}admin-${icons_[c.name] || 'from-other'}.svg" alt=""><div><p><strong>${esc(c.name)}</strong><span>${times(c.roas)}</span></p><dl>${[['Spend', c.spend ? amount(c.spend) : '-'], ['Visitors', count(c.visitors)], ['Orders', count(c.orders)], ['Sales', amount(c.sales)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div></li>`).join('')}</ul>`)}
          ${a.entries.length ? panel('Spend you entered', '', rows(a.entries.slice(0, 20).map((e) => row('', esc(e.channel), `${e.start === e.end ? day(noon(e.start)) : `${short(noon(e.start))} – ${day(noon(e.end))}`}${e.note ? ` · ${esc(e.note)}` : ''}`, end(amount(e.amount)) + `<button class="ap-link" type="button" data-spend-delete="${e.id}">Remove</button>`)))) : ''}`;
      },
    };
    return head(pages_[filter.analytics]());
  };

  // ---------- Customers ----------
  const customerTags = { VIP: 'is-main', Regular: 'is-beige', New: '' };
  const buyers = () => data('customers')?.customers || [];
  const customerList = () => {
    const has = words(filter.find);
    const found = buyers().filter((c) => (filter.tag === 'All' || c.tag === filter.tag) && has(c.name, c.phone, c.email || '', c.city || ''));
    if (!found.length) return `<p class="ap-none">${filter.tag === 'VIP' && !filter.find ? 'No VIP customers yet.' : 'No customers found.'}</p>`;
    const [some, from] = cut(found);
    return `${rows(some.map((c) => row(circle(esc(initials(c.name))), esc(c.name), `${plural(c.orders, 'order')} · Last ${short(c.last)}`, end(amount(c.spent), tag(esc(c.tag), customerTags[c.tag])), `data-customer="${esc(c.key)}"`, '', true)))}${apPager(from, some.length, found.length)}`;
  };
  const customersPage = () => {
    const c = data('customers');
    const head = (inside) => page('Customers', { art: 'customers', actions: dots([['download', 'Download as CSV', 'data-csv'], ['analytics', 'Analytics', '', '#analytics'], ['marketing', 'Vouchers', '', '#marketing/vouchers']]) }, inside);
    if (!c) return head(waiting('customers'));
    const people = buyers();
    return head(`${apTabs(['All', ...Object.keys(customerTags)].map((t) => [t, `${t}&nbsp;<small>${people.filter((x) => t === 'All' || x.tag === t).length}</small>`]), filter.tag, 'data-tag')}
      ${lead('Your buyers', dot('is-on', plural(people.length, 'customer')), [`Orders: ${count(people.reduce((n, x) => n + x.orders, 0))}, Spent: ${amount(people.reduce((n, x) => n + x.spent, 0))}`, `Bought again: ${c.summary.repeat} of ${people.length}`])}
      <div class="ap-onpage">${apSearch('Search name, phone or email', 'Search name, phone or email')}<p class="ap-note">VIP: 3 orders or more, or spent RM 300 or more. New: one order, in the last 30 days.</p></div>
      ${panel(filter.tag === 'All' ? 'All customers' : filter.tag, '<span>Spent</span>', `<div id="results">${customerList()}</div>`)}`);
  };

  // ---------- Staff & Roles, and the pages of one account ----------
  const roleText = { owner: 'Everything, including staff, prices and store settings', manager: 'Everything a packer does, plus stock, vouchers, sales and customers', packer: 'Orders to pack, AWB and tracking numbers. No sales figures.' };
  const roleTag = (r) => tag(roles[r], { owner: 'is-main', manager: 'is-beige', packer: '' }[r]);
  const waitingText = (i) => { const h = Math.ceil((i.expires - Date.now()) / 36e5); return h > 0 ? `Link not used yet. Ends in ${plural(h, 'hour')}` : 'The link has ended. Make a new one'; };
  const staffPage = () => {
    const s = data('staff');
    const head = (inside) => page('Staff &amp; Roles', { art: 'staff', tall: true, back: '#settings', actions: dots([['add', 'Add staff', 'data-staff-new'], ['list', 'Audit log', '', '#settings/log'], ['lock', 'Change password', '', '#settings/password']]) }, inside);
    if (!s) return head(waiting('staff'));
    const of = (r) => s.team.filter((p) => p.role === r).length;
    const n = people_(s.team.length + 1);
    return head(`${lead('Your team', dot('is-on', n), [`Owner: 1, Manager: ${of('manager')}, Packer: ${of('packer')}`, `Invitations waiting: ${s.invites.length}`], '<button class="ap-button" type="button" data-staff-new>Add staff</button>', 'Each person signs in with their own username and password.')}
      ${panel('Team', `<span>${n}</span>`, rows([row(circle(esc(initials(callName(user)))), `${esc(callName(user))} (you)`, 'Signed in now', roleTag('owner'), '', '#settings/name'), ...s.team.map((p) => row(circle(esc(initials(p.name))), esc(p.name), p.seen_at ? `Last signed in ${moment(p.seen_at)}` : 'Not signed in yet', roleTag(p.role), `data-person="${esc(p.username)}"`))]))}
      ${s.invites.length ? panel('Invitations', `<span>${s.invites.length} waiting</span>`, rows(s.invites.map((i) => row(circle(esc(initials(i.name))), esc(i.name), waitingText(i), roleTag(i.role), `data-invite="${i.id}"`)))) : ''}
      ${panel('What each role can do', '', rows([['owner', 'star'], ['manager', 'analytics'], ['packer', 'products']].map(([r, i]) => row(circle(icon(i)), roles[r], roleText[r]))))}`);
  };
  // A page without a picture, one level down
  const subPage = (title, words_, inside, back = '#settings', actions = '') => `<header class="ap-plain is-sub"><h1>${title}</h1>${words_ ? `<p>${words_}</p>` : ''}</header>${apBar(title, back, actions)}<div class="ap-under">${inside}</div>`;
  const myBack = () => (isPacker() ? '#orders' : '#settings');
  const input = (name, label, more = '') => `<label class="co-field"><input name="${name}" placeholder=" " ${more}><span>${label}</span></label>`;
  const namePage = () => subPage('Your name', '', `<form class="ap-form" data-form="name" novalidate><div class="co-fields">${input('name', 'Name', `maxlength="60" autocomplete="name" value="${esc(user.name)}"`)}</div><p class="co-error" role="alert"></p>
      <p class="ap-words">Your team sees this name. You still sign in as ${esc(user.username)}.</p><button class="ap-button" type="submit">Save name</button></form>`, myBack());
  const passwordPage = () => subPage('Change password', '', `<form class="ap-form" data-form="password" novalidate><input type="text" name="username" value="${esc(user.username)}" autocomplete="username" hidden><div class="co-fields">${input('current', 'Current password', 'type="password" maxlength="200" autocomplete="current-password"')}${input('next', 'New password, 8 characters or more', 'type="password" maxlength="200" autocomplete="new-password"')}</div><p class="co-error" role="alert"></p>
      <p class="ap-words">You are signed in as ${esc(user.username)}. Changing the password signs out your other devices.</p><button class="ap-button" type="submit">Change password</button></form>`, myBack());
  const emailPage = () => subPage('Recovery email', 'If you forget your password, the link goes to this email.', `<form class="ap-form" data-form="email" novalidate><div class="co-fields">${input('email', 'Recovery email', `type="email" inputmode="email" maxlength="120" autocomplete="email" autocapitalize="none" value="${esc(user.email || '')}"`)}${input('current', 'Current password', 'type="password" maxlength="200" autocomplete="current-password"')}</div><p class="co-error" role="alert"></p>
      <p class="ap-words">Use an email that only you can open. Staff do not see it.${data('settings') && !data('settings').notify.ready ? ' The email service is not connected yet, so no link can be sent for now.' : ''}</p><button class="ap-button" type="submit">Save</button></form>`);

  // ---------- Settings ----------
  const settingsPage = () => {
    const l = links();
    const line = (i, title, small, href, right = '') => row(circle(icon(i)), title, small, right, '', href);
    return page('Settings', { art: 'settings', tall: true, actions: dots([['globe', 'Open website', 'target="_blank"', '/'], ['logout', 'Log out', 'data-logout']]) },
      `${lead('Chez Professional', dot('is-on', 'Website live'), ['www.chezprofessional.com', 'Chez H.H Enterprise'], `<a class="ap-button" href="${SITE}/" target="_blank" rel="noopener">Open website</a>`, 'Your store, account, notifications and the services it uses.')}
      ${panel('Store', '', rows([line('shop', 'Store profile', 'Company, website and WhatsApp', '#settings/profile'), ...(isOwner() ? [line('customers', 'Staff &amp; Roles', 'Owner only', '#settings/staff')] : []), line('list', 'Audit log', 'Changes made in the Seller Center', '#settings/log')]))}
      ${panel('Domain &amp; SEO', '', rows([line('globe', 'Domain', 'chezprofessional.com', '#settings/domain'), line('search', 'SEO', 'Google and shared links', '#settings/seo')]))}
      ${panel('Your account', '', rows([line('user', 'Your name', esc(callName(user)), '#settings/name'), line('lock', 'Change password', '8 characters or more', '#settings/password'), ...(isOwner() ? [line('mail', 'Recovery email', user.email ? esc(user.email) : 'Not set yet', '#settings/email', user.email ? '' : tag('Add', 'is-amber'))] : [])]))}
      ${panel('Notifications', '', rows([line('bell', 'Notifications', 'Email, phone and buyers', '#settings/notifications')]))}
      ${panel('Integrations', '<a href="#settings/integrations">See all</a>', rows([line('finance', 'CHIP', 'Payments', '#settings/payments', chipTag(l)), line('shipping', 'EasyParcel', 'Shipping', '#settings/shipping', parcelTag(l)), line('target', 'Meta Pixel', 'Ads', '#settings/pixel', l.pixel ? tag('On', 'is-green') : tag('Not connected'))]))}`);
  };
  const chipTag = (l) => (!l.known ? tag('Checking') : !l.chip ? tag('Not connected') : l.test ? tag('Test mode', 'is-amber') : tag('Live', 'is-green'));
  const parcelTag = (l) => (!l.known ? tag('Checking') : l.parcel ? (l.parcelDemo ? tag('Demo', 'is-amber') : tag('Connected', 'is-green')) : tag('Not connected'));
  const facts = (entries) => `<section class="ap-panel is-facts"><dl class="ap-facts">${entries.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></section>`;
  // Domain and SEO read the website itself, as a visitor would
  const checkSite = async () => {
    if (site) return;
    site = { at: 0 };
    const read = async ([name, path]) => {
      try {
        const r = await fetch(path, { cache: 'no-store', credentials: 'omit' });
        const d = new DOMParser().parseFromString(await r.text(), 'text/html');
        const meta = (s) => d.querySelector(s)?.getAttribute('content')?.trim() || '';
        return { name, path, ok: r.ok, title: d.title.trim(), text: meta('meta[name="description"]'), image: meta('meta[property="og:image"]'), main: d.querySelector('link[rel="canonical"]')?.getAttribute('href') || '', hidden: /noindex/.test(meta('meta[name="robots"]')) };
      } catch { return { name, path, ok: false }; }
    };
    const has = async (path, word) => { try { const r = await fetch(path, { cache: 'no-store', credentials: 'omit' }); return r.ok && (await r.text()).includes(word); } catch { return null; } };
    const shop = list().filter(onSale).slice(0, 6).map((p) => [p.name, `/shop/${p.slug}`]);
    const [pages, sitemap, robots] = await Promise.all([Promise.all([['Homepage', '/'], ['Shop', '/shop'], ...shop].map(read)), has('/sitemap.xml', '<urlset'), has('/robots.txt', 'User-agent')]);
    site = { at: Date.now(), pages, sitemap, robots };
    later();
  };
  const checked = () => (site?.at ? `<p class="ap-note">Checked on the website at ${time24(site.at)}, ${day(site.at)}.</p>` : '');
  const good = (text) => tag(text, 'is-green');
  const poor = (text) => tag(text, 'is-amber');
  const domainPage = () => {
    checkSite();
    const home = site.pages?.[0].ok;
    const here = location.hostname;
    const live = /(^|\.)chezprofessional\.com$/.test(here);
    return subPage('Domain', '', `${facts([[esc(live ? 'www.chezprofessional.com' : here), site.at ? (home ? good('Online') : tag('Not reachable', 'is-red')) : tag('Checking…')], ['Secure (HTTPS)', site.at ? (home && location.protocol === 'https:' ? good('On') : poor('Not checked')) : tag('Checking…')]])}${live ? '' : '<p class="ap-note">This is a preview, not the live website www.chezprofessional.com.</p>'}${checked()}`);
  };
  const seoSize = (text, min, max) => (!text ? 'missing' : text.length < min ? 'short' : text.length > max ? 'long' : '');
  const seoCard = (p) => {
    if (!p.ok) return `<li><p><strong>${esc(p.name)}</strong>${tag('Not reachable', 'is-red')}</p></li>`;
    const notes = [['Title', seoSize(p.title, 15, 60)], ['Description', seoSize(p.text, 50, 160)]].filter(([, n]) => n).map(([a, n]) => `${a} ${n}`);
    if (p.hidden) notes.push('Hidden from Google');
    return `<li><p><strong>${esc(p.name)}</strong>${notes.length ? poor(notes.join(' · ')) : good('Good')}</p><small>chezprofessional.com${esc(p.path === '/' ? '' : p.path.replaceAll('/', ' › '))}</small><b>${esc(p.title)}</b><small>${esc(p.text)}</small></li>`;
  };
  const seoPage = () => {
    checkSite();
    const show_1 = (inside) => subPage('SEO', 'How Google and shared links show the website', inside);
    if (!site.at) return show_1('<p class="ap-none">Checking the website…</p>');
    const up = site.pages.filter((p) => p.ok);
    if (!up.length) return show_1('<p class="ap-none">The website could not be read. Check your internet connection, then try again.</p>');
    const of = (n) => (n === site.pages.length ? good : poor)(`${n}/${site.pages.length}`);
    const have = (is) => (is === null ? poor('Not checked') : is ? good('Ready') : poor('Not yet'));
    return show_1(`${facts([['Page titles', of(up.filter((p) => p.title).length)], ['Descriptions', of(up.filter((p) => p.text).length)], ['Picture for shared links', of(up.filter((p) => p.image).length)],
      ['Main address on each page', of(up.filter((p) => p.main).length)], ['Sitemap', have(site.sitemap)], ['Robots file', have(site.robots)]])}
      ${panel('Preview on Google', '', `<ul class="ap-seo">${site.pages.map(seoCard).join('')}</ul>`)}
      <p class="ap-note">Google may choose other words from the page. Good length: title 15 to 60 letters, description 50 to 160.</p>${checked()}`);
  };
  const profilePage = () => subPage('Store profile', '', facts([['Store', 'Chez Professional'], ['Company', 'CHEZ H.H ENTERPRISE<small>202003104948 (RA0057637-W)</small>'], ['WhatsApp', '+60 11-5950 0464'], ['Website', 'chezprofessional.com']]));
  const did = { // what a change is called in the log
    'products prices': 'Changed prices', 'products status': 'Changed a product’s status', 'products save': 'Saved a product', 'products stock': 'Counted stock', 'products remove': 'Removed a product', 'products import': 'Changed products from a file', 'products launch': 'Changed a launch date', 'product-image': 'Added a photo',
    'orders printed': 'Packed an order', 'orders shipped': 'Marked an order as shipped', 'orders unshipped': 'Moved an order back to To ship', 'orders delivered': 'Marked an order as delivered', 'orders undelivered': 'Moved an order back to Shipped', 'orders reminded': 'Sent a payment reminder', 'orders cancel': 'Cancelled an order', 'orders restore': 'Restored an order', 'orders delete': 'Deleted an order from the list',
    'shipping book': 'Booked a courier', 'shipping disconnect': 'Disconnected EasyParcel', 'shipments rates': 'Changed the postage', 'shipments courier': 'Turned a courier on or off', 'shipments default': 'Changed the default courier', 'refunds add': 'Added a refund', 'refunds status': 'Changed a refund', 'finance markPaid': 'Checked a payment with CHIP',
    'marketing voucher': 'Saved a voucher', 'marketing pause': 'Paused or activated a voucher', 'marketing delete': 'Deleted a voucher', 'marketing set': 'Saved a product set', 'marketing deleteSet': 'Deleted a product set', 'ads add': 'Added ad spend', 'ads delete': 'Removed ad spend',
    'settings payments': 'Changed payment methods', 'settings shipping': 'Changed pickup or couriers', 'settings notify': 'Changed notifications', 'settings tracking': 'Changed visitor counting', 'settings metaPixel': 'Changed the Meta Pixel', 'settings tiktokPixel': 'Changed the TikTok Pixel', 'settings pushSubscribe': 'Turned on phone notifications', 'settings pushRemove': 'Turned off phone notifications',
    'staff invite': 'Invited staff', 'staff renew': 'Made a new invite link', 'staff withdraw': 'Cancelled an invitation', 'staff edit': 'Changed a staff member', 'staff reset': 'Made a new password link', 'staff remove': 'Removed a staff member', 'account name': 'Changed their name', 'account password': 'Changed their password', 'account email': 'Changed the recovery email',
    'login sign in': 'Signed in', 'access link or password': 'Used a link or asked for one', 'meta-catalog sync': 'Synced the Meta catalogue', 'meta-catalog select': 'Chose products for Meta',
  };
  const logText = (x) => `${esc(did[[x.area, x.action].filter(Boolean).join(' ')] || did[x.area] || [x.area, x.action].filter(Boolean).join(': '))}${x.target ? `: ${esc(x.target)}` : ''}`;
  const logPage = () => {
    const log = data('settings')?.audit;
    return subPage('Audit log', 'Changes made in the Seller Center', !log ? waiting('settings') : log.length ? `<section class="ap-panel is-facts">${rows(log.map((x) => row('', logText(x), `${esc(x.who || (x.area === 'login' ? 'Sign in' : 'Owner'))} · ${day(x.at)}, ${time24(x.at)}`, x.ok ? '' : tag('Failed', 'is-red'))))}</section>` : '<p class="ap-none">Changes you make here are listed in this log.</p>');
  };

  // ---------- Integrations: CHIP, EasyParcel and Meta Pixel ----------
  const HOOK = () => data('settings')?.webhook || '';
  // Beside a courier that is on: makes it the one booked first
  const setMain = (c, look) => (c.on && isOwner() ? `<button class="${look}" type="button" data-set-main="${esc(c.name)}" aria-label="Set ${esc(c.name)} as default">Set as Default</button>` : '');
  const mainCourier = () => (data('settings')?.easyparcel?.couriers || []).find((c) => c.main);
  const integrationsPage = (now) => {
    const s = data('settings');
    const l = links();
    const logo = (i) => `<i class="ap-tile"><img src="${IMG}admin-${i}.svg" alt=""></i>`;
    const tabs_ = [['integrations', 'All'], ['payments', 'CHIP'], ['shipping', 'EasyParcel'], ['pixel', 'Meta Pixel']];
    const pages_ = {
      integrations: () => {
        const n = [l.chip && !l.test, l.parcel && !l.parcelDemo, l.pixel].filter(Boolean).length;
        return `${lead('Connected services', dot(n ? 'is-on' : '', `${n} of 3 connected`), ['Payments: CHIP, Shipping: EasyParcel', `Ads: Meta Pixel ${l.pixel ? 'is on' : 'is not set up yet'}`], '', 'The outside services your store uses. Tap one to see its settings.')}
          ${panel('Services', '', rows([row(logo('chip'), 'CHIP', 'Payments at Checkout', chipTag(l), '', '#settings/payments'), row(logo('easyparcel'), 'EasyParcel', 'Couriers and AWB', parcelTag(l), '', '#settings/shipping'), row(logo('meta'), 'Meta Pixel', 'Facebook &amp; Instagram ads', l.pixel ? tag('On', 'is-green') : tag('Not set up'), '', '#settings/pixel')]))}
          ${panel('How they work together', '', rows([['Buyer pays with CHIP', 'The order is marked paid by itself'], ['You book with EasyParcel', 'The AWB and tracking number go into the order'], ['Meta Pixel counts the sale', `Shows which ad brought the buyer.${l.pixel ? '' : ' Not set up yet.'}`]].map(([a, b], i) => row(circle(i + 1), a, b))))}`;
      },
      payments: () => {
        const c = s.chip;
        const about = { fpx: ['Online banking', 'bank'], duitnow_qr: ['Scan with any bank app', 'qr'], card: ['Visa and Mastercard', 'card'], ewallet: ['Touch ’n Go, GrabPay and more', 'wallet'] };
        const ways = c.options || [];
        const log = (data('finance')?.transactions || []).slice(0, 5);
        return `${lead('CHIP', dot(c.testMode ? 'is-warm' : 'is-on', c.testMode ? 'Test mode' : 'Live mode'), [`Brand ID: ${esc(c.brand || 'not added')}, Secret key: ${c.secretSet ? 'saved' : 'not added'}`, `Payment methods on: ${c.options ? `${ways.filter((o) => o.on).length} of ${ways.length}` : 'CHIP did not answer'}`], '<button class="ap-button" type="button" data-chip-test>Test connection</button>', 'Your keys are kept in Cloudflare. They are never shown or typed here.')}
          ${panel('Payment methods', '<span>At Checkout</span>', ways.length ? rows(ways.map((o) => { const [text, i] = about[o.key] || ['At Checkout', payIcons(o.key)]; return row(circle(`<img src="${IMG}icon-pay-${i}.svg" alt="">`), esc(o.name), text, flip(o.on, esc(o.name), `data-method="${esc(o.key)}"`, isOwner() ? '' : 'disabled')); })) : '<p class="ap-none">The list comes from CHIP, and CHIP did not answer. Try again in a minute.</p>')}
          ${panel('Webhook', '', rows([row(circle(icon('globe')), 'Webhook URL', esc(HOOK().replace(/^https?:\/\//, '')), `<button class="ap-link" type="button" data-copy="${esc(HOOK())}">Copy</button>`), row(circle(icon('refresh')), 'Payment updates', 'CHIP tells the store when a buyer has paid', s.sync.lastPaid ? tag(short(s.sync.lastPaid), 'is-green') : tag('Not yet'))]))}
          ${panel('Sync log', '', log.length ? rows(log.map((t) => row('', { success: 'Payment received', failed: 'Payment failed', refund: 'Payment refunded' }[t.status] || esc(t.status), `${esc(t.order)} · ${moment(t.at)}`, end(amount(t.amount))))) : '<p class="ap-none">Nothing yet.</p>')}`;
      },
      shipping: () => {
        const e = s.easyparcel;
        const p = e.pickup;
        const on = e.couriers.filter((c) => c.on);
        const connect = l.parcel || !isOwner() ? (isOwner() ? '<button class="ap-button" type="button" data-sender>Edit pickup address</button>' : '') : l.parcelKeys ? '<a class="ap-button" href="/api/admin/easyparcel-connect">Connect</a>' : contact('Please help me connect EasyParcel to the store.');
        return `${lead('EasyParcel', dot(l.parcel ? 'is-on' : '', l.parcel ? (l.parcelDemo ? 'Demo' : 'Connected') : 'Not connected'), [`Couriers on: ${on.length} of ${e.couriers.length}`, `Pickup from: ${esc(p.city)}`], connect, l.parcel ? 'Used when you book a courier and print the AWB.' : 'Parcels are booked by hand until EasyParcel is connected.')}
          ${panel('Pickup address', isOwner() ? '<button type="button" data-sender>Edit</button>' : '', rows([row(circle(icon('pin')), esc(p.name), esc(`${[p.address1, p.address2].filter(Boolean).join(', ')}, ${p.postcode} ${p.city}`))]))}
          ${panel('Credit', `<button type="button" data-credit ${l.parcel ? '' : 'disabled'}>Refresh</button>`, rows([row(circle(icon('finance')), l.credit !== null && l.credit !== undefined ? amount(l.credit) : '-', l.parcel ? 'Each AWB is paid from this credit' : 'Shown once EasyParcel is connected', '<a class="ap-small" href="https://app.easyparcel.com/my/en/" target="_blank" rel="noopener noreferrer">Top up</a>')]))}
          ${panel('Booking', '', rows([row(circle(icon('shipping')), 'Couriers', 'Choose them in Shipping', tag(`${on.length} on`, 'is-green'), '', '#shipping'), row(circle(icon('star')), 'Default courier', `${esc(mainCourier()?.name || '-')}. Booked first`, '', isOwner() ? 'data-main-courier' : ''), row(circle(icon('products')), 'Auto-book AWB', 'Books by itself when an order is paid, from your credit', flip(e.autoBook, 'Auto-book AWB', 'data-auto-book', isOwner() && l.parcel ? '' : 'disabled'))]))}
          ${panel('Postage at Checkout', isOwner() ? '<button type="button" data-rates>Edit rates</button>' : '', rows([...zones.map(([id, name]) => row('', name, '', end(amount(s.postage.flat[id])))), ...(s.postage.countries.length > 1 ? [row('', 'Other countries', esc(s.postage.countries.slice(1).join(', ')))] : [])]))}`;
      },
      pixel: () => `${pixelLead()}
        ${panel('Pixel', '', rows([row(circle(icon('target')), 'Pixel ID', esc(l.pixel || 'Not added yet'), isOwner() ? `<button class="ap-link" type="button" data-pixel-edit>${l.pixel ? 'Edit' : 'Add'}</button>` : ''), row(circle(`<img src="${IMG}admin-meta.svg" alt="">`), 'What Meta Pixel does', 'See the guide in Marketing', '', '', '#marketing')]))}
        ${pixelRecords()}`,
    };
    const more = { shipping: [l.parcel && isOwner() && ['close', 'Disconnect EasyParcel', 'data-ep-off'], ['shipping', 'Shipping', '', '#shipping']], payments: [['finance', 'Finance', '', '#finance']], pixel: [l.pixel && ['send', 'Test events', 'target="_blank" rel="noopener"', `https://business.facebook.com/events_manager2/list/pixel/${encodeURIComponent(l.pixel)}/test_events`]] }[now] || [];
    return page('Integrations', { art: 'integrations', back: '#settings', actions: dots([...more, ['chat', 'Contact developer', 'target="_blank" rel="noopener"', esc(developer('I have a question about the integrations.'))]]) },
      `<nav class="ap-tabs" aria-label="Integrations">${tabs_.map(([id, name]) => `<a href="#settings/${id}"${id === now ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>${s ? pages_[now]() : waiting('settings')}`);
  };

  // ---------- Notifications: the page behind the bell ----------
  const SEEN = 'chez-seen'; // on the device: the news that was read, by its mark
  const seen = (() => { try { return new Set(JSON.parse(localStorage.getItem(SEEN)) || []); } catch { return new Set(); } })();
  const keepSeen = () => { try { localStorage.setItem(SEEN, JSON.stringify([...seen].slice(-300))); } catch {} };
  const newsLook = { ship: ['orders', 'shipping'], awb: ['orders', 'print'], refund: ['orders', 'refund'], stock: ['stock', 'products'], launch: ['stock', 'send'], credit: ['updates', 'finance'], paid: ['orders', 'bag'], unpaid: ['orders', 'clock'], shipped: ['orders', 'shipping'], delivered: ['orders', 'check'] };
  const newsList = () => {
    const n = kept.news?.data || (started && !isPacker() ? data('news') : null);
    if (!n) return [];
    return [...n.action.map((x) => ({ ...x, now: true })), ...n.events].map((x) => {
      const mark_ = `${x.kind}:${x.order || x.slug || x.title}:${x.at || x.count || ''}`;
      return { ...x, mark: mark_, read: seen.has(mark_) };
    });
  };
  const newsGoes = (n) => (n.slug ? { product: n.slug } : n.order ? { order: n.order } : { to: { ship: '#orders/toship', stock: '#products/low', refund: '#finance/refund', awb: '#shipping/awb', credit: '#settings/shipping', notice: '#home' }[n.kind] || '#orders' });
  const newsPage = () => {
    const found_ = newsList();
    const of = (g) => found_.filter((n) => g === 'all' || (newsLook[n.kind]?.[0] || 'updates') === g);
    const fresh = found_.filter((n) => !n.read).length;
    const word_ = { ship: 'View orders', awb: 'View order', refund: 'View refunds', stock: 'Edit stock', launch: 'Review and launch', paid: 'View order' };
    const when = (n) => (n.now || !n.at || isoDay(n.at) === today() ? 'Today' : isoDay(n.at) === isoDay(Date.now() - 864e5) ? 'Yesterday' : 'Earlier');
    const card = (n) => `<li class="${n.read ? '' : 'is-new'}"><button type="button" class="ap-news-top" data-news="${esc(n.mark)}">${circle(icon(newsLook[n.kind]?.[1] || 'bell'), n.read ? '' : 'is-main')}<span><b><strong>${esc(n.title)}</strong>${n.at ? `<time>${when(n) === 'Earlier' ? short(n.at) : time24(n.at)}</time>` : ''}${n.read ? '' : '<i class="ap-dot is-new"><span class="sr-only">New</span></i>'}</b><small>${esc(n.body || '')}</small></span></button>
      ${word_[n.kind] && !n.read ? `<button class="ap-small${['paid', 'launch'].includes(n.kind) ? ' is-main' : ''}" type="button" data-news="${esc(n.mark)}">${word_[n.kind]}</button>` : ''}</li>`;
    const found = of(filter.news);
    return `<header class="ap-plain is-sub"><h1>Notifications</h1><div><p>${fresh ? `${fresh} new` : 'Nothing new'}</p>${fresh ? '<button class="ap-link" type="button" data-news-all>Mark all as read</button>' : ''}</div></header>
      ${apBar('Notifications', '#home', `<a class="ap-round" href="#settings/notifications" aria-label="Notification settings">${icon('sliders')}</a>`)}
      ${apChips([['all', 'All'], ['orders', 'Orders'], ['stock', 'Stock'], ['updates', 'Updates']].map(([id, name]) => [id, name, of(id).length]), filter.news, 'data-newstab')}
      <div class="ap-news">${!kept.news?.data ? waiting('news') : found.length ? ['Today', 'Yesterday', 'Earlier'].map((w) => { const some = found.filter((n) => when(n) === w); return some.length ? `<section><h2>${w}</h2><ul>${some.map(card).join('')}</ul></section>` : ''; }).join('') : `<div class="ap-empty">${circle(icon('check'))}<h2>You are all caught up</h2><p>New orders, low stock and launch reminders show here.</p></div>`}</div>`;
  };

  // ---------- Notification settings ----------
  const alertKinds = [['paid', 'New paid order', 'A buyer has paid'], ['awbFailed', 'AWB failed', 'A courier could not be booked'], ['creditLow', 'EasyParcel credit is low', 'Top up before you book again'], ['lowStock', 'Low stock', 'A product is at its low mark']];
  const notifyPage = () => {
    const s = data('settings');
    if (!s) return page('Notifications', { art: 'notifications', back: '#settings' }, waiting('settings'));
    const n = s.notify;
    const devices = s.push.devices;
    const mine = devices.find((d) => d.id === B.push.id());
    const denied = B.push.supported && Notification.permission === 'denied';
    const why = !B.push.supported ? (B.push.ios && !B.push.standalone ? 'Follow the steps below first: iPhone only allows this from the Home Screen icon.' : 'This browser cannot show notifications. Try Chrome.') : denied ? 'Notifications are blocked. Allow them for Chez Admin in this phone’s settings.' : '';
    const lock = isOwner() ? '' : 'disabled';
    const chosen = (way, [id, title]) => `<button class="ap-way" type="button" role="switch" aria-checked="${Boolean(n[way][id])}" aria-label="${title}: ${way === 'alerts' ? 'email' : 'phone'}" data-choose="${way}:${id}" ${lock}>${icon(way === 'alerts' ? 'mail' : 'phone')}</button>`;
    const mailOn = n.ready && n.to.length;
    const pages_ = {
      alerts: () => `${lead('Alerts to you', dot(devices.length || mailOn ? 'is-on' : '', devices.length || mailOn ? 'On' : 'Off'), ['By email and on your phone', `Email to: ${n.to.length ? plural(n.to.length, 'address') : 'not added yet'}`], `<button class="ap-button" type="button" ${devices.length ? 'data-push-test' : 'data-email-test'} ${devices.length || mailOn ? '' : 'disabled'}>Send test notification</button>`, 'Tap the envelope for email or the phone for a phone alert.')}
        ${panel('Send me an alert for', '<span>Email · Phone</span>', rows(alertKinds.map((k) => row('', k[1], k[2], `<span class="ap-ways">${chosen('alerts', k)}${chosen('phone', k)}</span>`))))}
        ${panel('Email address', '', rows([row(circle(icon('mail')), 'Send email alerts to', n.to.length ? esc(n.to.join(', ')) : 'Not added yet', isOwner() ? `<button class="ap-link" type="button" data-emails-edit>${n.to.length ? 'Edit' : 'Add'}</button>` : '')]))}`,
      buyers: () => `${lead('Emails to buyers', dot(n.ready ? 'is-on' : '', n.ready ? 'Connected' : 'Not connected'), ['From: Chez Professional', 'Sent only to buyers who gave an email'], `<button class="ap-button" type="button" data-email-test ${mailOn ? '' : 'disabled'}>Send test email</button>`, 'Buyers get these emails by themselves. You do not need to send them.')}
        ${panel('Emails', '', rows([['received', 'bag', 'Order received', 'Order summary, sent after CHIP confirms the payment'], ['shipped', 'shipping', 'Order shipped', 'Tracking number and link, sent when you mark it as shipped']].map(([id, i, a, b]) => row(circle(icon(i)), a, b, flip(n.buyer[id], a, `data-choose="buyer:${id}"`, lock))).concat(row(circle(icon('finance')), 'Payment receipt', 'Sent by CHIP after every paid order', tag('By CHIP')))))}
        ${panel('Email service', '', rows([row(circle(icon('send')), 'Resend', n.ready ? 'Sends the emails for your store' : 'Contact your developer to connect it', n.ready ? tag('Connected', 'is-green') : tag('Not connected'))]))}`,
      phone: () => `${lead('This phone', dot(mine ? 'is-on' : '', mine ? 'On' : 'Off'), [esc(B.push.label()), `Other devices on: ${devices.length - (mine ? 1 : 0)}`], mine ? '<button class="ap-button is-soft" type="button" data-push-off>Turn off notifications</button>' : `<button class="ap-button" type="button" data-push-on ${why ? 'disabled' : ''}>Turn on notifications</button>`, why && !mine ? why : 'Get an alert on this phone even when the Seller Center is closed.')}
        ${panel('First time on iPhone', '<span>iOS 16.4 or newer</span>', rows([['Tap Share in Safari', 'Open www.chezprofessional.com/admin first'], ['Choose Add to Home Screen', 'The Chez Admin icon appears on your phone'], ['Open it from the new icon', 'Then come back here and tap Turn on']].map(([a, b], i) => row(circle(i + 1), a, b))))}
        ${panel('Your devices', '', devices.length ? rows(devices.map((d) => row(circle(icon(/iPhone|Android/.test(d.label) ? 'phone' : /iPad/.test(d.label) ? 'tablet' : 'computer')), `${esc(d.label || 'Device')}${d === mine ? ' (this one)' : ''}`, d.last_at ? `Last alert ${moment(d.last_at)}` : 'No alerts yet', `<button class="ap-link" type="button" data-device-remove="${esc(d.id)}" aria-label="Remove ${esc(d.label || 'device')}">Remove</button>`))) : '<p class="ap-none">No devices yet.</p>')}`,
    };
    return page('Notifications', { art: 'notifications', back: '#settings', actions: dots([['bell', 'All notifications', '', '#notifications'], devices.length && ['phone', 'Send test notification', 'data-push-test']]) }, `${apTabs([['alerts', 'Alerts'], ['buyers', 'Buyers'], ['phone', 'Phone']], filter.alerts, 'data-alerts')}${pages_[filter.alerts]()}`);
  };

  // ---------- The wide screen: from 1000px, the same pages drawn in the layout of the Seller Centre on a computer (desk.css) ----------
  // The numbers, lists and buttons are the ones the phone uses; only the drawing differs. Names start with dk.
  const wide = matchMedia('(min-width: 1000px)');
  const desk = { days: '7', range: '30', week: 0, from: '', at: '', y: 0, scroll: 0, added: '', open: '', asked: '', key: '' }; // days: Home's period; range: Analytics' period; week: how many weeks back Orders shows; from: the list a page was opened from; added: a product that was just published; open, asked, key: see openOrder
  const periods = { 7: ['7 Days', 'week', 'adsWeek'], 30: ['30 Days', 'month', 'ads'], month: ['This Month', 'thisMonth', 'adsMonth'], 90: ['90 Days', 'quarter', 'adsQuarter'] };
  const deskIcons = { // [size, x, y, drawing]
    home: [18, 1.35, 1.35, '<path d="M.9 6.525 7.65.9l6.750 5.625V14.400H.9z"/>'],
    orders: [18, 2.85, 2.1, '<path d="M2.400.9h7.500a1.500 1.500 0 0 1 1.500 1.500v9.750a1.500 1.500 0 0 1-1.500 1.500H2.400a1.500 1.500 0 0 1-1.500-1.500V2.400A1.500 1.500 0 0 1 2.400.9z"/><path d="M3.900.9h4.500v2.250H3.900zM3.900 6.900h4.500M3.900 9.900h3"/>'],
    products: [18, 1.35, 1.35, '<path d="M.9 3.900 7.650.9l6.750 3v7.500l-6.750 3-6.750-3z"/><path d="m.9 3.900 6.750 3 6.750-3M7.650 6.900v7.500"/>'],
    shipping: [18, 0.6, 4.35, '<path d="M1.650.9h7.500a.75.75 0 0 1 .75.75v6a.75.75 0 0 1-.75.75h-7.500a.75.75 0 0 1-.75-.75v-6a.75.75 0 0 1 .75-.75zM9.900 3.150h3l2.250 2.250v3H9.900z"/><circle cx="3.900" cy="9.150" r="1.500"/><circle cx="12.150" cy="9.150" r="1.500"/>'],
    finance: [18, 1.35, 3.6, '<rect x=".9" y=".9" width="13.500" height="10.500" rx="1.500"/><path d="M.9 3.900h13.500M10.650 7.650h1.500"/>'],
    marketing: [18, 1.35, 3.6, '<path d="M.9 3.900v3h3l6 3v-9l-6 3zM12.900 3.150v4.500"/>'],
    analytics: [18, 1.35, 3.6, '<path d="M.9 12.150h13.500M3.150 9.150v-4.500M6.900 9.150V.9M10.650 9.150v-3"/>'],
    customers: [18, 0.6, 2.1, '<circle cx="6.150" cy="3.900" r="3"/><path d="M.9 13.650c0-3 2.250-4.500 5.250-4.500s5.250 1.500 5.250 4.500M11.400.9a3 3 0 0 1 0 6"/>'],
    settings: [18, 2.1, 2.85, '<path d="M.9 2.400h2.250M6.150 2.400h6.750M.9 9.900h6.750M10.650 9.900h2.250"/><circle cx="4.650" cy="2.400" r="1.500"/><circle cx="9.150" cy="9.900" r="1.500"/>'],
    bell: [20, 1.6, 0.767, '<path d="M3.400 5.900a5 5 0 0 1 10 0c0 5.833 2.500 5.833 2.500 7.500H.9c0-1.667 2.500-1.667 2.500-7.500zM6.733 16.733h3.334"/>'],
  };
  const deskIcon = (id) => {
    const [size, x, y, drawing] = deskIcons[id] || [18, 0, 0, `<g transform="scale(.75)" stroke-width="2.4">${icons[id]}</g>`];
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="translate(${x} ${y})">${drawing}</g></svg>`;
  };
  const when12 = (at) => `${short(at)}, ${clock(at)}`;
  const dayName = (at) => (isoDay(at) === today() ? 'Today' : isoDay(at) === isoDay(Date.now() - 864e5) ? 'Yesterday' : 'Earlier');

  // Pieces
  const dkHead = (title, { over = '', back, tag: tag_ = '', sub = '', right = '' } = {}) => `<header class="dk-head"><div>${back ? `<a class="dk-back" href="${back[0]}">${icon('back')}${back[1]}</a>` : over ? `<p class="dk-over">${over}</p>` : ''}<div class="dk-title"><h1 tabindex="-1">${title}</h1>${tag_}</div>${sub ? `<p class="dk-sub">${sub}</p>` : ''}</div><div class="dk-acts">${right}</div></header>`;
  // A button, or a link when `href` is given. look: 'is-main' is the brand's brown
  const dkBtn = (label, attr = '', { look = '', i = '', href = '' } = {}) => { const inside = `${i ? icon(i) : ''}${label}`; return href ? `<a class="dk-btn ${look}" href="${href}" ${attr}>${inside}</a>` : `<button class="dk-btn ${look}" type="button" ${attr}>${inside}</button>`; };
  const out = 'target="_blank" rel="noopener noreferrer"';
  const dkTabs = (entries, now, attr) => `<div class="dk-tabs" role="group">${entries.map(([id, label]) => `<button type="button" ${attr}="${id}" aria-pressed="${id === now}">${label}</button>`).join('')}</div>`;
  const dkPeriods = (now, attr) => `<div class="dk-tabs" role="group" aria-label="Period">${['7', '30', 'month', '90'].map((id) => `<button type="button" ${attr}="${id}" aria-pressed="${id === now}">${periods[id][0]}</button>`).join('')}</div>`;
  const dkChips = (entries, now, attr, search = '') => `<div class="dk-pick"><div class="dk-chips" role="group">${entries.map(([id, label, n]) => `<button type="button" ${attr}="${id}" aria-pressed="${id === now}">${label}${n === undefined ? '' : `<span>${n}</span>`}</button>`).join('')}</div>${search ? `<label class="dk-search">${icon('search')}<span class="sr-only">${search}</span><input type="search" data-find placeholder="${search}" value="${esc(filter.find)}" autocomplete="off"></label>` : ''}</div>`;
  // The picture on the right of a card of 1104 x 360: [from the right, from the bottom, width]
  const dkArts = { products: [50, 0, 479], shipping: [50, 16, 506], analytics: [44, 0, 485], customers: [60, 0, 504], notifications: [70, 0, 325], integrations: [60, 0, 375], finance: [50, 26, 488], pixel: [-6, -133, 571], catalog: [-6, -133, 571], campaigns: [-6, -133, 571], vouchers: [-6, -130, 571], staff: [-6, -133, 571], settings: [-20, -131, 571] };
  const dkGrounds = { '': ['#d9b397', '#cda087', '#c4957a'], 'is-blue': ['#166de0', '#1463cd', '#1159b9'], 'is-violet': ['#483ed0', '#3f35bd', '#352ba6'] };
  const dkWaves = (look) => { const [a, b, c] = dkGrounds[look]; return `<svg class="dk-waves" viewBox="0 130 1104 230" preserveAspectRatio="none" aria-hidden="true"><path fill="${a}" d="M0 210C180 120 380 130 560 190C740 250 900 250 1104 130V360H0Z"/><path fill="${b}" d="M0 270C200 200 420 240 620 262C820 284 940 270 1104 205V360H0Z"/><path fill="${c}" d="M420 360C600 290 860 330 1104 280V360Z"/></svg>`; };
  const dkArt = (art_) => { const [right, bottom, width] = dkArts[art_]; return `<img class="dk-art" src="${IMG}admin-art-${art_}.svg" alt="" style="right:${(right / 11.04).toFixed(2)}%;bottom:${bottom}px;width:${(width / 11.04).toFixed(2)}%">`; };
  // The card at the top: { art, look, over, title, text, before, strip: [icon, line, small, button] }
  const dkHero = ({ art: art_, look = '', over, title, text, before = '', strip }) => `<section class="dk-hero ${look}">${dkWaves(look)}${dkArt(art_)}${before}<div class="dk-words"><p class="dk-caps">${over}</p><h2>${title}</h2><p>${text}</p></div>
      <div class="dk-strip"><i>${icon(strip[0])}</i><p><strong>${strip[1]}</strong><small>${strip[2]}</small></p>${strip[3] || ''}</div></section>`;
  const dkFigures = (entries) => `<dl class="dk-figures">${entries.map(([label, n, text]) => `<div><dt>${label}</dt><dd>${n}</dd><dd>${text}</dd></div>`).join('')}</dl>`;
  const dkPart = (title, right, inside, look = '') => `<section class="dk-part ${look}"><div class="dk-line"><h2>${title}</h2>${right ? `<div>${right}</div>` : ''}</div>${inside}</section>`;
  const dkTwo = (...columns) => `<div class="dk-two">${columns.map((c) => `<div>${[].concat(c).join('')}</div>`).join('')}</div>`;
  // A row. attr makes the whole row a button, href a link; otherwise `right` may hold buttons of its own
  const dkRow = (left, name, small, right = '', attr = '', href = '') => {
    const inside = `${left}<span class="dk-mid"><strong>${name}</strong>${small ? `<small>${small}</small>` : ''}</span>${right}${attr || href ? chevron : ''}`;
    return `<li>${href ? `<a href="${href}" ${attr}>${inside}</a>` : attr ? `<button type="button" ${attr}>${inside}</button>` : `<div>${inside}</div>`}</li>`;
  };
  const dkRows = (entries, look = '') => `<ul class="dk-rows ${look}">${entries.join('')}</ul>`;
  const dkNone = (text) => `<p class="dk-none">${text}</p>`;
  const dkWait = (name) => waiting(name).replace('ap-none', 'dk-none');
  const dkNote = (text) => `<p class="dk-note">${text}</p>`;
  const dkPager = (from, n, total) => apPager(from, n, total).replace('ap-pages', 'dk-pages');
  const dkDays = (entries, date, line, word_) => { // rows under the day they belong to
    const groups = new Map();
    for (const x of entries) { const id = isoDay(date(x)); groups.set(id, [...(groups.get(id) || []), x]); }
    return [...groups.values()].map((group) => dkPart(long(date(group[0])), `<span>${plural(group.length, word_)}</span>`, `<ul class="dk-rows">${group.map(line).join('')}</ul>`, 'is-day')).join('');
  };
  const dkCopy = (text) => dkBtn('Copy', `data-copy="${esc(text)}"`);
  const dkEnd = (money_, tag_ = '') => `<span class="dk-end"><strong>${money_}</strong>${tag_}</span>`;
  const dkFact = (name, value, look = '', small = '') => `<div class="${look}"><dt>${name}${small ? `<small>${small}</small>` : ''}</dt><dd>${value}</dd></div>`;
  const dkTable = (heads, lines) => `<table class="dk-table"><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${lines.map(([h, ...cells]) => `<tr><th scope="row">${h}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const dkContact = (text, look = 'is-main') => contact(text, `dk-btn ${look}`, 'Contact Developer');

  // Home
  const dkHome = () => {
    const w = data(periods[desk.days][1]);
    const [t, p] = [w?.totals, w?.previous];
    const l = links();
    const days = w?.daily || [];
    const vs = desk.days === 'month' ? 'vs the same days last month' : `vs previous ${desk.days} days`;
    const size = days.length > 31 ? 7 : 1; // one bar for each day; 90 days are shown as weeks
    const bars = [];
    for (let end_ = days.length; end_ > 0; end_ -= size) { const some = days.slice(Math.max(0, end_ - size), end_); bars.unshift({ from: noon(some[0].day), to: noon(some[some.length - 1].day), sales: some.reduce((n, d) => n + d.sales, 0), orders: some.reduce((n, d) => n + d.orders, 0) }); }
    const best = Math.max(...bars.map((b) => b.sales), 1);
    const every = days.length <= 7 ? 1 : Math.ceil(bars.length / 6);
    const wait = inStage('toship');
    const older = wait.filter((o) => isoDay(o.created_at) < today()).length;
    const refunds = Object.keys(B.refunds().open).length;
    const low = data('products') ? lowStock() : null;
    const failed = all().filter(B.awbFailed).length;
    const perOrder = (x) => (x?.orders ? x.sales / x.orders : 0);
    const per = (x) => (x?.visitors ? x.orders / x.visitors : 0);
    const need = (i, colour, name, small, href) => `<div class="dk-need"><i style="--icon:url(${IMG}icon-${i}.svg);background:${colour}"></i><p><strong>${name}</strong><small>${small}</small></p>${href ? dkBtn('View', '', { href }) : ''}</div>`;
    const three = [['payments', 'chip', 'CHIP', 'Payments', l.chip && !l.test, l.chip && l.test ? 'Testing' : ''], ['shipping', 'easyparcel', 'EasyParcel', 'Shipping', l.parcel && !l.parcelDemo, l.parcel && l.parcelDemo ? 'Demo' : ''], ['pixel', 'meta', 'Meta Pixel', 'Tracking', Boolean(l.pixel), '']];
    const nothing = 'Nothing to do';
    return `${dkHead(`Hi, ${esc(callName(user))}`, { over: long(Date.now()), right: dkPeriods(desk.days, 'data-desk-days') })}
      <section class="dk-hero is-sales"><div class="dk-words"><p class="dk-caps">Sales Performance</p><h2>${t ? amount(t.sales) : 'RM –'}</h2><p>${t ? (p.sales ? `${growth(t.sales, p.sales)} ${vs}` : `Nothing sold in the ${desk.days === 'month' ? 'same days last month' : `previous ${desk.days} days`}`) : kept[periods[desk.days][1]]?.failed ? esc(kept[periods[desk.days][1]].failed) : 'Loading…'}</p></div>
        <div class="dk-strip"><i>${icon('shipping')}</i><p><strong>${wait.length ? `${plural(wait.length, 'order')} to ship` : 'Nothing to ship'}</strong><small>${older ? `${older} ${older === 1 ? 'was' : 'were'} ordered before today` : wait.length ? 'All ordered today' : 'All paid orders are on their way'}</small></p>${dkBtn('View', '', { href: wait.length ? '#orders/toship' : '#orders' })}</div>
        <div class="dk-bars${bars.length > 13 ? ' is-many' : ''}" role="group" aria-label="Sales, ${size === 7 ? 'by week' : 'by day'}">${bars.map((b, i) => { const text = `${short(b.from)}${b.from === b.to ? '' : ` – ${short(b.to)}`}: ${amount(b.sales)}, ${plural(b.orders, 'order')}`; return `<button type="button" data-tip="${text}" aria-label="${text}"><i style="--h:${b.sales / best * 100}%"></i><span>${(bars.length - 1 - i) % every ? '' : days.length <= 7 ? show_(b.to, { weekday: 'short' }) : short(b.to)}</span></button>`; }).join('')}</div></section>
      ${dkFigures([['Orders', t ? count(t.orders) : '–', t ? growth(t.orders, p.orders) : '–'], ['Average order', t ? amount(perOrder(t)) : '–', growth(perOrder(t), perOrder(p))], ['Conversion', t?.visitors ? part(t.orders, t.visitors) : '–', growth(per(t), per(p))], ['Visitors', t?.visitors ? count(t.visitors) : '–', t ? growth(t.visitors, p.visitors) : '–']])}
      ${dkPart('Needs Attention', '', `<div class="dk-needs">${need('truck-fast', '#3730a3', `${wait.length} To Ship`, wait.length ? 'Ready to pack' : nothing, wait.length && '#orders/toship')}${need('wallet-refund', '#4a2c20', `${refunds} Refund`, refunds ? 'Send it in CHIP' : nothing, refunds && '#finance/refund')}${need('box-alert', '#c26b12', `${low ? low.length : '–'} Low Stock`, low?.length ? and(low.slice(0, 2).map((s) => esc(s.name))) : nothing, low?.length && '#products/low')}${need('printer-alert', '#b3261e', `${failed} AWB Failed`, failed ? 'Book it again' : nothing, failed && '#shipping/awb')}</div>`)}
      ${dkPart('Recent Orders', '<a href="#orders">See All</a>', all().length ? dkRows(all().slice(0, 6).map((o) => dkRow(circle(esc(initials(o.name))), esc(o.name), `${esc(o.id)} · ${dayName(o.created_at) === 'Today' ? clock(o.created_at) : dayName(o.created_at) === 'Yesterday' ? 'Yesterday' : short(o.created_at)}`, dkEnd(amount(o.total), apStage(o)), `data-order="${esc(o.id)}"`).replace(chevron, '')), 'is-three') : dkNone('No orders yet'))}
      ${dkPart('Top Products', '<a href="#products">See All</a>', w?.products?.length ? `<ul class="dk-cards">${w.products.slice(0, 3).map((x, i) => `<li><a href="#products/${esc(productOf(x.id)?.slug || '')}"><img src="${photo(x.id)}" alt="" loading="lazy"><span class="dk-about"><b>${i + 1}</b><span><strong>${esc(x.name)}</strong><small>${esc(x.size)}</small></span><span class="dk-end"><strong>${amount(x.sales)}</strong><small>${count(x.qty)} sold</small></span></span></a></li>`).join('')}</ul>` : dkNone(w ? 'Nothing sold in this period' : 'Loading…'))}
      ${dkPart('Integrations', '', dkRows(three.map(([to, i, name, small, on_, word]) => dkRow(`<i class="dk-tile"><img src="${IMG}admin-${i}.svg" alt=""></i>`, name, `${small} · ${on_ ? 'Connected' : word || (l.known ? 'Not linked' : 'Checking')}`, dkBtn(on_ || word ? 'Manage' : 'Connect', '', { href: `#settings/${to}` }))), 'is-three'))}`;
  };

  // Orders: two halves, like Mail. The list on the left, one order on the right from top to bottom.
  // The order that was pressed is open (#orders/CP-…), or else the first of the list. An order that leaves the list because
  // of a button in it stays open; it changes only when the list itself is changed (a day, a status, a search, a page)
  const sentToday = () => all().filter((o) => o.shipped_at && isoDay(o.shipped_at) === today());
  const openOrder = () => {
    const sub = where()[1];
    const list_ = isPacker() ? [...inStage('toship'), ...sentToday()] : cut(orderResults())[0];
    const key = [filter.stage, filter.day, filter.find, filter.page].join('|');
    if (sub !== desk.asked && find(sub)) desk.open = sub;
    else if ((desk.key !== key || !find(desk.open)) && !list_.some((o) => o.id === desk.open)) desk.open = list_[0]?.id;
    Object.assign(desk, { asked: sub, key });
    return find(desk.open);
  };
  const dkHalf = (o) => (o ? dkPeek(o) : '<aside class="dk-peek is-empty"><p>No order selected</p></aside>');
  const dkMail = (o, left, side = dkHalf(o)) => `<div class="dk-mail"><div>${left}</div>${side}</div>`;
  // Beside the list while orders are ticked: what will be printed, how far it is, and what came out
  const dkSide = (title, sub, parts) => `<aside class="dk-peek" data-number="picked" aria-label="Print AWB"><header><div><div class="dk-title"><h2>${title[0]}</h2>${title[1] || ''}</div><p class="dk-sub">${sub}</p></div></header><div class="dk-more">${parts.join('')}</div></aside>`;
  const dkLeft = (entries) => dkRows(entries.map(([i, title, small, label, attr, red]) => dkRow(circle(icon(i), red ? 'is-red' : ''), title, small, label ? dkBtn(label, attr) : '')));
  const dkHowMany = (n) => `<span>${n}</span>`;
  const dkPicked = (some) => {
    const { ready, none, failed } = groupsOf(some);
    const others = none.length + failed.length;
    const late = ready.filter(B.awbFailed).length;
    const total = orderResults().length;
    const by = new Map();
    for (const o of ready) { const c = B.courierOf(o) || 'EasyParcel'; by.set(c, (by.get(c) || 0) + 1); }
    return dkSide([`${plural(some.length, 'Order')} Selected`], some.length < total ? `${some.length} of ${total} in this list` : filter.day || filter.find ? 'Every order in this list, on all pages' : 'Every order in To Ship, on all pages', [
      dkPart('Ready to Print', dkHowMany(ready.length), dkRows([dkRow(circle(icon('print')), ready.length ? `${ready.length} AWB in one file` : 'No AWB to print yet', ready.length ? 'Same order as the list, one AWB per A6 page' : 'Book a courier first'), ...(late ? [dkRow(circle(icon('clock')), `${late} of them still coming`, 'EasyParcel is asked again when you print')] : [])])),
      others ? dkPart('Cannot Print Yet', dkHowMany(others), dkLeft(leftRows({ none, failed }))) : '',
      by.size ? dkPart('Couriers', '', `<dl class="dk-facts">${[...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => dkFact(esc(c), n)).join('')}</dl>`) : '',
      ready.length ? dkPart('After Printing', '', dkRows([dkRow(circle(icon('check')), ready.length === 1 ? 'The printed order moves to Shipped' : 'Printed orders move to Shipped', others ? `The other ${others === 1 ? 'one stays' : `${others} stay`} in To Ship` : 'You can move one back from its page')])) : '',
    ]);
  };
  const dkPrinting = () => dkSide([`Preparing ${batch.now.total} AWB`], 'Keep this page open. The file opens by itself.', [`<section class="dk-part"><div class="dk-line"><h2>Progress</h2><div><span data-batch-count>${batch.now.n} of ${batch.now.total}</span></div></div><div class="ap-batch"><i><i data-batch-fill style="width:${batch.now.n / batch.now.total * 100}%"></i></i></div>${dkRows([`<li><div>${circle(icon('shipping'))}<span class="dk-mid"><strong>Getting the AWB from EasyParcel</strong><small data-batch-last>${esc(batch.now.last)}</small></span></div></li>`])}</section>`]);
  const dkPrinted = (d) => {
    const left = doneRows(d);
    const again = dkBtn('Open Again', out, { href: d.url });
    return dkSide([`${d.n} AWB Ready`, tag('Done', 'is-green')], `${show_(d.at, { weekday: 'long' })}, ${day(d.at)}, ${clock(d.at)}`, [
      dkPart('Printed', dkHowMany(d.n), dkRows([dkRow(circle(icon('print')), d.opened ? 'Opened in a new tab' : 'Saved in your downloads', 'Print it there on the A6 label printer', again), ...(d.moved ? [dkRow(circle(icon('check')), `${plural(d.moved, 'order')} moved to Shipped`, '', dkBtn('View', 'data-go="#orders/shipped"'))] : [])])),
      left.length ? dkPart(d.stuck.length ? 'To Do' : 'Not Printed', d.stuck.length ? '' : dkHowMany(d.left.length + d.skipped.length), dkLeft(left)) : '',
    ]);
  };
  const dkBeside = (o) => { // asked before the list is drawn, so no row is marked while this shows
    const some = batch.seen ? [] : picked();
    const html = !picks() ? '' : batch.now ? dkPrinting() : some.length ? dkPicked(some) : batch.done && !batch.seen ? dkPrinted(batch.done) : '';
    desk.covered = Boolean(html);
    return html || dkHalf(o);
  };
  const peek = (id) => {
    if (sheet.open) slide.close();
    history.replaceState(null, '', `#orders/${id}`);
    desk.asked = '';
    batch.seen = true;
    render();
    document.querySelector(`.dk-order [data-order="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  };
  const dkOrder = (o) => {
    const s = stage(o);
    const done = { unpaid: 0, toship: 1, shipped: 2, completed: 3, cancelled: 0 }[s];
    const open_ = desk.open === o.id && !(picks() && desk.covered);
    const [awb_, look] = picks() ? awbState(o) : [];
    return `<li class="dk-order${open_ ? ' is-open' : ''}${awb_ ? ' is-pick' : ''}">${awb_ ? tickBox(o) : ''}<img src="${photo(o.items[0]?.id)}" alt="" loading="lazy"><p><button type="button" data-order="${esc(o.id)}"${open_ ? ' aria-current="true"' : ''}>${esc(o.name)}</button><small>${esc(o.id)} · ${clock(o.created_at)}${o.is_test ? ' · Test' : ''}</small></p>
      <p class="dk-stage is-${s} ${look || ''}">${awb_ || (s === 'toship' && B.awbFailed(o) ? 'AWB failed' : s === 'toship' && o.printed_at ? 'Packed' : stages[s])}<span aria-hidden="true">${[1, 2, 3].map((k) => `<i${k <= done ? ' class="is-on"' : ''}></i>`).join('')}</span></p>${isPacker() ? '' : `<strong>${amount(o.total)}</strong>`}</li>`;
  };
  const deskOrderList = () => { // openOrder() comes first, so the right row is marked
    const found = orderResults();
    if (!found.length) return dkNone(filter.day ? `No orders on ${long(noon(filter.day))}.` : 'No orders found.');
    const [some, from] = cut(found);
    return (picks() ? pickBar(found) : '') + dkDays(some, (o) => o.created_at, dkOrder, 'order') + dkPager(from, some.length, found.length);
  };
  const dkOrders = () => {
    const o = openOrder();
    const beside_ = dkBeside(o);
    const week = Array.from({ length: 7 }, (_, i) => isoDay(Date.now() - (6 - i + desk.week * 7) * 864e5));
    const with_ = new Set(all().map((x) => isoDay(x.created_at)));
    return dkMail(o, `${dkHead('Orders', { over: show_(noon(week[6]), { month: 'long', year: 'numeric' }), right: dkBtn('Export', 'data-csv', { i: 'download' }) + (picks() ? '' : dkBtn('Print AWB', 'data-go="#orders/toship"', { i: 'print' })) })}
      <div class="dk-week" role="group" aria-label="Orders of one day"><button type="button" data-week-step="1" aria-label="Day before">${icon('back')}</button>${week.map((d) => `<button type="button" data-day="${d}" aria-pressed="${filter.day === d}" class="${d === today() ? 'is-today' : ''}${!filter.day && d === today() ? ' is-now' : ''}${with_.has(d) ? ' has-orders' : ''}" aria-label="${long(noon(d))}">${show_(noon(d), { weekday: 'short' })}<b>${Number(d.slice(8))}</b></button>`).join('')}<button type="button" data-week-step="-1" aria-label="Next day"${filter.day && filter.day !== today() ? '' : ' disabled'}>${icon('next')}</button></div>
      ${dkChips([['all', 'All', all().length], ...Object.keys(stages).map((id) => [id, stages[id], inStage(id).length])], filter.stage, 'data-stage', 'Name, phone or order')}
      <div id="results">${deskOrderList()}</div>`, beside_);
  };
  const dkPacker = () => {
    const o = openOrder();
    const list_ = (title, some, word_, none) => dkPart(title, `<span>${plural(some.length, word_)}</span>`, some.length ? `<ul class="dk-rows is-packer">${some.map(dkOrder).join('')}</ul>` : dkNone(none));
    return dkMail(o, `${dkHead(`Hi, ${esc(callName(user))}`, { over: long(Date.now()), right: dkBtn('Print AWB', 'data-print-ready', { i: 'print' }) })}${list_('To Ship', inStage('toship'), 'order', 'Nothing to pack right now')}${list_('Shipped Today', sentToday(), 'parcel', 'No parcels yet')}`);
  };
  // One order, beside the list. A packer sees no payment, prices or refund
  const dkPeek = (o) => {
    const s = stage(o);
    const paid = o.status === 'paid';
    const packer = isPacker();
    const act = (label, action, look = '') => dkBtn(label, `data-do="${action}" data-id="${esc(o.id)}"`, { look });
    const main = 'is-main';
    const buttons = {
      unpaid: () => act('Cancel Order', 'cancel') + act(o.reminded_at ? 'Remind Again' : 'Send Reminder', 'remind', main),
      toship: () => (packer ? '' : act('Refund', 'refund')) + (o.printed_at ? '' : act('Mark as Packed', 'printed')) + act('Mark as Shipped', 'shipped', main),
      shipped: () => (packer ? '' : act('Refund', 'refund')) + act('Mark Not Shipped', 'unshipped') + act('Mark as Delivered', 'delivered', main),
      completed: () => (packer ? '' : act('Refund', 'refund')) + act('Mark Not Delivered', 'undelivered') + (packer ? '' : act('View Invoice', 'invoice', main)),
      cancelled: () => (paid ? (refundOpen(o) ? dkBtn('Open the Refund', 'data-go="#finance/refund"') : '') + act('View Invoice', 'invoice', main) : act('Delete from List', 'delete') + act('Restore Order', 'restore', main)),
    }[s]();
    const moments = [['Paid', paid && (o.paid_at || o.created_at)], ['Packed', o.printed_at || Boolean(o.shipped_at)], ['Shipped', o.shipped_at], ['Delivered', o.delivered_at]];
    const track = `<ol class="dk-track">${moments.map(([name, at], i) => `<li${at ? ' class="is-on"' : ''}><i></i><strong>${name}</strong><small>${at === true ? 'Done' : at ? when12(at) : i ? 'Not yet' : o.status === 'failed' ? 'Payment failed' : 'Waiting to pay'}</small></li>`).join('')}</ol>`;
    const reasons = (B.refunds().by[o.id]?.reasons || []).concat(o.cancel_reason || []);
    const back = B.refundedAmount(o);
    const gone = () => `<div class="dk-gone"><strong>${back ? `${amount(back)} was refunded` : 'This order was cancelled'}</strong><p>${reasons.length ? `Reason: ${esc(reasons.join('; '))}` : 'No reason was written'}</p></div>`;
    const ep = B.easyparcel().enabled;
    const failed = B.awbFailed(o);
    const parcel = o.ep_order_no || o.shipped_at ? [esc(B.courierOf(o) || 'EasyParcel'), [awbOf(o) ? `AWB ${esc(awbOf(o))}` : 'Waiting for the AWB', !packer && Number(o.ep_price) ? amount(o.ep_price) : '', o.ep_status ? esc(o.ep_status) : o.shipped_at ? `Sent ${short(o.shipped_at)}` : 'Booked'].filter(Boolean).join(' · ')]
      : ['Not booked yet', s === 'unpaid' ? 'Book it after the buyer has paid' : failed ? esc(o.ep_error || 'The AWB is not ready yet') : ep ? 'Book it and print the AWB' : 'EasyParcel is not connected'];
    const print = o.ep_awb_link ? dkBtn('Print AWB', `target="_blank" rel="noopener" data-awb="${esc(o.id)}"`, { href: esc(o.ep_awb_link), look: o.shipped_at ? '' : main }) : B.canPrint(o) && o.ep_awb ? act('Print AWB', 'print', main) : '';
    const follow = o.ep_tracking_url ? dkBtn('Track', out, { href: esc(o.ep_tracking_url) }) : o.ep_awb && ep ? act('Track', 'track') : '';
    const parcelDo = [s === 'toship' && o.ep_order_no && !o.ep_awb && ep ? act('Get AWB', 'awb', main) : '', B.canBook(o) ? act('Book AWB', 'book', main) : '', print, o.shipped_at ? follow : ''].join('');
    const payTag = tag(back ? 'Refunded' : paid ? 'Paid' : o.status === 'failed' ? 'Payment failed' : 'Not paid yet', back || s === 'cancelled' ? '' : paid ? 'is-green' : o.status === 'failed' ? 'is-red' : 'is-amber');
    const items = dkPart('Items', `<span>${plural(units(o), 'item')}</span>`, `<ul class="dk-items">${o.items.map((x) => `<li><img src="${photo(x.id)}" alt=""><p><strong>${esc(x.name)}</strong><small>${esc(x.size)} · Qty ${x.qty}</small>${(x.parts || []).map((y) => `<small>· ${esc(y.name)}${y.size ? ` (${esc(y.size)})` : ''} × ${y.qty}</small>`).join('')}</p>${packer || !x.price ? '' : `<b>${amount(x.price * x.qty)}</b>`}</li>`).join('')}</ul>${packer ? '' : `<dl class="dk-facts">${o.discount ? dkFact(`Voucher ${esc(o.voucher || '')}`, `−${amount(o.discount)}`) : ''}${dkFact('Postage', o.shipping ? amount(o.shipping) : 'Free')}${o.fee ? dkFact('Payment fee', amount(o.fee)) : ''}${dkFact(s === 'unpaid' ? 'To pay' : 'Total', amount(o.total), 'is-total')}${back ? dkFact('Refunded', `−${amount(back)}`) : ''}${dkFact('Payment', `${paid ? esc(B.methodName(o.chip_method)) : ''} ${payTag}`)}${o.source ? dkFact('Came from', esc(o.source)) : ''}${o.referral ? dkFact('Referral', esc(o.referral)) : ''}</dl>`}`);
    const phone = B.waPhone(o.phone);
    const lines = B.addressLines(o);
    return `<aside class="dk-peek" data-number="${esc(o.id)}" aria-label="Order ${esc(o.id)}"><header><div><div class="dk-title"><h2>${esc(o.id)}</h2>${apStage(o)}</div><p class="dk-sub">${show_(o.created_at, { weekday: 'long' })}, ${day(o.created_at)}, ${clock(o.created_at)}${o.is_test ? ' · Test payment' : ''}</p></div></header><div class="dk-more">
      ${s === 'cancelled' ? gone() : track}${refundOpen(o) ? dkNote('A refund is waiting for this order. See Finance.') : ''}
      ${items}${dkPart('Customer', '', dkRows([dkRow(circle(icon('phone')), esc(o.name), esc(o.phone || 'No phone number'), phone ? dkBtn('WhatsApp', out, { href: `https://wa.me/${phone}` }) : ''), ...(o.email ? [dkRow(circle(icon('mail')), 'Email', esc(o.email), dkCopy(o.email))] : []), dkRow(circle(icon('pin')), 'Address', lines.map(esc).join(', '), dkCopy([o.name, ...lines].join(', '))), ...(o.note ? [dkRow(circle(icon('chat')), 'Note from the buyer', esc(o.note))] : [])]))}
      ${s === 'cancelled' ? '' : dkPart('Shipping', '<span>EasyParcel</span>', dkRows([dkRow(circle(icon('shipping')), ...parcel, parcelDo ? `<span class="dk-pair">${parcelDo}</span>` : '')]))}</div>${buttons ? `<footer>${buttons}</footer>` : ''}</aside>`;
  };

  // Products
  const dkProductTag = (p) => productTag(p).replace('Ready to launch', 'Ready to Launch').replace('Out of stock', 'Out of Stock').replace('Low stock', 'Low Stock');
  const dkLaunch = (p) => (ready(p) ? 'Ready to launch' : p.launch ? `Launch on ${launchDay(p.launch)}` : 'Draft');
  const dkKind = (p) => esc(B.catNames[p.cat] || p.cat);
  const deskProductList = () => {
    const has = words(filter.find);
    const found = productGroup(filter.products).filter((p) => has(p.name, p.slug, B.catNames[p.cat] || '', ...p.options.map((o) => `${o.id} ${o.size}`)));
    if (!found.length) return dkNone('No products found.');
    return `<ul class="dk-cards is-shop">${found.map((p) => { const to = `#products/${esc(p.slug)}`; return `<li><a href="${to}" tabindex="-1" aria-hidden="true"><img src="${esc(p.image)}" alt="" loading="lazy"></a><div><p><a href="${to}"><strong>${esc(p.name)}</strong></a><small>${dkKind(p)}</small></p>${onSale(p) || !isOwner() ? dkBtn(isOwner() ? 'Edit' : 'View', '', { href: to }) : dkBtn('Launch', ready(p) ? `data-launch="${esc(p.slug)}"` : `data-price="${esc(p.slug)}"`)}</div>
      <div><p><strong>${spread(p)}</strong><small>${onSale(p) ? stockText(p) : dkLaunch(p)}</small></p>${dkProductTag(p)}</div></li>`; }).join('')}</ul>`;
  };
  const dkProducts = () => {
    if (!data('products')) return dkHead('Products') + dkWait('products');
    const names = { all: 'All', active: 'Active', draft: 'Draft', low: 'Low Stock', out: 'Out of Stock' };
    const [sale, drafts] = [list().filter(onSale), list().filter((p) => !onSale(p))];
    const next = drafts.find(ready) || drafts.find((p) => p.launch) || drafts[0];
    const low = list().find(isLow);
    const strip = next ? ['products', esc(next.name), dkLaunch(next), dkBtn('View', '', { look: 'is-main', href: `#products/${esc(next.slug)}` })]
      : low ? ['products', esc(low.name), stockText(low), dkBtn('Edit Stock', `data-units="${esc(low.slug)}"`, { look: 'is-main' })] : ['products', 'All products can be ordered', 'Nothing to launch', ''];
    return `${dkHead('Products', { right: isOwner() ? dkBtn('Add Product', 'data-add-product', { look: 'is-main', i: 'add' }) : '' })}
      ${dkHero({ art: 'products', over: 'Your products', title: `${sale.length} on sale${drafts.length ? `, ${plural(drafts.length, 'draft')}` : ''}`, text: sale.length ? `${sale.length < 5 ? and(sale.map((p) => esc(p.name))) : plural(sale.length, 'product')} ${sale.length === 1 ? 'is' : 'are'} in the shop now` : 'Nothing is in the shop now', strip })}
      ${dkChips(Object.keys(names).map((id) => [id, names[id], productGroup(id).length]), filter.products, 'data-products', 'Search products')}
      ${dkPart(filter.products === 'all' ? 'All Products' : names[filter.products], `<span>${plural(productGroup(filter.products).length, 'product')}</span>`, `<div id="results">${deskProductList()}</div>`)}`;
  };
  const dkProductPage = (p) => {
    const soon = !onSale(p);
    const id = esc(p.slug);
    const owner = isOwner();
    const stock = stockRows(p);
    const main = { look: 'is-main' };
    const actions = `${owner ? dkBtn('Edit Details and Photos', `data-details="${id}"`) : ''}${stock.length ? dkBtn('Edit Stock', `data-units="${id}"`, owner ? {} : main) : ''}${owner ? dkBtn(soon ? 'Edit Price and Launch' : 'Edit Price', `data-price="${id}"`, ready(p) ? {} : main) : ''}${owner && ready(p) ? dkBtn('Launch Now', `data-launch="${id}"`, main) : ''}`;
    const launch = dkPart('Launch', '', dkRows([dkRow(circle(icon('send')), p.launch ? `${launchDay(p.launch, { month: 'long' })}, ${clock(p.launch)}` : 'No date yet', `Buyers can order it after ${owner ? 'you press' : 'the owner presses'} Launch`, owner && !ready(p) ? dkBtn('Launch Now', `data-launch="${id}"`) : '')]));
    const inShop = dkPart('In the Shop', '', dkRows([dkRow(circle(icon('globe')), 'Its page on the website', `chezprofessional.com/shop/${id}`, dkBtn('Open', out, { href: `/shop/${encodeURIComponent(p.slug)}` })), ...(owner ? [dkRow(circle(icon('eye')), 'Hide from the shop', 'Buyers cannot order it until you launch it again', dkBtn('Hide', `data-hide="${id}"`))] : [])]));
    const counted = dkPart('Stock', '', stock.length ? dkRows(stock.map((s) => dkRow(circle(icon('products')), s.left === null ? 'Not counted' : `${count(s.left)} units in stock`, `${esc(`${s.name} ${s.size || ''}`.trim())}${s.left === null ? '' : ` · Low at ${s.low ?? LOW}`}`, dkBtn('Edit', `data-units="${id}"`)))) : dkNone('Stock is not counted for this product.'));
    return `${dkHead(esc(p.name), { back: ['#products', 'Products'], tag: dkProductTag(p), sub: `${dkKind(p)} · ${plural(p.options.length, 'size')}`, right: actions })}
      <div class="dk-two is-product"><div><img class="dk-photo" src="${esc(p.image)}" alt="${esc(p.name)}"></div><div>${dkPart('Price', '<span>Shown on the website</span>', `<dl class="dk-facts">${p.options.map((o) => dkFact(esc(o.size || 'Price'), `${o.was ? `<s>${amount(o.was)}</s> ` : ''}<strong>${amount(o.price)}</strong>`, '', o.was ? 'Original price shown crossed out' : '')).join('')}</dl>`)}</div></div>
      ${dkTwo([counted], [soon ? launch : inShop])}`;
  };
  // Add product: three pages
  const dkSeen = () => { const a = adding; const [was, one] = [readRm(a.was), readRm(a.price)]; return `${a.photo ? `<img src="${a.photo}" alt="">` : `<i>${icon('camera')}</i>`}<h3>${esc(a.name) || 'Product name'}</h3><p>${one ? `${was ? `<s>${amount(was)}</s> ` : ''}<strong>${amount(one)}</strong>` : esc(a.size) || 'Size'}</p>${one ? '<span>Buy</span>' : ''}`; };
  const dkAdd = () => {
    if (!data('products')) return dkHead('Add Product', { back: ['#products', 'Products'] }) + dkWait('products');
    const done = desk.added && product(desk.added);
    if (done) {
      return `${dkHead('Now in the Shop', { back: ['#products', 'Products'], sub: `Buyers can order ${esc(done.name)} for ${amount(done.priceFrom)}.`, right: dkBtn('View in Shop', out, { href: `/shop/${encodeURIComponent(done.slug)}` }) + dkBtn('Done', '', { look: 'is-main', href: '#products' }) })}
        <div class="dk-made"><img src="${esc(done.image)}" alt=""><div>${tag('On sale', 'is-green')}<h2>${esc(done.name)}</h2><p><strong>${spread(done)}</strong></p><p>${stockText(done)}</p></div></div>
        ${dkPart('Want More for This Product?', '', dkRows([dkRow(circle(icon('chat')), 'Ask your developer', 'They can add it to the Menu and Homepage, or build its own landing page', contact(`Please help me with my new product: ${done.name}. I would like to add it to the Menu, Homepage or its own landing page.`, 'dk-btn', 'Contact Developer'))]))}`;
    }
    adding ||= newProduct();
    const a = adding;
    const field = (name, label, max) => input(name, label, `maxlength="${max}" autocomplete="off" value="${esc(a[name])}"`);
    const problem = '<p class="co-error" role="alert"></p>';
    const next = '<button class="dk-btn is-main is-big" type="submit">Next</button>';
    const [title, sub, left] = [null,
      ['Add Product', 'It will show on the Shop page.', () => `<form class="dk-form" data-form="add1" novalidate><h3>Product photo</h3><label class="ap-pick">${a.photo ? `<img src="${a.photo}" alt="">` : `<i>${icon('camera')}</i>`}<span><small>Square, 800 × 800 or larger, on a plain background.</small><b>${a.photo ? 'Change Photo' : 'Choose Photo'}</b></span><input type="file" name="file" accept="image/*" aria-label="Product photo"></label>
        <h3>Details</h3><div class="co-fields">${field('name', 'Product name', 80)}${field('size', 'Size, such as 135ml', 40)}<label class="co-field"><select name="cat">${data('products').categories.map((c) => `<option value="${esc(c)}"${c === a.cat ? ' selected' : ''}>${esc(B.catNames[c] || c)}</option>`).join('')}</select><span>Category</span></label></div>${problem}${next}</form>`],
      ['Price and Stock', esc(a.name), () => `<form class="dk-form" data-form="add2" novalidate><h3>Price for 1 unit</h3><div class="ap-box">${rmBox('was', 'Original price', a.was, 'Optional')}${rmBox('price', 'New price', a.price)}</div><h3>Bundles (optional)</h3><div class="ap-box">${rmBox('two', '2 units', a.two)}${rmBox('three', '3 units', a.three)}</div>
        <h3>Stock</h3><div class="ap-box"><label><span>Units in stock<small>Empty: not counted</small></span><span class="ap-rm"><input name="units" inputmode="numeric" maxlength="5" autocomplete="off" value="${esc(a.units)}"></span></label></div>${problem}${next}</form>`],
      ['Check and Publish', 'This is how buyers see it in the Shop.', () => `${dkPart('Where It Shows', '', dkRows([dkRow(circle(icon('shop')), 'Shop page', 'Shown after you publish', tag('Included', 'is-green')), dkRow(circle(icon('globe')), 'Its own page', 'Shown after you publish', tag('Included', 'is-green')), ...[['list', 'Menu'], ['home', 'Homepage']].map(([i, x]) => dkRow(circle(icon(i)), x, 'Added by your developer', tag('Contact developer')))]), 'is-day')}
        <div class="dk-form"><button class="dk-btn is-main is-big" type="button" data-add-save="active">Publish to Shop</button><button class="dk-btn is-big" type="button" data-add-save="draft">Save as Draft</button></div>`]][a.step];
    return `${dkHead(title, { back: a.step === 1 ? ['#products', 'Products'] : undefined, sub, right: `${a.step > 1 ? dkBtn('Back', `data-add-step="${a.step - 1}"`, { i: 'back' }) : ''}<span class="dk-step">${a.step} of 3</span>` })}
      <div class="dk-two is-add"><div>${left()}</div><aside><p class="dk-caps">How buyers see it</p><div class="dk-seen" data-seen>${dkSeen()}</div></aside></div>`;
  };

  // Finance
  const dkFinanceList = () => {
    if (filter.finance === 'withdraw') return dkPart('Withdrawals', '', dkRows([dkRow(circle(`<img src="${IMG}icon-pay-bank.svg" alt="">`), 'Made and listed in CHIP', 'Money is never moved from here', dkBtn('Open CHIP', out, { href: PORTAL }))]));
    if (!data('finance')) return dkWait('finance');
    const asked_ = filter.finance === 'refund' ? data('refunds')?.refunds || [] : [];
    const refunds = asked_.length ? dkPart('Refund Requests', `<span>${asked_.filter((r) => ['open', 'approved'].includes(r.status)).length} open</span>`, dkRows(asked_.slice(0, 30).map((r) => dkRow(circle(esc(initials(r.name))), esc(r.name), `${esc(r.order_id)} · ${short(r.created_at)}`, `${tag(...(refundTags[r.status] || [esc(r.status)]))}<strong class="dk-sum">${amount(r.amount)}</strong>`, `data-refund="${r.id}"`)))) : '';
    const issues = filter.finance === 'all' && data('finance').issues.length ? dkPart('Check These', `<span>${data('finance').issues.length}</span>`, dkRows(data('finance').issues.map((x) => dkRow(circle(icon('low')), esc(x.title), esc(x.text), x.id ? dkBtn('Check with CHIP', `data-issue="${esc(x.id)}"`) : '')))) : '';
    const found = payments(filter.finance);
    if (!found.length) return issues + (refunds || dkNone('No transactions this month.'));
    const [some, from] = cut(found);
    return issues + refunds + dkDays(some, (t) => t.at, (t) => dkRow(circle(`<img src="${IMG}icon-pay-${payIcons(t.method)}.svg" alt="">`), esc(t.order), `${t.name ? esc(t.name) : ''}${t.test ? ' · Test' : ''}`, `<span class="dk-way">${esc(B.methodName(t.method))}<small>${clock(t.at)}</small></span>${tag(...(payTags[t.status] || [esc(t.status)]))}<strong class="dk-sum">${amount(t.amount)}</strong>`, `data-order="${esc(t.order)}"`), 'payment') + dkPager(from, some.length, found.length);
  };
  const dkFinance = () => {
    const f = data('finance');
    const l = links();
    const hide = (text) => (covered ? 'RM ••••' : text);
    const chip = f?.chip?.balance;
    const month = show_(Date.now(), { month: 'short' });
    const size = { withdraw: undefined, refund: Math.max(payments('refund').length, (data('refunds')?.refunds || []).length) };
    return `${dkHead('Finance', { right: dkBtn('This Month', 'data-month', { i: 'history' }) + dkBtn('Export', 'data-csv', { i: 'download' }) })}
      ${dkHero({ art: 'finance', look: 'is-violet', before: `<span class="dk-chip"><img src="${IMG}admin-chip.svg" alt=""><b>CHIP</b></span>`, over: `Available balance <button type="button" data-cover aria-label="${covered ? 'Show' : 'Hide'} the balance" aria-pressed="${covered}">${icon('eye')}</button>`, title: chip ? hide(amount(chip.available)) : '–', text: `CHIP · ${!l.known ? 'Checking' : l.test ? 'Test mode' : 'Live mode'} · ${chip ? 'Ready to withdraw' : f ? 'The balance is shown in CHIP' : 'Loading…'}`, strip: ['finance', 'Withdraw', 'To your bank account, in CHIP', dkBtn('Withdraw', 'data-payout', { look: 'is-white' })] })}
      ${dkFigures([['Pending settlement', chip ? hide(amount(chip.pending)) : '–', 'Not in the balance yet'], [`Received (${month})`, f ? hide(amount(f.current.collected)) : '–', f ? plural(f.current.orders, 'order') : '–'], [`Refund (${month})`, f ? hide(amount(f.current.refunded)) : '–', 'Paid back to buyers'], [`Left (${month})`, f ? hide(amount(f.current.net)) : '–', 'After couriers and refunds']])}
      ${dkChips([['all', 'All'], ['success', 'Success'], ['withdraw', 'Withdraw'], ['refund', 'Refund'], ['failed', 'Failed']].map(([id, name]) => [id, name, id in size ? size[id] : payments(id).length]), filter.finance, 'data-finance')}
      <div id="results">${dkFinanceList()}</div>`;
  };

  // Shipping
  const dkParcelList = (found) => {
    if (!found.length) return dkNone('No parcels yet.');
    const [some, from] = cut(found);
    return `<ul class="dk-rows">${some.map((o) => {
      const s = parcelState(o);
      return `<li><div><input class="ap-tick" type="checkbox" value="${esc(o.id)}" data-tick${ticked.has(o.id) ? ' checked' : ''} aria-label="Select ${esc(o.id)}"><button class="dk-open" type="button" data-order="${esc(o.id)}"><span class="dk-mid"><strong>${esc(o.name)}</strong><small>${esc(o.id)}${s === 'Failed' ? ` · ${esc(o.ep_error || 'The AWB is not ready')}` : ''}</small></span><span class="dk-way">${esc(B.courierOf(o) || 'EasyParcel')}<small>${awbOf(o) ? `AWB ${esc(awbOf(o))}` : o.shipped_at ? `Sent ${short(o.shipped_at)}` : 'Not booked'}</small></span>${tag(s, parcelLooks[s])}${chevron}</button></div></li>`;
    }).join('')}</ul>${dkPager(from, some.length, found.length)}`;
  };
  const dkShipping = () => {
    const d = data('shipments');
    const l = links();
    const list_ = parcels();
    const n = (...some) => list_.filter((o) => some.includes(parcelState(o))).length;
    const wait = toBook();
    const linked_ = !l.known ? 'Checking' : l.parcel ? (l.parcelDemo ? 'Demo' : 'Connected') : 'Not connected';
    const main = { look: 'is-main' };
    const pages_ = {
      courier: () => {
        if (!d) return dkWait('shipments');
        const on_ = d.courierList.filter((c) => c.on);
        return `${dkHero({ art: 'shipping', over: `EasyParcel · ${linked_}`, title: `${plural(d.postage.parcels, 'parcel')} sent`, text: `Postage in the last 30 days: ${amount(d.postage.cost)}`, strip: wait.length ? ['shipping', `${plural(wait.length, 'parcel')} to book`, 'Book the courier for all at once', dkBtn('Book', 'data-shipping-go="pickup"', main)] : ['shipping', 'EasyParcel', l.parcel ? 'Pickup address and credit' : 'Connect it to book couriers', dkBtn('Settings', '', { ...main, href: '#settings/shipping' })] })}
        ${dkFigures([['To book', wait.length, 'Paid, no courier yet'], ['Booked', n('Booked'), 'Waiting for pickup'], ['Shipped', n('Shipped'), 'On the way'], ['Couriers on', `${on_.length} of ${d.courierList.length}`, 'For your parcels']])}
        ${dkPart('Couriers', `<span>${on_.length} on</span>`, dkRows(d.courierList.map((c) => dkRow(`<i class="dk-tile">${mark(c.name)}</i>`, esc(c.name), c.main ? 'Default courier' : c.parcels ? `${plural(c.parcels, 'parcel')} · ${amount(c.cost)} postage` : 'Not used yet', c.main ? tag('Default', 'is-beige') : setMain(c, 'dk-btn') + flip(c.on, esc(c.name), `data-courier="${esc(c.name)}"`))), 'is-two'))}`;
      },
      zones: () => {
        if (!d) return dkWait('shipments');
        const { flat, free } = d.rates;
        return `${dkHero({ art: 'shipping', over: 'Postage for buyers · Active', title: `Postage from ${amount(Math.min(...zones.map(([id]) => flat[id])))}`, text: 'Buyers pay this at Checkout', strip: ['pin', '3 zones', 'All of Malaysia', isOwner() ? dkBtn('Edit Rates', 'data-rates', main) : ''] })}
        ${dkPart('Zones &amp; Rates', '<span>3 zones</span>', `<ul class="dk-boxes">${zones.map(([id, name]) => `<li><h3>${name}</h3><strong>${amount(flat[id])}</strong><small>per order</small><p>Free above: ${free[id] ? amount(free[id]) : 'Not set'}${isOwner() ? dkBtn('Edit', 'data-rates') : ''}</p></li>`).join('')}</ul>`)}`;
      },
      awb: () => `${dkHero({ art: 'shipping', over: 'AWB batch', title: `${plural(list_.length, 'parcel')} in this batch`, text: 'Printed parcels move to Shipped', strip: ['print', ticked.size ? `${ticked.size} selected` : 'Tick the parcels below', 'Then print them together', dkBtn('Print AWB', 'data-print-awb', main)] })}
        ${dkFigures([['Booked', n('Booked'), 'Waiting for pickup'], ['Shipped', n('Shipped'), 'On the way'], ['Delivered', n('Delivered'), 'In the last 14 days'], ['Failed', n('Failed'), 'Book them again']])}
        ${dkPart('Parcels', list_.length ? `<button type="button" data-tick-all>${list_.every((o) => ticked.has(o.id)) ? 'Clear All' : 'Select All'}</button>` : '', `<div id="results">${dkParcelList(list_)}</div>`)}`,
      pickup: () => {
        const s = data('settings')?.easyparcel;
        const from = s?.pickup;
        const can = wait.some(B.canBook);
        return `${dkHero({ art: 'shipping', over: 'Pickup', title: wait.length ? `${plural(wait.length, 'parcel')} to book` : 'No parcels to book', text: wait.length ? 'Tick some, or leave them all unticked to book every one' : 'Paid orders that need a courier show here', strip: ['shipping', 'Schedule pickup', !wait.length ? 'Nothing to book now' : can ? 'Books the courier for them at once' : 'Connect EasyParcel first', dkBtn('Schedule', `data-book-many ${can ? '' : 'disabled'}`, main)] })}
        ${dkTwo(dkPart('Parcels to Book', `<span>${wait.length}</span>`, `<div id="results">${wait.length ? dkParcelList(wait) : dkNone('Paid orders that still need a courier show here.')}</div>`),
    dkPart('Pickup Details', '', s ? dkRows([dkRow(circle(icon('pin')), esc(from.name), esc(`${[from.address1, from.address2].filter(Boolean).join(', ')}, ${from.postcode} ${from.city}`), isOwner() ? dkBtn('Edit', 'data-sender') : ''), dkRow(circle(icon('history')), 'Pickup day', 'Chosen when you book'), dkRow(circle(icon('shipping')), 'Couriers', s.couriers.filter((c) => c.on).map((c) => esc(c.name)).join(', ') || 'None turned on')]) : dkWait('settings')))}`;
      },
    };
    return `${dkHead('Shipping', { right: dkTabs([['courier', 'Courier'], ['zones', 'Zones &amp; Rates'], ['awb', 'AWB Batch'], ['pickup', 'Pickup']], filter.shipping, 'data-shipping') })}${pages_[filter.shipping]()}`;
  };

  // Marketing
  const dkPixelRecords = () => dkPart('What It Records', '<span>Last 7 days</span>', dkRows(Object.entries(events).map(([id, [a, b]]) => { const e = pixelEvents().find((x) => x.name === id); return dkRow('', a, b, `<span class="dk-way">${e && links().pixel ? count(e.d7) : '–'}</span>`); }), 'is-two'));
  const dkSourceBars = (entries, total) => sourceBars(entries, total).replace(/ap-sub|ap-none/, 'dk-none');
  const campaignState = { ACTIVE: ['Active', 'is-green'], IN_PROCESS: ['Starting', 'is-amber'], WITH_ISSUES: ['Issues', 'is-red'], ARCHIVED: ['Archived', ''] };
  const dkCampaigns = (some, none) => (some.length ? dkTable(['Campaign', 'Status', 'Spend', 'Purchases', 'ROAS'], some.map((c) => [esc(c.name), tag(...(campaignState[c.status] || ['Paused', ''])), amount(c.spend), count(c.purchases), c.spend && c.value ? `${(c.value / c.spend).toFixed(1)}x` : '–'])) : dkNone(none));
  const dkMarketing = () => {
    const m = data('marketing');
    const id = links().pixel;
    const got = pixelEvents().reduce((n, e) => n + e.d7, 0);
    const adsReady = Boolean(m?.meta?.adsReady);
    const campaigns = (adsReady && m.ads?.campaigns) || [];
    const noCampaigns = (none) => (!adsReady ? 'Meta Ads is not connected yet.' : m.ads?.error ? `Meta Ads could not be read: ${esc(m.ads.error)}` : none);
    const main = { look: 'is-main' };
    const pages_ = {
      pixel: () => `${dkHero({ art: 'pixel', look: 'is-blue', over: `Meta Pixel · ${id ? 'On' : 'Not set up'}`, title: 'See which ads bring sales', text: 'For Facebook and Instagram ads', strip: id ? ['target', `Pixel ID ${esc(id)}`, `${count(got)} events in the last 7 days`, dkBtn('Events Manager', out, { look: 'is-white', href: `https://business.facebook.com/events_manager2/list/pixel/${encodeURIComponent(id)}` })] : ['target', 'The website is ready for it', 'It starts once your Pixel ID is added', isOwner() ? dkBtn('Add Pixel ID', '', { look: 'is-white', href: '#settings/pixel' }) : dkContact('Please help me set up Meta Pixel on the website.', 'is-white')] })}
        ${dkPart('What Meta Pixel Does', '', dkRows(pixelDoes.map(([i, a, b]) => dkRow(circle(icon(i)), a, b)), 'is-two'))}
        ${dkPixelRecords()}
        ${id ? '' : dkPart('How to Set It Up', '', dkRows([['Find your Pixel ID', 'In Meta Events Manager. Never share your password'], ['Add it in Integrations', 'Settings, Meta Pixel. Your developer can help'], ['Check that events arrive', 'The numbers above start to count'], ['Start your ads', 'Choose Purchase as the goal']].map(([a, b], i) => dkRow(circle(i + 1), a, b)), 'is-two'))}`,
      catalog: () => {
        if (!m) return dkWait('marketing');
        const ads = [['Retarget cart viewers', 'Show items left in the cart', 'AddToCart'], ['Retarget past buyers', 'Suggest buying again to people who bought', 'Purchase'], ['Similar products', 'For people who viewed one product', 'ViewContent']];
        return `${dkHero({ art: 'catalog', look: 'is-blue', over: `Catalogue ads · ${id ? 'Ready' : 'Needs Meta Pixel'}`, title: 'An ad for each buyer', text: 'Meta makes ads from your product list', strip: ['catalog', plural(m.sets.length, 'product set'), id ? 'The pixel is on' : 'Dynamic Ads need Meta Pixel', dkBtn('Open Meta', out, { look: 'is-white', href: 'https://business.facebook.com/commerce' })] })}
          ${dkPart('Product Sets', '', dkRows(m.sets.map((s) => dkRow(`<span class="dk-photos">${s.ids.slice(0, 3).map((x) => `<img src="${photo(x)}" alt="">`).join('')}</span>`, esc(s.name), `${s.auto ? 'Automatic · ' : ''}${plural(s.ids.length, 'product')}`, tag(s.on ? 'In the feed' : 'Off', s.on ? 'is-green' : '')))) + dkNote('Each set is written in the feed as custom_label_0. In Commerce Manager, make a product set with the filter “Custom label 0 contains” and the set name, then use it in catalogue ads.'))}
          ${dkPart('Dynamic Ads', '', dkRows(ads.map(([a, b, e]) => { const n = pixelEvents().find((x) => x.name === e)?.d7; return dkRow(circle(icon('target')), a, b, tag(!id ? 'Pixel off' : n ? 'Ready' : 'No events yet', id && n ? 'is-green' : '')); })) + dkNote('These ads are made and paid for in Ads Manager, never from here.'))}
          ${dkPart('Campaigns Using Catalog', '', dkCampaigns(campaigns.filter((c) => c.catalog), noCampaigns('No campaign uses the catalogue yet.')))}`;
      },
      vouchers: () => {
        if (!m) return dkWait('marketing');
        const active = m.vouchers.filter((v) => v.status === 'Active');
        const add = (k) => m.vouchers.reduce((n, v) => n + v[k], 0);
        return `${dkHero({ art: 'vouchers', over: 'Vouchers', title: 'Discounts for buyers', text: 'Shown at Checkout, one tap to use', strip: ['tag', active.length ? `${plural(active.length, 'voucher')} ${active.length === 1 ? 'is' : 'are'} active` : 'No active voucher', active.length ? `${esc(active[0].code)}, ${voucherText(active[0])}` : 'Create one for your buyers', dkBtn('Create', 'data-voucher-new', main)] })}
          ${dkFigures([['Used', count(add('used')), 'Last 30 days'], ['Orders', count(add('orders')), 'Paid, with a voucher'], ['Sales', amount(add('sales')), 'From those orders']])}
          ${dkPart('Your Vouchers', `<button type="button" data-csv>Export</button>`, m.vouchers.length ? `<ul class="dk-vouchers">${m.vouchers.map((v) => `<li><i>${icon('tag')}</i><p><strong>${esc(v.code)}</strong><small>${voucherText(v)} · ${v.off ? 'Paused' : voucherWhen(v)}${v.limit ? ` · Limit ${count(v.limit)}` : ''}</small></p>${tag(esc(v.status), v.status === 'Active' ? 'is-green' : /schedul/i.test(v.status) ? 'is-amber' : '')}<dl>${[['Used', count(v.used)], ['Orders', count(v.orders)], ['Sales', amount(v.sales)]].map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>${dkBtn('Edit', `data-voucher-edit="${esc(v.code)}" aria-label="Edit ${esc(v.code)}"`)}${dkBtn(v.off ? 'Activate' : 'Pause', `data-voucher-toggle="${esc(v.code)}" aria-label="${v.off ? 'Activate' : 'Pause'} ${esc(v.code)}"`)}</li>`).join('')}</ul>` : dkNone('No vouchers yet.'))}
          ${dkPart('How Vouchers Work', '', dkRows([['tag', 'One voucher per order', 'Buyers cannot use two together'], ['clock', 'Start and end by themselves', 'Set the dates when you create one'], ['customers', 'Usage limit', 'Stops after that many paid orders'], ['list', 'Old orders stay the same', 'Changing a voucher never changes a placed order']].map(([i, a, b]) => dkRow(circle(icon(i)), a, b)), 'is-two'))}`;
      },
      campaigns: () => {
        const s = data('month');
        const select = (name, entries) => `<select data-share="${name}">${entries.map(([value, label]) => `<option value="${esc(value)}"${value === share[name] ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
        const codes = m?.referrals || [];
        return `${dkHero({ art: 'campaigns', over: 'Ads and visitors', title: s?.totals.visitors ? plural(s.totals.visitors, 'visitor') : 'No visitors yet', text: 'In the last 30 days', strip: ['marketing', adsReady ? `${plural(campaigns.length, 'Meta campaign')}` : 'Meta Ads not linked', 'Change ads in Ads Manager', dkBtn('Open', out, { ...main, href: 'https://adsmanager.facebook.com/' })] })}
          ${dkPart('Meta Campaigns', '<span>Last 30 days</span>', m ? dkCampaigns(campaigns, noCampaigns('No campaigns ran in this period.')) : dkWait('marketing'))}
          ${dkTwo(dkPart('Where Visitors Come From', '', dkSourceBars(s?.sources, s?.totals.visitors)), [dkPart('Share Link', '', `<div class="ap-share dk-share"><label>Page${select('page', sharePages())}</label><label>Posted on${select('posted', sharePlaces)}</label><div><input id="share-link" value="${esc(shareLink())}" readonly aria-label="Link to share">${dkCopy(shareLink())}</div></div>${dkNote('Links made here show under their own name in “Where Visitors Come From”.')}`),
      dkPart('Referral Codes', '', codes.length ? dkTable(['Code', 'Orders', 'Sales'], codes.map((r) => [esc(r.code), count(r.orders), amount(r.sales)])) : dkNone('No referral codes used in the last 30 days.'))])}`;
      },
    };
    return `${dkHead('Marketing', { right: dkTabs([['pixel', 'Meta Pixel'], ['catalog', 'Catalog'], ['vouchers', 'Vouchers'], ['campaigns', 'Campaigns']], filter.marketing, 'data-marketing') })}${pages_[filter.marketing]()}`;
  };
  const dkCatalog = () => {
    const c = data('catalog');
    const head = dkHead('Meta Catalog', { right: dkBtn('Open Feed', out, { i: 'globe', href: '/meta-catalog.csv' }) });
    if (!c) return head + dkWait('catalog');
    const t = c.totals;
    const tones = { up: 'is-green', wait: 'is-amber', down: 'is-red' };
    return `${head}
      ${dkHero({ art: 'catalog', look: 'is-blue', over: 'Meta Commerce Catalog', title: `${plural(t.sent, 'product')} in the feed`, text: 'For Facebook and Instagram', strip: ['catalog', c.connected ? 'Connected' : 'Feed ready', `${t.sent} of ${t.all} sent, ${plural(t.errors, 'error')}`, c.connected ? dkBtn('Sync Now', 'data-sync', { look: 'is-white' }) : dkBtn('Copy Link', `data-copy="${esc(c.feedUrl)}"`, { look: 'is-white' })] })}
      ${dkFigures([['Products sent', `${t.sent} of ${t.all}`, 'In the feed now'], ['Errors', t.errors, 'Our own check'], ['Approved by Meta', t.approved === null ? '–' : t.approved, t.approved === null ? 'Meta is not connected' : 'Checked by Meta']])}
      ${dkPart('Product Status', `<span>${plural(c.rows.length, 'product')}</span>`, dkRows(c.rows.map((r) => dkRow(`<img class="dk-thumb" src="${esc(r.image)}" alt="" loading="lazy">`, esc(r.title), `${r.was ? `<s>${amount(r.was)}</s> ` : ''}${amount(r.price)} · ${r.availability === 'in stock' ? 'In stock' : 'Out of stock'}${r.problems.length ? ` · ${esc(r.problems.map((x) => x.text || x).join(', '))}` : ''}`, tag(esc(r.status.text), tones[r.status.tone] || ''))), 'is-two'))}
      ${dkPart('Feed Link', '', dkRows([dkRow(circle(icon('globe')), esc(c.feedUrl.replace(/^https?:\/\//, '')), 'Meta reads it on the schedule set in Commerce Manager', dkCopy(c.feedUrl))]))}`;
  };

  // Analytics: one period for all five tabs
  const dkAnalytics = () => {
    const [, source, adSource] = periods[desk.range];
    const s = data(source);
    const said = desk.range === 'month' ? 'This month' : `Last ${desk.range} days`;
    const days = s?.daily || [];
    const [t, p] = [s?.totals, s?.previous];
    const head = (inside) => `${dkHead('Analytics', { over: `${said}${days.length ? ` · ${short(noon(days[0].day))} – ${short(noon(days[days.length - 1].day))}` : ''}`, right: dkTabs([['sales', 'Sales'], ['visitors', 'Visitors'], ['sources', 'Sources'], ['funnel', 'Funnel'], ['ads', 'Ads']], filter.analytics, 'data-analytics') })}<div class="dk-range">${dkPeriods(desk.range, 'data-desk-range')}</div>${inside}`;
    if (!s) return head(dkWait(source));
    const seen_ = t.visitors;
    const rate = seen_ ? part(t.orders, seen_) : '–';
    const last = [...days].reverse().slice(0, 5);
    const vs = (now, before) => (before ? `${growth(now, before)} vs ${desk.range === 'month' ? 'last month' : 'before'}` : desk.range === 'month' ? 'None last month' : 'None before this');
    const hero = (over, title, text, strip) => dkHero({ art: 'analytics', over, title, text, strip });
    const main = { look: 'is-main' };
    const pages_ = {
      sales: () => {
        const best = days.reduce((a, b) => (b.sales > a.sales ? b : a));
        const months = allDays ? data('history')?.months : null;
        return `${hero('Sales', amount(t.sales), `${plural(t.orders, 'paid order')} · ${said.toLowerCase()}`, ['analytics', best.sales ? `Best day: ${short(noon(best.day))}` : 'No sales yet', best.sales ? amount(best.sales) : 'Paid orders show here', dkBtn('View', '', { ...main, href: '#orders' })])}
          ${dkFigures([['Sales', amount(t.sales), vs(t.sales, p.sales)], ['Orders', count(t.orders), vs(t.orders, p.orders)], ['Average order', amount(t.averageOrder), 'For each order'], ['Conversion', rate, 'Orders per visitor']])}
          ${dkPart('Daily Sales', `<span>${amount(t.sales)}</span>`, chart(days))}
          ${s.breakdown ? dkPart('Sales Breakdown', `<span>${said}</span>`, breakdownList(s.breakdown, 'dk-facts')) : ''}
          ${dkTwo(dkPart('Top Products', '<span>Before vouchers and postage</span>', s.products.length ? dkRows(s.products.slice(0, 5).map((x) => dkRow(`<img class="dk-thumb" src="${photo(x.id)}" alt="">`, esc(x.name), `${esc(x.size)} · ${count(x.qty)} sold`, dkEnd(amount(x.sales)), '', productOf(x.id) ? `#products/${esc(productOf(x.id).slug)}` : ''))) : dkNone('No sales yet.')),
    dkPart('Daily Numbers', `<button type="button" data-all-days>${allDays ? 'Show Five Days' : 'Show All Days'}</button>`, allDays ? (months ? `<div class="ap-months ad-months dk-months">${monthCards(months)}</div>` : dkWait('history')) : dkTable(['Day', 'Visitors', 'Orders', 'Sales'], last.map((d) => [short(noon(d.day)), count(d.visitors), count(d.orders), amount(d.sales)]))))}`;
      },
      visitors: () => {
        const most = Math.max(...days.map((d) => d.visitors), 1);
        const busy_ = Math.max(days.findIndex((d) => d.visitors === most), 0);
        const counted = days.filter((d) => d.visitors).length || 1;
        const views_ = Math.max(s.pages.reduce((n, x) => n + x.count, 0), t.views);
        const text = (d) => `${short(noon(d.day))}: ${plural(d.visitors, 'visitor')}, ${plural(d.views, 'page view')}`;
        const marks = [...new Set([0, 1, 2, 3].map((k) => Math.round(k * (days.length - 1) / 3)))];
        return `${hero('Visitors', seen_ ? plural(seen_, 'visitor') : 'No visitors yet', seen_ ? `${count(t.views)} pages opened` : 'Not counted yet', ['customers', seen_ ? `Busiest day: ${short(noon(days[busy_].day))}` : 'Not counted yet', seen_ ? plural(most, 'visitor') : 'Visits show here', ''])}
          ${dkFigures(seen_ ? [['Visitors', count(seen_), 'Counted once a day'], ['Page views', count(t.views), `${(t.views / seen_).toFixed(1)} per visitor`], ['Average a day', count(Math.round(seen_ / counted)), 'Visitors'], ['Busiest day', short(noon(days[busy_].day)), plural(most, 'visitor')]] : ['Visitors', 'Page views', 'Average a day', 'Busiest day'].map((x) => [x, '–', 'Not counted yet']))}
          ${seen_ ? dkPart('Visitors per Day', `<span>${said}</span>`, `<div class="ap-columns" role="group" aria-label="Visitors per day">${days.map((d, i) => `<button type="button" style="--h:${d.visitors / most * 100}%" class="${i === busy_ ? 'is-most' : ''}" data-tip="${text(d)}" aria-label="${text(d)}"><i></i></button>`).join('')}</div><p class="ap-dates" aria-hidden="true">${marks.map((i) => `<span>${short(noon(days[i].day))}</span>`).join('')}</p>`) : ''}
          ${dkTwo(dkPart('Pages Viewed', `<span>${plural(t.views, 'page view')}</span>`, s.pages.length ? `<ul class="ap-bars is-ranked">${s.pages.map((x, i) => barRow(`<b>${i + 1}</b>`, esc(x.name), `${count(x.count)} · ${part(x.count, views_)}`, x.count / (s.pages[0].count || 1) * 100)).join('')}</ul>` : dkNone('Not counted yet')), dkPart('Latest Days', '', dkTable(['Day', 'Visitors', 'Page views'], last.map((d) => [short(noon(d.day)), count(d.visitors), count(d.views)]))))}`;
      },
      sources: () => {
        const [ring, total] = deviceRing(s.devices);
        const from = s.sources[0];
        return `${hero('Sources', from ? `Most come from ${esc(from.name)}` : 'No visitors yet', from ? `${count(from.count)} of ${plural(seen_, 'visitor')}` : 'Not counted yet', ['phone', `Top device: ${total ? esc(s.devices[0].name) : '–'}`, total ? `${part(s.devices[0].count, total)} of visitors` : 'Not counted yet', dkBtn('Share Link', '', { ...main, href: '#marketing/campaigns' })])}
          ${dkTwo(dkPart('Where Visitors Come From', '', dkSourceBars(s.sources, seen_)), dkPart('Devices', '', ring))}`;
      },
      funnel: () => {
        const steps = funnelSteps(t);
        const lost = [['Before the cart', seen_, t.cartVisitors], ['Before Checkout', t.cartVisitors, t.checkoutVisitors], ['Before paying', t.checkoutVisitors, t.orders]].map(([name, a, b]) => [name, Math.max(a - b, 0), a]);
        const worst = lost.reduce((a, b) => (b[1] > a[1] ? b : a));
        return `${hero('Funnel', seen_ ? `${count(t.orders)} of ${count(seen_)} visits bought` : 'No visits yet', `Conversion rate ${rate}`, ['bag', seen_ ? `Most leave ${worst[0].toLowerCase()}` : 'Not counted yet', seen_ ? `${count(worst[1])} of ${count(worst[2])} visits` : 'Visits show here', ''])}
          ${dkPart('Conversion Funnel', `<span>${said}</span>`, `<ul class="ap-bars is-ranked dk-funnel">${steps.map(([name, n], i) => barRow(`<b>${i + 1}</b>`, name, `${count(n)} · ${part(n, seen_)}`, seen_ ? Math.min(n / seen_ * 100, 100) : 0)).join('')}</ul>`)}
          ${dkPart('Where Buyers Leave', '', `${dkFigures(lost.map(([name, n, of]) => [name, count(n), of ? `${part(n, of)} left here` : 'Not counted yet']))}${dkNote('Visitors are counted once a day. Purchase: paid orders, test payments left out.')}`)}`;
      },
      ads: () => {
        const a = data(adSource);
        if (!a) return dkWait(adSource);
        const times = (n) => (n === null || n === undefined ? '–' : `${n.toFixed(1)}x`);
        const icons_ = { Meta: 'meta', TikTok: 'from-tiktok', Google: 'from-google' };
        return `${hero('Ads', `${whole(a.totals.adSales)} from ads`, `${whole(a.totals.spend)} spent on ads`, ['marketing', a.totals.roas === null ? 'No ad spend yet' : `${times(a.totals.roas)} return on ads`, 'Add what you paid for ads', dkBtn('Add Spend', 'data-spend', main)])}
          ${dkFigures([['Ad spend', whole(a.totals.spend), a.meta.live ? 'Meta and what you entered' : 'What you entered'], ['Sales from ads', whole(a.totals.adSales), 'Matched orders'], ['ROAS', times(a.totals.roas), 'Sales from ads ÷ spend'], ['All sales ÷ spend', times(a.totals.blended), `${whole(a.totals.sales)} total sales`]])}
          ${dkPart('Ad Channels', `<span>${said}</span>`, `${dkTable(['Channel', 'Spend', 'Visitors', 'Orders', 'Sales', 'ROAS'], a.channels.map((c) => [`<img src="${IMG}admin-${icons_[c.name] || 'from-other'}.svg" alt="">${esc(c.name)}`, c.spend ? amount(c.spend) : '–', count(c.visitors), count(c.orders), amount(c.sales), times(c.roas)]))}${dkNote(`Orders are matched to the ad channel the buyer came from. “All sales ÷ spend” counts every paid order. ${a.meta.live ? 'Meta’s spend is read from Meta by itself.' : 'Meta is typed in for now; once the Meta ads key is added it is read by itself.'}`)}`)}
          ${a.entries.length ? dkPart('Spend You Entered', '', dkRows(a.entries.slice(0, 20).map((e) => dkRow('', esc(e.channel), `${e.start === e.end ? day(noon(e.start)) : `${short(noon(e.start))} – ${day(noon(e.end))}`}${e.note ? ` · ${esc(e.note)}` : ''}`, `<strong class="dk-sum">${amount(e.amount)}</strong>${dkBtn('Remove', `data-spend-delete="${e.id}"`)}`)))) : ''}`;
      },
    };
    return head(pages_[filter.analytics]());
  };

  // Customers
  const customerHref = (key) => `#customers/${encodeURIComponent(key)}`;
  const dkCustomerList = () => {
    const has = words(filter.find);
    const found = buyers().filter((c) => (filter.tag === 'All' || c.tag === filter.tag) && has(c.name, c.phone, c.email || '', c.city || ''));
    if (!found.length) return dkNone(filter.tag === 'VIP' && !filter.find ? 'No VIP customers yet.' : 'No customers found.');
    const [some, from] = cut(found);
    return dkRows(some.map((c) => dkRow(circle(esc(initials(c.name))), esc(c.name), `${plural(c.orders, 'order')} · Last ${short(c.last)}`, dkEnd(amount(c.spent), tag(esc(c.tag), customerTags[c.tag])), `data-customer="${esc(c.key)}"`)), 'is-two') + dkPager(from, some.length, found.length);
  };
  const dkCustomers = () => {
    const c = data('customers');
    const head = dkHead('Customers', { right: dkBtn('Export', 'data-csv', { i: 'download' }) });
    if (!c) return head + dkWait('customers');
    const people = buyers();
    const vip = people.filter((x) => x.tag === 'VIP').length;
    return `${head}
      ${dkHero({ art: 'customers', over: 'Your buyers', title: `${plural(people.length, 'customer')}, ${c.summary.repeat} came back`, text: `${plural(people.reduce((n, x) => n + x.orders, 0), 'order')}, ${amount(people.reduce((n, x) => n + x.spent, 0))} spent`, strip: ['star', plural(vip, 'VIP customer'), '3 orders, or RM 300 spent', vip ? dkBtn('View', 'data-tag-go="VIP"', { look: 'is-main' }) : ''] })}
      ${dkChips(['All', ...Object.keys(customerTags)].map((t) => [t, t, people.filter((x) => t === 'All' || x.tag === t).length]), filter.tag, 'data-tag', 'Name, phone or email')}
      ${dkPart(filter.tag === 'All' ? 'All Customers' : filter.tag, '<span>Spent</span>', `<div id="results">${dkCustomerList()}</div>`)}
      ${dkNote('VIP: 3 orders or more, or spent RM 300 or more. New: one order, in the last 30 days.')}`;
  };
  const dkCustomerPage = (c) => {
    const newest = c.recent[0];
    return `${dkHead(esc(c.name), { back: ['#customers', 'Customers'], tag: tag(esc(c.tag), customerTags[c.tag]), sub: `Customer since ${day(c.first)}`, right: c.whatsapp ? dkBtn('WhatsApp Customer', out, { look: 'is-main', href: `https://wa.me/${esc(c.whatsapp)}` }) : '' }).replace('<header class="dk-head"><div>', `<header class="dk-head has-face"><i class="dk-face">${esc(initials(c.name))}</i><div>`)}
      ${dkFigures([['Paid orders', count(c.orders), 'In total'], ['Spent', amount(c.spent), 'Paid orders'], ['Average order', amount(c.orders ? c.spent / c.orders : 0), 'For each order'], ['Last order', short(c.last), newest ? esc(newest.id) : '']])}
      ${dkTwo(dkPart('Recent Orders', `<span>${c.recent.length}</span>`, dkRows(c.recent.map((x) => { const o = find(x.id); return dkRow(o ? `<img class="dk-thumb" src="${photo(o.items[0]?.id)}" alt="">` : circle(icon('orders')), o ? esc([...new Set(o.items.map((y) => y.name))].join(', ')) : esc(x.id), o ? `${esc(x.id)} · ${short(o.created_at)}` : esc(x.stage), dkEnd(amount(x.total), o ? apStage(o) : ''), `data-order="${esc(x.id)}"`); }))),
    [dkPart('Contact', '', dkRows([dkRow(circle(icon('phone')), 'Phone', esc(c.phone || '–'), c.phone ? dkCopy(c.phone) : ''), ...(c.email ? [dkRow(circle(icon('mail')), 'Email', esc(c.email), dkCopy(c.email))] : []), ...(c.city ? [dkRow(circle(icon('pin')), 'City', esc([c.city, c.state].filter(Boolean).join(', ')))] : [])])),
      c.products.length ? dkPart('Buys Most', '', dkRows(c.products.map((x) => dkRow('', esc(x.name), esc(x.size), `<strong class="dk-sum">× ${count(x.qty)}</strong>`)))) : ''])}`;
  };

  // Staff, settings and the account's own pages
  const dkBack = () => (isPacker() ? ['#orders', 'Orders'] : ['#settings', 'Settings']);
  const dkSub = (title, sub, inside, right = '') => dkHead(title, { back: dkBack(), sub, right }) + inside;
  const dkStaff = () => {
    const s = data('staff');
    const head = dkHead('Staff &amp; Roles', { back: dkBack(), right: dkBtn('Add Staff', 'data-staff-new', { look: 'is-main', i: 'add' }) });
    if (!s) return head + dkWait('staff');
    const of = (r) => s.team.filter((p) => p.role === r).length;
    const n = people_(s.team.length + 1);
    return `${head}
      ${dkHero({ art: 'staff', over: 'Your team', title: `${n} in your team`, text: ['1 owner', ...['manager', 'packer'].filter(of).map((r) => plural(of(r), r))].join(', '), strip: ['mail', s.invites.length ? `${plural(s.invites.length, 'invitation')} waiting` : 'No invitation waiting', 'Each person has their own password', s.invites.length ? dkBtn('View', `data-invite="${s.invites[0].id}"`, { look: 'is-main' }) : ''] })}
      ${dkTwo(dkPart('Team', `<span>${n}</span>`, dkRows([dkRow(circle(esc(initials(callName(user))), 'is-main'), `${esc(callName(user))} (you)`, 'Signed in now', roleTag('owner'), '', '#settings/name'), ...s.team.map((p) => dkRow(circle(esc(initials(p.name))), esc(p.name), p.seen_at ? `Last signed in ${moment(p.seen_at)}` : 'Not signed in yet', roleTag(p.role), `data-person="${esc(p.username)}"`))])),
    dkPart('Invitations', `<span>${s.invites.length} waiting</span>`, s.invites.length ? dkRows(s.invites.map((i) => dkRow(circle(esc(initials(i.name))), esc(i.name), waitingText(i), roleTag(i.role), `data-invite="${i.id}"`))) : dkNone('People you invite show here until they join.')))}
      ${dkPart('What Each Role Can Do', '', `<ul class="dk-boxes">${[['owner', 'star'], ['manager', 'analytics'], ['packer', 'products']].map(([r, i]) => `<li>${circle(icon(i))}<h3>${roles[r]}</h3><p>${roleText[r]}</p></li>`).join('')}</ul>`)}`;
  };
  const dkSettings = () => {
    const l = links();
    const line = (i, title, small, href, right = '') => dkRow(circle(icon(i)), title, small, right, '', href);
    return `${dkHead('Settings', { right: dkBtn('Log Out', 'data-logout', { i: 'logout' }) })}
      ${dkHero({ art: 'settings', over: 'Website live', title: 'Chez Professional', text: 'Chez H.H Enterprise', strip: ['globe', 'www.chezprofessional.com', 'Your shop on the internet', dkBtn('Open', out, { look: 'is-main', href: `${SITE}/` })] })}
      ${dkTwo([dkPart('Store', '', dkRows([line('shop', 'Store Profile', 'Company, website and WhatsApp', '#settings/profile'), ...(isOwner() ? [line('customers', 'Staff &amp; Roles', 'Owner only', '#settings/staff')] : []), line('list', 'Audit Log', 'Changes made in the Seller Center', '#settings/log')])),
      dkPart('Domain &amp; SEO', '', dkRows([line('globe', 'Domain', 'chezprofessional.com', '#settings/domain'), line('search', 'SEO', 'Google and shared links', '#settings/seo')])),
      dkPart('More Tools', '', dkRows([dkRow(circle(icon('history')), 'The earlier design', 'Change products from a file, edit product sets, TikTok Pixel, and older reports', dkBtn('Open', 'data-classic'))]))],
    [dkPart('Your Account', '', dkRows([line('user', 'Your Name', esc(callName(user)), '#settings/name'), line('lock', 'Change Password', '8 characters or more', '#settings/password'), ...(isOwner() ? [line('mail', 'Recovery Email', user.email ? esc(user.email) : 'Not set yet', '#settings/email', user.email ? '' : tag('Add', 'is-amber'))] : [])])),
      dkPart('Integrations', '<a href="#settings/integrations">See All</a>', dkRows([line('finance', 'CHIP', 'Payments', '#settings/payments', chipTag(l)), line('shipping', 'EasyParcel', 'Shipping', '#settings/shipping', parcelTag(l)), line('target', 'Meta Pixel', 'Ads', '#settings/pixel', l.pixel ? tag('On', 'is-green') : tag('Not connected'))])),
      dkPart('Notifications', '', dkRows([line('bell', 'Alerts and Emails', 'Email, phone and buyers', '#settings/notifications')]))])}`;
  };
  // A form on the left and a card with a picture on the right
  const dkFormPage = (title, sub, form_, art_, words_) => dkSub(title, sub, `<div class="dk-two is-form"><div>${form_}</div><aside class="dk-card">${dkWaves('')}<img${art_ === 'notifications' ? ' class="is-alone"' : ''} src="${IMG}admin-art-${art_}.svg" alt=""><h2>${words_[0]}</h2><p>${words_[1]}</p></aside></div>`);
  const dkForm = (name, fields, note, button) => `<form class="dk-form" data-form="${name}" novalidate>${fields}<p class="co-error" role="alert"></p><p class="dk-note">${note}</p><button class="dk-btn is-main is-big" type="submit">${button}</button></form>`;
  const dkName = () => dkFormPage('Your Name', 'Your team sees this name', dkForm('name', `<div class="co-fields">${input('name', 'Name', `maxlength="60" autocomplete="name" value="${esc(user.name)}"`)}</div>`, `You still sign in as ${esc(user.username)}.`, 'Save Name'), 'staff', ['One name for your team', 'It shows on Home and in the Audit Log']);
  const dkPassword = () => dkFormPage('Change Password', '8 characters or more', dkForm('password', `<input type="text" name="username" value="${esc(user.username)}" autocomplete="username" hidden><div class="co-fields">${input('current', 'Current password', 'type="password" maxlength="200" autocomplete="current-password"')}${input('next', 'New password', 'type="password" maxlength="200" autocomplete="new-password"')}</div>`, `You are signed in as ${esc(user.username)}. Changing the password signs out your other devices.`, 'Change Password'), 'settings', ['Keep it to yourself', 'Each person signs in with their own password']);
  const dkEmail = () => dkFormPage('Recovery Email', 'For when you forget your password', dkForm('email', `<div class="co-fields">${input('email', 'Recovery email', `type="email" inputmode="email" maxlength="120" autocomplete="email" autocapitalize="none" value="${esc(user.email || '')}"`)}${input('current', 'Current password', 'type="password" maxlength="200" autocomplete="current-password"')}</div>`, `Use an email that only you can open. Staff do not see it.${data('settings') && !data('settings').notify.ready ? ' The email service is not connected yet, so no link can be sent for now.' : ''}`, 'Save Email'), 'notifications', ['A safe way back in', 'The link only goes to this email']);
  const dkProfile = () => dkSub('Store Profile', '', `<div class="dk-store"><i><img src="/admin/dash/logo-bw.png?v=1" alt="" width="60" height="60"></i><p><strong>Chez Professional</strong><small>www.chezprofessional.com</small></p>${dkBtn('Open Website', out, { href: `${SITE}/`, look: 'is-main' })}</div>
    ${dkTwo(dkPart('Company', '', dkRows([dkRow(circle(icon('shop')), 'CHEZ H.H ENTERPRISE', '202003104948 (RA0057637-W)')])), dkPart('Contact', '', dkRows([dkRow(circle(icon('phone')), 'WhatsApp', '+60 11-5950 0464', dkCopy('+60 11-5950 0464'))])))}`);
  const dkLog = () => {
    const log = data('settings')?.audit;
    const line = (x) => dkRow(circle(esc(initials(x.who || 'Owner'))), logText(x), esc(x.who || (x.area === 'login' ? 'Sign in' : 'Owner')), `${x.ok ? '' : tag('Failed', 'is-red')}<span class="dk-way">${dayName(x.at) === 'Earlier' ? when12(x.at) : clock(x.at)}</span>`);
    return dkSub('Audit Log', 'Changes made in the Seller Center', !log ? dkWait('settings') : log.length ? ['Today', 'Yesterday', 'Earlier'].map((w) => { const some = log.filter((x) => dayName(x.at) === w); return some.length ? dkPart(w, `<span>${plural(some.length, 'change')}</span>`, dkRows(some.map(line)), 'is-day') : ''; }).join('') : dkNone('Changes you make here are listed in this log.'));
  };
  const dkChecked = () => (site?.at ? dkNote(`Checked on the website at ${clock(site.at)}, ${day(site.at)}.`) : '');
  const dkDomain = () => {
    checkSite();
    const home = site.pages?.[0].ok;
    const here = location.hostname;
    const live = /(^|\.)chezprofessional\.com$/.test(here);
    return dkSub('Domain', 'The address of your shop', `${dkPart('Status', '', dkRows([dkRow(circle(icon('globe')), esc(live ? 'www.chezprofessional.com' : here), live ? 'Main address' : 'A preview, not the live website', site.at ? (home ? good('Online') : tag('Not reachable', 'is-red')) : tag('Checking…')), dkRow(circle(icon('lock')), 'Secure (HTTPS)', 'Buyers see a lock in the browser', site.at ? (home && location.protocol === 'https:' ? good('On') : poor('Not checked')) : tag('Checking…'))]))}${dkChecked()}`, dkBtn('Open Website', out, { href: `${SITE}/` }));
  };
  const dkSeo = () => {
    checkSite();
    const show_1 = (inside) => dkSub('SEO', 'How Google and shared links show the website', inside);
    if (!site.at) return show_1(dkNone('Checking the website…'));
    const up = site.pages.filter((p) => p.ok);
    if (!up.length) return show_1(dkNone('The website could not be read. Check your internet connection, then try again.'));
    const total = site.pages.length;
    const have = (is) => (is === null ? poor('Not checked') : is ? good('Ready') : poor('Not yet'));
    return show_1(`${dkFigures([['Page titles', `${up.filter((p) => p.title).length}/${total}`, 'Pages with a title'], ['Descriptions', `${up.filter((p) => p.text).length}/${total}`, 'Pages with a description'], ['Shared pictures', `${up.filter((p) => p.image).length}/${total}`, 'For WhatsApp and Facebook'], ['Main address', `${up.filter((p) => p.main).length}/${total}`, 'Set on each page']])}
      ${dkPart('Google Tools', '', dkRows([dkRow(circle(icon('list')), 'Sitemap', 'The list of your pages', have(site.sitemap)), dkRow(circle(icon('globe')), 'Robots file', 'What Google may read', have(site.robots))], 'is-two'))}
      ${dkPart('Preview on Google', '', `<ul class="dk-google">${site.pages.map(seoCard).join('')}</ul>`)}
      ${dkNote('Google may choose other words from the page. Good length: title 15 to 60 letters, description 50 to 160.')}${dkChecked()}`);
  };

  // Integrations
  const dkIntegrations = (now) => {
    const s = data('settings');
    const l = links();
    const main = { look: 'is-main' };
    const logo_ = (i) => `<i class="dk-tile"><img src="${IMG}admin-${i}.svg" alt=""></i>`;
    const pages_ = {
      integrations: () => `${dkHero({ art: 'integrations', over: 'Connected services', title: `${[l.chip && !l.test, l.parcel && !l.parcelDemo, l.pixel].filter(Boolean).length} of 3 connected`, text: 'Payments, shipping and ads', strip: ['chat', 'Need more?', 'Ask your developer', dkContact('I have a question about the integrations.')] })}
        ${dkTwo(dkPart('Services', '', dkRows([dkRow(logo_('chip'), 'CHIP', 'Payments at Checkout', chipTag(l), '', '#settings/payments'), dkRow(logo_('easyparcel'), 'EasyParcel', 'Couriers and AWB', parcelTag(l), '', '#settings/shipping'), dkRow(logo_('meta'), 'Meta Pixel', 'Facebook &amp; Instagram ads', l.pixel ? tag('On', 'is-green') : tag('Not set up'), '', '#settings/pixel')])),
    dkPart('How They Work Together', '', dkRows([['Buyer pays with CHIP', 'The order is marked paid by itself'], ['You book with EasyParcel', 'The AWB and tracking number go into the order'], ['Meta Pixel counts the sale', `Shows which ad brought the buyer.${l.pixel ? '' : ' Not set up yet.'}`]].map(([a, b], i) => dkRow(circle(i + 1), a, b)))))}`,
      payments: () => {
        const c = s.chip;
        const about = { fpx: ['Online banking', 'bank'], duitnow_qr: ['Scan with any bank app', 'qr'], card: ['Visa and Mastercard', 'card'], ewallet: ['Touch ’n Go, GrabPay and more', 'wallet'] };
        const ways = c.options || [];
        const log = (data('finance')?.transactions || []).slice(0, 5);
        return `${dkHero({ art: 'integrations', over: `CHIP · ${c.testMode ? 'Test mode' : 'Live mode'}`, title: c.testMode ? 'Payments are in test mode' : 'Payments are on', text: c.options ? `${ways.filter((o) => o.on).length} of ${ways.length} payment methods at Checkout` : 'CHIP did not answer', strip: ['lock', c.secretSet ? 'Your keys are saved' : 'Keys not added yet', 'Never shown or typed here', dkBtn('Test Connection', 'data-chip-test', main)] })}
          ${dkTwo(dkPart('Payment Methods', '<span>At Checkout</span>', ways.length ? dkRows(ways.map((o) => { const [text, i] = about[o.key] || ['At Checkout', payIcons(o.key)]; return dkRow(circle(`<img src="${IMG}icon-pay-${i}.svg" alt="">`), esc(o.name), text, flip(o.on, esc(o.name), `data-method="${esc(o.key)}"`, isOwner() ? '' : 'disabled')); })) : dkNone('The list comes from CHIP, and CHIP did not answer. Try again in a minute.')),
    [dkPart('Webhook', '', dkRows([dkRow(circle(icon('globe')), 'Webhook URL', esc(HOOK().replace(/^https?:\/\//, '')), dkCopy(HOOK())), dkRow(circle(icon('refresh')), 'Payment updates', 'CHIP tells the store when a buyer has paid', s.sync.lastPaid ? tag(short(s.sync.lastPaid), 'is-green') : tag('Not yet'))])),
      dkPart('Sync Log', '', log.length ? dkRows(log.map((t) => dkRow('', { success: 'Payment received', failed: 'Payment failed', refund: 'Payment refunded' }[t.status] || esc(t.status), `${esc(t.order)} · ${when12(t.at)}`, `<strong class="dk-sum">${amount(t.amount)}</strong>`))) : dkNone('Nothing yet.'))])}`;
      },
      shipping: () => {
        const e = s.easyparcel;
        const p = e.pickup;
        const on_ = e.couriers.filter((c) => c.on);
        const owner = isOwner();
        const strip = l.parcel || !owner ? ['pin', 'Pickup address', 'The courier collects here', owner ? dkBtn('Edit', 'data-sender', main) : ''] : ['shipping', 'Connect EasyParcel', 'To book couriers from here', l.parcelKeys ? dkBtn('Connect', '', { ...main, href: '/api/admin/easyparcel-connect' }) : dkContact('Please help me connect EasyParcel to the store.')];
        return `${dkHero({ art: 'integrations', over: `EasyParcel · ${l.parcel ? (l.parcelDemo ? 'Demo' : 'Connected') : 'Not connected'}`, title: `${on_.length} of ${e.couriers.length} couriers on`, text: `Pickup from ${esc(p.city)}`, strip })}
        ${dkTwo([dkPart('Pickup Address', '', dkRows([dkRow(circle(icon('pin')), esc(p.name), esc(`${[p.address1, p.address2].filter(Boolean).join(', ')}, ${p.postcode} ${p.city}`), owner ? dkBtn('Edit', 'data-sender') : '')])),
      dkPart('Credit', l.parcel ? '<button type="button" data-credit>Refresh</button>' : '', dkRows([dkRow(circle(icon('finance')), l.credit !== null && l.credit !== undefined ? amount(l.credit) : '–', l.parcel ? 'Each AWB is paid from this credit' : 'Shown once EasyParcel is connected', dkBtn('Top Up', out, { href: 'https://app.easyparcel.com/my/en/' }))])),
      dkPart('Booking', '', dkRows([dkRow(circle(icon('shipping')), 'Couriers', 'Choose them in Shipping', tag(`${on_.length} on`, on_.length ? 'is-green' : ''), '', '#shipping'), dkRow(circle(icon('star')), 'Default courier', `${esc(mainCourier()?.name || 'None')}. Booked first`, '', owner ? 'data-main-courier' : ''), dkRow(circle(icon('products')), 'Auto-book AWB', 'Books by itself when an order is paid, from your credit', flip(e.autoBook, 'Auto-book AWB', 'data-auto-book', owner && l.parcel ? '' : 'disabled'))]))],
    [dkPart('Postage at Checkout', owner ? '<button type="button" data-rates>Edit Rates</button>' : '', dkRows([...zones.map(([id, name]) => dkRow(circle(icon('pin')), name, 'Per order', `<strong class="dk-sum">${amount(s.postage.flat[id])}</strong>`)), ...(s.postage.countries.length > 1 ? [dkRow(circle(icon('globe')), 'Other countries', esc(s.postage.countries.slice(1).join(', ')))] : [])])),
      l.parcel && owner ? dkPart('Connection', '', dkRows([dkRow(logo_('easyparcel'), 'EasyParcel', 'Connected to your account', dkBtn('Disconnect', 'data-ep-off'))])) : ''])}`;
      },
      pixel: () => `${dkHero({ art: 'integrations', look: 'is-blue', over: `Meta Pixel · ${l.pixel ? 'On' : 'Not set up'}`, title: l.pixel ? 'The pixel is on the website' : 'Not on the website yet', text: 'For Facebook and Instagram ads', strip: l.pixel ? ['send', 'Check that it works', 'Test events in Events Manager', dkBtn('Test', out, { look: 'is-white', href: `https://business.facebook.com/events_manager2/list/pixel/${encodeURIComponent(l.pixel)}/test_events` })] : ['chat', 'Get it set up', 'Add your Pixel ID below', dkContact('Please help me set up Meta Pixel on the website.', 'is-white')] })}
        ${dkPart('Pixel', '', dkRows([dkRow(circle(icon('target')), 'Pixel ID', esc(l.pixel || 'Not added yet'), isOwner() ? dkBtn(l.pixel ? 'Edit' : 'Add', 'data-pixel-edit') : ''), dkRow(logo_('meta'), 'What Meta Pixel does', 'See the guide in Marketing', '', '', '#marketing/pixel')], 'is-two'))}
        ${dkPixelRecords()}`,
    };
    return `${dkHead('Integrations', { back: dkBack(), right: `<nav class="dk-tabs" aria-label="Integrations">${[['integrations', 'All'], ['payments', 'CHIP'], ['shipping', 'EasyParcel'], ['pixel', 'Meta Pixel']].map(([id, name]) => `<a href="#settings/${id}"${id === now ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>` })}${s ? pages_[now]() : dkWait('settings')}`;
  };

  // Notifications
  const dkNews = () => {
    const entries = newsList();
    const of = (g) => entries.filter((n) => g === 'all' || (newsLook[n.kind]?.[0] || 'updates') === g);
    const fresh = entries.filter((n) => !n.read).length;
    const word_ = { ship: 'View Orders', awb: 'View Order', refund: 'View Refunds', stock: 'Edit Stock', launch: 'Review', paid: 'View Order' };
    const when = (n) => (n.now || !n.at ? 'Today' : dayName(n.at));
    const line = (n) => dkRow(circle(icon(newsLook[n.kind]?.[1] || 'bell'), n.read ? '' : 'is-main'), esc(n.title), esc(n.body || ''), `${n.at ? `<time class="dk-way">${when(n) === 'Earlier' ? short(n.at) : clock(n.at)}</time>` : ''}${dkBtn(word_[n.kind] || 'View', `data-news="${esc(n.mark)}"`)}<i class="dk-new${n.read ? '' : ' is-new'}">${n.read ? '' : '<span class="sr-only">New</span>'}</i>`);
    const found = of(filter.news);
    return `${dkHead('Notifications', { over: fresh ? `${fresh} new` : 'Nothing new', right: (fresh ? dkBtn('Mark All as Read', 'data-news-all', { i: 'check' }) : '') + dkBtn('Alert Settings', '', { i: 'sliders', href: '#settings/notifications' }) })}
      ${dkChips([['all', 'All'], ['orders', 'Orders'], ['stock', 'Stock'], ['updates', 'Updates']].map(([id, name]) => [id, name, of(id).length]), filter.news, 'data-newstab')}
      ${!kept.news?.data ? dkWait('news') : found.length ? ['Today', 'Yesterday', 'Earlier'].map((w) => { const some = found.filter((n) => when(n) === w); return some.length ? dkPart(w, `<span>${plural(some.length, 'alert')}</span>`, dkRows(some.map(line)), 'is-day') : ''; }).join('') : dkNone('You are all caught up. New orders, low stock and launch reminders show here.')}`;
  };
  const dkNotify = () => {
    const s = data('settings');
    if (!s) return dkHead('Notifications', { back: dkBack() }) + dkWait('settings');
    const n = s.notify;
    const { devices } = s.push;
    const mine = devices.find((d) => d.id === B.push.id());
    const denied = B.push.supported && Notification.permission === 'denied';
    const why = !B.push.supported ? 'This browser cannot show notifications. Try Chrome.' : denied ? 'Notifications are blocked. Allow them in this browser’s settings.' : '';
    const lock = isOwner() ? '' : 'disabled';
    const mailOn = Boolean(n.ready && n.to.length);
    const any = devices.length || mailOn;
    const main = { look: 'is-main' };
    const chosen = (way, [id, title]) => `<button class="ap-way" type="button" role="switch" aria-checked="${Boolean(n[way][id])}" aria-label="${title}: ${way === 'alerts' ? 'email' : 'phone'}" data-choose="${way}:${id}" ${lock}>${icon(way === 'alerts' ? 'mail' : 'phone')}</button>`;
    const pages_ = {
      alerts: () => `${dkHero({ art: 'notifications', over: `Alerts to you · ${any ? 'On' : 'Off'}`, title: 'Never miss an order', text: 'By email and on your phone', strip: ['bell', 'Try it now', any ? 'A test alert is sent to you' : 'Add an email or a device first', dkBtn('Send Test', `${devices.length ? 'data-push-test' : 'data-email-test'}${any ? '' : ' disabled'}`, main)] })}
        ${dkTwo(dkPart('Send Me an Alert For', '<span>Email · Phone</span>', dkRows(alertKinds.map((k) => dkRow('', k[1], k[2], `<span class="ap-ways">${chosen('alerts', k)}${chosen('phone', k)}</span>`)))), dkPart('Email Address', '', dkRows([dkRow(circle(icon('mail')), 'Send email alerts to', n.to.length ? esc(n.to.join(', ')) : 'Not added yet', isOwner() ? dkBtn(n.to.length ? 'Edit' : 'Add', 'data-emails-edit') : '')])))}`,
      buyers: () => `${dkHero({ art: 'notifications', over: `Emails to buyers · ${n.ready ? 'Connected' : 'Not connected'}`, title: 'Buyers always know', text: 'Emails go out by themselves', strip: ['mail', 'See how it looks', mailOn ? 'A test email is sent to you' : n.ready ? 'Add your email in Alerts first' : 'Connect the email service first', dkBtn('Send Test', `data-email-test${mailOn ? '' : ' disabled'}`, main)] })}
        ${dkTwo(dkPart('Emails', '', dkRows([['received', 'bag', 'Order received', 'After CHIP confirms the payment'], ['shipped', 'shipping', 'Order shipped', 'When you mark it as shipped']].map(([id, i, a, b]) => dkRow(circle(icon(i)), a, b, flip(n.buyer[id], a, `data-choose="buyer:${id}"`, lock))).concat(dkRow(circle(icon('finance')), 'Payment receipt', 'After every paid order', tag('By CHIP'))))), dkPart('Email Service', '', dkRows([dkRow(circle(icon('send')), 'Resend', n.ready ? 'Sends the emails for your store' : 'Contact your developer to connect it', n.ready ? tag('Connected', 'is-green') : tag('Not connected'))])))}`,
      phone: () => `${dkHero({ art: 'notifications', over: 'Phone alerts', title: 'Orders on your phone', text: 'Even when the Seller Center is closed', strip: ['computer', `This computer: ${mine ? 'On' : 'Off'}`, mine ? 'It gets your alerts' : why || 'Turn it on to get alerts here', mine ? dkBtn('Turn Off', 'data-push-off', main) : dkBtn('Turn On', `data-push-on${why ? ' disabled' : ''}`, main)] })}
        ${dkTwo(dkPart('Add Your iPhone', '<span>iOS 16.4 or newer</span>', dkRows([['Tap Share in Safari', 'Open www.chezprofessional.com/admin on your iPhone first'], ['Choose Add to Home Screen', 'The Chez Admin icon appears on your phone'], ['Open it from the new icon', 'Then turn on notifications in Settings']].map(([a, b], i) => dkRow(circle(i + 1), a, b)))), dkPart('Your Devices', `<span>${devices.length}</span>`, devices.length ? dkRows(devices.map((d) => dkRow(circle(icon(/iPhone|Android/.test(d.label) ? 'phone' : /iPad/.test(d.label) ? 'tablet' : 'computer')), `${esc(d.label || 'Device')}${d === mine ? ' (this one)' : ''}`, d.last_at ? `Last alert ${moment(d.last_at)}` : 'No alerts yet', dkBtn('Remove', `data-device-remove="${esc(d.id)}" aria-label="Remove ${esc(d.label || 'device')}"`)))) : dkNone('No devices yet.')))}`,
    };
    return `${dkHead('Notifications', { back: dkBack(), right: dkTabs([['alerts', 'Alerts'], ['buyers', 'Buyers'], ['phone', 'Phone']], filter.alerts, 'data-alerts') })}${pages_[filter.alerts]()}`;
  };

  // Which page to draw on a wide screen
  const customerOf = (sub) => sub && buyers().find((c) => encodeURIComponent(c.key) === sub);
  const deskView = (id, sub) => {
    if (id === 'orders') return isPacker() ? dkPacker() : dkOrders();
    if (id === 'products') return sub === 'add' && isOwner() ? dkAdd() : sub && product(sub) ? dkProductPage(product(sub)) : dkProducts();
    if (id === 'customers') { const c = customerOf(sub); return c ? dkCustomerPage(c) : dkCustomers(); }
    if (id === 'settings') {
      const page_ = { staff: dkStaff, name: dkName, password: dkPassword, email: dkEmail, profile: dkProfile, log: dkLog, domain: dkDomain, seo: dkSeo, notifications: dkNotify }[sub];
      return page_ ? page_() : ['integrations', 'payments', 'shipping', 'pixel'].includes(sub) ? dkIntegrations(sub) : dkSettings();
    }
    return { home: dkHome, finance: dkFinance, shipping: dkShipping, marketing: dkMarketing, catalog: dkCatalog, analytics: dkAnalytics, notifications: dkNews }[id]();
  };
  // On a wide screen a product and a customer have a page of their own, and an order opens beside the list, not in a panel
  const openPage = (hash) => {
    if (sheet.open) slide.close();
    if (location.hash !== hash) location.hash = hash; else render();
  };

  // ---------- The pages, by what is after # ----------
  const views = {
    home: homePage, orders: ordersPage, products: productsPage, finance: financePage, shipping: shippingPage, marketing: marketingPage, catalog: catalogPage, analytics: analyticsPage, customers: customersPage, notifications: newsPage,
    settings: (sub) => ({ staff: staffPage, name: namePage, password: passwordPage, email: emailPage, profile: profilePage, log: logPage, domain: domainPage, seo: seoPage, notifications: notifyPage }[sub] || (['integrations', 'payments', 'shipping', 'pixel'].includes(sub) ? () => integrationsPage(sub) : settingsPage))(),
  };
  const sections = { home: 'Dashboard', orders: 'Orders', products: 'Products', shipping: 'Shipping', finance: 'Finance', marketing: 'Marketing', catalog: 'Meta Catalog', analytics: 'Analytics', customers: 'Customers', settings: 'Settings', notifications: 'Notifications' };
  // #orders/toship and the like choose a tab of the page once, when the address is opened
  const tabOfPage = { orders: ['stage', Object.keys(stages)], products: ['products', ['active', 'draft', 'out', 'low']], finance: ['finance', ['withdraw', 'success', 'failed', 'refund']], shipping: ['shipping', ['courier', 'zones', 'awb', 'pickup']], marketing: ['marketing', ['pixel', 'catalog', 'vouchers', 'campaigns']], analytics: ['analytics', ['sales', 'visitors', 'sources', 'funnel', 'ads']] };

  // ---------- Panels that come up from the bottom ----------
  let sheet, slide, sheetBody;
  const show = (html) => {
    sheetBody.innerHTML = html;
    if (!sheet.classList.contains('is-open')) slide.open(); else { sheetBody.scrollTop = 0; $('#sheet-title', sheetBody)?.focus({ preventScroll: true }); }
  };
  const top = (title) => `<div class="ap-title"><button type="button" data-close aria-label="Close">${icon('close')}</button><h2 id="sheet-title" tabindex="-1">${title}</h2></div>`;
  // Reached from another panel: the round button goes back to it
  // On a wide screen an order and a product are pages, so a panel over them only closes
  const backTop = (title, attr) => (wide.matches && /^data-(order|product)=/.test(attr) ? top(title) : `<div class="ap-title"><button type="button" ${attr} aria-label="Back">${icon('back')}</button><h2 id="sheet-title" tabindex="-1">${title}</h2></div>`);
  const groupName = (text, small = '') => `<h3 class="ap-group-name">${text}${small ? `<small>${small}</small>` : ''}</h3>`;
  const box = (entries) => `<dl class="ap-box">${entries.filter(Boolean).map(([k, v, small]) => `<div><dt>${k}${small ? `<small>${small}</small>` : ''}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const problemLine = '<p class="co-error" role="alert"></p>';
  // A question before something that cannot be taken back. Answers true or false
  let answering = null;
  const ask = (title, text, yes) => new Promise((then) => {
    answering = then;
    const q = document.createElement('dialog');
    q.className = 'ap-question';
    q.innerHTML = `<div class="ap-ask"><h2>${title}</h2><p>${text}</p><div><button type="button" value="no">Cancel</button><button type="button" value="yes">${yes}</button></div></div>`;
    $('#phone').append(q);
    const done = (answer) => { q.close(); q.remove(); answering = null; then(answer); };
    q.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) done(b.value === 'yes'); else if (e.target === q) done(false); });
    q.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
    q.showModal();
  });

  // ---------- An order ----------
  const showOrder = (id) => {
    const o = find(id);
    if (!o) { toast('Order not found'); return; }
    if (wide.matches) { if (where()[0] === 'orders') peek(id); else openPage(`#orders/${id}`); return; }
    const s = stage(o);
    const phone = B.waPhone(o.phone);
    const paid = o.status === 'paid';
    const back = B.refundedAmount(o);
    const reasons = (B.refunds().by[o.id]?.reasons || []).concat(o.cancel_reason || []);
    const courier = B.courierOf(o);
    const items = o.items.map((l) => `<li><span class="ap-item"><img class="ap-photo" src="${photo(l.id)}" alt=""><p><strong>${esc(l.name)}</strong><small>${esc(l.size)}</small>${(l.parts || []).map((p) => `<small>· ${esc(p.name)}${p.size ? ` (${esc(p.size)})` : ''} × ${p.qty}</small>`).join('')}</p></span><strong>× ${l.qty}</strong></li>`).join('');
    const act = (label, attr, look = 'is-line') => `<button class="co-button ${look}" type="button" ${attr}>${label}</button>`;
    const go = (action) => `data-do="${action}" data-id="${esc(o.id)}"`;
    const print = o.ep_awb_link ? `<a class="co-button" href="${esc(o.ep_awb_link)}" target="_blank" rel="noopener" data-awb="${esc(o.id)}">Print AWB</a>` : B.canPrint(o) ? act('Get and print AWB', go('print'), '') : '';
    const track = o.ep_tracking_url ? `<a class="co-button is-line" href="${esc(o.ep_tracking_url)}" target="_blank" rel="noopener">Track parcel</a>` : o.ep_awb && B.easyparcel().enabled ? act('Track parcel', go('track')) : '';
    const more = {
      unpaid: () => `${act(o.reminded_at ? 'Remind again' : 'Send reminder', go('remind'), '')}${act('Cancel order', go('cancel'))}`,
      toship: () => `${o.ep_order_no && !o.ep_awb && B.easyparcel().enabled ? act('Get AWB', go('awb'), '') : print}${B.canBook(o) ? act('Book courier', go('book'), print ? 'is-line' : '') : ''}${o.printed_at ? '' : act('Mark as packed', go('printed'))}${act('Mark as shipped', go('shipped'))}${isPacker() ? '' : act('Refund', go('refund'))}`,
      shipped: () => `${act('Mark as delivered', go('delivered'), '')}${track}${print.replace('co-button"', 'co-button is-line"')}${act('Mark not shipped', go('unshipped'))}${isPacker() ? '' : act('Refund', go('refund'))}`,
      completed: () => `${isPacker() ? '' : act('View invoice', go('invoice'), '')}${track}${isPacker() ? '' : act('Refund', go('refund'))}${act('Mark not delivered', go('undelivered'))}`,
      cancelled: () => (paid ? `${act('View invoice', go('invoice'), '')}${refundOpen(o) ? act('Open the refund', 'data-go="#finance/refund"') : ''}` : `${act('Restore order', go('restore'), '')}${act('Delete from list', go('delete'))}`),
    }[s]();
    show(`${top(esc(o.id))}<div class="ap-item">${circle(esc(initials(o.name)))}<p><strong>${esc(o.name)}</strong><small>${day(o.created_at)}, ${clock(o.created_at)}${o.is_test ? ' · Test payment' : ''}</small></p>${apStage(o)}</div>
      ${o.note ? `<div class="ap-tip" style="margin:0;justify-items:start"><p><b>Note from the buyer</b><br>${esc(o.note)}</p></div>` : ''}
      ${refundOpen(o) ? '<p class="ap-words">A refund is waiting for this order. See Finance.</p>' : ''}
      ${groupName('Items')}<ul class="ap-box">${items}</ul>
      ${groupName('Send to')}<ul class="ap-box"><li><span>${B.addressLines(o).map(esc).join('<br>')}</span></li>${o.phone ? `<li><span>${esc(o.phone)}</span>${phone ? `<a class="ap-small" href="https://wa.me/${phone}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</li>` : ''}${o.email ? `<li><span style="overflow-wrap:anywhere">${esc(o.email)}</span></li>` : ''}</ul>
      ${s === 'unpaid' ? '' : `${groupName('Parcel')}${box([['Courier', esc(courier || 'Not booked')], ['AWB', esc(o.ep_awb || '-')], o.printed_at && ['Packed', moment(o.printed_at)], o.shipped_at && ['Shipped', moment(o.shipped_at)], o.delivered_at && ['Delivered', moment(o.delivered_at)], o.ep_status && ['Status', esc(o.ep_status)]])}${B.awbFailed(o) ? `<p class="co-error">${esc(o.ep_error || 'The AWB is not ready yet. Try Get AWB in a few minutes.')}</p>` : ''}`}
      ${isPacker() ? '' : `${groupName('Payment')}${box([['Products', amount(o.subtotal)], o.discount && [`Voucher ${esc(o.voucher || '')}`, `− ${amount(o.discount)}`], ['Postage', amount(o.shipping)], o.fee && ['Payment fee', amount(o.fee)], ['Total', `<strong>${amount(o.total)}</strong>`], back && ['Refunded', `− ${amount(back)}`], paid && ['Paid with', esc(B.methodName(o.chip_method))], paid && ['Paid', moment(o.paid_at || o.created_at)], o.reminded_at && !paid && ['Reminder sent', moment(o.reminded_at)], o.referral && ['Referral', esc(o.referral)], o.source && ['Came from', esc(o.source)]])}`}
      ${s === 'cancelled' && reasons.length ? `<p class="ap-words">Reason: ${esc(reasons.join('; '))}</p>` : ''}
      <div data-ship></div>${problemLine}<div class="ad-foot">${more}</div>`);
    sheetBody.dataset.now = `order:${o.id}`;
  };
  const showRefundForm = (o) => show(`${backTop('Refund', `data-order="${esc(o.id)}"`)}<form data-form="refund" data-id="${esc(o.id)}" novalidate>${groupName(`${esc(o.id)} · ${esc(o.name)}`)}<div class="ap-box">${rmBox('amount', 'Amount', sen2(o.total - B.refundedAmount(o)), `Paid ${amount(o.total)}`)}</div>
      <div class="co-fields">${input('reason', 'Reason (optional)', 'maxlength="300" autocomplete="off"')}</div>${problemLine}<p class="ap-words">This only writes the refund down. Send the money back in CHIP, then mark it as refunded in Finance.</p><div class="ad-foot"><button class="co-button" type="submit">Save refund</button></div></form>`);
  const showCancelForm = (o) => show(`${backTop('Cancel order', `data-order="${esc(o.id)}"`)}<form data-form="cancel" data-id="${esc(o.id)}" novalidate><p class="ap-words">${esc(o.id)} from ${esc(o.name)} is not paid. You can restore it later. If CHIP reports a payment, it becomes paid again.</p><div class="co-fields">${input('reason', 'Reason (optional)', 'maxlength="300" autocomplete="off"')}</div>${problemLine}<div class="ad-foot"><button class="co-button" type="submit">Cancel this order</button></div></form>`);
  const showRefund = (id) => {
    const r = (data('refunds')?.refunds || []).find((x) => String(x.id) === String(id));
    if (!r) return;
    const step = (status, label, look = 'is-line') => (r.status === status ? '' : `<button class="co-button ${look}" type="button" data-refund-to="${status}" data-id="${r.id}">${label}</button>`);
    show(`${top('Refund')}${box([['Order', esc(r.order_id)], ['Customer', esc(r.name)], ['Amount', `<strong>${amount(r.amount)}</strong>`, `Paid ${amount(r.order_total)}`], ['Status', tag(...(refundTags[r.status] || [esc(r.status)]))], ['Asked', moment(r.created_at)], r.reason && ['Reason', esc(r.reason)]])}${problemLine}
      <p class="ap-words">Send the money back in CHIP first, then press Mark as refunded.</p><div class="ad-foot">${step('refunded', 'Mark as refunded', '')}<a class="co-button is-line" href="${PORTAL}" target="_blank" rel="noopener noreferrer">Open CHIP</a>${r.status === 'open' ? step('approved', 'Approve') : ''}${step('rejected', 'Reject')}<button class="co-link" type="button" data-order="${esc(r.order_id)}">See the order</button></div>`);
  };

  // ---------- Finance panels ----------
  const showPayout = () => show(`${top('Withdraw')}<p class="ap-words">Your balance is kept by CHIP. Withdraw it to your bank account in CHIP’s own website; money is never moved from here.</p>${data('finance')?.chip ? box([['Ready to withdraw', `<strong>${amount(data('finance').chip.balance.available)}</strong>`]]) : ''}<div class="ad-foot"><a class="co-button" href="${PORTAL}" target="_blank" rel="noopener noreferrer">Open CHIP</a><button class="co-button is-line" type="button" data-close>Close</button></div>`);
  const showMonth = () => {
    const f = data('finance');
    if (!f) return;
    const c = f.current;
    show(`${top(show_(noon(`${f.month}-15`), { month: 'long', year: 'numeric' }))}${box([['Products sold', amount(c.products), plural(c.orders, 'order')], c.discounts && ['Voucher discounts', `− ${amount(c.discounts)}`], ['Postage from buyers', amount(c.postage)], ['Received', `<strong>${amount(c.collected)}</strong>`], ['Couriers', `− ${amount(c.courier)}`, plural(c.parcels, 'parcel')], ['Refunded', `− ${amount(c.refunded)}`], ['Left', `<strong>${amount(c.net)}</strong>`, 'Before CHIP’s own fees']])}
      ${groupName('Month by month')}${box(f.history.map((m) => [show_(noon(`${m.month}-15`), { month: 'long', year: 'numeric' }), amount(m.collected), plural(m.orders, 'order')]))}`);
  };

  // ---------- A product: price, stock and launch ----------
  const productTop = (p, label = productTag(p)) => `<div class="ap-item"><img class="ap-photo" src="${esc(p.image)}" alt=""><p><strong>${esc(p.name)}</strong><small>${esc(B.catNames[p.cat] || p.cat)}</small></p>${label}</div>`;
  const stockRows = (p) => p.stockKeys.map((k) => (data('products').stock || []).find((s) => s.key === k)).filter(Boolean);
  const showProduct = (slug) => {
    const p = product(slug);
    if (!p) { toast('Product not found'); return; }
    if (wide.matches) { openPage(`#products/${slug}`); return; }
    const soon = !onSale(p);
    const owner = isOwner();
    const stock = stockRows(p);
    show(`${top('Product')}${productTop(p)}
      ${groupName('Price')}<dl class="ap-box">${p.options.map((o) => `<div><dt>${esc(o.size)}${o.was ? '<small>Original price shown crossed out</small>' : ''}</dt><dd>${o.was ? `<s>${amount(o.was)}</s><br>` : ''}<strong>${amount(o.price)}</strong></dd></div>`).join('')}</dl>
      ${soon ? groupName('Launch') + box([['Date and time', p.launch ? `${launchDay(p.launch)}, ${clock(p.launch)}` : 'Not set']]) : ''}
      ${stock.length && !ready(p) ? groupName('Stock') + box(stock.map((s) => [stock.length > 1 ? esc(s.name) : 'Units in stock', s.left === null ? 'Not counted' : count(s.left), stock.length > 1 ? esc(s.size) : ''])) : ''}
      ${soon ? `<p class="ap-words">Not on sale yet. Buyers can order it after ${owner ? 'you press' : 'the owner presses'} Launch.</p>` : ''}
      <div class="ad-foot">${owner ? (ready(p) ? `<button class="co-button" type="button" data-launch="${esc(slug)}">Launch now</button><button class="co-button is-line" type="button" data-price="${esc(slug)}">Edit price or date</button>` : `<button class="co-button" type="button" data-price="${esc(slug)}">${soon ? 'Edit price and launch' : 'Edit price'}</button>`) : ''}
        ${stock.length ? `<button class="co-button ${owner ? 'is-line' : ''}" type="button" data-units="${esc(slug)}">Edit stock</button>` : ''}
        ${owner ? `<button class="co-button is-line" type="button" data-details="${esc(slug)}">Edit details and photos</button>${soon ? (ready(p) ? '' : `<button class="co-link" type="button" data-launch="${esc(slug)}">Launch now</button>`) : `<button class="co-link" type="button" data-hide="${esc(slug)}">Hide from the shop</button>`}` : ''}</div>`);
  };
  const showStock = (slug) => {
    const p = product(slug);
    const stock = stockRows(p);
    show(`${backTop('Edit stock', `data-product="${esc(slug)}"`)}${productTop(p)}<form data-form="stock" data-id="${esc(slug)}" novalidate>
      ${stock.map((s) => `${groupName(esc(`${s.name} ${s.size || ''}`.trim()))}<div class="ap-box"><label><span>Units in stock<small>Empty: not counted</small></span><span class="ap-rm"><input name="left:${esc(s.key)}" inputmode="numeric" maxlength="6" autocomplete="off" value="${s.left ?? ''}"></span></label><label><span>Low at<small>You get a reminder at this number</small></span><span class="ap-rm"><input name="low:${esc(s.key)}" inputmode="numeric" maxlength="5" autocomplete="off" value="${s.low ?? LOW}"></span></label></div>`).join('')}${problemLine}
      <p class="ap-words">Each paid order takes its units off this number. Bottles inside a set count too. At 0 the product shows as out of stock.</p><div class="ad-foot"><button class="co-button" type="submit">Save stock</button></div></form>`);
  };
  let pricing = null; // what is in the price form, kept while the date is being chosen: { slug, options: [{ id, was, price }], launch }
  const sen2 = (v) => (v === undefined || v === null ? '' : (v / 100).toFixed(2));
  const rmBox = (name, label, value, small = '') => `<label><span>${label}${small ? `<small>${small}</small>` : ''}</span><span class="ap-rm">RM<input name="${name}" inputmode="decimal" maxlength="8" autocomplete="off" value="${esc(value)}"></span></label>`;
  const readRm = (v, least = 100) => { const t = String(v).trim().replace(/,(\d{1,2})$/, '.$1').replace(/,/g, ''); const n = /^\d{1,5}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : -1; return n >= least ? n : null; };
  const wrongPrice = (o) => { // [the field that is wrong, why], or null
    const price = readRm(o.price);
    if (price === null) return ['price', 'Enter the new price in RM, such as 39 or 39.90.'];
    if (!o.was.trim()) return null;
    const was = readRm(o.was);
    if (was === null) return ['was', 'Enter the original price in RM, or leave it empty.'];
    return price >= was ? ['price', 'New price must be lower than the original price.'] : null;
  };
  const onWebsite = (o) => {
    if (wrongPrice(o)) return '<small>Fix the new price to see the preview</small>';
    const [was, price] = [readRm(o.was), readRm(o.price)];
    return `${was ? `<s>${amount(was)}</s>` : ''}<strong>${amount(price)}</strong>${was ? tag(`-${Math.round((1 - price / was) * 100)}%`, 'is-main') : ''}`;
  };
  const showPrice = (slug) => {
    const p = product(slug);
    if (pricing?.slug !== slug) pricing = { slug, options: p.options.map((o) => ({ id: o.id, was: sen2(o.was), price: sen2(o.price) })), launch: p.launch || null };
    const v = pricing;
    const soon = !onSale(p);
    show(`${backTop(soon ? 'Edit price and launch' : 'Edit price', `data-product="${esc(slug)}"`)}${productTop(p)}<form data-form="price" data-id="${esc(slug)}" novalidate>
      ${p.options.map((o, i) => `${groupName(esc(o.size))}<div class="ap-box">${rmBox(`was:${i}`, 'Original price', v.options[i].was)}${rmBox(`price:${i}`, 'New price', v.options[i].price)}<div class="ap-now"><span>On the website</span><p data-now="${i}">${onWebsite(v.options[i])}</p></div></div>`).join('')}
      ${problemLine}
      ${soon ? `${groupName('Launch')}<div class="ap-box"><button type="button" data-launch-date>Date<b class="ap-value">${v.launch ? launchDay(v.launch) : 'Choose'}</b></button><button type="button" data-launch-date>Time<b class="ap-value">${v.launch ? clock(v.launch) : 'Choose'}</b></button></div>
      <p class="ap-words">Notifications reminds you at this time. It is sold only after you press Launch.</p>` : ''}
      <div class="ad-foot"><button class="co-button" type="submit">${soon ? (v.launch ? 'Save and schedule' : 'Save') : 'Save price'}</button></div></form>`);
  };
  let picking = null; // the calendar: the month shown, the day and the time, in Malaysia
  const showLaunchDate = (fresh = true) => {
    const { slug, launch } = pricing;
    const now = inMalaysia(Date.now());
    if (fresh) {
      const at = launch ? inMalaysia(launch) : null;
      const from = at && at > now ? at : now;
      picking = { y: from.getUTCFullYear(), m: from.getUTCMonth(), day: at ? at.toISOString().slice(0, 10) : '', time: at ? at.toISOString().slice(11, 16) : '10:00' };
    }
    const { y, m } = picking;
    const start = new Date(Date.UTC(y, m, 1));
    const month = start.toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'long' });
    const iso = (d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
    const ahead = (y - now.getUTCFullYear()) * 12 + m - now.getUTCMonth();
    show(`${backTop('Launch date', `data-price="${esc(slug)}"`)}<div class="ap-cal"><header><strong>${month} ${y}</strong><button type="button" data-month-step="-1" aria-label="Month before"${ahead <= 0 ? ' disabled' : ''}>${icon('back')}</button><button type="button" data-month-step="1" aria-label="Next month"${ahead >= 22 ? ' disabled' : ''}>${icon('next')}</button></header>
      <div aria-hidden="true">${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div>${'<i></i>'.repeat(start.getUTCDay())}${Array.from({ length: new Date(Date.UTC(y, m + 1, 0)).getUTCDate() }, (_, i) => `<button type="button" data-pick="${iso(i + 1)}" aria-pressed="${iso(i + 1) === picking.day}"${iso(i + 1) < today() ? ' disabled' : ''} aria-label="${i + 1} ${month}">${i + 1}</button>`).join('')}</div></div>
      <div class="ap-box"><label>Time<input class="ap-time" type="time" name="launch-time" value="${picking.time}" required></label></div>
      <p class="ap-words" data-picked>${pickedText()}</p><div class="ad-foot"><button class="co-button" type="button" data-picked-done${picking.day ? '' : ' disabled'}>Done</button>${launch ? '<button class="co-link" type="button" data-picked-none>Remove the date</button>' : ''}</div>`);
  };
  const pickedIso = () => (picking.day && picking.time ? new Date(`${picking.day}T${picking.time}:00+08:00`).toISOString() : null);
  function pickedText() { const iso = pickedIso(); return iso ? `${show_(iso, { weekday: 'long' })}, ${launchDay(iso, { month: 'long' })} at ${clock(iso)}, Malaysia time.` : 'Choose a day.'; }
  const askLaunch = (slug) => {
    const p = product(slug);
    show(`<div class="ap-ask"><h2 id="sheet-title" tabindex="-1">Launch ${esc(p.name)} now?</h2><p>Buyers can order it on chezprofessional.com straight away for ${spread(p)}.</p><div><button type="button" ${wide.matches ? 'data-close' : `data-product="${esc(slug)}"`}>Not yet</button><button type="button" data-launch-yes="${esc(slug)}">Launch</button></div></div>`);
  };

  // ---------- Add product: the owner, in three steps ----------
  let adding = null;
  const newProduct = () => ({ step: 1, name: '', size: '', cat: 'other', was: '', price: '', was2: '', two: '', was3: '', three: '', units: '', photo: '' });
  const showAdd = (step = adding?.step || 1) => {
    adding ||= newProduct();
    adding.step = step;
    if (wide.matches) { render(); toTop(); $('#view h1')?.focus({ preventScroll: true }); return; } // a page of its own
    const a = adding;
    const head = (title, words_) => `<div class="ap-stepper"><button type="button" ${step === 1 ? 'data-close' : `data-add-step="${step - 1}"`} aria-label="${step === 1 ? 'Close' : 'Back'}">${icon(step === 1 ? 'close' : 'back')}</button><span aria-hidden="true">${[1, 2, 3].map((n) => `<i${n <= step ? ' class="is-on"' : ''}></i>`).join('')}</span><small>${step} of 3</small></div>
      <div class="ap-bigtitle"><h2 id="sheet-title" tabindex="-1">${title}</h2>${words_ ? `<p>${words_}</p>` : ''}</div>`;
    const field = (name, label, max) => input(name, label, `maxlength="${max}" autocomplete="off" value="${esc(a[name])}"`);
    show([, () => `${head('Add product', 'It will show on the Shop page.')}<form data-form="add1" novalidate>
      <label class="ap-pick">${a.photo ? `<img src="${a.photo}" alt="">` : `<i>${icon('camera')}</i>`}<span><strong>Product photo</strong><small>Square, 800 × 800 or larger, on a plain background.</small><b>${a.photo ? 'Change photo' : 'Choose photo'}</b></span><input type="file" name="file" accept="image/*" aria-label="Product photo"></label>
      ${groupName('Details')}<div class="co-fields">${field('name', 'Product name', 80)}${field('size', 'Size, such as 135ml', 40)}<label class="co-field"><select name="cat">${data('products').categories.map((c) => `<option value="${esc(c)}"${c === a.cat ? ' selected' : ''}>${esc(B.catNames[c] || c)}</option>`).join('')}</select><span>Category</span></label></div>${problemLine}
      <p class="ap-words">Buyers see the name, photo and price on the Shop page.</p><div class="ad-foot"><button class="co-button" type="submit">Next</button></div></form>`,
    () => `${head('Price and stock', '')}<form data-form="add2" novalidate>
      ${groupName('Price for 1 unit')}<div class="ap-box">${rmBox('was', 'Original price', a.was, 'Optional')}${rmBox('price', 'New price', a.price)}</div>
      ${groupName('Bundles', 'Optional')}<div class="ap-box">${rmBox('two', '2 units', a.two)}${rmBox('three', '3 units', a.three)}</div>
      ${groupName('Stock')}<div class="ap-box"><label><span>Units in stock<small>Empty: not counted</small></span><span class="ap-rm"><input name="units" inputmode="numeric" maxlength="5" autocomplete="off" value="${esc(a.units)}"></span></label></div>
      ${groupName('On the website')}<div class="ap-box"><div class="ap-now"><p data-now="add">${a.price ? onWebsite(a) : '<small>Enter the prices to see the preview</small>'}</p></div></div>${problemLine}
      <div class="ad-foot"><button class="co-button" type="submit">Next</button></div></form>`,
    () => `${head('Check and publish', 'This is how buyers see it in the Shop.')}<div class="ap-inshop"><img src="${a.photo}" alt=""><h3>${esc(a.name)}</h3><p>${a.was ? `<s>${amount(readRm(a.was))}</s> ` : ''}<strong>${amount(readRm(a.price))}</strong></p><span>Buy</span></div>
      ${groupName('Where it shows')}${box([['Shop page', good('Included')], ['Its own page', good('Included')], ...['Menu', 'Homepage'].map((t) => [t, '<small>Contact developer</small>'])])}
      ${problemLine}<div class="ad-foot"><button class="co-button" type="button" data-add-save="active">Publish to Shop</button><button class="co-button is-line" type="button" data-add-save="draft">Save as draft</button></div>`][step]());
  };
  const showAdded = (slug) => {
    const p = product(slug);
    show(`<div class="ap-done"><div><img src="${esc(p.image)}" alt=""><i>${icon('check')}</i></div><h2 id="sheet-title" tabindex="-1">Now in the Shop</h2><p>Buyers can order ${esc(p.name)} for ${amount(p.priceFrom)}.</p>
      <div class="ap-tip"><p>Want more for this product? Your developer can add it to the Menu and Homepage, or build its own landing page.</p>${contact(`Please help me with my new product: ${p.name}. I would like to add it to the Menu, Homepage or its own landing page.`, 'ap-small')}</div>
      <div class="ad-foot"><a class="co-button" href="/shop/${encodeURIComponent(slug)}" target="_blank" rel="noopener">View in Shop</a><button class="co-button is-line" type="button" data-close>Done</button></div></div>`);
  };
  // The photo as a square of at most 1000 x 1000, small enough to send
  const readPhoto = async (file) => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) throw new Error();
      for (const [size, quality] of [[1000, .88], [1000, .75], [800, .75], [800, .6], [600, .6]]) {
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const c = canvas.getContext('2d');
        c.fillStyle = '#fff';
        c.fillRect(0, 0, size, size);
        c.imageSmoothingQuality = 'high';
        c.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
        const out = canvas.toDataURL('image/jpeg', quality);
        if (out.length < 700000) return out;
      }
      throw new Error();
    } finally { URL.revokeObjectURL(url); }
  };

  // ---------- Vouchers, ad spend, postage, pickup, couriers, pixel, emails ----------
  const showVoucher = (code) => {
    const v = code ? data('marketing').vouchers.find((x) => x.code === code) : null;
    const date = (name, label) => input(name, label, `type="date" value="${v?.[name] || ''}"`);
    show(`${top(v ? `Edit ${esc(v.code)}` : 'Create voucher')}<form data-form="voucher" data-id="${esc(v?.code || '')}" novalidate><div class="co-fields">
      ${input('code', 'Code, such as RAYA15', `maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(v?.code || '')}"`)}
      <label class="co-field"><select name="type">${[['fixed', 'Amount off (RM)'], ['percent', 'Percent off (%)'], ['ship', 'Free postage']].map(([id, name]) => `<option value="${id}"${v?.type === id ? ' selected' : ''}>${name}</option>`).join('')}</select><span>Type</span></label>
      <span data-value ${v?.type === 'ship' ? 'hidden' : ''}>${input('value', 'Value', `inputmode="decimal" maxlength="7" autocomplete="off" value="${v ? (v.type === 'fixed' ? sen2(v.value).replace(/\.00$/, '') : v.value || '') : ''}"`)}</span></div>
      ${groupName('Limits', 'Optional')}<div class="co-fields">${date('start', 'Starts (empty: today)')}${date('end', 'Ends (empty: no end)')}${input('limit', 'Usage limit (empty: no limit)', `inputmode="numeric" maxlength="6" autocomplete="off" value="${v?.limit || ''}"`)}</div>
      ${problemLine}${v ? '<p class="ap-words">Orders already placed keep their discount.</p>' : ''}<div class="ad-foot"><button class="co-button" type="submit">${v ? 'Save voucher' : 'Create voucher'}</button>${v ? `<button class="co-link" type="button" data-voucher-delete="${esc(v.code)}">Delete voucher</button>` : ''}</div></form>`);
  };
  const showSpend = () => show(`${top('Add a spend')}<form data-form="spend" novalidate><div class="co-fields"><label class="co-field"><select name="channel">${['Meta', 'TikTok', 'Google', 'Other'].map((c) => `<option>${c}</option>`).join('')}</select><span>Where the ads ran</span></label>
      ${input('start', 'From', `type="date" value="${today()}" max="${today()}"`)}${input('end', 'To', `type="date" value="${today()}" max="${today()}"`)}${input('amount', 'Amount (RM)', 'inputmode="decimal" maxlength="9" autocomplete="off"')}${input('note', 'Note (optional)', 'maxlength="100" autocomplete="off"')}</div>${problemLine}<div class="ad-foot"><button class="co-button" type="submit">Save spend</button></div></form>`);
  const showRates = () => {
    const r = data('shipments')?.rates || data('settings')?.postage;
    if (!r) { toast('Loading. Try again in a moment.'); return; }
    show(`${top('Edit rates')}<form data-form="rates" novalidate>${zones.map(([id, name]) => `${groupName(name)}<div class="ap-box">${rmBox(`rate:${id}`, 'Postage', sen2(r.flat[id]))}${rmBox(`free:${id}`, 'Free above', sen2(r.free[id]), 'Empty: never free')}</div>`).join('')}${problemLine}<p class="ap-words">Buyers pay this at Checkout from now on. Orders already placed do not change.</p><div class="ad-foot"><button class="co-button" type="submit">Save rates</button></div></form>`);
  };
  const showSender = () => {
    const { pickup: s, states } = data('settings').easyparcel;
    const f = (id, label, max, more = '') => input(id, label, `maxlength="${max}" autocomplete="off" ${more} value="${esc(s[id] || '')}"`);
    show(`${top('Pickup address')}<form data-form="sender" novalidate>${groupName('Sender')}<div class="co-fields">${f('name', 'Name', 60)}${f('phone', 'Phone', 16, 'inputmode="tel"')}</div>
      ${groupName('Address')}<div class="co-fields">${f('address1', 'Address line 1', 100)}${f('address2', 'Address line 2 (optional)', 100)}<div class="ap-pair">${f('postcode', 'Postcode', 5, 'inputmode="numeric"')}${f('city', 'City', 50)}</div><label class="co-field"><select name="state"><option value=""></option>${states.map(([id, name]) => `<option value="${esc(id)}"${id === s.state ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select><span>State</span></label></div>
      ${problemLine}<p class="ap-words">Printed on the AWB. The courier collects here.</p><div class="ad-foot"><button class="co-button" type="submit">Save</button></div></form>`);
  };
  const showMain = () => show(`${top('Default courier')}<p class="ap-words">This courier is booked first. Turn on more couriers in Shipping.</p><ul class="ap-box">${data('settings').easyparcel.couriers.filter((c) => c.on).map((c) => `<li><span>${esc(c.name)}</span>${c.main ? tag('Default', 'is-main') : `<button class="ap-small" type="button" data-main="${esc(c.name)}">Choose</button>`}</li>`).join('')}</ul>${problemLine}`);
  const showPixel = () => show(`${top('Pixel ID')}<form data-form="pixel" novalidate><div class="co-fields">${input('pixel', 'Pixel ID', `inputmode="numeric" maxlength="20" autocomplete="off" value="${esc(links().pixel)}"`)}</div>${problemLine}
      <p class="ap-words">15 or 16 numbers, from Meta Events Manager. Once saved, the website starts to send visits and sales to Meta. To stop, empty the box and save.</p><div class="ad-foot"><button class="co-button" type="submit">Save</button></div></form>`);
  const showEmails = () => show(`${top('Email address')}<form data-form="emails" novalidate><div class="co-fields">${input('emails', 'Send email alerts to', `inputmode="email" autocapitalize="none" spellcheck="false" autocomplete="off" maxlength="380" value="${esc(data('settings').notify.to.join(', '))}"`)}</div>${problemLine}<p class="ap-words">Up to 3 addresses, separated by commas.</p><div class="ad-foot"><button class="co-button" type="submit">Save</button></div></form>`);

  // ---------- A customer ----------
  const showCustomer = (key) => {
    const c = buyers().find((x) => x.key === key);
    if (!c) return;
    if (wide.matches) { openPage(customerHref(key)); return; }
    show(`${top('Customer')}<div class="ap-item">${circle(esc(initials(c.name)))}<p><strong>${esc(c.name)}</strong><small>${esc([c.city, c.email].filter(Boolean).join(' · '))}</small></p>${tag(esc(c.tag), customerTags[c.tag])}</div>
      ${box([['Spent', `<strong>${amount(c.spent)}</strong>`], ['Orders', count(c.orders)], ['First order', day(c.first)], ['Last order', day(c.last)], ['Phone', esc(c.phone)]])}
      ${c.products.length ? groupName('Buys most') + box(c.products.map((p) => [esc(p.name), `× ${count(p.qty)}`, esc(p.size)])) : ''}
      ${groupName('Recent orders')}<ul class="ap-box">${c.recent.map((o) => `<li><button type="button" class="ap-link" data-order="${esc(o.id)}">${esc(o.id)}</button><span>${amount(o.total)} · ${esc(o.stage)}</span></li>`).join('')}</ul>
      <div class="ad-foot">${c.whatsapp ? `<a class="co-button" href="https://wa.me/${esc(c.whatsapp)}" target="_blank" rel="noopener">Open WhatsApp</a>` : ''}</div>`);
  };

  // ---------- Staff panels ----------
  const roleChoice = (now) => `<fieldset class="ad-roles"><legend>Role</legend><div>${['manager', 'packer'].map((id) => `<label><input type="radio" name="role" value="${id}"${id === now ? ' checked' : ''}><span>${roles[id]}<small>${roleText[id]}</small></span></label>`).join('')}</div></fieldset>`;
  const showAddStaff = () => show(`${top('Add staff')}<form data-form="staff" novalidate><div class="co-fields">${input('name', 'Name', 'maxlength="60" autocomplete="off"')}</div>
      ${roleChoice('packer')}<p class="ap-words">You get a link to send. The person chooses their own username and password, so nobody else knows it.</p>${problemLine}<div class="ad-foot"><button class="co-button" type="submit">Create invite link</button></div></form>`);
  // What is after # is never sent to a server by the browser, so the secret does not end up in logs
  const showLink = ({ name, role, token }, again) => {
    const url = `${location.origin}/admin/#join/${token}`;
    const text = `Hi ${name}, ${again ? 'choose a new password for' : 'you are invited to'} the Chez Professional Seller Center with this link. It works once and ends in 48 hours: ${url}`;
    show(`${top(again ? 'Password link is ready' : 'Invite link is ready')}<p class="ap-words">Send this link to ${esc(name)} yourself. It works once and ends in 48 hours.</p>
      <ul class="ap-box"><li><span style="overflow-wrap:anywhere"><small>${roles[role]}</small>${esc(url.replace(/^https?:\/\//, ''))}</span><button class="ap-small" type="button" data-copy="${esc(url)}">Copy</button></li></ul>
      <p class="ap-words">The link is shown only once. If it gets lost, make a new one and the old one stops working.</p>
      <div class="ad-foot"><a class="co-button" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Send on WhatsApp</a><button class="co-button is-line" type="button" data-close>Done</button></div>`);
  };
  const showPerson = (username) => {
    const p = data('staff').team.find((x) => x.username === username);
    if (!p) return;
    show(`${top(esc(p.name))}${box([['Username', esc(p.username)], ['Added', day(p.created_at)], ['Last signed in', p.seen_at ? moment(p.seen_at) : 'Not yet']])}
      <form data-form="person" data-id="${esc(p.username)}" novalidate><div class="co-fields">${input('name', 'Name', `maxlength="60" autocomplete="off" value="${esc(p.name)}"`)}</div>${roleChoice(p.role)}${problemLine}<div class="ad-foot"><button class="co-button" type="submit">Save changes</button><button class="co-button is-line" type="button" data-staff-reset="${esc(p.username)}">New password link</button><button class="co-link" type="button" data-staff-remove="${esc(p.username)}">Remove staff</button></div></form>`);
  };
  const showInvite = (id) => {
    const i = data('staff').invites.find((x) => String(x.id) === String(id));
    if (!i) return;
    show(`${top(esc(i.name))}<div class="ap-item"><p><strong>${roles[i.role]}</strong><small>${waitingText(i)}</small></p></div><p class="ap-words">${esc(i.name)} has not used the link yet. A new link ends the old one.</p>${problemLine}
      <div class="ad-foot"><button class="co-button" type="button" data-invite-renew="${i.id}">New invite link</button><button class="co-link" type="button" data-invite-withdraw="${i.id}">Cancel invitation</button></div>`);
  };

  // ---------- Saying what happened, and sending changes ----------
  let toastTimer;
  const toast = (text) => {
    const t = $('#phone .ad-toast');
    if (!t) return;
    if (t.hidePopover) { try { t.hidePopover(); } catch {} try { t.showPopover(); } catch {} } // above an open panel
    t.textContent = text;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove('is-on'); try { t.hidePopover(); } catch {} }, Math.max(2600, String(text).length * 55));
  };
  // Sends a change. Gives the answer, or null when it was refused; `wrong` gets the reason
  const send = async (path, body, wrong = toast) => {
    if (busy) return null;
    busy = true;
    $('#phone').setAttribute('aria-busy', 'true');
    try { return await call(path, body); } catch (error) {
      if (error.status === 401) B.signedOut(); else wrong(error.message);
      return null;
    } finally { busy = false; $('#phone').removeAttribute('aria-busy'); }
  };
  const wrongIn = (form_) => (text) => { const p = form_ && $('.co-error[role]', form_); if (p) { p.textContent = text; p.scrollIntoView({ block: 'nearest' }); } else toast(text); };
  const inSheet = (text) => wrongIn(sheet.open ? sheetBody : null)(text);
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Could not copy. Hold the text to copy it.'); } };
  const reload = (...names) => { stale(...names); later(); };
  // An order was changed: the list comes again, then the panel shows the order as it is now
  const orderDone = async (id, text, keep = true) => {
    stale('week', 'month', 'finance', 'refunds', 'shipments', 'news', 'customers', 'products', 'history');
    await B.reload();
    if (keep && find(id)) showOrder(id); else slide.close();
    if (text) toast(text);
  };
  const orderDo = async (id, action, text, extra = {}, keep = true) => { if (await send('orders', { id, action, ...extra }, inSheet)) await orderDone(id, text, keep); };

  // ---------- Drawing, and moving between pages ----------
  let on = false; // these pages are the ones on screen
  let drawing = 0;
  const where = () => {
    const [id, sub] = location.hash.slice(1).split('/');
    return Object.hasOwn(views, id) && allowed(id, sub) ? [id, sub] : [isPacker() ? 'orders' : 'home', undefined];
  };
  // On a phone the body scrolls and the page itself stays still (admin.css), so scrollY is always 0 there
  const scroller = () => (getComputedStyle(document.body).position === 'fixed' ? document.body : document.documentElement);
  const topNow = () => scroller().scrollTop;
  const toTop = () => { scroller().scrollTop = 0; };
  let moved = 0; // when the page last scrolled
  const later = () => { if (on && started && !drawing) drawing = setTimeout(() => { drawing = 0; redraw(); }, 30); };
  // Someone who is typing or has a menu open keeps the page as it is; it is drawn when they are done
  const typing = () => { const a = document.activeElement; return Boolean(a?.matches?.('#view :is(input:not([type=checkbox]), select, textarea), #phone .ad-bar input')) || Boolean($('#phone .ap-menu:not([hidden])')); };
  let owed = false;
  const redraw = () => { if (Date.now() - moved < 400) { later(); return; } /* not under a moving finger */ if (typing() || filled()) { owed = true; return; } owed = false; render(); };
  const strips = '.ap-chips, .ap-tabs, .ap-shelf';
  const render = () => {
    const [id, sub] = where();
    const view = $('#view');
    const same = view.dataset.at === `${id}/${sub || ''}`;
    const across = same ? [...view.querySelectorAll(strips)].map((s) => s.scrollLeft) : [];
    const beside = $('.dk-more', view); // the same order drawn again stays where it was scrolled
    const [shown, at] = beside ? [beside.parentElement.dataset.number, beside.scrollTop] : [];
    const html = wide.matches ? deskView(id, sub) : views[id](sub);
    view.innerHTML = html;
    if (at && $('.dk-peek', view)?.dataset.number === shown) $('.dk-more', view).scrollTop = at;
    view.className = wide.matches ? 'ap dk' : 'ap';
    document.documentElement.classList.toggle('dk-on', wide.matches);
    view.dataset.at = `${id}/${sub || ''}`;
    if (same) view.querySelectorAll(strips).forEach((s, i) => { s.scrollLeft = across[i] || 0; });
    else view.querySelectorAll('.ap-tabs [aria-pressed="true"], .ap-tabs [aria-current]').forEach((b) => { const s = b.closest('.ap-tabs'); s.scrollLeft = b.offsetLeft - s.clientWidth / 2 + b.offsetWidth / 2; });
    const tone = /class="ap-cover[^"]*is-blue/.test(html) ? 'is-blue' : html.includes('class="ap-money"') ? 'is-violet' : html.includes('class="ap-cover') ? 'is-beige' : '';
    for (const t of ['is-blue', 'is-violet']) document.documentElement.classList.toggle(t, t === tone);
    themeColour({ 'is-blue': '#1877f2', 'is-violet': '#5147dd', 'is-beige': '#ecd2bd' }[tone] || (wide.matches ? '#ededef' : '#f2f2f7'));
    $('.ad-body > .ad-bar')?.remove();
    const bar = $('.ad-bar', view);
    if (bar) $('.ad-pull').before(bar);
    view.dataset.page = isPacker() ? 'packer' : sub || '';
    shrink();
    push();
    document.title = `${sections[id]} | Chez Professional Seller Center`;
    markTabs();
    markPicked();
    const found = $('.dk-found');
    if (!found.hidden) found.innerHTML = seek($('.dk-seek input').value.trim());
    if (wanted) openWanted();
  };
  const themeColour = (colour) => { const m = $('meta[name="theme-color"]'); if (m) m.content = colour; };
  const shrink = () => {
    const bar = $('.ad-body > .ad-bar');
    const title = $('#view h1');
    if (!on || !bar || !title) return;
    const end_ = bar.getBoundingClientRect().bottom;
    bar.classList.toggle('is-over', $('#view').getBoundingClientRect().top < end_ - 1);
    bar.classList.toggle('is-small', title.getBoundingClientRect().bottom <= end_ - 4);
  };
  // The page pushes the picture at its top up and out: each part fades until its lower edge is behind the bar
  const push = () => {
    const head = on && $('#view > :is(.ap-cover, .ap-money)');
    if (!head) return;
    const bar = $('.ad-body > .ad-bar');
    const edge = bar ? bar.offsetHeight : 0;
    const now = topNow();
    const from = Math.max(0, now); // below 0 while an iPhone bounces
    const top_ = head.getBoundingClientRect().top + now;
    const paper = head.offsetHeight - 32; // where the page begins
    // all measured first, then changed, so the browser lays the page out once
    const steps = [...head.querySelectorAll('.ap-ground, .ap-art, .ap-front')].map((piece) => {
      let low = paper;
      if (piece.offsetParent) low = Math.min(paper, piece.offsetTop + piece.offsetHeight + (piece.offsetParent === head ? 0 : piece.offsetParent.offsetTop));
      return [piece, Math.min(1, from / Math.max(60, top_ + low - edge)).toFixed(3)];
    });
    for (const [piece, gone] of steps) if (piece.style.getPropertyValue('--gone') !== gone) piece.style.setProperty('--gone', gone);
  };
  const tabs = ['home', 'orders', 'products', 'finance', 'more'];
  const drawNav = () => {
    const side = isPacker() ? [['orders', 'Orders'], ['settings/name', 'Your Name'], ['settings/password', 'Change Password']]
      : [['home', 'Home'], ...['orders', 'products', 'finance', 'shipping', 'marketing', 'catalog', 'analytics', 'customers'].map((id) => [id, sections[id]]), ...(isOwner() ? [['settings/staff', 'Staff &amp; Roles']] : []), ['settings', 'Settings'], ['notifications', 'Notifications']];
    const marks = { 'settings/staff': 'shield', 'settings/password': 'lock', 'settings/name': 'user', notifications: 'bell' };
    $('.ad-side nav').innerHTML = side.map(([id, label]) => `<a href="#${id}">${deskIcon(marks[id] || id)}<span>${label}</span>${['orders', 'notifications'].includes(id) ? `<b data-nav-count="${id}"></b>` : ''}</a>`).join('');
    $('.dk-seek').hidden = isPacker();
    const low = isPacker() ? ['orders', 'more'] : tabs;
    $('.ad-tabs').innerHTML = low.map((id) => (id === 'more' ? `<button type="button" data-menu aria-expanded="false" aria-controls="more">${icon('more')}<span>More</span></button>` : `<a href="#${id}">${icon(id)}<span>${id === 'home' ? 'Home' : sections[id]}</span></a>`)).join('');
    $('.ad-tabs').classList.toggle('is-two', isPacker());
  };
  const markTabs = () => {
    const [id, sub] = where();
    const open = !$('#more').hidden;
    if (wide.matches) {
      const side = id === 'settings' && (isPacker() || sub === 'staff') ? `${id}/${sub}` : id;
      const counts = isPacker() ? {} : { orders: inStage('toship').length, notifications: newsList().filter((n) => !n.read).length };
      document.querySelectorAll('[data-nav-count]').forEach((b) => { b.textContent = counts[b.dataset.navCount] || ''; });
      document.querySelectorAll('.ad-side nav a').forEach((a) => { if (a.hash === `#${side}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
      $('.ad-me a').innerHTML = `<b class="ad-avatar">${esc(initials(callName(user)))}</b><span><strong>${esc(callName(user))}</strong>${roles[user.role] || ''}</span>`;
    }
    document.querySelectorAll('.ad-tabs :is(a, button)').forEach((a) => {
      const now = a.matches('button') ? open || !tabs.includes(id) : a.hash.split('/')[0] === `#${id}` && !open;
      if (now) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  };
  let wanted = ''; // the product in the address, opened once the products are here
  const openWanted = () => { if (!wanted || !data('products')) return; const slug = wanted; wanted = ''; history.replaceState(null, '', '#products'); if (product(slug)) { pricing = null; showProduct(slug); } };
  const go = () => {
    if (!on || !started) return;
    const [id, sub] = where();
    const pick = tabOfPage[id];
    // On a wide screen, into a page of a list and back: the list is as it was left
    const inside = wide.matches && Boolean((id === 'orders' && find(sub)) || (id === 'products' && (sub === 'add' || (sub && product(sub)))) || (id === 'customers' && sub));
    if (sub !== 'add') desk.added = '';
    if (inside && !desk.from) Object.assign(desk, { from: id, scroll: desk.at === id ? desk.y : 0 });
    if (inside && desk.from !== id) desk.from = '';
    const back = !inside && !sub && desk.from === id;
    if (!inside) desk.from = '';
    const kept_ = back || (inside && desk.from && desk.at === id);
    desk.at = id;
    if (!kept_) { Object.assign(filter, { find: '', stage: 'all', day: '', page: 0, products: 'all', shipping: 'courier', marketing: 'pixel', analytics: 'sales', finance: 'all', tag: 'All', news: 'all', alerts: 'alerts' }); desk.week = 0; }
    if (pick && pick[1].includes(sub)) filter[pick[0]] = sub;
    desk.asked = '';
    if (!kept_) desk.open = '';
    if (wide.matches && id === 'orders' && find(sub)) filter.page = Math.max(0, Math.floor(orderResults().findIndex((o) => o.id === sub) / PAGE)); // the page of the list it is on
    unpick();
    hideTip();
    closeMenu();
    closeFound();
    render();
    if (back) scroller().scrollTop = desk.scroll; else toTop();
    if (!wide.matches && id === 'orders' && find(sub)) { showOrder(sub); history.replaceState(null, '', '#orders'); }
    wanted = !wide.matches && id === 'products' && sub && sub !== 'add' && !pick[1].includes(sub) ? sub : '';
    openWanted();
    $('#view').focus({ preventScroll: true });
  };
  const goTo = (hash) => { if (sheet.open) slide.close(); if (location.hash === hash) go(); else location.hash = hash; };

  // ---------- More: a menu over the open page ----------
  const placeOf = ([to, label, small, i]) => `<li><a href="#${to}"><i>${solid(i)}</i>${label}<small>${small}</small></a></li>`;
  const seek = (text) => {
    const has = words(text);
    const pages_ = [['home', 'Home'], ['orders', 'Orders'], ['products', 'Products'], ['finance', 'Finance'], ['finance/refund', 'Refunds'], ['shipping', 'Shipping: couriers'], ['shipping/zones', 'Zones &amp; Rates, postage'], ['shipping/awb', 'AWB Batch, print AWB'], ['shipping/pickup', 'Pickup'], ['marketing', 'Meta Pixel'], ['marketing/catalog', 'Catalogue ads'], ['marketing/vouchers', 'Vouchers'], ['marketing/campaigns', 'Campaigns, share link'], ['catalog', 'Meta Catalog'], ['analytics', 'Analytics'], ['analytics/ads', 'Ad return (ROAS)'], ['customers', 'Customers'], ...(isOwner() ? [['settings/staff', 'Staff &amp; Roles'], ['settings/email', 'Recovery email']] : []), ['settings', 'Settings'], ['settings/payments', 'CHIP, payment methods'], ['settings/shipping', 'EasyParcel, pickup address'], ['settings/notifications', 'Notification settings'], ['settings/password', 'Change password'], ['settings/seo', 'SEO'], ['settings/domain', 'Domain'], ['settings/log', 'Audit log']];
    const some = (title, found) => (found.length ? `<h2>${title}</h2>${rows(found.slice(0, 5))}` : '');
    return some('Pages', pages_.filter(([, label]) => has(label)).map(([to, label]) => row('', label, '', '', '', `#${to}`)))
      + some('Orders', all().filter((o) => has(o.id, o.name, o.phone, awbOf(o))).map((o) => row('', esc(o.name), `${esc(o.id)} · ${amount(o.total)}`, apStage(o), `data-order="${esc(o.id)}"`)))
      + some('Products', list().filter((p) => has(p.name, p.slug)).map((p) => row('', esc(p.name), stockText(p), '', `data-product="${esc(p.slug)}"`)))
      + some('Customers', buyers().filter((c) => has(c.name, c.phone, c.email || '')).map((c) => row('', esc(c.name), esc(c.phone), '', `data-customer="${esc(c.key)}"`))) || '<p class="ap-none">Nothing found.</p>';
  };
  const openMenu = () => {
    const menu = $('#more');
    const out = `<li><button class="is-red" type="button" data-logout><i>${solid('logout')}</i>Log out</button></li>`;
    if (isPacker()) {
      menu.innerHTML = `<div class="ap-gap" data-close-menu></div><nav class="ap-glass" aria-label="More" tabindex="-1"><i class="ap-grab"></i><h2>Your account</h2><ul class="ap-places">${[['settings/name', 'Your name', '', 'staff'], ['settings/password', 'Password', '', 'lock']].map(placeOf).join('')}${out}</ul></nav>`;
    } else {
      buyers(); list(); // for the search
      const couriers = data('shipments')?.courierList.filter((c) => c.on).length;
      const vouchers = data('marketing')?.vouchers.filter((v) => v.status === 'Active').length;
      const team = isOwner() ? data('staff') : null;
      const store = [['shipping', 'Shipping', couriers === undefined ? 'Couriers' : plural(couriers, 'courier'), 'shipping'], ['marketing', 'Marketing', vouchers === undefined ? 'Vouchers' : plural(vouchers, 'voucher'), 'marketing'], ['catalog', 'Meta Catalog', 'Feed ready', 'catalog'], ['analytics', 'Analytics', '30 days', 'analytics']];
      const people = [['customers', 'Customers', data('customers') ? plural(buyers().length, 'buyer') : 'Buyers', 'customers'], ...(isOwner() ? [['settings/staff', 'Staff &amp; Roles', team ? people_(team.team.length + 1) : 'Your team', 'staff']] : []), ['settings', 'Settings', 'Store', 'settings']];
      const quick = [['Create voucher', 'Marketing', 'voucher', '#f7cfb8', 'data-voucher-new'], ['Print AWB', 'Shipping', 'awb', '#e3c6ad', 'data-go="#shipping/awb"'], ...(isOwner() ? [['Add staff', 'Staff &amp; Roles', 'addstaff', '#efe6dc', 'data-staff-new']] : [])];
      menu.innerHTML = `<div class="ap-gap" data-close-menu></div><nav class="ap-glass" aria-label="More" tabindex="-1"><i class="ap-grab"></i>
        <div class="ap-top"><label class="ap-search">${icon('search')}<span class="sr-only">Search Seller Center</span><input type="search" data-seek placeholder="Search Seller Center" autocomplete="off"></label><a class="ap-face" href="#settings/name" aria-label="Your account">${esc(initials(callName(user))[0])}</a></div>
        <div class="ap-found" hidden></div><div class="ap-all"><h2>Store</h2><ul class="ap-places">${store.map(placeOf).join('')}</ul><h2>People and settings</h2><ul class="ap-places">${people.map(placeOf).join('')}${out}</ul>
        <h2>Shortcuts</h2><ul class="ap-quick">${quick.map(([name, small, i, colour, attr]) => `<li><button type="button" ${attr} style="background:${colour}"><img src="${IMG}admin-art-${i}.svg" alt=""><strong>${name}</strong>${small}</button></li>`).join('')}</ul></div></nav>`;
    }
    menu.hidden = false;
    menu.scrollTop = 0;
    $('.ad-body').inert = true;
    $('[data-menu]').setAttribute('aria-expanded', 'true');
    markTabs();
    $('.ap-glass').focus({ preventScroll: true });
  };
  const closeMenu = (focus) => {
    const menu = $('#more');
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    $('.ad-body').inert = false;
    $('[data-menu]').setAttribute('aria-expanded', 'false');
    markTabs();
    if (focus) $('[data-menu]').focus({ preventScroll: true });
  };
  const closeFound = () => { const found = $('.dk-found'); if (found && !found.hidden) { found.hidden = true; $('.dk-seek input').value = ''; } };
  const closeDots = () => document.querySelectorAll('#phone .ap-menu:not([hidden])').forEach((m) => { m.hidden = true; m.previousElementSibling?.setAttribute('aria-expanded', 'false'); if (owed) later(); });

  // The value of a day in a chart, on hover, tap or Tab
  const hideTip = () => { const t = $('#phone .ad-tip'); if (t) t.hidden = true; };
  const showTip = (e) => {
    if (!on) return;
    const b = e.target.closest?.('[data-tip]');
    if (!b) { hideTip(); return; }
    const tip = $('#phone .ad-tip');
    tip.textContent = b.dataset.tip;
    tip.hidden = false;
    const r = b.getBoundingClientRect();
    const part_ = b.firstElementChild.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(8, part_.top - tip.offsetHeight - 8)}px`;
  };

  // ---------- Fresh numbers ----------
  const filled = () => busy || ticked.size > 0 || [...document.querySelectorAll('#view form :is(input, textarea)')].some((f) => f.value !== f.defaultValue);
  const refresh = async () => { stale(); await B.reload(); later(); };
  let armPull = () => {};
  const setPull = () => { // pull down at the top of a page and hold for a moment
    const pull = $('.ad-pull');
    const FAR = 60;
    const HOLD = 350;
    let finger = null;
    let turning = false;
    pull.innerHTML = `<span>${icon('refresh')}</span>`;
    const lower = (height) => { pull.style.height = `${height}px`; pull.style.setProperty('--pulled', Math.min(height / FAR, 1)); };
    const letGo = () => { if (!finger) return; clearTimeout(finger.timer); finger = null; pull.classList.remove('is-held'); if (!turning) lower(0); };
    const start = async () => {
      turning = true;
      pull.classList.remove('is-held');
      pull.classList.add('is-turning');
      lower(FAR);
      site = null;
      await Promise.all([refresh(), new Promise((r) => { setTimeout(r, 700); })]);
      turning = false;
      finger = null;
      pull.classList.remove('is-turning');
      lower(0);
      toast('Up to date');
    };
    const pane = $('.ad-body');
    pane.addEventListener('touchstart', (e) => { letGo(); if (e.touches.length === 1 && topNow() <= 0 && !turning && !filled()) finger = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
    const drag = (e) => {
      if (!finger) return;
      const y = e.touches[0].clientY - finger.y;
      if (!finger.down && (e.touches.length > 1 || !e.cancelable || y <= Math.abs(e.touches[0].clientX - finger.x))) { finger = null; return; }
      finger.down = true;
      if (e.cancelable) e.preventDefault(); // instead of the browser's own reload
      if (turning) return;
      const height = Math.max(0, Math.min(y / 2, FAR + 24));
      pull.classList.add('is-held');
      lower(height);
      if (height < FAR) { clearTimeout(finger.timer); finger.timer = 0; } else finger.timer ||= setTimeout(start, HOLD);
    };
    // A listener that may stop the scroll makes the phone wait for it: only there at the top of a page
    let armed = false;
    armPull = (yes) => { if (yes === armed) return; armed = yes; pane[yes ? 'addEventListener' : 'removeEventListener']('touchmove', drag, { passive: false }); };
    armPull(true);
    pane.addEventListener('touchend', letGo);
    pane.addEventListener('touchcancel', letGo);
  };

  // ---------- Spreadsheets ----------
  const ringgit = (sen) => (typeof sen === 'number' ? (sen / 100).toFixed(2) : '');
  const csv = () => {
    const [id] = where();
    const file = (name, table) => (table.length > 1 ? (B.csv(table, `chez-${name}-${today()}.csv`), toast('File downloaded')) : toast('Nothing to download'));
    if (id === 'orders') return file('orders', [['Order', 'Date', 'Status', 'Name', 'Phone', 'Email', 'Address', 'Items', 'Products (RM)', 'Voucher', 'Discount (RM)', 'Postage (RM)', 'Fee (RM)', 'Total (RM)', 'Courier', 'AWB'], ...orderResults().map((o) => [o.id, `${day(o.created_at)} ${time24(o.created_at)}`, stages[stage(o)] + (o.is_test ? ' (test)' : ''), o.name, o.phone, o.email, B.addressLines(o).join(', '), o.items.map((l) => `${l.qty} x ${l.name} (${l.size})`).join('; '), ringgit(o.subtotal), o.voucher || '', ringgit(o.discount || 0), ringgit(o.shipping), ringgit(o.fee), ringgit(o.total), B.courierOf(o), awbOf(o)])]);
    if (id === 'finance') return file('transactions', [['Date', 'Order', 'Name', 'Method', 'Amount (RM)', 'Status', 'CHIP ID'], ...payments(filter.finance === 'withdraw' ? 'all' : filter.finance).map((t) => [`${day(t.at)} ${time24(t.at)}`, t.order, t.name, B.methodName(t.method), ringgit(t.amount), t.status + (t.test ? ' (test)' : ''), t.chipId])]);
    if (id === 'shipping') return file('parcels', [['Order', 'Name', 'State', 'Courier', 'AWB', 'Status', 'Shipped'], ...parcels().map((o) => [o.id, o.name, o.state, B.courierOf(o), awbOf(o), parcelState(o), o.shipped_at ? day(o.shipped_at) : ''])]);
    if (id === 'marketing') return file('vouchers', [['Code', 'Discount', 'Status', 'Starts', 'Ends', 'Used', 'Orders', 'Sales (RM)'], ...(data('marketing')?.vouchers || []).map((v) => [v.code, voucherText(v), v.status, v.start || '', v.end || '', v.used, v.orders, ringgit(v.sales)])]);
    if (id === 'customers') return file('customers', [['Name', 'Phone', 'Email', 'City', 'State', 'Orders', 'Spent (RM)', 'Last order', 'Group'], ...buyers().filter((c) => filter.tag === 'All' || c.tag === filter.tag).map((c) => [c.name, c.phone, c.email, c.city, c.state, c.orders, ringgit(c.spent), day(c.last), c.tag])]);
    return undefined;
  };

  // ---------- Phone notifications of this device ----------
  const pushOn = async () => {
    try {
      const reg = await B.push.reg;
      if (!reg) throw new Error('Notifications could not start here. Reload the page and try again.');
      if (await Notification.requestPermission() !== 'granted') throw new Error('Allow notifications for Chez Admin in this device’s settings first.');
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: B.push.key(data('settings').push.publicKey) });
      const r = await call('settings', { action: 'pushSubscribe', subscription: sub.toJSON(), label: B.push.label() });
      B.push.setId(r.id);
      toast('Notifications are on');
    } catch (error) { toast(error.message); }
    reload('settings');
  };
  const pushRemove = async (id) => {
    if (!await send('settings', { action: 'pushRemove', id: Number(id) })) return;
    if (Number(id) === B.push.id()) {
      B.push.setId(null);
      const reg = await B.push.reg;
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) sub.unsubscribe();
    }
    toast('Turned off');
    reload('settings');
  };
  const saveShipping = (change, wrong) => { const e = data('settings').easyparcel; return send('settings', { action: 'shipping', pickup: e.pickup, courier: mainCourier()?.name || '', off: e.couriers.filter((c) => !c.on).map((c) => c.name), autoBook: e.autoBook, ...change }, wrong); };

  // ---------- Taps ----------
  // data-… on what was tapped, and what it does: (its value, the button)
  const taps = {
    close: () => slide.close(),
    menu: () => { if ($('#more').hidden) openMenu(); else closeMenu(); },
    closeMenu: () => closeMenu(true),
    dots: (_, b) => { const m = b.nextElementSibling; const open = m.hidden; closeDots(); m.hidden = !open; b.setAttribute('aria-expanded', open); },
    go: (hash) => goTo(hash),
    bell: () => goTo('#notifications'),
    logout: async () => { try { await B.request('/api/admin/logout', 'POST'); } catch {} history.replaceState(null, '', '/admin/'); location.reload(); },
    copy: (text) => copy(text),
    csv: () => csv(),
    unfold: (_, b) => b.parentElement.classList.add('is-open'),
    cover: () => { covered = !covered; render(); },
    allDays: () => { allDays = !allDays; render(); },
    // wide screen
    deskDays: (d) => { desk.days = d; render(); $(`[data-desk-days="${d}"]`).focus({ preventScroll: true }); },
    deskRange: (d) => { desk.range = d; render(); $(`[data-desk-range="${d}"]`).focus({ preventScroll: true }); },
    weekStep: (step) => { // the arrows move the chosen day, today when none is chosen; the week follows
      const next = Date.parse(noon(filter.day || today())) - Number(step) * 864e5;
      const ago = Math.round((Date.parse(noon(today())) - next) / 864e5);
      if (ago < 0) return;
      Object.assign(filter, { day: isoDay(next), page: 0 });
      desk.week = Math.floor(ago / 7);
      render();
      const again = $(`[data-week-step="${step}"]`);
      (again.disabled ? $('[data-week-step="1"]') : again).focus({ preventScroll: true });
    },
    shippingGo: (id) => { filter.shipping = id; filter.page = 0; ticked.clear(); render(); toTop(); },
    tagGo: (name) => { filter.tag = name; filter.page = 0; render(); },
    classic: () => { try { sessionStorage.setItem(CLASSIC, '1'); } catch {} history.replaceState(null, '', '/admin/'); location.reload(); },
    day: (d) => { filter.day = filter.day === d ? '' : d; filter.page = 0; render(); },
    pageStep: (n) => { filter.page += Number(n); if (where()[0] !== 'orders') ticked.clear(); render(); $('#results')?.scrollIntoView({ block: 'start' }); scroller().scrollBy(0, -120); },
    // panels
    order: (id) => { closeMenu(); showOrder(id); },
    product: (slug) => { closeMenu(); pricing = null; if (slug) showProduct(slug); },
    customer: (key) => { closeMenu(); showCustomer(key); },
    refund: (id) => showRefund(id),
    refundTo: async (status, b) => { if (await send('refunds', { action: 'status', id: Number(b.dataset.id), status }, inSheet)) { slide.close(); toast('Refund updated'); stale('refunds', 'finance', 'news'); await B.reload(); later(); } },
    issue: async (id) => { const r = await send('finance', { action: 'markPaid', id }); if (r) { toast('Checked with CHIP: the order is paid'); stale('finance', 'week', 'month', 'news'); await B.reload(); later(); } },
    payout: () => showPayout(),
    month: () => showMonth(),
    // orders
    do: async (action, b) => {
      const o = find(b.dataset.id);
      if (!o) return;
      const simple = { printed: 'Marked as packed', shipped: 'Marked as shipped', unshipped: 'Moved back to To Ship', delivered: 'Marked as delivered', undelivered: 'Moved back to Shipped', restore: 'Order restored' };
      if (simple[action]) { if (action === 'shipped' && !await ask('Mark as shipped?', `${esc(o.id)} moves to Shipped${o.email ? ', and the buyer gets an email if that is turned on' : ''}.`, 'Mark shipped')) return; await orderDo(o.id, action, simple[action]); return; }
      if (action === 'print') { B.print([o], async (notice) => orderDone(o.id, notice)); return; }
      if (action === 'awb') { if (await send('shipping', { action: 'refresh', id: o.id }, inSheet)) await orderDone(o.id, 'Checked with EasyParcel'); return; }
      if (action === 'track') { const r = await send('shipping', { action: 'track', id: o.id }, inSheet); if (r) await orderDone(o.id, r.status ? `Status: ${r.status}` : 'Checked with EasyParcel'); return; }
      if (action === 'book') { slide.close(); B.book([o], async (notice) => { await orderDone(o.id, notice, false); later(); }); return; }
      if (action === 'refund') { showRefundForm(o); return; }
      if (action === 'cancel') { showCancelForm(o); return; }
      if (action === 'invoice') { B.invoice(o); return; }
      if (action === 'remind') { if (!B.waPhone(o.phone)) { inSheet('This order has no phone number for WhatsApp.'); return; } slide.close(); B.remind(o); return; }
      if (action === 'delete' && await ask('Delete from the list?', `${esc(o.id)} leaves the list. This does not cancel or refund anything.`, 'Delete')) await orderDo(o.id, 'delete', 'Order deleted', {}, false);
    },
    pickClear: () => { unpick(); render(); $('#view [data-tick-every]')?.focus({ preventScroll: true }); },
    pickSummary: () => { batch.seen = false; render(); },
    pickPrint: () => printPicked(picked()),
    pickAgain: () => { if (batch.done) { const ids = batch.done.skipped.map(([id]) => id); printPicked(inStage('toship').filter((o) => ids.includes(o.id))); } },
    pickBook: (kind) => {
      const from = batch.done ? batch.done.left.map(find).filter((o) => o && stage(o) === 'toship') : picked();
      const some = groupsOf(from)[kind].filter(B.canBook);
      if (!some.length || batch.now) return;
      if (sheet.open) slide.close();
      B.book(some, async (notice) => { batch.done = null; batch.seen = false; some.forEach((o) => ticked.add(o.id)); await refresh(); if (notice) toast(notice); });
    },
    pickShip: async () => {
      const d = batch.done;
      if (!d || busy) return;
      busy = true;
      try {
        const before = d.stuck.length;
        d.stuck = await B.ship(d.stuck.map(find).filter((o) => o && stage(o) === 'toship'));
        d.moved += before - d.stuck.length;
        toast(d.stuck.length ? `Not moved yet: ${d.stuck.join(', ')}` : 'Moved to Shipped');
      } catch (error) { if (error.status === 401) B.signedOut(); else toast(error.message); }
      busy = false;
      await refresh();
      if (!wide.matches && sheet.open) show(apPrinted(d));
    },
    printReady: () => { const some = inStage('toship').filter(B.canPrint); if (some.length) B.print(some, async (notice) => { await refresh(); toast(notice); }); else toast('No AWB is ready to print yet'); },
    printAwb: () => {
      const some = parcels().filter((o) => ticked.has(o.id));
      if (!some.length) { toast('Tick the parcels first'); return; }
      const can = some.filter(B.canPrint);
      if (!can.length) { toast('None of these has an AWB to print. Book a courier first.'); return; }
      B.print(can, async (notice) => { ticked.clear(); await refresh(); toast(notice); });
    },
    bookMany: () => { const some = toBook().filter((o) => B.canBook(o) && (!ticked.size || ticked.has(o.id))); if (some.length) B.book(some, async (notice) => { ticked.clear(); await refresh(); if (notice) toast(notice); }); else toast('These parcels cannot be booked'); },
    tickAll: () => { const found = shownParcels(); const every = found.every((o) => ticked.has(o.id)); found.forEach((o) => (every ? ticked.delete(o.id) : ticked.add(o.id))); render(); },
    // products
    price: (slug) => showPrice(slug),
    units: (slug) => showStock(slug),
    launchDate: () => { showLaunchDate(); },
    monthStep: (n) => { const d = new Date(Date.UTC(picking.y, picking.m + Number(n), 1)); picking.y = d.getUTCFullYear(); picking.m = d.getUTCMonth(); showLaunchDate(false); },
    pick: (iso) => { picking.day = iso; sheetBody.querySelectorAll('[data-pick]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.pick === iso)); $('[data-picked]').textContent = pickedText(); $('[data-picked-done]').disabled = !pickedIso(); },
    pickedDone: () => { pricing.launch = pickedIso(); showPrice(pricing.slug); },
    pickedNone: () => { pricing.launch = null; showPrice(pricing.slug); },
    launch: (slug) => askLaunch(slug),
    launchYes: async (slug) => { if (await send('products', { action: 'status', slugs: [slug], status: 'active' })) { slide.close(); toast(`${product(slug).name} is on sale`); reload('products', 'news'); } },
    hide: async (slug) => { const p = product(slug); if (await ask(`Hide ${esc(p.name)}?`, 'It leaves the shop and buyers cannot order it. You can launch it again any time.', 'Hide') && await send('products', { action: 'status', slugs: [slug], status: 'draft' }, inSheet)) { slide.close(); toast('Hidden from the shop'); reload('products'); } },
    details: (slug) => { slide.close(); B.product(data('products'), product(slug)); },
    addProduct: () => { if (!data('products')) return; adding = null; desk.added = ''; if (wide.matches) openPage('#products/add'); else showAdd(1); },
    addStep: (n) => showAdd(Number(n)),
    addSave: async (status) => {
      const a = adding;
      const image = await send('product-image', { image: a.photo }, inSheet);
      if (!image) return;
      const base = a.size.trim();
      const options = [['1', a.price, a.was], ['2', a.two, ''], ['3', a.three, '']].filter(([, p]) => p.trim()).map(([n, p, was]) => ({ size: n === '1' ? base : `${base} x ${n}`, price: readRm(p), was: was.trim() ? readRm(was) : null, units: Number(n) }));
      const r = await send('products', { action: 'save', product: { name: a.name.trim(), cat: a.cat, image: image.url || image.image || image.path, images: [], ml: '', description: '', highlights: [], how: '', status, options } }, inSheet);
      if (!r) return;
      kept.products = { at: Date.now(), data: await call('products?days=30'), busy: false, failed: '' };
      const key = product(r.slug)?.stockKeys[0];
      if (a.units.trim() && key) { await send('products', { action: 'stock', key, count: Number(a.units) }); reload('products'); }
      adding = null;
      if (wide.matches) { if (status === 'active') { desk.added = r.slug; render(); toTop(); } else { openPage(`#products/${r.slug}`); toast('Saved as draft'); } return; }
      later();
      if (status === 'active') showAdded(r.slug); else { slide.close(); toast('Saved as draft'); }
    },
    // marketing, analytics, shipping
    voucherNew: () => { closeMenu(); if (data('marketing') || where()[0] !== 'marketing') showVoucher(''); },
    voucherEdit: (code) => showVoucher(code),
    voucherToggle: async (code) => { const v = data('marketing').vouchers.find((x) => x.code === code); if (await send('marketing', { action: 'pause', code, off: !v.off })) { toast(v.off ? `${code} is active` : `${code} is paused`); reload('marketing'); } },
    voucherDelete: async (code) => { if (await ask(`Delete ${esc(code)}?`, 'Buyers cannot use it any more. Orders that used it stay the same.', 'Delete') && await send('marketing', { action: 'delete', code }, inSheet)) { slide.close(); toast('Voucher deleted'); reload('marketing'); } },
    spend: () => showSpend(),
    spendDelete: async (id) => { if (await ask('Remove this spend?', 'The ad return is counted again without it.', 'Remove') && await send('ads', { action: 'delete', id: Number(id) })) { toast('Removed'); reload('ads'); } },
    sync: async () => { closeDots(); if (await send('meta-catalog', { action: 'sync' })) { toast('Meta is reading the list'); reload('catalog'); } },
    rates: () => showRates(),
    courier: async (name, b) => { const now = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', now); if (await send('shipments', { action: 'courier', name, on: now })) toast(now ? `${name} is on` : `${name} is off`); reload('shipments', 'settings'); },
    // integrations
    chipTest: async () => { const r = await send('settings', { action: 'testChip' }); if (r) toast('CHIP is connected'); },
    method: async (key, b) => { const off = data('settings').chip.options.filter((o) => (o.key === key ? b.getAttribute('aria-checked') === 'true' : !o.on)).map((o) => o.key); if (await send('settings', { action: 'payments', off })) toast('Saved'); reload('settings'); },
    sender: () => showSender(),
    setMain: async (name) => { if (await send('shipments', { action: 'default', name })) { toast(`${name} is now the default`); reload('shipments', 'settings'); } },
    mainCourier: () => showMain(),
    main: async (name) => { if (await saveShipping({ courier: name }, inSheet)) { slide.close(); toast(`${name} is booked first`); reload('settings', 'shipments'); } },
    autoBook: async (_, b) => { const now = b.getAttribute('aria-checked') !== 'true'; if (now && !await ask('Turn on Auto-book AWB?', 'Every paid order books a courier by itself and is paid from your EasyParcel credit.', 'Turn on')) return; if (await saveShipping({ autoBook: now })) toast(now ? 'Auto-book is on' : 'Auto-book is off'); reload('settings'); },
    credit: () => { reload('parcel'); toast('Checking your credit'); },
    epOff: async () => { closeDots(); if (await ask('Disconnect EasyParcel?', 'You cannot book couriers or print AWBs here until you connect it again.', 'Disconnect') && await send('shipping', { action: 'disconnect' })) { toast('EasyParcel is disconnected'); reload('settings', 'parcel'); B.reload(); } },
    pixelEdit: () => showPixel(),
    // notifications
    news: (mark_) => { const n = newsList().find((x) => x.mark === mark_); if (!n) return; seen.add(mark_); keepSeen(); const to = newsGoes(n); render(); if (to.order) { if (find(to.order)) showOrder(to.order); else toast('Order not found'); } else if (to.product) showProduct(to.product); else goTo(to.to); },
    newsAll: () => { newsList().forEach((n) => seen.add(n.mark)); keepSeen(); render(); },
    choose: async (what, b) => {
      const [way, id] = what.split(':');
      const n = data('settings').notify;
      const next = { alerts: { ...n.alerts }, phone: { ...n.phone }, buyer: { ...n.buyer } };
      next[way][id] = !next[way][id];
      b.setAttribute('aria-checked', next[way][id]);
      if (await send('settings', { action: 'notify', to: n.to, ...next })) toast('Saved');
      reload('settings');
    },
    emailsEdit: () => showEmails(),
    emailTest: async () => { const r = await send('settings', { action: 'testEmail' }); if (r) toast(`Sent to ${r.to.join(', ')}`); },
    pushOn: () => pushOn(),
    pushOff: () => pushRemove(B.push.id()),
    pushTest: async () => { closeDots(); const r = await send('settings', { action: 'pushTest' }); if (r) toast(`Sent to ${plural(r.sent, 'device')}`); reload('settings'); },
    deviceRemove: (id) => pushRemove(id),
    // staff
    staffNew: () => { closeMenu(); closeDots(); showAddStaff(); },
    person: (username) => showPerson(username),
    invite: (id) => showInvite(id),
    inviteRenew: async (id) => { const i = data('staff').invites.find((x) => String(x.id) === id); const r = await send('staff', { action: 'renew', id: i.id }, inSheet); if (r) { showLink({ ...i, token: r.token }); reload('staff'); } },
    inviteWithdraw: async (id) => { const i = data('staff').invites.find((x) => String(x.id) === id); if (await send('staff', { action: 'withdraw', id: i.id }, inSheet)) { slide.close(); toast('Invitation cancelled'); reload('staff'); } },
    staffReset: async (username) => { const p = data('staff').team.find((x) => x.username === username); if (!await ask('Make a new password link?', `${esc(p.name)} chooses a new password with it. The old password works until then.`, 'Make link')) return; const r = await send('staff', { action: 'reset', username }, inSheet); if (r) { showLink({ ...p, token: r.token }, true); reload('staff'); } },
    staffRemove: async (username) => { const p = data('staff').team.find((x) => x.username === username); if (await ask(`Remove ${esc(p.name)}?`, 'They are signed out at once and cannot sign in again.', 'Remove') && await send('staff', { action: 'remove', username }, inSheet)) { slide.close(); toast('Removed'); reload('staff'); } },
  };
  // All ticked orders in one file. What could not be printed is kept for the summary
  const apPrinted = (d) => {
    const left = doneRows(d);
    return `${top(`${d.n} AWB ready`)}<p class="ap-after">${plural(d.moved, 'order')} moved to Shipped</p>${left.length ? `<div class="ap-pick-left">${apLeft(left)}</div>` : ''}<a class="co-button" href="${d.url}" target="_blank" rel="noopener">Open AWB File</a><button class="co-button is-line" type="button" data-close>Done</button>`;
  };
  const printPicked = (some) => {
    const can = some.filter(B.canPrint);
    if (!can.length || batch.now) return;
    const left = some.filter((o) => !can.includes(o)).map((o) => o.id);
    if (sheet.open) slide.close();
    batch.now = { n: 0, total: can.length, last: '' };
    batch.seen = false;
    B.print(can, async (notice, result) => {
      if (batch.url) URL.revokeObjectURL(batch.url);
      batch.url = result.url;
      const here = where()[0] === 'orders' && picks();
      batch.now = null;
      ticked.clear();
      batch.done = { ...result, left, at: Date.now() };
      const d = batch.done;
      await refresh();
      if (!here) { batch.done = null; toast(notice); } else if (!wide.matches) show(apPrinted(d));
    }, {
      step: (o) => { batch.now.n += 1; batch.now.last = `${o.id} · ${B.courierOf(o) || 'EasyParcel'}`; showProgress(); },
      failed: () => { batch.now = null; render(); },
    });
    render();
  };
  // Tabs and chips of a page: data-… and the filter it sets
  const pickers = { stage: 'stage', products: 'products', finance: 'finance', shipping: 'shipping', marketing: 'marketing', analytics: 'analytics', tag: 'tag', newstab: 'news', alerts: 'alerts' };

  const onClick = (e) => {
    const b = e.target.closest('button, a, [data-close-menu]');
    if (!e.target.closest('.ap-menu, [data-dots]')) closeDots();
    if (b?.closest('.dk-found') || !e.target.closest('.dk-seek')) setTimeout(closeFound); // after the row has done its work
    if (!b || !$('#phone').contains(b) || b.closest('.ap-login, .ap-question, .ap-welcome')) return;
    if (b.dataset.awb) { const o = find(b.dataset.awb); if (o && !o.shipped_at) setTimeout(async () => { if (await ask('Mark as shipped?', `The AWB of ${esc(o.id)} is open. Is the parcel going out?`, 'Mark shipped')) orderDo(o.id, 'shipped', 'Marked as shipped'); }, 600); return; }
    if (b.matches('.ap-menu a')) closeDots();
    if (b.matches('#more a')) { closeMenu(); return; }
    if (b.closest('#view') && b.closest('.ap-tabs, .ap-chips, .dk-tabs, .dk-chips')) {
      for (const [attr, name] of Object.entries(pickers)) if (attr in b.dataset) { filter[name] = b.dataset[attr]; filter.page = 0; if (name === 'shipping' || name === 'stage') unpick(); if (topNow() > 0 && b.closest('.ap-tabs')) toTop(); render(); if (wide.matches) $(`#view [data-${attr}="${CSS.escape(b.dataset[attr])}"]`)?.focus({ preventScroll: true }); return; }
    }
    if (b.matches('.ap-menu button')) closeDots();
    for (const name of Object.keys(b.dataset)) if (Object.hasOwn(taps, name) && !(name === 'day' && !b.closest('.ap-days, .dk-week'))) { if (busy && name !== 'close') return; taps[name](b.dataset[name], b); return; }
  };

  // ---------- What is sent from each form ----------
  const say = (f, name, text) => { const field = name && f.elements.namedItem(name); if (field?.setAttribute) { field.setAttribute('aria-invalid', 'true'); field.focus(); } wrongIn(f)(text); };
  const wholeNumber = (v, max) => (/^\d+$/.test(v.trim()) && Number(v) <= max ? Number(v) : null);
  const forms = {
    refund: async (f, v) => { const sen = readRm(v.amount, 1); if (sen === null) return say(f, 'amount', 'Enter the amount in RM, such as 39 or 39.90.'); if (await send('refunds', { action: 'add', orderId: f.dataset.id, amount: sen, reason: v.reason }, wrongIn(f))) await orderDone(f.dataset.id, 'Refund saved. See Finance.'); return undefined; },
    cancel: async (f, v) => { if (await send('orders', { id: f.dataset.id, action: 'cancel', reason: v.reason }, wrongIn(f))) await orderDone(f.dataset.id, 'Order cancelled'); },
    price: async (f) => {
      const p = product(f.dataset.id);
      for (const [i, o] of pricing.options.entries()) { const bad = wrongPrice(o); if (bad) return say(f, `${bad[0]}:${i}`, bad[1]); }
      const changes = {};
      pricing.options.forEach((o, i) => { const next = { price: readRm(o.price), was: o.was.trim() ? readRm(o.was) : null }; if (next.price !== p.options[i].price || next.was !== (p.options[i].was || null)) changes[o.id] = next; });
      if (Object.keys(changes).length && !await send('products', { action: 'prices', changes }, wrongIn(f))) return undefined;
      const launch = pricing.launch || null;
      const moved = !onSale(p) && launch !== (p.launch || null);
      if (moved && !await send('products', { action: 'launch', slug: p.slug, at: launch }, wrongIn(f))) return undefined;
      pricing = null;
      slide.close();
      toast(moved && launch ? `Launch set for ${launchDay(launch)}` : 'Price saved');
      reload('products', 'news', 'catalog');
      return undefined;
    },
    stock: async (f, v) => {
      const items = stockRows(product(f.dataset.id));
      const jobs = [];
      for (const s of items) {
        const left = v[`left:${s.key}`].trim();
        const low = wholeNumber(v[`low:${s.key}`] || '0', 9999);
        if (low === null) return say(f, `low:${s.key}`, 'Enter a whole number.');
        if (left === '') { if (s.left !== null) return say(f, `left:${s.key}`, 'Enter a whole number. Use 0 when there is none left.'); continue; }
        const n = wholeNumber(left, 100000);
        if (n === null) return say(f, `left:${s.key}`, 'Enter a whole number.');
        if (n !== s.left || low !== (s.low ?? LOW)) jobs.push({ action: 'stock', key: s.key, count: n, low });
      }
      for (const job of jobs) if (!await send('products', job, wrongIn(f))) return undefined;
      slide.close();
      toast('Stock saved');
      reload('products', 'news');
      return undefined;
    },
    add1: async (f, v) => {
      Object.assign(adding, { name: v.name, size: v.size, cat: v.cat });
      if (!adding.photo) return say(f, '', 'Choose a photo.');
      if (v.name.trim().length < 2) return say(f, 'name', 'Enter the product name.');
      if (!v.size.trim()) return say(f, 'size', 'Enter the size, such as 135ml.');
      showAdd(2);
      return undefined;
    },
    add2: async (f, v) => {
      Object.assign(adding, v);
      const bad = wrongPrice(adding);
      if (bad) return say(f, bad[0], bad[1]);
      for (const [name, n] of [['two', 2], ['three', 3]]) if (v[name].trim() && readRm(v[name]) === null) return say(f, name, `Enter the price for ${n} units in RM, or leave it empty.`);
      if (v.units.trim() && wholeNumber(v.units, 100000) === null) return say(f, 'units', 'Enter a whole number, or leave it empty.');
      showAdd(3);
      return undefined;
    },
    voucher: async (f, v) => {
      const now = f.dataset.id && data('marketing').vouchers.find((x) => x.code === f.dataset.id);
      const value = v.type === 'fixed' ? readRm(v.value) : v.type === 'percent' ? Number(v.value) : 0;
      if (v.type === 'fixed' && value === null) return say(f, 'value', 'Enter the amount in RM, such as 10.');
      if (await send('marketing', { action: 'voucher', was: f.dataset.id || undefined, code: v.code.trim().toUpperCase(), type: v.type, value, start: v.start || null, end: v.end || null, limit: v.limit.trim() || null, off: now ? now.off : false }, wrongIn(f))) { slide.close(); toast(now ? 'Voucher saved' : 'Voucher created'); reload('marketing'); if (where()[0] !== 'marketing') goTo('#marketing/vouchers'); }
      return undefined;
    },
    spend: async (f, v) => { const sen = readRm(v.amount); if (sen === null) return say(f, 'amount', 'Enter the amount in RM, such as 50.'); if (await send('ads', { action: 'add', channel: v.channel, start: v.start, end: v.end, amount: sen, note: v.note }, wrongIn(f))) { slide.close(); toast('Spend saved'); reload('ads'); } return undefined; },
    rates: async (f, v) => {
      const rates = {}; const free = {};
      for (const [id] of zones) {
        rates[id] = readRm(v[`rate:${id}`], 0);
        free[id] = v[`free:${id}`].trim() ? readRm(v[`free:${id}`], 0) : null;
        if (rates[id] === null) return say(f, `rate:${id}`, 'Enter the postage in RM, such as 8.');
        if (v[`free:${id}`].trim() && free[id] === null) return say(f, `free:${id}`, 'Enter an amount in RM, or leave it empty.');
      }
      if (await send('shipments', { action: 'rates', rates, free }, wrongIn(f))) { slide.close(); toast('Rates saved'); reload('shipments', 'settings'); }
      return undefined;
    },
    sender: async (f, v) => { if (await saveShipping({ pickup: v }, wrongIn(f))) { slide.close(); toast('Pickup address saved'); reload('settings'); } },
    pixel: async (f, v) => { if (await send('settings', { action: 'metaPixel', pixelId: v.pixel }, wrongIn(f))) { slide.close(); toast(v.pixel.trim() ? 'Meta Pixel is on' : 'Meta Pixel is off'); reload('settings', 'marketing'); } },
    emails: async (f, v) => { const n = data('settings').notify; if (await send('settings', { action: 'notify', to: v.emails.split(/[,;\s]+/).filter(Boolean), alerts: n.alerts, phone: n.phone, buyer: n.buyer }, wrongIn(f))) { slide.close(); toast('Saved'); reload('settings'); } },
    staff: async (f, v) => { const r = await send('staff', { action: 'invite', name: v.name, role: v.role }, wrongIn(f)); if (r) { showLink({ name: v.name.trim(), role: v.role, token: r.token }); reload('staff'); } },
    person: async (f, v) => { if (await send('staff', { action: 'edit', username: f.dataset.id, name: v.name, role: v.role }, wrongIn(f))) { slide.close(); toast('Saved'); reload('staff'); } },
    name: async (f, v) => { if (await send('account', { action: 'name', name: v.name }, wrongIn(f))) { user.name = v.name.trim(); toast('Name saved'); render(); } },
    password: async (f, v) => { if (v.next.length < 8) return say(f, 'next', 'Use 8 characters or more.'); if (await send('account', { action: 'password', current: v.current, next: v.next }, wrongIn(f))) { f.reset(); toast('Password changed'); goTo(myBack()); } return undefined; },
    email: async (f, v) => { if (await send('account', { action: 'email', email: v.email, current: v.current }, wrongIn(f))) { user.email = v.email.trim(); toast('Recovery email saved'); f.reset(); goTo('#settings'); } },
  };
  const onSubmit = (e) => {
    const f = e.target;
    if (!(f.dataset.form in forms)) return;
    e.preventDefault();
    if (busy) return;
    wrongIn(f)('');
    forms[f.dataset.form](f, Object.fromEntries([...new FormData(f)].filter(([, x]) => typeof x === 'string')));
  };
  const onInput = (e) => {
    const t = e.target;
    const f = t.form;
    t.removeAttribute('aria-invalid');
    if (t.matches('[data-find]')) {
      filter.find = t.value;
      filter.page = 0;
      const half = $('.dk-peek');
      if (half) { const o = openOrder(); half.outerHTML = isPacker() ? dkHalf(o) : dkBeside(o); }
      $('#results').innerHTML = (wide.matches ? { orders: deskOrderList, products: deskProductList, customers: dkCustomerList } : { orders: orderList, products: productList, customers: customerList })[where()[0]]();
      markPicked();
      return;
    }
    if (t.matches('[data-seek]')) {
      const text = t.value.trim();
      if (t.closest('.dk-seek')) { buyers(); list(); $('.dk-found').hidden = !text; if (text) $('.dk-found').innerHTML = seek(text); return; }
      $('.ap-found').hidden = !text;
      $('.ap-all').hidden = Boolean(text);
      if (text) $('.ap-found').innerHTML = seek(text);
      return;
    }
    if (t.name === 'launch-time') { picking.time = t.value; $('[data-picked]').textContent = pickedText(); $('[data-picked-done]').disabled = !pickedIso(); return; }
    if (!f || !f.dataset.form) return;
    const error = $('.co-error[role]', f);
    if (error) error.textContent = '';
    if (f.dataset.form === 'price') {
      const [name, i] = t.name.split(':');
      const o = pricing.options[i];
      o[name] = t.value;
      $(`[data-now="${i}"]`, f).innerHTML = onWebsite(o);
      const [was, price] = [readRm(o.was), readRm(o.price)];
      const bad = Boolean(was && price && price >= was);
      if (bad) { error.textContent = 'New price must be lower than the original price.'; f.elements.namedItem(`price:${i}`).setAttribute('aria-invalid', 'true'); } else f.elements.namedItem(`price:${i}`).removeAttribute('aria-invalid');
      $('[type=submit]', f).disabled = pricing.options.some((x) => { const [a, b] = [readRm(x.was), readRm(x.price)]; return a && b && b >= a; });
    }
    if (f.dataset.form === 'add2') { adding[t.name] = t.value; const now = $('[data-now]', f); if (now) now.innerHTML = adding.price ? onWebsite(adding) : '<small>Enter the prices to see the preview</small>'; }
    if (f.dataset.form === 'add1' && Object.hasOwn(adding, t.name)) adding[t.name] = t.value;
    if ($('[data-seen]')) $('[data-seen]').innerHTML = dkSeen();
    if (f.dataset.form === 'voucher' && t.name === 'type') $('[data-value]', f).hidden = t.value === 'ship';
  };
  const repick = (again) => { batch.done = null; batch.seen = false; render(); $(`#view ${again}`)?.focus({ preventScroll: true }); };
  const onChange = async (e) => {
    const t = e.target;
    if (t.matches('[data-tick-every]')) { const found = orderResults(); const every = found.every((o) => ticked.has(o.id)); found.forEach((o) => (every ? ticked.delete(o.id) : ticked.add(o.id))); repick('[data-tick-every]'); return; }
    if (t.matches('[data-tick]')) { if (t.checked) ticked.add(t.value); else ticked.delete(t.value); if (where()[0] === 'orders') repick(`[data-tick][value="${CSS.escape(t.value)}"]`); else if (filter.shipping === 'awb') render(); return; }
    if (t.dataset.share) { share[t.dataset.share] = t.value; $('#share-link').value = shareLink(); $('.ad-share [data-copy]').dataset.copy = shareLink(); return; }
    if (t.matches('.ap-pick input') && t.files[0]) {
      const f = t.form;
      for (const k of ['name', 'size', 'cat']) adding[k] = f.elements.namedItem(k).value;
      try { adding.photo = await readPhoto(t.files[0]); showAdd(1); } catch { wrongIn(f)('This photo could not be used. Choose a JPG or PNG photo.'); }
    }
  };

  // ---------- Welcome: after every sign in, and once on a device that has not opened these pages yet ----------
  const WELCOME = 'chez-welcome';
  const greeted = () => { try { return localStorage.getItem(WELCOME) === '1'; } catch { return true; } };
  const welcome = (fade) => {
    const packer = isPacker();
    const lines = packer ? [['parcel', 'Parcels to Send', 'See what to pack and what was sent today.'], ['print', 'Pack and Print', 'Mark orders as packed and print the AWB once it is booked.'], ['truck', 'Tracking Numbers', 'The tracking number comes with the AWB. Mark the order as shipped when it goes out.']]
      : [['chart', 'Your Day at a Glance', 'See sales and what needs your attention on Home.'], ['grid', 'Every Menu in One Place', wide.matches ? 'Shipping, Marketing, Analytics and Settings are in the sidebar.' : 'Tap More for Shipping, Marketing, Analytics and Settings.'], ['bell', 'Notifications That Help', wide.matches ? 'See new orders, low stock and launch reminders.' : 'Tap the bell for new orders, low stock and launch reminders.'], ['tag', 'Prices and Launches', isOwner() ? 'Change prices and launch new products yourself.' : 'See every price and what launches next.']];
    const w = document.createElement('dialog');
    w.className = `ap-welcome${fade ? ' is-soft' : ''}`;
    w.setAttribute('aria-labelledby', 'welcome-title');
    w.innerHTML = `<div><h1 id="welcome-title" tabindex="-1" autofocus><b>Welcome to the new</b> Seller Center</h1><ul>${lines.map(([i, a, b]) => `<li><img src="${IMG}welcome-${i}.svg" width="38" height="38" alt=""><p><strong>${a}</strong>${b}</p></li>`).join('')}</ul>
      <footer><img src="${IMG}welcome-people.svg" width="34" height="28" alt=""><p>${packer ? 'Buyer names, addresses and phone numbers are only for sending parcels. Please do not share them.' : 'Sales and customer details are only shown to the people the owner adds in Staff &amp; Roles.'}</p><details><summary>See how data is protected…</summary><p>Each person signs in with their own password. Orders are kept on the server and are never part of the public website. Changes are written in the Audit log, and everyone is signed out after 7 days.</p></details><button type="button">Continue</button></footer></div>`;
    $('#phone').append(w);
    w.showModal();
    const end_ = () => { try { localStorage.setItem(WELCOME, '1'); } catch {} w.classList.add('is-leaving'); setTimeout(() => w.remove(), 320); };
    $('button', w).addEventListener('click', end_);
    w.addEventListener('cancel', (e) => { e.preventDefault(); end_(); });
  };
  // The logo fills in from left to right while the Seller Center loads. One round takes 1.8 s and the logo is whole from 1.2 s
  const loading = () => {
    const box_ = document.createElement('div');
    box_.className = 'ap-loading';
    box_.setAttribute('role', 'status');
    box_.innerHTML = '<i class="ap-loading-logo" aria-hidden="true"><i></i></i><span class="sr-only">Opening the Seller Center</span>';
    $('#phone').append(box_);
    const began = performance.now();
    return {
      done: () => new Promise((then) => {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { then(); return; }
        const past = performance.now() - began;
        const at = past % 1800;
        setTimeout(then, past < 1200 || at < 1200 ? 1200 - at : at < 1500 ? 0 : 3000 - at);
      }),
      stop: () => { box_.classList.add('is-leaving'); setTimeout(() => box_.remove(), 320); },
    };
  };

  // ---------- Signing in ----------
  let mode = 'login'; // 'join': an invited person. 'staff': a new password from the owner's link. 'forgot', 'sent', 'owner' and 'changed': the owner's way back in by email
  let ticket = ''; // the secret in a link
  let asked = ''; // the username a link was asked for
  let waitTimer;
  let logo = null; // the logo on screen right after a sign in
  const linked = () => location.hash.match(/^#(join|reset)\/([\w-]{16,200})$/);
  // What the page shows: { icon, a, b (the two parts of the title), text, user, pass, button, second, foot: [title, text], back }
  const face = ({ icon: i, a, b, text = '', user: named, pass, button, second = '', foot, back }) => {
    const login = $('#login');
    const f = $('form', login);
    clearInterval(waitTimer);
    login.classList.toggle('has-icon', Boolean(i));
    $('.ap-login-icon', login).innerHTML = i ? icon(i) : '';
    $('.ap-login-back', login).hidden = !back;
    $('h1', login).innerHTML = `<b>${a}</b> ${b}`;
    $('form > p', login).textContent = text;
    f.elements.username.closest('.co-field').hidden = !named;
    f.elements.username.readOnly = named === 'shown';
    $('.ad-secret', f).hidden = !pass;
    $('[data-label]', f).textContent = pass || 'Password';
    f.elements.password.autocomplete = pass === 'Password' ? 'current-password' : 'new-password';
    $('.co-fields', f).hidden = !named && !pass;
    $('[type=submit]', f).textContent = button;
    $('.ap-login-second', f).innerHTML = second;
    $('.co-error', f).textContent = '';
    $('footer', login).innerHTML = foot ? `${foot[0]}<span>${foot[1]}</span>` : '';
  };
  const askOwner = 'Ask the store owner for a new link.';
  const faceLogin = () => { mode = 'login'; ticket = ''; face({ a: 'Sign in to your', b: 'Seller Center', user: true, pass: 'Password', button: 'Sign in', foot: ['<button type="button" data-forgot>Forgot your password?</button>', askOwner] }); };
  const faceForgot = () => { mode = 'forgot'; face({ icon: 'lock', a: 'Forgot your', b: 'password?', text: 'Enter the owner’s username. We will email a link to choose a new password.', user: true, button: 'Email me a link', back: true, foot: ['<strong>Not the owner?</strong>', askOwner] }); };
  const faceSent = () => {
    mode = 'sent';
    face({ icon: 'mail', a: 'Check your', b: 'email', text: 'If the username is right, a link is on its way to the owner’s recovery email. It works once, for 30 minutes.', button: 'Back to sign in', back: true, second: '<button class="co-button is-soft" type="button" data-again disabled></button>',
      foot: ['<strong>No email?</strong>', `Look in Spam, or <a href="${esc(developer('I cannot sign in to the Seller Center and the email did not arrive.'))}" target="_blank" rel="noopener">contact your developer</a>.`] });
    const again = $('#login [data-again]');
    const until = Date.now() + 45000;
    const tick = () => { const left = Math.max(0, Math.ceil((until - Date.now()) / 1000)); again.disabled = left > 0; again.textContent = left ? `Send again in 0:${String(left).padStart(2, '0')}` : 'Send again'; if (!left) clearInterval(waitTimer); };
    tick();
    waitTimer = setInterval(tick, 1000);
  };
  const faceEnded = (owner) => { mode = owner ? 'again' : 'ended'; face({ icon: 'close', a: 'This link', b: 'has ended', text: owner ? 'It was already used, or 30 minutes have passed. Ask for a new one.' : 'A link works once and ends after 48 hours. Ask the store owner to send you a new one.', button: owner ? 'Email me a new link' : 'Go to sign in', second: owner ? '<button class="co-button is-soft" type="button" data-signin>Back to sign in</button>' : '' }); };
  const open = async () => { // a link: what is it for?
    const [, kind, token] = linked();
    ticket = token;
    try {
      const l = await call('access', { action: 'open', token });
      mode = l.kind;
      if (l.kind === 'join') face({ icon: 'user', a: 'Join the', b: 'team', text: `Hi ${l.name}, you are invited to the Seller Center as ${roles[l.role]}. Choose your own username and password.`, user: true, pass: 'Password, 8 characters or more', button: 'Create account', foot: ['<strong>Keep it to yourself</strong>', 'Do not share your password, not even with the store owner.'] });
      else face({ icon: 'lock', a: 'Choose a new', b: 'password', text: 'Use 8 characters or more.', user: 'shown', pass: 'New password', button: 'Save password', foot: ['<strong>What happens next?</strong>', `Your other devices are signed out.${l.kind === 'staff' ? ' Do not share your password, not even with the store owner.' : ''}`] });
      $('#login form').elements.username.value = l.username || '';
    } catch (error) {
      if (error.status === 410) { history.replaceState(null, '', location.pathname); ticket = ''; faceEnded(kind === 'reset'); } else { faceLogin(); $('#login .co-error').textContent = error.message; }
    }
    $('#login').hidden = false;
  };
  const setLogin = () => {
    const login = $('#login');
    const f = $('form', login);
    const problem = $('.co-error', f);
    $('[data-eye]', f).addEventListener('click', (e) => { const p = f.elements.password; p.type = p.type === 'password' ? 'text' : 'password'; e.currentTarget.setAttribute('aria-pressed', p.type === 'text'); });
    login.addEventListener('click', async (e) => {
      if (e.target.closest('[data-forgot]')) { faceForgot(); return; }
      if (e.target.closest('[data-signin], .ap-login-back')) { faceLogin(); return; }
      const again = e.target.closest('[data-again]');
      if (again) { again.disabled = true; try { await call('access', { action: 'forgot', username: asked }); faceSent(); } catch (error) { problem.textContent = error.message; } }
    });
    f.addEventListener('input', () => { problem.textContent = ''; });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = $('[type=submit]', f);
      if (button.disabled) return;
      const { username, password } = f.elements;
      if (['sent', 'ended'].includes(mode)) { faceLogin(); return; }
      if (mode === 'again') { faceForgot(); return; }
      if (mode === 'changed') { logo = loading(); B.enter(); return; }
      if (['join', 'staff', 'owner'].includes(mode) && password.value.length < 8) { problem.textContent = 'Use 8 characters or more for the password.'; password.focus(); return; }
      button.disabled = true;
      problem.textContent = '';
      const text = button.textContent;
      try {
        if (mode === 'forgot') { asked = username.value; await call('access', { action: 'forgot', username: asked }); faceSent(); } else if (mode === 'login') {
          button.textContent = 'Signing in…';
          await B.request('/api/admin/login', 'POST', { username: username.value, password: password.value });
          button.textContent = text;
          f.reset();
          logo = loading();
          B.enter();
        } else {
          const owner = mode === 'owner';
          button.textContent = 'One moment…';
          await call('access', { action: 'use', token: ticket, password: password.value, ...(mode === 'join' ? { username: username.value } : {}) });
          button.textContent = text;
          history.replaceState(null, '', location.pathname);
          ticket = '';
          f.reset();
          if (owner) { mode = 'changed'; face({ icon: 'check', a: 'Password', b: 'changed', text: 'You are signed in here. Other devices need the new password.', button: 'Go to Seller Center', foot: ['<strong>Keep it to yourself</strong>', 'Staff sign in with their own passwords.'] }); } else { logo = loading(); B.enter(); }
        }
      } catch (error) {
        button.textContent = text;
        if (error.status === 410) { history.replaceState(null, '', location.pathname); faceEnded(mode === 'owner'); } else { problem.textContent = error.message; if (mode === 'login') password.focus(); }
      }
      button.disabled = false;
    });
  };

  // ---------- The page itself ----------
  const shell = () => {
    $('#phone').innerHTML = `<section class="ap-login" id="login" hidden>
      <button class="ap-login-back" type="button" aria-label="Back to sign in" hidden>${icon('back')}</button>
      <img class="ap-login-logo" src="/assets/logo.png" width="408" height="192" alt="Chez Professional"><i class="ap-login-icon" aria-hidden="true"></i>
      <form novalidate><h1></h1><p></p>
        <div class="co-fields"><label class="co-field"><input name="username" placeholder=" " maxlength="40" autocomplete="username" autocapitalize="none" spellcheck="false"><span>Username</span></label>
        <label class="co-field ad-secret"><input name="password" type="password" placeholder=" " maxlength="200" autocomplete="current-password"><span data-label>Password</span><button type="button" data-eye aria-label="Show password" aria-pressed="false"></button></label></div>
        <p class="co-error" role="alert"></p><button class="co-button" type="submit">Sign in</button><div class="ap-login-second"></div></form><footer></footer>
      <aside class="dk-login"><div><h2>Your shop, in one place</h2><p>Orders, parcels, products and sales</p></div><svg viewBox="0 0 672 496" preserveAspectRatio="none" aria-hidden="true"><path fill="#d9b397" d="M0 80C150-10 290 40 430 80C570 120 600 60 672 0V496H0Z"/><path fill="#cda087" d="M0 240C170 170 360 240 672 150V496H0Z"/><path fill="#c4957a" d="M150 496C300 370 500 400 672 320V496Z"/></svg><img src="${IMG}admin-art-products.svg" alt=""></aside></section>
    <div class="ad-app" id="phone-app" hidden><aside class="ad-side"><div class="ad-brand"><img src="/admin/dash/logo-bw.png?v=1" width="36" height="36" alt=""><p><strong>Chez Professional</strong>Seller Center</p></div>
      <div class="dk-seek"><label>${icon('search')}<span class="sr-only">Search Seller Center</span><input type="search" data-seek placeholder="Search" autocomplete="off"></label><div class="dk-found" hidden></div></div>
      <nav aria-label="Sections"></nav><div class="ad-me"><a href="#settings/name"></a><button type="button" data-logout aria-label="Log out" title="Log out">${icon('logout')}</button></div></aside>
      <div class="ad-body"><div class="ad-pull" aria-hidden="true"></div><main class="ap" id="view" tabindex="-1"></main></div>
      <div class="ad-over" id="more" hidden></div><nav class="ad-tabs" aria-label="Main sections"></nav><div class="ap-print" role="region" aria-label="Print AWB" hidden></div></div>
    <dialog class="sheet ad-sheet" id="sheet" aria-labelledby="sheet-title"><div class="drawer-panel sheet-panel" id="sheet-body"></div></dialog>
    <p class="ad-toast" role="status" popover="manual"></p><div class="ad-tip" hidden></div>`;
    sheet = $('#sheet');
    sheetBody = $('#sheet-body');
    slide = panelOf(sheet);
    faceLogin();
    setLogin();
    setPull();
    const root = $('#phone');
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    root.addEventListener('focusout', () => { if (owed) setTimeout(later, 50); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && on) { closeDots(); closeMenu(true); closeFound(); } });
    document.querySelector('[data-new-design]')?.addEventListener('click', () => { try { sessionStorage.removeItem(CLASSIC); } catch {} location.reload(); });
    document.addEventListener('pointerover', showTip);
    document.addEventListener('focusin', showTip);
    let frame = 0;
    document.addEventListener('scroll', (e) => { // caught on its way down: the body's own scroll does not reach window
      if (e.target !== document && e.target !== document.body) return;
      moved = Date.now();
      if (on && wide.matches && !desk.from) desk.y = topNow(); // where to come back to
      frame ||= requestAnimationFrame(() => { frame = 0; if (!on) return; hideTip(); push(); shrink(); armPull(topNow() <= 0); });
    }, { passive: true, capture: true });
    window.addEventListener('resize', () => { push(); shrink(); });
    window.addEventListener('hashchange', () => { if (linked()) { location.reload(); return; } if (!on) return; if (sheet.open) slide.close(); go(); });
    const quiet = () => { if (on && started && !document.hidden && !sheet.open && !typing() && !filled() && !$('#phone dialog[open]') && !document.querySelector('body > dialog[open]')) refresh(); };
    setInterval(quiet, 60000);
    let left = 0;
    document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (Date.now() - left > 20000) quiet(); });
  };
  // A <dialog> whose panel slides up. Closes with Esc or a tap beside it
  const panelOf = (dialog) => {
    const inner = $('.drawer-panel', dialog);
    let closing;
    dialog.classList.add('drawer');
    dialog.tabIndex = -1;
    dialog.autofocus = true; // not its first button: Safari would draw a box around it
    const close = () => {
      if (!dialog.classList.contains('is-open')) return;
      dialog.classList.remove('is-open');
      clearTimeout(closing);
      closing = setTimeout(() => dialog.close(), parseFloat(getComputedStyle(inner).transitionDuration) * 1000 || 0);
    };
    dialog.addEventListener('cancel', (e) => { if (e.target !== dialog) return; e.preventDefault(); close(); });
    dialog.addEventListener('close', (e) => { if (e.target === dialog && !dialog.open) dialog.classList.remove('is-open'); });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
    return {
      close,
      open: () => { clearTimeout(closing); if (!dialog.open) dialog.showModal(); dialog.focus({ preventScroll: true }); inner.scrollTop = 0; inner.getBoundingClientRect(); dialog.classList.add('is-open'); },
    };
  };

  // Which design is on screen: these pages, unless the earlier one for computers was opened from Settings in this tab
  const CLASSIC = 'chez-classic';
  const classic = () => { try { return sessionStorage.getItem(CLASSIC) === '1'; } catch { return false; } };
  const decide = () => {
    const next = !classic() || media.matches || (started && isPacker()) || Boolean(linked()) || !['login'].includes(mode);
    if (next === on) return;
    on = next;
    document.documentElement.classList.toggle('ap-on', on);
    if (on) { if (started) { $('#phone-app').hidden = false; go(); } else B.wake(); } else { document.documentElement.classList.remove('is-blue', 'is-violet', 'dk-on'); if (sheet.open) sheet.close(); themeColour('#ffffff'); if (started) B.desktop(); }
  };

  return {
    get on() { return on; },
    attach(bridge) {
      B = bridge;
      shell();
      media.addEventListener('change', decide);
      wide.addEventListener('change', () => { closeMenu(); if (sheet.open) slide.close(); if (on && started) { render(); toTop(); } }); // the two widths have their own pages
      decide();
      if (linked()) open();
    },
    // admin.js is not signed in, or not any more. error: why the last try was refused
    login(error) {
      if (linked() || mode !== 'login') return;
      if (started) { location.reload(); return; } // nothing of the orders stays on the page
      $('#login').hidden = false;
      $('#phone-app').hidden = true;
      if (error) $('#login .co-error').textContent = error;
      if (logo) { logo.stop(); logo = null; }
    },
    // The orders are here (again)
    async loaded(person) {
      const first = !started;
      user = { ...user, ...person };
      if (!first) { later(); return; }
      if (linked()) return; // a link opened by someone who is signed in: the link first
      started = true;
      mode = 'login';
      $('#login').hidden = true;
      decide();
      drawNav();
      $('#phone-app').hidden = false;
      if (!on) { if (logo) { logo.stop(); logo = null; } return; }
      go();
      const signing = Boolean(logo);
      if (logo) await logo.done();
      if (signing || !greeted()) welcome(signing);
      if (logo) { const l = logo; logo = null; setTimeout(l.stop, 450); } // the welcome screen covers it by then
    },
    say(text) { if (on && started && text && !/^Loading/.test(text)) toast(text); },
    // From admin.js's own names of sections, and from a notification
    section(name) { goTo(`#${{ dashboard: 'home' }[name] || name}`); },
    order(id) { goTo(`#orders/${id}`); },
    changed() { stale(); later(); },
  };
})();
