/*
 * Meta (Facebook and Instagram) ads results for the admin Marketing page. Read only: nothing here
 * changes a campaign, a budget or an ad.
 *
 * Needs a Cloudflare secret META_ADS_TOKEN: a system-user access token from Meta Business
 * (Business settings > Users > System users > Generate token, permissions ads_read), with the
 * ad accounts and the pixel given to that system user. META_AD_ACCOUNT can list the ad account ids
 * to read (comma between them); without it, the shop's two accounts are read.
 */
const API = 'https://graph.facebook.com/v24.0';
const ACCOUNTS = '592506432639774,247501510755052';
// Meta reports a website purchase under several names; the first one found is used
const PURCHASE = ['omni_purchase', 'offsite_conversion.fb_pixel_purchase', 'purchase'];

export function metaAdsReady(env) {
  return !!(env && env.META_ADS_TOKEN);
}

function accounts(env) {
  return String(env.META_AD_ACCOUNT || ACCOUNTS).split(',').map((id) => id.trim().replace(/^act_/, '')).filter((id) => /^\d+$/.test(id));
}

async function get(env, path, params) {
  const query = new URLSearchParams(Object.assign({}, params, { access_token: env.META_ADS_TOKEN }));
  const res = await fetch(API + path + '?' + query);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error((data.error && data.error.message) || 'Meta answered ' + res.status);
  return data;
}

const sen = (value) => Math.round((Number(value) || 0) * 100);

function purchaseOf(list) {
  for (const type of PURCHASE) {
    const found = (list || []).find((a) => a.action_type === type);
    if (found) return Number(found.value) || 0;
  }
  return 0;
}

/** Totals of one insights row: spend and purchase value in sen, purchases, clicks, impressions. */
function totals(row) {
  return {
    spend: sen(row && row.spend),
    purchases: Math.round(purchaseOf(row && row.actions)),
    value: sen(purchaseOf(row && row.action_values)),
    clicks: Number(row && row.clicks) || 0,
    impressions: Number(row && row.impressions) || 0
  };
}

async function oneAccount(env, id, since, until) {
  const act = '/act_' + id;
  const time_range = JSON.stringify({ since, until });
  const [sum, daily, byCampaign, list, info] = await Promise.all([
    get(env, act + '/insights', { fields: 'spend,actions,action_values,clicks,impressions', time_range }),
    get(env, act + '/insights', { fields: 'spend', time_range, time_increment: '1', limit: '120' }),
    get(env, act + '/insights', { fields: 'campaign_id,campaign_name,spend,actions,action_values,clicks,impressions', time_range, level: 'campaign', limit: '100' }),
    get(env, act + '/campaigns', { fields: 'name,effective_status,daily_budget,lifetime_budget,start_time,stop_time', limit: '100' }),
    get(env, act, { fields: 'name,currency' })
  ]);
  const results = {};
  (byCampaign.data || []).forEach((row) => { results[row.campaign_id] = totals(row); });
  const campaigns = (list.data || [])
    .filter((c) => results[c.id] || c.effective_status === 'ACTIVE')
    .map((c) => Object.assign({
      id: c.id,
      account: info.name || id,
      name: c.name,
      status: c.effective_status,
      daily: c.daily_budget ? Number(c.daily_budget) : null, // already in sen (the account's smallest unit)
      lifetime: c.lifetime_budget ? Number(c.lifetime_budget) : null,
      start: c.start_time || null,
      stop: c.stop_time || null
    }, results[c.id] || totals(null)));
  return {
    id,
    name: info.name || id,
    currency: info.currency || 'MYR',
    total: totals((sum.data || [])[0]),
    days: (daily.data || []).map((row) => ({ day: row.date_start, spend: sen(row.spend) })),
    campaigns
  };
}

/**
 * Ad results for the days since..until ('YYYY-MM-DD', the ad account's own time zone), all accounts together.
 * { spend, purchases, value, clicks, impressions, roas, days: [{ day, spend }], campaigns: [...], accounts: [{ id, name, error? }] }
 */
export async function adResults(env, since, until) {
  const all = await Promise.all(accounts(env).map((id) => oneAccount(env, id, since, until).catch((error) => ({ id, error: error.message }))));
  const ok = all.filter((a) => !a.error);
  if (!ok.length) throw new Error(all.length ? all[0].error : 'No ad account set.');
  const out = { spend: 0, purchases: 0, value: 0, clicks: 0, impressions: 0, days: [], campaigns: [] };
  const byDay = {};
  ok.forEach((a) => {
    ['spend', 'purchases', 'value', 'clicks', 'impressions'].forEach((k) => { out[k] += a.total[k]; });
    a.days.forEach((d) => { byDay[d.day] = (byDay[d.day] || 0) + d.spend; });
    out.campaigns = out.campaigns.concat(a.campaigns);
  });
  out.days = Object.keys(byDay).sort().map((day) => ({ day, spend: byDay[day] }));
  out.campaigns.sort((a, b) => b.spend - a.spend);
  out.roas = out.spend ? Math.round(out.value / out.spend * 100) / 100 : null;
  out.accounts = all.map((a) => (a.error ? { id: a.id, error: a.error } : { id: a.id, name: a.name }));
  return out;
}

const EVENTS = ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Purchase'];

/**
 * How many of each pixel event Meta received: { events: [{ name, day, week, last }] } for the last 24 hours
 * and 7 days. `last` is the start of the last hour with one (ISO).
 */
export async function pixelEvents(env, pixelId) {
  const now = Math.floor(Date.now() / 1000);
  const data = await get(env, '/' + pixelId + '/stats', { aggregation: 'event', start_time: String(now - 7 * 86400), end_time: String(now) });
  const counts = {};
  EVENTS.forEach((name) => { counts[name] = { name, day: 0, week: 0, last: null }; });
  (data.data || []).forEach((bucket) => {
    const at = Date.parse(bucket.start_time);
    (bucket.data || []).forEach((e) => {
      const c = counts[e.value] || (counts[e.value] = { name: e.value, day: 0, week: 0, last: null });
      const n = Number(e.count) || 0;
      c.week += n;
      if (at >= (now - 86400) * 1000) c.day += n;
      if (n && (!c.last || at > Date.parse(c.last))) c.last = new Date(at).toISOString();
    });
  });
  return { events: Object.values(counts) };
}
