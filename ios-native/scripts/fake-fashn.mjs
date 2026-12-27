/**
 * UI 測試用：把正式的 proxy（server/node.mjs）後面的 FASHN 換成假的，不會產生費用。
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

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (input) => {
  const url = String(input);
  if (url === `${API}/run`) {
    const id = `job-${remaining.size + 1}`;
    remaining.set(id, 1);
    console.log(`fake FASHN: ${id} started`);
    return json({ id, error: null });
  }
  const id = url.startsWith(`${API}/status/`) ? url.slice(url.lastIndexOf('/') + 1) : null;
  if (!remaining.has(id)) return json({ error: 'NotFound' }, 404);
  const left = remaining.get(id);
  remaining.set(id, left - 1);
  return json(left > 0 ? { id, status: 'processing' } : { id, status: 'completed', output: [RESULT] });
};
