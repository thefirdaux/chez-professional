/*
 * For people who are not signed in: the owner's "Forgot your password?" and links from the owner.
 * POST /api/admin/access  { action: 'forgot', username }           emails the owner a link; the answer never says if the name is right
 *                         { action: 'open', token }                what a link is for, or 410 when it has ended
 *                         { action: 'use', token, password, username? }   makes the account or saves the password, and signs in
 */
import { ensureSchema, isConfigured } from '../../_lib/orders.js';
import { json } from '../../_lib/http.js';
import { readBody } from '../../_lib/admin.js';
import { blockedOrigin, sessionFor } from '../../_lib/access.js';
import { Refused, limitTries, openLink, ownerReset, useLink } from '../../_lib/accounts.js';
import { emailReady, sendResetLink } from '../../_lib/notify.js';

export async function onRequestPost({ request, env, waitUntil }) {
  if (!isConfigured(env) || !env.ADMIN_PASSWORD) return json({ error: 'The Seller Center is not set up yet.' }, 503);
  if (blockedOrigin(request)) return json({ error: 'Request blocked.' }, 403);
  await ensureSchema(env.DB);
  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  try {
    if (body.action === 'forgot') {
      if (!emailReady(env)) return json({ error: 'Email is not connected yet, so no link can be sent. Contact your developer.' }, 503);
      await limitTries(env.DB, 'forgot:' + ip, 6);
      // after the answer, so how long it takes does not tell whether the name was right
      waitUntil(ownerReset(env, body.username).then((r) => r && sendResetLink(env, r.email, r.token)).catch((e) => console.error('Reset email', e.message)));
      return json({ ok: true });
    }
    await limitTries(env.DB, 'link:' + ip, 40);
    if (body.action === 'open') return json(await openLink(env, body.token));
    if (body.action === 'use') return json({ ok: true }, 200, { 'Set-Cookie': await sessionFor(env, await useLink(env, body)) });
    return json({ error: 'Invalid request.' }, 400);
  } catch (error) {
    if (error instanceof Refused) return json({ error: error.message }, error.status);
    throw error;
  }
}
