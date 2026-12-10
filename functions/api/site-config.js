/*
 * GET /api/site-config  — public settings every page needs: the Meta and TikTok Pixel IDs (or null).
 * Cached for a few minutes, so a new ID set in the admin reaches visitors within 5 minutes.
 */
import { getPixelId, getTiktokId } from '../_lib/meta.js';
import { json } from '../_lib/http.js';

export async function onRequestGet({ env }) {
  const [metaPixelId, tiktokPixelId] = await Promise.all([getPixelId(env), getTiktokId(env)]);
  return json({ metaPixelId, tiktokPixelId }, 200, { 'Cache-Control': 'public, max-age=300' });
}
