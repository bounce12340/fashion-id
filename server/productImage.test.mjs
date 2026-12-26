import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDirectImageUrl, parsePublicHttpsUrl, resolveProductImage } from './productImage.mjs';

const PAGE = 'https://shop.example.com/products/dress';

function html(body, headers = {}) {
  return new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });
}

function redirect(location, status = 302) {
  return new Response(null, { status, headers: { location } });
}

function fakeFetch(...responses) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchImpl, calls };
}

const resolve = (fetchImpl, page = PAGE, options) => resolveProductImage(fetchImpl, new URL(page), options);
const extract = (body, page) => resolve(fakeFetch(html(body)).fetchImpl, page);
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

test('parsePublicHttpsUrl 接受公開的 https 網址，scheme 不分大小寫', () => {
  for (const [input, href] of [
    ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/a.jpg'],
    ['HTTPS://cdn.example.com/a.jpg', 'https://cdn.example.com/a.jpg'],
    ['https://cdn.example.com:443/a.jpg?w=1', 'https://cdn.example.com/a.jpg?w=1'],
    ['https://bücher.example/a', 'https://xn--bcher-kva.example/a'],
  ]) {
    assert.equal(parsePublicHttpsUrl(input)?.href, href);
  }
});

test('parsePublicHttpsUrl 擋下 SSRF 目標', () => {
  const blocked = [
    'http://cdn.example.com/a.jpg',
    'ftp://cdn.example.com/a.jpg',
    'file:///etc/passwd',
    'https://user:pass@example.com/a.jpg',
    'https://user@example.com/a.jpg',
    'https://example.com:8443/a.jpg',
    'https://example.com:80/a.jpg',
    'https://127.0.0.1/a.jpg',
    'https://169.254.169.254/latest/meta-data',
    'https://8.8.8.8/a.jpg',
    'https://2130706433/a.jpg',
    'https://0x7f.1/a.jpg',
    'https://0177.0.0.1/a.jpg',
    'https://127.0.0.1./a.jpg',
    'https://[::1]/a.jpg',
    'https://[::ffff:127.0.0.1]/a.jpg',
    'https://localhost/a.jpg',
    'https://LOCALHOST./a.jpg',
    'https://app.localhost/a.jpg',
    'https://intranet/a.jpg',
    'https://printer.local/a.jpg',
    'https://printer.local./a.jpg',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://router.home.arpa/',
    'https://nas.lan/',
    `https://example.com/${'a'.repeat(2048)}`,
    'not a url',
    '',
    undefined,
    42,
  ];
  for (const input of blocked) assert.equal(parsePublicHttpsUrl(input), null, String(input).slice(0, 60));
});

test('isDirectImageUrl 只看路徑的副檔名', () => {
  for (const url of ['https://a.example/x.jpg', 'https://a.example/x.JPEG?w=1', 'https://a.example/x.png', 'https://a.example/x.webp#f']) {
    assert.equal(isDirectImageUrl(new URL(url)), true, url);
  }
  for (const url of ['https://a.example/x', 'https://a.example/x.html?img=y.jpg', 'https://a.example/x.jpg/view']) {
    assert.equal(isDirectImageUrl(new URL(url)), false, url);
  }
});

