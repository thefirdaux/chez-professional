/*
 * Shop data shared by the Kedai page (kedai.js) and the product page (produk.js):
 * the shop's items in "Popular" order, their options, how-to text and the TikTok Shop reviews.
 * Prices, names and descriptions stay in products.js.
 */
(function () {
  var LIVE = '/assets/home/live/';

  // `slug` is the product page address (/shop/keratin-spray). `variants` are the products.js ids a buyer can pick.
  // `pics` are the description pictures (the first two also join the photo gallery). `added` orders "Terbaru" (newest first). `reviews` lists which review groups below belong to the item.
  var items = [
    {
      slug: 'keratin-spray', pics: ['/assets/home/card-spray.jpg', '/assets/keratin-spray-hero-1024.webp', '/assets/benefit-heat.png'], id: 'spray-1', cat: 'spray', name: 'Leave In Keratin Spray 135ml', img: 'spray', rating: '4.9', added: 3,
      variants: ['spray-1', 'spray-2', 'spray-3'], reviews: ['spray'],
      step: 'Langkah 4. Tak perlu bilas, terus gayakan.',
      how: 'Sembur pada rambut (paling sesuai pada rambut yang masih lembap), sikat supaya rata, kemudian blow dry atau gayakan seperti biasa. Tak perlu bilas.'
    },
    {
      slug: 'keratin-shampoo', pics: ['/assets/home/card-shampoo.jpg', '/assets/keratin-shampoo-mask-1024.webp'], id: 'shampoo-1', cat: 'shampoo', name: 'Keratin Treatment Shampoo 280ml', img: 'shampoo', rating: '4.9', added: 1,
      variants: ['shampoo-1', 'shampoo-2', 'shampoo-3'], reviews: ['shampoo'],
      step: 'Langkah 1. Membersih dan melembapkan rambut.',
      how: 'Basahkan rambut, sapu dan urut perlahan pada rambut dan kulit kepala, kemudian bilas. Ikuti dengan Keratin Treatment Mask.'
    },
    {
      slug: 'keratin-mask', pics: ['/assets/home/card-mask.jpg', '/assets/keratin-shampoo-mask-1024.webp'], id: 'mask-1', cat: 'mask', name: 'Keratin Treatment Mask 280ml', img: 'mask', rating: '4.9', added: 2,
      variants: ['mask-1', 'mask-2', 'mask-3'], reviews: ['mask'],
      step: 'Langkah 2. Membaiki rambut rosak akibat haba dan pewarna.',
      how: 'Selepas shampoo, sapu dari batang hingga hujung rambut, biarkan seketika, kemudian bilas.'
    },
    {
      slug: 'hair-tonic', pics: ['/assets/home/card-tonic.jpg', '/assets/hair-tonic-product-1024.webp'], id: 'tonic-1', cat: 'tonic', name: 'Root Booster Hair Tonic 135ml', img: 'tonic', rating: '4.9', added: 4,
      variants: ['tonic-1', 'tonic-2', 'tonic-3'], reviews: ['tonic'],
      step: 'Langkah 3. Menyegarkan kulit kepala dan menyuburkan akar rambut.',
      how: 'Sapukan pada kulit kepala dan urut perlahan supaya meresap. Tak perlu bilas.'
    },
    {
      slug: 'aqua-base', pics: ['/assets/aqua-base-hero.webp'], id: 'aqua-1', cat: 'aqua', name: 'Aqua Base Styling Hydration', img: 'aqua', added: 5, isNew: true,
      variants: ['aqua-1', 'aqua-2', 'aqua-3'], reviews: [],
      step: 'Penggayaan harian dengan pegangan kuat.',
      how: 'Ambil sedikit, ratakan pada rambut dan bentukkan gaya. Berasaskan air, jadi mudah dicuci dengan air sahaja.'
    },
    {
      slug: 'combo-keratin', pics: ['/assets/home/package-keratin.png', '/assets/home/card-shampoo.jpg', '/assets/home/card-mask.jpg', '/assets/home/card-spray.jpg'], id: 'keratin-set', cat: 'set', name: '[Combo 1] Keratin Treatment Set', img: 'set-keratin', added: 6,
      variants: ['keratin-set'], reviews: ['shampoo', 'mask', 'spray'],
      step: 'Rutin keratin lengkap: Langkah 1, 2 dan 4.',
      how: 'Cuci rambut dengan Keratin Treatment Shampoo, kemudian sapu Keratin Treatment Mask dan bilas. Selepas itu sembur Keratin Spray Leave In dan gayakan seperti biasa.'
    },
    {
      slug: 'combo-scalp', pics: ['/assets/home/package-scalp.png', '/assets/home/card-shampoo.jpg', '/assets/home/card-mask.jpg', '/assets/home/card-tonic.jpg'], id: 'scalp-set', cat: 'set', name: '[Combo 2] Scalp Treatment Set', img: 'set-scalp', added: 7,
      variants: ['scalp-set'], reviews: ['shampoo', 'mask', 'tonic'],
      step: 'Rambut dan kulit kepala: Langkah 1, 2 dan 3.',
      how: 'Cuci rambut dengan Keratin Treatment Shampoo, kemudian sapu Keratin Treatment Mask dan bilas. Selepas itu sapu Root Booster Hair Tonic pada kulit kepala dan urut perlahan.'
    },
    {
      slug: 'combo-full', pics: ['/assets/home/package-full.png', '/assets/home/card-shampoo.jpg', '/assets/home/card-mask.jpg', '/assets/home/card-tonic.jpg', '/assets/home/card-spray.jpg'], id: 'full-set', cat: 'set', name: '[Combo 3] 4 Routine Treatment Set', img: 'set-full', added: 8,
      variants: ['full-set'], reviews: ['shampoo', 'mask', 'tonic', 'spray'],
      step: 'Keempat-empat langkah rutin salon.',
      how: 'Langkah 1: Keratin Treatment Shampoo. Langkah 2: Keratin Treatment Mask, kemudian bilas. Langkah 3: Root Booster Hair Tonic pada kulit kepala. Langkah 4: Keratin Spray Leave In, terus gayakan.'
    }
  ];

  // Changes from the admin Products page (window.CHEZ_CATALOG, applied in products.js):
  // products in draft leave the shop; products added there join it, newest first under "Terbaru"
  var P = (window.CHEZ && window.CHEZ.products) || {};
  function onSale(id) { return P[id] && !P[id].draft; }
  items = items.map(function (item) {
    var on = item.variants.filter(onSale);
    if (!on.length) return null;
    item.variants = on;
    if (!onSale(item.id)) item.id = on[0];
    return item;
  }).filter(Boolean);
  var catalog = window.CHEZ_CATALOG || {};
  (Array.isArray(catalog.added) ? catalog.added : []).forEach(function (a, i) {
    var ids = (a.options || []).map(function (o) { return o.id; }).filter(onSale);
    if (!ids.length) return;
    items.push({
      slug: a.slug, image: a.image, images: (Array.isArray(a.images) ? a.images : []).slice(0, 7), ml: a.ml || null, pics: [], id: ids[0], cat: a.cat || 'other', name: a.name,
      added: 100 + i, isNew: true, variants: ids, reviews: [], step: '', how: a.how || ''
    });
  });

  // Picture of one option: the 1/2/3 bottle shots where they exist, otherwise the shop photo
  function variantImg(item, id) {
    if (item.image) return item.image;
    if (/^(spray|shampoo|mask|tonic)-[123]$/.test(id)) return LIVE + id + '-large.jpg';
    return '/assets/shop/' + item.img + '.jpg?v=1';
  }

  // TikTok Shop reviews (the same ones as on the home page), with the buyer's photo
  var reviews = [
    { cat: 'spray', img: 'spray-1', name: 'i**.', text: 'Kali pertama beli dan baru 2 hari pakai, rambut dah mula lembut walaupun selalu blow guna hair dryer. Memang recommended!' },
    { cat: 'shampoo', img: 'shampoo-1', name: 'M**a', text: 'Rambut jadi lembut dan senang diurus. Rasa ringan dan beralun cantik.' },
    { cat: 'tonic', img: 'tonic-1', name: 'D**a', text: 'Dah 3 kali beli tonik ni. Bau mint bercampur bunga yang sedap, kulit kepala rasa sejuk, lega dan segar. Membantu kurangkan rambut gugur dan kelemumur.' },
    { cat: 'spray', img: 'spray-2', name: 'y**🦋', text: 'Memang betul rambut jadi lembut. Saya guna sebelum dan selepas straightener, hasilnya cantik. Tak guna straightener pun rambut tetap terurus dan lembut.' },
    { cat: 'mask', img: 'mask-1', name: '💕**💕', text: 'Saya bagi 5 bintang sebab mask ni berjaya buat rambut saya lembut dan senang diurus. Rambut saya jenis keriting dan kembang.' },
    { cat: 'tonic', img: 'tonic-2', name: '🐦**n A**🔥', text: 'Dah hampir 3 tahun guna tonik ni. Sangat bagus untuk rambut saya, rambut tumbuh elok dan kurang gugur. Saya guna bersama keratin spray.' },
    { cat: 'spray', img: 'spray-3', name: 'G**i ♊** N**t', text: 'Ini kali kedua saya beli. Rambut lebih lembut dan terlindung walaupun saya kerap guna hair dryer.' },
    { cat: 'shampoo', img: 'shampoo-2', name: 'S**w', text: 'Ini kali kedua saya beli. Nampak hasilnya selepas seminggu guna. Bau wangi, dan bungkusan pun kemas dengan bubble wrap.' },
    { cat: 'tonic', img: 'tonic-3', name: '💋**💋', text: 'Sangat bagus untuk rambut nipis. Ini botol ketiga, dan alhamdulillah rambut makin banyak tumbuh. Bau wangi dan tahan lama.' },
    { cat: 'spray', img: 'spray-4', name: 'F**K', text: 'Sentiasa suka produk Chez. Saya dah guna sejak 2020 dan akan terus guna produk Chez.' },
    { cat: 'mask', img: 'mask-2', name: '𝐀**𝐚', text: 'Dah cuba. Rambut sangat lembut dan mudah disikat lepas mandi, dan wangi sangat.' },
    { cat: 'tonic', img: 'tonic-4', name: 'H**y G**i', text: 'Dah banyak kali beli. Memang best, kepala rasa segar dan anak rambut cepat tumbuh.' },
    { cat: 'spray', img: 'spray-5', name: '𝐒**𝐨 ♏**', text: 'Barang sampai dalam keadaan baik. Dah habis 4 botol, memang best keratin spray ni.' },
    { cat: 'shampoo', img: 'shampoo-3', name: 'ᶜ**🍉', text: 'Dah dua kali beli sebab memang best! Lepas syampu, rambut terus lembut. Wangi, tapi tak menyucuk hidung.' },
    { cat: 'tonic', img: 'tonic-5', name: 'i**i', text: 'Kali pertama cuba. Setakat ni kepala rasa sejuk berangin bila pakai, dan baunya pun sedap.' },
    { cat: 'mask', img: 'mask-3', name: 'h**a', text: 'Best sangat. Bau wangi dan memang melembutkan rambut, sesuai untuk yang suka tukar warna rambut. Lepas cuci, bau macam baru cuci rambut di salon.' },
    { cat: 'shampoo', img: 'shampoo-4', name: 'H**e', text: 'Bau wangi dan membantu hilangkan kelemumur. Saya pakai setiap hari, okay saja.' },
    { cat: 'mask', img: 'mask-4', name: 's**i l**y', text: 'Rambut jadi sangat lembut bila pakai Keratin Treatment Mask ni.' }
  ];
  reviews.forEach(function (r) { r.src = '/assets/home/reviews/' + r.img + '.jpg'; });

  window.CHEZ_SHOP = {
    items: items,
    reviews: reviews,
    variantImg: variantImg,
    bySlug: function (slug) { return items.filter(function (i) { return i.slug === slug; })[0] || null; },
    url: function (item) { return '/shop/' + item.slug; }
  };
})();
