/*
 * GET /api/product-image/<id> — a product photo uploaded on the admin Products page
 * (see api/admin/product-image.js). Photos never change once uploaded, so browsers may keep them.
 */
export async function onRequestGet({ env, params }) {
  const id = String(params.id || '');
  if (!/^[a-f0-9]{24}$/.test(id) || !env.DB) return new Response('Not found', { status: 404 });
  let row = null;
  try {
    row = await env.DB.prepare('SELECT type, data FROM product_images WHERE id = ?').bind(id).first();
  } catch (e) {
    // no photos uploaded yet
  }
  if (!row) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: {
      'Content-Type': row.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
