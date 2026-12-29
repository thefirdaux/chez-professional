/*
 * Audit log for the admin (Settings > Audit log): every change made in the admin (a POST to
 * /api/admin/...) is written down with when, which page, what and on what, and whether it worked.
 * Sign-ins are written too, never with the password. Nothing else from the request is kept.
 */
import { currentUser } from '../../_lib/access.js';

let ready = null;
// Requests that only look something up (no change): not written down
const READ_ONLY = ['status', 'quote', 'rates', 'testChip', 'track', 'refresh'];

export function ensureAuditLog(db) {
  if (!ready) {
    ready = db.prepare(`CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      area TEXT NOT NULL,
      action TEXT,
      target TEXT,
      ok INTEGER NOT NULL
    )`).run()
      // who made the change (added with staff accounts; older rows have none)
      .then(() => db.prepare('ALTER TABLE audit_log ADD COLUMN who TEXT').run().catch((error) => {
        if (!/duplicate column/i.test(String(error && error.message))) throw error;
      }))
      .catch((error) => { ready = null; throw error; });
  }
  return ready;
}

// What the change was about: an order number, a code, a product, or how many were picked
function targetOf(body) {
  if (!body || typeof body !== 'object') return null;
  const one = body.id || body.orderId || body.code || body.slug || body.username || body.name || body.pixelId;
  if (typeof one === 'string' || typeof one === 'number') return String(one).slice(0, 80);
  const many = body.ids || body.orders || body.items;
  if (Array.isArray(many)) return many.length + ' selected';
  return null;
}

// An error in an admin request comes back as a short message the admin can show, not Cloudflare's error page
async function safely(next) {
  try {
    return await next();
  } catch (error) {
    const message = String((error && error.message) || error);
    console.error('Admin request failed', message);
    return new Response(JSON.stringify({ error: 'Server error: ' + message.slice(0, 300) }), {
      status: 500, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    });
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const next = () => safely(context.next);
  if (request.method !== 'POST' || !env.DB) return next();
  const area = new URL(request.url).pathname.replace(/^\/api\/admin\//, '').replace(/\/$/, '') || 'admin';
  const login = area === 'login' || area === 'access'; // no one is signed in yet, and the body has a password or a secret link

  let body = null;
  if (!login && /json/i.test(request.headers.get('Content-Type') || '')) {
    try { body = await request.clone().json(); } catch (e) { /* not JSON */ }
  }
  if (body && READ_ONLY.includes(body.action)) return next();
  const response = await next();
  // A request turned away before signing in is not a change; failed sign-ins are kept
  if (response.status === 401 && !login) return response;
  const action = area === 'access' ? 'link or password' : login ? 'sign in' : body && typeof body.action === 'string' ? body.action.slice(0, 40) : null;
  const who = login ? null : await currentUser(request, env).then((u) => u && (u.name || u.username), () => null);
  const write = ensureAuditLog(env.DB).then(() => env.DB.prepare('INSERT INTO audit_log (at, area, action, target, ok, who) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), area.slice(0, 40), action, login ? null : targetOf(body), response.ok ? 1 : 0, who).run())
    .then(() => {
      // Keep about a year
      if (Math.random() < 0.02) return env.DB.prepare('DELETE FROM audit_log WHERE at < ?').bind(new Date(Date.now() - 400 * 86400000).toISOString()).run();
      return null;
    })
    .catch((error) => console.error('Audit log not written', error.message));
  if (context.waitUntil) context.waitUntil(write); else await write;
  return response;
}