test('content-type 是圖片時轉送原網址', async () => {
  const { fetchImpl, calls } = fakeFetch(new Response('x', { headers: { 'content-type': 'image/avif' } }));
  assert.equal(await resolve(fetchImpl, 'https://cdn.example.com/i/123'), 'https://cdn.example.com/i/123');
  assert.equal(calls[0].init.redirect, 'manual');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('依序採用 JSON-LD Product、og:image、twitter:image', async () => {
  const og = '<meta property="og:image" content="https://cdn.example.com/og.jpg">';
  const twitter = "<meta content='https://cdn.example.com/tw.jpg' name='twitter:image'>";
  const ld = jsonLd({ '@type': 'Product', image: 'https://cdn.example.com/ld.jpg' });
  assert.equal(await extract(twitter + og + ld), 'https://cdn.example.com/ld.jpg');
  assert.equal(await extract(twitter + og), 'https://cdn.example.com/og.jpg');
  assert.equal(await extract(twitter), 'https://cdn.example.com/tw.jpg');
});

test('支援 JSON-LD 的各種寫法', async () => {
  const image = 'https://cdn.example.com/ld.jpg';
  const shapes = [
    { '@type': 'Product', image: [image, 'https://cdn.example.com/2.jpg'] },
    { '@type': ['Thing', 'Product'], image: { '@type': 'ImageObject', url: image } },
    { '@type': 'http://schema.org/Product', image: [{ contentUrl: image }] },
    { '@graph': [{ '@type': 'WebPage', image: 'https://cdn.example.com/no.jpg' }, { '@type': 'Product', image }] },
    [{ '@type': 'BreadcrumbList' }, { '@type': 'Product', image }],
    { '@type': 'ProductGroup', hasVariant: [{ '@type': 'Product', image }] },
    { '@type': 'WebPage', mainEntity: { '@type': 'Product', image } },
  ];
  for (const shape of shapes) assert.equal(await extract(jsonLd(shape)), image, JSON.stringify(shape));
});

test('JSON-LD 壞掉或不是商品時改用 og:image', async () => {
  const og = '<META PROPERTY=og:image CONTENT=https://cdn.example.com/og.jpg />';
  assert.equal(await extract(`<script type='application/ld+json'>{oops</script>${og}`), 'https://cdn.example.com/og.jpg');
  assert.equal(await extract(jsonLd({ '@type': 'Organization', image: 'https://x.example.com/logo.jpg' }) + og), 'https://cdn.example.com/og.jpg');
  assert.equal(await extract(jsonLd(null) + og), 'https://cdn.example.com/og.jpg');
});

test('JSON-LD 字串內有未跳脫的換行仍可解析', async () => {
  const body = '<script type="application/ld+json">{"@type":"Product","description":"a\nb","image":"https://cdn.example.com/a.jpg"}</script>';
  assert.equal(await extract(body), 'https://cdn.example.com/a.jpg');
});

test('圖片網址轉成絕對 https 網址，並還原 HTML 實體', async () => {
  const og = (content) => `<meta property="og:image" content="${content}">`;
  assert.equal(await extract(og('/img/a.jpg')), 'https://shop.example.com/img/a.jpg');
  assert.equal(await extract(og('//cdn.example.com/a.jpg')), 'https://cdn.example.com/a.jpg');
  assert.equal(await extract(og('http://cdn.example.com/a.jpg')), 'https://cdn.example.com/a.jpg');
  assert.equal(await extract(og('https://cdn.example.com/a.jpg?w=1&amp;h=2&#38;q=3')), 'https://cdn.example.com/a.jpg?w=1&h=2&q=3');
});

test('擷取到的圖片網址不安全時改用下一個，全都不行就回 null', async () => {
  const bad = '<meta property="og:image" content="https://169.254.169.254/a.jpg">';
  const good = '<meta name="twitter:image" content="https://cdn.example.com/a.jpg">';
  assert.equal(await extract(bad + good), 'https://cdn.example.com/a.jpg');
  assert.equal(await extract(bad), null);
  assert.equal(await extract('<meta property="og:image" content="data:image/png;base64,AAAA">'), null);
  assert.equal(await extract('<meta property="og:image" content="">'), null);
  assert.equal(await extract('<meta property="og:image" content=" ">'), null);
  assert.equal(await extract('<title>沒有圖片</title>'), null);
});

test('忽略註解與一般 script 裡的標籤', async () => {
  const fake = '<meta property="og:image" content="https://cdn.example.com/fake.jpg">';
  const real = '<meta property="og:image" content="https://cdn.example.com/real.jpg">';
  assert.equal(await extract(`<!-- ${fake} --><script>const s = '${fake}'</script>${real}`), 'https://cdn.example.com/real.jpg');
});

test('跟隨轉址，相對路徑以轉址後的頁面為準', async () => {
  const { fetchImpl, calls } = fakeFetch(
    redirect('/zh/p/1', 301),
    redirect('https://www.example.org/p/1', 308),
    html('<meta property="og:image" content="/a.jpg">'),
  );
  assert.equal(await resolve(fetchImpl), 'https://www.example.org/a.jpg');
  assert.deepEqual(calls.map((call) => call.url), [PAGE, 'https://shop.example.com/zh/p/1', 'https://www.example.org/p/1']);
});

test('最多跟隨 3 次轉址', async () => {
  const hops = (count) => Array.from({ length: count }, (_, i) => redirect(`/hop${i}`));
  const page = () => html('<meta property="og:image" content="/a.jpg">');
  assert.equal(await resolve(fakeFetch(...hops(3), page()).fetchImpl), 'https://shop.example.com/a.jpg');
  const { fetchImpl, calls } = fakeFetch(...hops(4), page());
  assert.equal(await resolve(fetchImpl), null);
  assert.equal(calls.length, 4);
});

test('每次轉址都重新檢查目標', async () => {
  for (const target of ['http://shop.example.com/', 'https://127.0.0.1/', 'https://localhost/', 'https://a.internal/', 'https://example.com:8443/', 'https://u:p@example.com/']) {
    const { fetchImpl, calls } = fakeFetch(redirect(target));
    assert.equal(await resolve(fetchImpl), null, target);
    assert.equal(calls.length, 1, target);
  }
});

test('抓取失敗、錯誤狀態、非 HTML 或沒有 location 的轉址都回 null', async () => {
  const page = '<meta property="og:image" content="https://cdn.example.com/a.jpg">';
  for (const response of [
    new Error('ECONNRESET'),
    new Response(page, { status: 403, headers: { 'content-type': 'text/html' } }),
    new Response(page, { headers: { 'content-type': 'application/json' } }),
    new Response(null, { status: 302 }),
  ]) {
    assert.equal(await resolve(fakeFetch(response).fetchImpl), null);
  }
});

test('HTML 最多讀 1MB，之後停止下載', async () => {
  let sent = 0;
  let canceled = false;
  const chunk = new TextEncoder().encode(' '.repeat(64 * 1024));
  const stream = new ReadableStream({
    pull(controller) {
      sent += chunk.length;
      controller.enqueue(chunk);
    },
    cancel() {
      canceled = true;
    },
  });
  assert.equal(await resolve(fakeFetch(html(stream)).fetchImpl), null);
  assert.equal(canceled, true);
  assert.ok(sent <= 1024 * 1024 + 3 * chunk.length, `讀了 ${sent} bytes`);

  const og = '<meta property="og:image" content="https://cdn.example.com/a.jpg">';
  assert.equal(await extract(' '.repeat(1024 * 1024) + og), null);
});

test('整個流程共用一個逾時，連線與讀取內容都算在內', async () => {
  // AbortSignal.timeout 的計時器不會讓 Node 保持執行，所以自己撐住 event loop。
  const keepAlive = setInterval(() => {}, 1000);
  try {
    const hang = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    assert.equal(await resolve(hang, PAGE, { timeoutMs: 20 }), null);

    const slowBody = async (_url, { signal }) =>
      html(new ReadableStream({ start: (controller) => signal.addEventListener('abort', () => controller.error(signal.reason)) }));
    assert.equal(await resolve(slowBody, PAGE, { timeoutMs: 20 }), null);
  } finally {
    clearInterval(keepAlive);
  }
});

test('惡意 HTML 不會造成過長的運算', async () => {
  const size = 1024 * 1024;
  for (const unit of ['<script', '<meta ', '<meta>', '<!--', '<meta a="', "<meta x='y=\"", '<script type="application/ld+json">', '&amp', '<meta content=a a a a a=', '<meta ' + 'a'.repeat(5000)]) {
    const started = performance.now();
    await extract(unit.repeat(Math.ceil(size / unit.length)));
    await extract(`<meta property="og:image" content="${unit.replace(/["<>]/g, 'x').repeat(Math.ceil(size / unit.length))}">`);
    assert.ok(performance.now() - started < 2000, unit.slice(0, 40));
  }
  const deep = '<script type="application/ld+json">' + '['.repeat(100_000) + ']'.repeat(100_000) + '</script>';
  assert.equal(await extract(deep), null);
});
