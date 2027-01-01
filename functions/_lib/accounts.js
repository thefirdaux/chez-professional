/*
 * People who can open the admin, besides the owner, and the owner's own details.
 *
 * Owner: signs in with ADMIN_USERNAME / ADMIN_PASSWORD from Cloudflare (see access.js). Their name, recovery
 *   email and, once they change it in the admin, their password are kept in settings under 'owner':
 *   { name, email, salt, hash, mark, v }. `mark` belongs to the Cloudflare password the change was made under:
 *   setting a new ADMIN_PASSWORD in Cloudflare always wins again, so the owner can never be locked out.
 * Staff: table `staff`. Roles: 'manager' and 'packer' (see `allowed`). Passwords are kept as PBKDF2 hashes.
 * Links: table `staff_links`, for an invitation, a new password for staff, or the owner's reset email. Only
 *   the hash of the secret is kept, it works once, and it ends by itself.
 * `v` goes up when a password changes, which signs the person's other devices out.
 */
const encoder = new TextEncoder();
const OWNER_KEY = 'owner';
export const OWNER = '~owner';
export const ROLES = ['manager', 'packer'];
export const MIN_PASSWORD = 8;
const HOUR = 60 * 60 * 1000;
export const LINK_HOURS = 48;
const RESET_MS = HOUR / 2;

export class Refused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
const random = (bytes) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
const sha = async (text) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashOf(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, key, 256));
}

const markOf = (env) => sha('owner-password:' + env.ADMIN_PASSWORD);
const noTable = (error) => /no such table/i.test(String(error && error.message));

let tablesReady = false;
export async function ensureStaff(db) {
  if (tablesReady) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS staff (username TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, v INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, seen_at TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS staff_links (id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, name TEXT, role TEXT, username TEXT, expires INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS link_tries (ip TEXT NOT NULL, at INTEGER NOT NULL)')
  ]);
  tablesReady = true;
}

/* ---------- The owner ---------- */

/** The owner's saved details. `hash` is only there while it still replaces the Cloudflare password. */
export async function readOwner(env) {
  let row = null;
  try {
    row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(OWNER_KEY).first();
  } catch (error) {
    if (!noTable(error)) throw error;
  }
  const saved = row ? JSON.parse(row.value) : {};
  if (saved.hash && saved.mark !== await markOf(env)) { delete saved.hash; delete saved.salt; }
  return Object.assign({ name: '', email: '', v: 0 }, saved);
}

function writeOwner(db, value) {
  return db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(OWNER_KEY, JSON.stringify(value), new Date().toISOString());
}

export const ownerUsername = (env) => String(env.ADMIN_USERNAME || '').trim().toLowerCase() || 'owner';

async function withPassword(env, owner, password) {
  const salt = random(16);
  return Object.assign({}, owner, { salt, hash: await hashOf(password, salt), mark: await markOf(env), v: (owner.v || 0) + 1 });
}

/* ---------- Signing in ---------- */

/** Who a session belongs to now, or null. The role is read every time, so a change by the owner works at once. */
export async function sessionUser(env, username, v) {
  if (username === OWNER) {
    const owner = await readOwner(env);
    return Number(v) === (owner.v || 0) ? { username: ownerUsername(env), name: owner.name, email: owner.email, role: 'owner' } : null;
  }
  try {
    const row = await env.DB.prepare('SELECT username, name, role, v FROM staff WHERE username = ?').bind(username).first();
    return row && row.v === Number(v) && ROLES.includes(row.role) ? { username: row.username, name: row.name, role: row.role } : null;
  } catch (error) {
    if (noTable(error)) return null;
    throw error;
  }
}

/** Checks a staff member's password. Returns { id, v } for the session, or null. */
export async function checkStaff(db, username, password) {
  await ensureStaff(db);
  const row = await db.prepare('SELECT * FROM staff WHERE username = ?').bind(username).first();
  // hash something either way, so the answer takes as long for a name that does not exist
  const hash = await hashOf(password, row ? row.salt : 'none');
  if (!row || !same(hash, row.hash)) return null;
  await db.prepare('UPDATE staff SET seen_at = ? WHERE username = ?').bind(new Date().toISOString(), username).run();
  return { id: row.username, v: row.v };
}

/** The owner's password: the one chosen in the admin, or (null) the one in Cloudflare applies. */
export async function checkOwnerHash(owner, password) {
  return owner.hash ? same(await hashOf(password, owner.salt), owner.hash) : null;
}

/* ---------- What each role may do ---------- */

const PACKER = {
  orders: ['printed', 'shipped', 'unshipped', 'delivered', 'undelivered'],
  shipping: ['refresh', 'track'],
  awb: null, // any POST
  account: null
};
// Only the owner: staff, prices, products, and how the store is connected
const OWNER_ONLY = {
  staff: null,
  settings: ['payments', 'shipping', 'notify', 'tracking', 'tiktokPixel', 'metaPixel', 'announce'],
  products: ['prices', 'status', 'save', 'remove', 'import', 'launch'],
  shipping: ['disconnect'],
  shipments: ['rates', 'default']
};

