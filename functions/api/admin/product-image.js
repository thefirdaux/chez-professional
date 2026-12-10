/*
 * POST /api/admin/product-image { image: 'data:image/jpeg;base64,...' }   (signed-in admin only)
 * Keeps a product photo for a product added on the admin Products page and returns its address,
 * /api/product-image/<id>. The admin page shrinks photos before sending (about 1000px, JPEG),
 * so they are kept in the database (table product_images); up to 1.5 MB each.
 */
import { json } from '../../_lib/http.js';
import { guard, readBody } from '../../_lib/admin.js';

const MAX_BYTES = 1.5 * 1024 * 1024;

export async function ensureImageTable(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS product_images (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL)').run();
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body && body.image || ''));
  if (!match) return json({ error: 'Choose a JPG, PNG or WebP photo.' }, 400);
  let bytes;
  try {
    const binary = atob(match[2]);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch (e) {
    return json({ error: 'The photo could not be read.' }, 400);
  }
  if (bytes.length > MAX_BYTES) return json({ error: 'The photo is too big. Try a smaller one.' }, 400);

  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  await ensureImageTable(env.DB);
  await env.DB.prepare('INSERT INTO product_images (id, type, data, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, match[1], bytes.buffer, new Date().toISOString())
    .run();
  return json({ ok: true, url: '/api/product-image/' + id });
}
