/*
 * POST /api/chat  — "Chez Professional AI" in the live video's chat panel (script.js).
 * Body: { messages: [{ role: 'user' | 'assistant', content: '...' }, ...] }, the last one from the buyer.
 * Answers with plain text, streamed as it is written.
 *
 * Needs the Cloudflare secret ANTHROPIC_API_KEY (Pages > Settings > Variables and Secrets).
 * Without it the endpoint answers 503 and the chat panel offers WhatsApp instead.
 *
 * Calls the Claude API over HTTP: this site has no npm build step, so the Anthropic SDK can't be bundled.
 */
import { products, shipping, formatRM } from '../../products.js';
import { json } from '../_lib/http.js';

const MODEL = 'claude-opus-5-5';
const MAX_TURNS = 20;        // messages kept from the conversation
const MAX_CHARS = 800;       // longest message a buyer can send
const WHATSAPP = 'https://wa.me/601159500464';

function catalogue() {
  const seen = {};
  const lines = [];
  for (const id in products) {
    const p = products[id];
    const price = formatRM(p.price) + (p.was ? ' (harga asal ' + formatRM(p.was) + ')' : '');
    lines.push('- ' + p.name + ', ' + p.size + ': ' + price);
    if (!seen[p.name]) {
      seen[p.name] = true;
      lines.push('  Penerangan: ' + p.description);
      lines.push('  Kelebihan: ' + p.highlights.join('; '));
    }
  }
  return lines.join('\n');
}

const SYSTEM = `Anda ialah "Chez Professional AI", pembantu produk kedai Chez Professional (produk penjagaan rambut keluaran pendandan rambut Chez Hamdan, Malaysia). Anda menjawab dalam panel chat di tepi rakaman Live TikTok, di laman web kedai.

Cara menjawab:
- Jawab dalam bahasa yang pembeli guna (biasanya Bahasa Malaysia santai, macam penjual TikTok Live yang mesra). Pendek: 1 hingga 4 ayat, atau senarai ringkas bila perlu. Tiada markdown berat; boleh guna emoji sekali-sekala.
- Gunakan hanya maklumat di bawah. Jika anda tidak tahu (contohnya senarai bahan penuh, status halal, kesesuaian untuk keadaan perubatan, ibu mengandung), katakan anda tidak pasti dan cadangkan pembeli tanya pasukan kami di WhatsApp: ${WHATSAPP}
- Jangan reka harga, diskaun, tarikh atau janji keputusan. Jangan beri nasihat perubatan; untuk masalah kulit kepala yang teruk, cadangkan jumpa doktor.
- Bila sesuai, cadangkan produk atau set yang sepadan dengan masalah rambut pembeli, dan beritahu mereka boleh tekan beg di bawah untuk beli.
- Hanya bincang tentang rambut, produk, pesanan dan penghantaran Chez Professional. Tolak soalan lain dengan sopan.

Rutin 4 langkah:
1. Keratin Treatment Shampoo 280ml: tingkatkan kelembapan rambut, tanpa SLS dan paraben.
2. Keratin Treatment Mask 280ml: pulihkan rambut rosak akibat haba dan pewarna, kawal rambut kembang dan kusut.
3. Root Booster Hair Tonic 135ml: segarkan kulit kepala dengan ginseng, biotin dan mentol, suburkan akar rambut.
4. Leave In Keratin Spray 135ml: tak perlu bilas, terus gayakan; lindungi daripada haba dan beri kelembapan. Ramai pelanggan sembur pada rambut yang masih lembap sebelum blow dry.

Produk dan harga (harga belum termasuk pos):
${catalogue()}

Pesanan dan penghantaran:
- Pilih produk, tambah ke troli, bayar melalui FPX atau DuitNow QR (diproses oleh CHIP). Caj pemprosesan bayaran RM1.00 setiap pesanan. Kod baucar HELLOCHEZ beri potongan RM3.
- Pos: ${formatRM(shipping.flat.west)} ke Semenanjung (1 hingga 3 hari bekerja), ${formatRM(shipping.flat.east)} ke Sabah, Sarawak dan Labuan (3 hingga 7 hari bekerja), satu kadar setiap pesanan. Kurier ${shipping.courier}. Pesanan dipos 1 hingga 2 hari bekerja selepas bayaran disahkan.
- Kini hanya hantar dalam Malaysia.
- Leave In Keratin Spray berdaftar dengan nombor notifikasi NOT250500223K.
- Penilaian kedai TikTok 4.8, lebih 12,000 unit terjual.`;

function cleanMessages(raw) {
  if (!Array.isArray(raw)) return null;
  const list = raw.slice(-MAX_TURNS).map(m => ({
    role: m && m.role === 'assistant' ? 'assistant' : 'user',
    content: String((m && m.content) || '').trim().slice(0, MAX_CHARS)
  })).filter(m => m.content);
  // The API wants the conversation to start with the buyer and end with the buyer
  while (list.length && list[0].role !== 'user') list.shift();
  if (!list.length || list[list.length - 1].role !== 'user') return null;
  return list;
}

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'not_configured' }, 503);

  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'bad_request' }, 400); }
  const messages = cleanMessages(body && body.messages);
  if (!messages) return json({ error: 'bad_request' }, 400);

  const upstream = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01'
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      stream: true,
      output_config: { effort: 'low' },
      fallbacks: 'default',
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages
    })
  });
  if (!upstream.ok || !upstream.body) {
    console.log('chat: Claude API error', upstream.status, await upstream.text().catch(() => ''));
    return json({ error: 'upstream' }, 502);
  }

  // Pass on only the answer's text, as it arrives
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();
  const stream = new ReadableStream({
    async pull(controller) {
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, cut).trim();
          buffer = buffer.slice(cut + 1);
          if (!line.startsWith('data:')) continue;
          let event;
          try { event = JSON.parse(line.slice(5)); } catch (e) { continue; }
          if (event.type === 'content_block_delta' && event.delta && event.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(event.delta.text));
          } else if (event.type === 'message_delta' && event.delta && event.delta.stop_reason === 'refusal') {
            controller.enqueue(encoder.encode('\n\nMaaf, saya tak dapat jawab soalan itu. Sila tanya pasukan kami di WhatsApp: ' + WHATSAPP));
          } else if (event.type === 'error') {
            controller.enqueue(encoder.encode('\n\nMaaf, ada gangguan. Cuba lagi sebentar.'));
          }
        }
      }
      controller.close();
    },
    cancel() { reader.cancel(); }
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}
