/**
 * 測試用：把正式的 proxy（server/node.mjs）後面的 FASHN 換成假的，不會產生費用。
 *
 *   FASHN_API_KEY=test PORT=8787 node --import ./ios-native/scripts/fake-fashn.mjs server/node.mjs
 *
 * 結果圖片固定是這個 repo 的 App 圖示，因為 App 只接受 https 的圖片網址。
 */
const RESULT =
  'https://raw.githubusercontent.com/bounce12340/fashion-id/53a0f16272798cc8ec03e65224b3c6cf625e0faa/assets/icon.png';
const API = 'https://api.fashn.ai/v1';
/** 每個工作還要回答幾次「處理中」。 */
const remaining = new Map();

/** 這幾個服裝圖片網址會讓 FASHN 拒絕，用來測試錯誤處理。 */
const REJECTIONS = {
  'https://shop.example/busy.jpg': [429, 'RateLimitExceeded'],
  'https://shop.example/no-credits.jpg': [429, 'OutOfCredits'],
  'https://shop.example/bad-key.jpg': [401, 'UnauthorizedAccess'],
};
const FAILING_IMAGE = 'https://shop.example/fails.jpg';
/** 唯一存在的商品頁；它的商品圖是 FAILING_IMAGE，所以試穿失敗就代表 proxy 找到了那張圖。 */
const PRODUCT_PAGE = 'https://shop.example/product';
const failing = new Set();

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === `${API}/run`) {
    const { garment_image: garment, category } = JSON.parse(init.body).inputs;
    if (Object.hasOwn(REJECTIONS, garment)) {
      const [status, name] = REJECTIONS[garment];
      return json({ error: name, message: name }, status);
    }
    const id = `job-${remaining.size + 1}`;
    remaining.set(id, 1);
    if (garment === FAILING_IMAGE) failing.add(id);
    console.log(`fake FASHN: ${id} started (${category})`);
    return json({ id, error: null });
  }
  if (url === PRODUCT_PAGE) {
    return new Response('<meta property="og:image" content="/fails.jpg">', { headers: { 'content-type': 'text/html' } });
  }
  const id = url.startsWith(`${API}/status/`) ? url.slice(url.lastIndexOf('/') + 1) : null;
  if (!remaining.has(id)) return json({ error: 'NotFound' }, 404);
  const left = remaining.get(id);
  remaining.set(id, left - 1);
  if (left > 0) return json({ id, status: 'processing' });
  if (failing.has(id)) return json({ id, status: 'failed', error: { name: 'PoseError', message: 'no pose' } });
  return json({ id, status: 'completed', output: [RESULT] });
};
