/*
 * Admin sign-in with a username and password.
 *
 * Settings (Cloudflare Pages → Settings → Variables and secrets):
 *   ADMIN_PASSWORD  Secret, at least 12 characters
 *   ADMIN_USERNAME  Text; when it is not set, any username is accepted (password only)
 *
 * Signing in sets a session cookie signed with the password, so changing the
 * password signs every device out. Failed attempts are counted in D1 to slow
 * down anyone trying to guess it.
 *
 * Staff added on the Staff & Roles page sign in with their own username and password, and the owner can
 * change their password in the admin: see accounts.js, which also says what each role may do.
 */
import { OWNER, allowed, checkOwnerHash, checkStaff, ownerUsername, readOwner, sessionUser } from './accounts.js';

const COOKIE = 'chez_admin';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MIN_PASSWORD_LENGTH = 12;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 5;
const MAX_FAILS_TOTAL = 100;

const encoder = new TextEncoder();

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings without stopping at the first difference. */
function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function passwordReady(env) {
  return typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length >= MIN_PASSWORD_LENGTH;
}

/** Blocks form posts from other websites (the cookie is also SameSite=Strict). */
function sameOrigin(request) {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  return request.headers.get('Origin') === new URL(request.url).origin;
}

function readCookie(request) {
  const match = (request.headers.get('Cookie') || '').split(/;\s*/).find((part) => part.startsWith(COOKIE + '='));
  return match ? match.slice(COOKIE.length + 1) : '';
}

function sessionCookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

async function newSession(env, id, v) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const signature = await hmac(env.ADMIN_PASSWORD, 'admin-session:' + expires + ':' + id + ':' + v);
  return sessionCookie([expires, id, v, signature].join('.'), SESSION_SECONDS);
}

/** The cookie for a person who just signed in or chose a password. */
export function sessionFor(env, { id, v }) {
  return newSession(env, id, v);
}

/** Who is signed in: { username, name, role }, or null. */
export async function currentUser(request, env) {
  const parts = readCookie(request).split('.');
  // cookies from before staff accounts are `expires.signature` and belong to the owner
  const [expires, id, v, signature] = parts.length === 2 ? [parts[0], OWNER, '0', parts[1]] : parts;
  if (!expires || !signature || !(Number(expires) > Date.now() / 1000)) return null;
  const expected = await hmac(env.ADMIN_PASSWORD, 'admin-session:' + (parts.length === 2 ? expires : expires + ':' + id + ':' + v));
  if (!sameString(signature, expected)) return null;
  return sessionUser(env, id, v);
}

/** Returns { ok: true, user } for a signed-in person whose role may do this, or { status, error } to send back. */
export async function requireAdmin(request, env) {
  if (!passwordReady(env)) return { status: 503, error: 'The admin password is not set up yet.' };
  if (!sameOrigin(request)) return { status: 403, error: 'Request blocked.' };

  const user = await currentUser(request, env);
  if (!user) return { status: 401, error: 'Please sign in.' };
  if (user.role !== 'owner') {
    const area = new URL(request.url).pathname.replace(/^\/api\/admin\//, '').replace(/\/$/, '');
    let action = null;
    if (request.method === 'POST') {
      try { action = (await request.clone().json()).action; } catch (e) { /* no action */ }
    }
    if (!allowed(user.role, area, request.method, action)) return { status: 403, error: 'Your role cannot do this. Ask the store owner.' };
  }
  return { ok: true, user };
}

/** The owner's password, typed again: the one chosen in the admin, or the one in Cloudflare. */
async function ownerPassword(env, password) {
  const own = await checkOwnerHash(await readOwner(env), password);
  if (own !== null) return own;
  return sameString(await hmac('admin-password', password), await hmac('admin-password', env.ADMIN_PASSWORD));
}

/** Is this the signed-in person's current password? */
export async function passwordIs(env, user, password) {
  return user.role === 'owner' ? ownerPassword(env, password) : Boolean(await checkStaff(env.DB, user.username, password));
}

/** Checks the password. Returns { cookie } to set on success, or { status, error }. Needs env.DB. */
export async function signIn(request, env) {
  if (!passwordReady(env)) return { status: 503, error: 'The admin password is not set up yet.' };
  if (!sameOrigin(request)) return { status: 403, error: 'Request blocked.' };

  let password = '';
  let username = '';
  try {
    const body = await request.json();
    password = String(body.password || '');
    username = String(body.username || '').trim().toLowerCase();
  } catch (e) { /* treated as a wrong password */ }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  const counts = await env.DB.prepare(
    'SELECT COUNT(*) AS total, SUM(ip = ?) AS mine FROM login_failures WHERE at > ?'
  ).bind(ip, now - WINDOW_MS).first();
  if ((counts && counts.mine) >= MAX_FAILS_PER_IP || (counts && counts.total) >= MAX_FAILS_TOTAL) {
    return { status: 429, error: 'Too many attempts. Please wait 15 minutes and try again.' };
  }

  // Staff first; any other name is checked as the owner. Fixed-length digests, so the check takes the same time whatever was typed
  const person = username && username !== ownerUsername(env) ? await checkStaff(env.DB, username, password) : null;
  const expectedUser = String(env.ADMIN_USERNAME || '').trim().toLowerCase();
  const userOk = !expectedUser || sameString(await hmac('admin-user', username), await hmac('admin-user', expectedUser));
  const passwordOk = await ownerPassword(env, password);
  if (!person && !(userOk && passwordOk)) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO login_failures (ip, at) VALUES (?, ?)').bind(ip, now),
      env.DB.prepare('DELETE FROM login_failures WHERE at < ?').bind(now - 24 * 60 * 60 * 1000)
    ]);
    return { status: 401, error: 'Wrong username or password.' };
  }

  return { cookie: await sessionFor(env, person || { id: OWNER, v: (await readOwner(env)).v || 0 }) };
}

export function signOutCookie() {
  return sessionCookie('', 0);
}

export function blockedOrigin(request) {
  return !sameOrigin(request);
}
