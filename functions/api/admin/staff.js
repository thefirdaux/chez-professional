/*
 * Staff & Roles (the owner only: see `allowed` in _lib/accounts.js).
 * GET  /api/admin/staff   { team: [{ username, name, role, created_at, seen_at }], invites: [{ id, name, role, expires }] }
 * POST /api/admin/staff   { action: 'invite', name, role } | { action: 'renew' | 'withdraw', id }
 *                         { action: 'edit', username, name, role } | { action: 'reset' | 'remove', username }
 * invite, renew and reset answer with a secret `token` once; the page makes a link of it for the owner to send.
 */
import { json } from '../../_lib/http.js';
import { guard, readBody } from '../../_lib/admin.js';
import { Refused, changeStaff, staffList } from '../../_lib/accounts.js';

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  return json(await staffList(env.DB));
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);
  try {
    return json(Object.assign({ ok: true }, await changeStaff(env.DB, body)));
  } catch (error) {
    if (error instanceof Refused) return json({ error: error.message }, error.status);
    throw error;
  }
}
