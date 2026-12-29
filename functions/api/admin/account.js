/*
 * The signed-in person's own account.
 * GET  /api/admin/account    { user: { username, name, role, email } }  email: the owner's recovery email
 * POST /api/admin/account    { action: 'name', name } | { action: 'password', current, next } | { action: 'email', email, current }
 * Changing the password signs the person's other devices out.
 */
import { json } from '../../_lib/http.js';
import { guard, readBody } from '../../_lib/admin.js';
import { currentUser, passwordIs, sessionFor } from '../../_lib/access.js';
import { Refused, changeAccount, limitTries } from '../../_lib/accounts.js';
import { validEmail } from '../../_lib/notify.js';

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  return json({ user: await currentUser(request, env) });
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);
  const user = await currentUser(request, env);
  try {
    if (body.action !== 'name') await limitTries(env.DB, 'account:' + user.username, 20);
    const session = await changeAccount(env, user, body, (password) => passwordIs(env, user, password), validEmail);
    return json({ ok: true }, 200, session ? { 'Set-Cookie': await sessionFor(env, session) } : undefined);
  } catch (error) {
    if (error instanceof Refused) return json({ error: error.message }, error.status);
    throw error;
  }
}