export function allowed(role, area, method, action) {
  if (role === 'owner') return true;
  if (role === 'manager') {
    if (area === 'easyparcel-connect' || area === 'staff') return false;
    if (area === 'product-image') return false;
    return method === 'GET' || !(OWNER_ONLY[area] || []).includes(action);
  }
  if (role === 'packer') {
    if (method === 'GET') return area === 'orders' || area === 'account';
    return area in PACKER && (PACKER[area] === null || PACKER[area].includes(action));
  }
  return false;
}

/** An order as a packer sees it: what to send and where, no amounts. */
export function forPacker(order) {
  const keep = ['id', 'created_at', 'status', 'name', 'phone', 'address1', 'address2', 'postcode', 'city', 'state', 'country', 'note', 'is_test', 'paid_at', 'printed_at', 'shipped_at', 'delivered_at',
    'ep_order_no', 'ep_courier', 'ep_awb', 'ep_awb_link', 'ep_tracking_url', 'ep_status', 'ep_collect'];
  const out = {};
  keep.forEach((k) => { out[k] = order[k]; });
  out.items = order.items.map((l) => ({ id: l.id, name: l.name, size: l.size, qty: l.qty, parts: l.parts }));
  return out;
}

/* ---------- Checks on what is typed ---------- */

const text = (value, max) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function personName(value) {
  const name = text(value, 60);
  if (!name) throw new Refused(400, 'Enter a name.');
  return name;
}

function newPassword(value) {
  const password = String(value || '');
  if (password.length < MIN_PASSWORD || password.length > 200) throw new Refused(400, 'Use ' + MIN_PASSWORD + ' characters or more for the password.');
  return password;
}

function newUsername(env, value) {
  const username = text(value, 40).toLowerCase();
  if (!/^[a-z0-9_-]{3,30}$/.test(username)) throw new Refused(400, 'Username: 3 letters or more. Use a to z, numbers, - or _.');
  if (username === ownerUsername(env) || username === 'owner') throw new Refused(409, 'This username is taken. Choose another one.');
  return username;
}

function roleOf(value) {
  if (!ROLES.includes(value)) throw new Refused(400, 'Choose a role.');
  return value;
}

/** Slows down anyone guessing links or asking for many emails. */
export async function limitTries(db, ip, most) {
  await ensureStaff(db);
  const now = Date.now();
  const row = await db.prepare('SELECT COUNT(*) AS n FROM link_tries WHERE ip = ? AND at > ?').bind(ip, now - HOUR).first();
  if (row && row.n >= most) throw new Refused(429, 'Too many attempts. Please wait an hour and try again.');
  await db.batch([
    db.prepare('INSERT INTO link_tries (ip, at) VALUES (?, ?)').bind(ip, now),
    db.prepare('DELETE FROM link_tries WHERE at < ?').bind(now - 24 * HOUR)
  ]);
}

/* ---------- The owner's Staff & Roles page ---------- */

export async function staffList(db) {
  await ensureStaff(db);
  const [team, invites] = await db.batch([
    db.prepare('SELECT username, name, role, created_at, seen_at FROM staff ORDER BY created_at'),
    db.prepare("SELECT id, name, role, expires FROM staff_links WHERE kind = 'join' ORDER BY id")
  ]);
  return { team: team.results, invites: invites.results };
}

export async function changeStaff(db, body) {
  await ensureStaff(db);
  const token = random(24);
  const hash = await sha(token);
  const expires = Date.now() + LINK_HOURS * HOUR;
  const { action } = body;
  if (action === 'invite') {
    const name = personName(body.name);
    const role = roleOf(body.role);
    await db.prepare("INSERT INTO staff_links (token_hash, kind, name, role, expires) VALUES (?, 'join', ?, ?, ?)").bind(hash, name, role, expires).run();
    return { token, name, role };
  }
  if (action === 'renew' || action === 'withdraw') {
    const invite = await db.prepare("SELECT id, name, role FROM staff_links WHERE id = ? AND kind = 'join'").bind(Number(body.id) || 0).first();
    if (!invite) throw new Refused(404, 'This invitation is no longer waiting. Refresh and try again.');
    if (action === 'renew') {
      await db.prepare('UPDATE staff_links SET token_hash = ?, expires = ? WHERE id = ?').bind(hash, expires, invite.id).run();
      return { token, name: invite.name, role: invite.role };
    }
    await db.prepare('DELETE FROM staff_links WHERE id = ?').bind(invite.id).run();
    return {};
  }
  const who = await db.prepare('SELECT username, name, role FROM staff WHERE username = ?').bind(text(body.username, 40)).first();
  if (!who) throw new Refused(404, 'This person is no longer on the team. Refresh and try again.');
  if (action === 'edit') {
    await db.prepare('UPDATE staff SET name = ?, role = ? WHERE username = ?').bind(personName(body.name), roleOf(body.role), who.username).run();
    return {};
  }
  if (action === 'reset') {
    await db.batch([
      db.prepare('DELETE FROM staff_links WHERE username = ?').bind(who.username),
      db.prepare("INSERT INTO staff_links (token_hash, kind, name, role, username, expires) VALUES (?, 'staff', ?, ?, ?, ?)").bind(hash, who.name, who.role, who.username, expires)
    ]);
    return { token, name: who.name, role: who.role };
  }
  if (action === 'remove') {
    await db.batch([
      db.prepare('DELETE FROM staff WHERE username = ?').bind(who.username),
      db.prepare('DELETE FROM staff_links WHERE username = ?').bind(who.username)
    ]);
    return {};
  }
  throw new Refused(400, 'Invalid request.');
}

