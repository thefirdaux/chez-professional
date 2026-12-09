/*
 * GET /README.md: the project notes are for the team, not visitors; answer with the 404 page.
 */
export async function onRequest({ request, env }) {
  const page = await env.ASSETS.fetch(new URL('/404.html', request.url));
  return new Response(page.body, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
