/*
 * Phone notifications (Web Push) for the admin, Settings > Notifications (Figma 58:2).
 * Works on iPhone (iOS 16.4+) once the admin is added to the Home Screen and opened from there,
 * and in Chrome, Edge and Firefox on Android and computers.
 *
 * - The VAPID key pair is made here the first time it is needed and kept in D1 (settings 'push_vapid');
 *   nothing to set up in Cloudflare.
 * - Each phone or browser that turned it on is a row in push_subs.
 * - Messages are encrypted for each device (RFC 8291, aes128gcm) and signed (RFC 8292, VAPID),
 *   all with the Workers WebCrypto API.
 * - sendPush never throws; devices the push service says are gone (404/410) are removed.
 */
const VAPID_KEY = 'push_vapid';
const SUBJECT = 'https://www.chezprofessional.com';
const enc = new TextEncoder();

/* ---------- base64url ---------- */
export function b64u(bytes) {
  let s = '';
  new Uint8Array(bytes).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(text) {
  const s = atob(String(text).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(text).length + 3) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  parts.forEach((p) => { out.set(p, at); at += p.length; });
  return out;
}

/* ---------- storage ---------- */
let ready = null;
export function ensurePush(db) {
  if (!ready) {
    ready = db.prepare(`CREATE TABLE IF NOT EXISTS push_subs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
      label TEXT, created_at TEXT NOT NULL, last_at TEXT)`).run().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

/** The VAPID keys: { publicKey (base64url, 65 bytes), privateJwk }. Made once. */
export async function vapidKeys(db) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(VAPID_KEY).first();
  if (row) return JSON.parse(row.value);
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const keys = {
    publicKey: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey)
  };
  // INSERT OR IGNORE: if two requests race, the first saved pair wins and is read back
  await db.prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').bind(VAPID_KEY, JSON.stringify(keys), new Date().toISOString()).run();
  const saved = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(VAPID_KEY).first();
  return JSON.parse(saved.value);
}

export async function listDevices(db) {
  await ensurePush(db);
  return (await db.prepare('SELECT id, label, created_at, last_at FROM push_subs ORDER BY id').all()).results;
}

export async function addDevice(db, sub, label) {
  await ensurePush(db);
  const keys = (sub && sub.keys) || {};
  const ok = sub && typeof sub.endpoint === 'string' && /^https:\/\/[^\s]{10,800}$/.test(sub.endpoint) &&
    typeof keys.p256dh === 'string' && keys.p256dh.length < 200 && typeof keys.auth === 'string' && keys.auth.length < 60;
  if (!ok) throw new Error('This browser gave an invalid subscription.');
  if (unb64u(keys.p256dh).length !== 65 || unb64u(keys.auth).length < 16) throw new Error('This browser gave an invalid subscription.');
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO push_subs (endpoint, p256dh, auth, label, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label')
    .bind(sub.endpoint, keys.p256dh, keys.auth, String(label || 'Device').slice(0, 60), now).run();
  return db.prepare('SELECT id FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).first();
}

export async function removeDevice(db, id) {
  await ensurePush(db);
  return db.prepare('DELETE FROM push_subs WHERE id = ?').bind(id).run();
}

/* ---------- VAPID (RFC 8292) ---------- */
async function vapidHeader(keys, endpoint) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(header + '.' + claims));
  return 'vapid t=' + header + '.' + claims + '.' + b64u(sig) + ', k=' + keys.publicKey;
}

/* ---------- Encryption (RFC 8291, aes128gcm) ---------- */
async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

async function encrypt(sub, payload) {
  const uaPublic = unb64u(sub.p256dh);
  const authSecret = unb64u(sub.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, body);
}

/** Sends { title, body, url, tag } to every device (or only `ids`). Returns { sent, failed, removed }. */
export async function sendPush(env, message, ids) {
  const result = { sent: 0, failed: 0, removed: 0, errors: [] };
  try {
    await ensurePush(env.DB);
    let subs = (await env.DB.prepare('SELECT * FROM push_subs').all()).results;
    if (ids) subs = subs.filter((s) => ids.includes(s.id));
    if (!subs.length) return result;
    const keys = await vapidKeys(env.DB);
    const payload = JSON.stringify(message).slice(0, 3000);
    await Promise.all(subs.map(async (sub) => {
      try {
        const res = await fetch(sub.endpoint, {
          method: 'POST',
          headers: {
            Authorization: await vapidHeader(keys, sub.endpoint),
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '86400',
            Urgency: 'high'
          },
          body: await encrypt(sub, payload)
        });
        if (res.status === 404 || res.status === 410) {
          await env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(sub.id).run();
          result.removed += 1;
        } else if (res.ok) {
          result.sent += 1;
          await env.DB.prepare('UPDATE push_subs SET last_at = ? WHERE id = ?').bind(new Date().toISOString(), sub.id).run();
        } else {
          result.failed += 1;
          result.errors.push(res.status + ' ' + (await res.text()).slice(0, 120));
        }
      } catch (error) {
        result.failed += 1;
        result.errors.push(error.message);
      }
    }));
  } catch (error) {
    console.error('sendPush', error.message);
    result.errors.push(error.message);
  }
  if (result.errors.length) console.error('Push errors', result.errors.join(' | '));
  return result;
}
