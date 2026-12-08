/*
 * POST /api/admin/awb  { id }  (signed-in admin only)
 * Sends back the order's AWB PDF. The admin's bulk Print AWB joins several AWBs into one PDF in the browser,
 * but the browser is not allowed to read EasyParcel's files directly (no CORS), so the server fetches them.
 */
import { ensureSchema, isConfigured } from '../../_lib/orders.js';
import { requireAdmin } from '../../_lib/access.js';
import { json } from '../../_lib/http.js';

export async function onRequestPost({ request, env }) {
  if (!isConfigured(env)) return json({ error: 'Orders are not set up yet.' }, 503);
  const admin = await requireAdmin(request, env);
  if (admin.error) return json({ error: admin.error }, admin.status);
  await ensureSchema(env.DB);

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: 'Invalid request.' }, 400);
  }
  if (!body || typeof body.id !== 'string') return json({ error: 'Invalid request.' }, 400);

  const order = await env.DB.prepare('SELECT ep_awb_link FROM orders WHERE id = ?').bind(body.id).first();
  if (!order) return json({ error: 'Order not found.' }, 404);
  const link = order.ep_awb_link || '';
  if (!/^https:\/\//i.test(link)) return json({ error: 'The AWB isn’t ready yet, try again in a few minutes.' }, 404);

  let res;
  try {
    res = await fetch(link, { redirect: 'follow' });
  } catch (e) {
    return json({ error: 'EasyParcel didn’t send the AWB.' }, 502);
  }
  if (!res.ok) return json({ error: 'EasyParcel didn’t send the AWB (' + res.status + ').' }, 502);
  return new Response(res.body, {
    headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' }
  });
}
