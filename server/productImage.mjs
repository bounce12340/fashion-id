/**
 * 從商品頁網址找出商品圖。零相依，只用 web 標準 API，Node 與 Workers 共用。
 *
 * 網址來自使用者，所以每一個要連線或轉送的網址（含轉址目標與擷取出的圖片）都必須先通過
 * parsePublicHttpsUrl，避免 proxy 被拿來探測內部網路（SSRF）。
 */

const MAX_URL_LENGTH = 2048;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 1024 * 1024;
const TIMEOUT_MS = 8000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
/** 只在內部網路有意義的網域結尾。 */
const PRIVATE_SUFFIXES = ['localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'home', 'corp', 'private', 'arpa'];
const HTML_ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };

/**
 * @param {unknown} value
 * @param {URL} [base]
 * @returns {URL | null} 可以安全連線的公開 https 網址；否則 null。
 */
export function parsePublicHttpsUrl(value, base) {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return null;
  let url;
  try {
    url = new URL(value, base);
  } catch {
    return null;
  }
  // 預設埠會被 URL 正規化成空字串，所以 port 有值就是非預設埠。
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;

  // URL 已把 0x7f.1、2130706433 這類寫法還原成一般的 IPv4 位址，只需檢查標準格式。
  const host = url.hostname.replace(/\.$/, '');
  if (host.startsWith('[') || /^[\d.]+$/.test(host)) return null;
  const labels = host.split('.');
  if (labels.length < 2 || labels.includes('') || PRIVATE_SUFFIXES.includes(labels.at(-1))) return null;
  return url;
}

export function isDirectImageUrl(url) {
  return /\.(jpe?g|png|webp)$/i.test(url.pathname);
}

/**
 * 抓取網址並找出商品圖；任何失敗（連不上、逾時、不是 HTML、沒有圖片）都回 null。
 * @param {typeof fetch} fetchImpl
 * @param {URL} pageUrl 已通過 parsePublicHttpsUrl 的網址
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<string | null>}
 */
export async function resolveProductImage(fetchImpl, pageUrl, { timeoutMs = TIMEOUT_MS } = {}) {
  // 轉址與讀取內容共用同一個期限，否則慢速網站可以拖到好幾倍的時間。
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    let url = pageUrl;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetchImpl(url.href, {
        redirect: 'manual',
        signal,
        headers: { accept: 'text/html,image/*;q=0.9', 'user-agent': 'Mozilla/5.0 (compatible; FashionID-TryOn/1.0)' },
      });

      if (REDIRECT_STATUSES.has(response.status)) {
        discardBody(response);
        const next = parsePublicHttpsUrl(response.headers.get('location'), url);
        if (!next) return null;
        url = next;
        continue;
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (response.ok && contentType.startsWith('image/')) {
        discardBody(response);
        return pageUrl.href;
      }
      if (!response.ok || !/^(text\/html|application\/xhtml\+xml)\b/.test(contentType)) {
        discardBody(response);
        return null;
      }
      return findProductImage(await readText(response, MAX_HTML_BYTES), url);
    }
  } catch {
    // 連線錯誤與逾時對使用者來說都是「抓不到商品圖」。
  }
  return null;
}

function discardBody(response) {
  response.body?.cancel().catch(() => {});
}

async function readText(response, maxBytes) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let remaining = maxBytes;
  while (remaining > 0) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value.subarray(0, remaining), { stream: true });
    remaining -= value.length;
  }
  reader.cancel().catch(() => {});
  return text;
}

function findProductImage(html, pageUrl) {
  const { meta, jsonLd } = scanHtml(html);
  const candidates = [
    ...jsonLd.flatMap(productImages),
    ...['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'].map((name) => meta.get(name)),
  ];
  for (const candidate of candidates.map((value) => value?.trim())) {
    // 空字串會被解析成頁面本身的網址。
    if (!candidate) continue;
    // 不少商店的 og:image 仍寫 http，但同一張圖幾乎都有 https 版本。
    const url = parsePublicHttpsUrl(candidate.replace(/^http:/i, 'https:'), pageUrl);
    if (url) return url.href;
  }
  return null;
}

/**
 * 只往前掃描一次，不用會回溯的正規表示式：頁面內容不可信，不能讓惡意 HTML 耗盡 CPU。
 * @returns {{ meta: Map<string, string>, jsonLd: string[] }}
 */
function scanHtml(html) {
  const meta = new Map();
  const jsonLd = [];
  const opening = /<!--|<(meta|script)(?=[\s/>])/gi;
  let match;
  while ((match = opening.exec(html))) {
    if (!match[1]) {
      const end = html.indexOf('-->', opening.lastIndex);
      if (end < 0) break;
      opening.lastIndex = end + 3;
      continue;
    }
    const tagEnd = html.indexOf('>', opening.lastIndex);
    if (tagEnd < 0) break;
    const attributes = parseAttributes(html.slice(opening.lastIndex, tagEnd));
    opening.lastIndex = tagEnd + 1;

    if (match[1].toLowerCase() === 'meta') {
      const name = (attributes.get('property') ?? attributes.get('name') ?? '').toLowerCase();
      const content = attributes.get('content');
      if (content && !meta.has(name)) meta.set(name, content);
      continue;
    }
    const closing = /<\/script/gi;
    closing.lastIndex = opening.lastIndex;
    const close = closing.exec(html);
    if (!close) break;
    if (attributes.get('type')?.trim().toLowerCase() === 'application/ld+json') {
      jsonLd.push(html.slice(opening.lastIndex, close.index));
    }
    opening.lastIndex = closing.lastIndex;
  }
  return { meta, jsonLd };
}

function parseAttributes(source) {
  const attributes = new Map();
  // 屬性名稱與空白都限制長度，讓比對時間與輸入長度成正比。
  for (const match of source.matchAll(/([^\s"'=<>/]{1,40})\s{0,20}=\s{0,20}(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g)) {
    const name = match[1].toLowerCase();
    if (!attributes.has(name)) attributes.set(name, decodeEntities(match[2] ?? match[3] ?? match[4]));
  }
  return attributes;
}

function decodeEntities(value) {
  return value.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|quot|apos|lt|gt));/gi, (entity, decimal, hex, name) => {
    if (name) return HTML_ENTITIES[name.toLowerCase()];
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

/** 依出現順序列出 JSON-LD 中 Product 的圖片。用佇列而非遞迴，深層巢狀的資料才不會堆疊溢位。 */
function productImages(source) {
  let data;
  try {
    // 商品描述常夾帶未跳脫的換行，換成空白後就是合法 JSON。
    data = JSON.parse(source.replace(/[\u0000-\u001f]+/g, ' '));
  } catch {
    return [];
  }
  const images = [];
  const queue = [data];
  for (let i = 0; i < queue.length; i += 1) {
    const node = queue[i];
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      for (const item of node) queue.push(item);
      continue;
    }
    if ([node['@type']].flat().some((type) => typeof type === 'string' && /(^|[/:])Product(Group)?$/.test(type))) {
      for (const image of [node.image].flat()) {
        const url = typeof image === 'string' ? image : (image?.contentUrl ?? image?.url);
        if (typeof url === 'string') images.push(url);
      }
    }
    queue.push(node['@graph'], node.mainEntity, node.hasVariant);
  }
  return images;
}