/* ---------- Links ---------- */

/** A link for the owner's recovery email: { token, email }, or null when the name is wrong or no email is saved. */
export async function ownerReset(env, username) {
  await ensureStaff(env.DB);
  const owner = await readOwner(env);
  if (!owner.email || text(username, 60).toLowerCase() !== ownerUsername(env)) return null;
  const token = random(24);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM staff_links WHERE kind = 'owner'"),
    env.DB.prepare("INSERT INTO staff_links (token_hash, kind, expires) VALUES (?, 'owner', ?)").bind(await sha(token), Date.now() + RESET_MS)
  ]);
  return { token, email: owner.email };
}

async function linkRow(db, token) {
  const row = await db.prepare('SELECT * FROM staff_links WHERE token_hash = ? AND expires > ?').bind(await sha(text(token, 100)), Date.now()).first();
  if (!row) throw new Refused(410, 'This link has ended.');
  return row;
}

export async function openLink(env, token) {
  await ensureStaff(env.DB);
  const row = await linkRow(env.DB, token);
  if (row.kind === 'owner') return { kind: 'owner', username: ownerUsername(env) };
  return { kind: row.kind, name: row.name, role: row.role, username: row.username };
}

/** Uses a link: a new account or a new password. Returns { id, v } to sign the person in. */
export async function useLink(env, body) {
  const db = env.DB;
  await ensureStaff(db);
  const row = await linkRow(db, body.token);
  const password = newPassword(body.password);
  const username = row.kind === 'join' ? newUsername(env, body.username) : null;
  if (username && await db.prepare('SELECT 1 FROM staff WHERE username = ?').bind(username).first()) throw new Refused(409, 'This username is taken. Choose another one.');
  // taken off first: of two requests with the same link only one goes on
  const used = await db.prepare('DELETE FROM staff_links WHERE id = ? AND token_hash = ?').bind(row.id, row.token_hash).run();
  if (!(used.meta && used.meta.changes === 1)) throw new Refused(410, 'This link has ended.');
  if (row.kind === 'owner') {
    const owner = await withPassword(env, await readOwner(env), password);
    await writeOwner(db, owner).run();
    return { id: OWNER, v: owner.v };
  }
  const salt = random(16);
  const hash = await hashOf(password, salt);
  if (row.kind === 'join') {
    await db.prepare('INSERT INTO staff (username, name, role, salt, hash, v, created_at, seen_at) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)')
      .bind(username, row.name, row.role, salt, hash, new Date().toISOString()).run();
    return { id: username, v: 1 };
  }
  const done = await db.prepare('UPDATE staff SET salt = ?, hash = ?, v = v + 1 WHERE username = ? RETURNING v').bind(salt, hash, row.username).first();
  if (!done) throw new Refused(410, 'This link has ended.');
  return { id: row.username, v: done.v };
}

/* ---------- A person's own account ---------- */

/** checkPassword(password) is given by access.js. Returns { id, v } when the person must get a new session. */
export async function changeAccount(env, user, body, checkPassword, validEmail) {
  const db = env.DB;
  const isOwner = user.role === 'owner';
  if (body.action === 'name') {
    const name = personName(body.name);
    if (isOwner) await writeOwner(db, Object.assign(await rawOwner(env), { name })).run();
    else await db.prepare('UPDATE staff SET name = ? WHERE username = ?').bind(name, user.username).run();
    return null;
  }
  if (body.action === 'email' && isOwner) {
    const email = text(body.email, 120).toLowerCase();
    if (!validEmail(email)) throw new Refused(400, 'Enter an email address, such as name@gmail.com.');
    if (!await checkPassword(String(body.current || ''))) throw new Refused(400, 'The current password is not right.');
    await writeOwner(db, Object.assign(await rawOwner(env), { email })).run();
    return null;
  }
  if (body.action === 'password') {
    if (!await checkPassword(String(body.current || ''))) throw new Refused(400, 'The current password is not right.');
    const password = newPassword(body.next);
    if (isOwner) {
      const owner = await withPassword(env, await readOwner(env), password);
      await writeOwner(db, owner).run();
      return { id: OWNER, v: owner.v };
    }
    const salt = random(16);
    const row = await db.prepare('UPDATE staff SET salt = ?, hash = ?, v = v + 1 WHERE username = ? RETURNING v').bind(salt, await hashOf(password, salt), user.username).first();
    return { id: user.username, v: row.v };
  }
  throw new Refused(400, 'Invalid request.');
}

// As saved, with a password that no longer applies left as it is
async function rawOwner(env) {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(OWNER_KEY).first();
  return Object.assign({ name: '', email: '', v: 0 }, row ? JSON.parse(row.value) : {});
}
