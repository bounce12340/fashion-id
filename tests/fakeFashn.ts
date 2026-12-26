/**
 * 假的 FASHN 與商店網站。正式的 proxy handler 透過 `fetch` 連到這裡，所以測試不會產生費用，
 * 但從 App 到 proxy 的每一步都是真的程式。
 */

export type FashnJob =
  | { status: 'processing' }
  | { status: 'completed'; output: string[] }
  | { status: 'failed'; error: { name: string; message: string } };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export function resultUrl(jobId: string): string {
  return `https://cdn.fashn.example/${jobId}/output_0.png`;
}

export function createFakeFashn() {
  const jobs = new Map<string, FashnJob>();
  /** 收到的付費請求；長度就是花了幾次錢。 */
  const runs: { authorization: string | null; inputs: Record<string, unknown> }[] = [];
  /** 商店網頁：網址 -> HTML。沒列出的網址一律 404。 */
  const pages = new Map<string, string>();
  const fake = {
    jobs,
    runs,
    pages,
    /** 新工作第一次查詢時的狀態。 */
    outcome: 'completed' as FashnJob['status'],
    /** 設定後，送出試穿時直接回這個錯誤。 */
    runError: null as { status: number; name: string } | null,

    async fetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
      const url = String(input);
      if (url === 'https://api.fashn.ai/v1/run') {
        const body = JSON.parse(String(init.body)) as { inputs: Record<string, unknown> };
        runs.push({ authorization: new Headers(init.headers).get('authorization'), inputs: body.inputs });
        if (fake.runError) return json({ error: { name: fake.runError.name, message: 'x' } }, fake.runError.status);
        const id = `job-${runs.length}`;
        jobs.set(id, { status: 'processing' });
        if (fake.outcome !== 'processing') fake.finish(id, fake.outcome);
        return json({ id, error: null });
      }
      if (url.startsWith('https://api.fashn.ai/v1/status/')) {
        const id = url.slice(url.lastIndexOf('/') + 1);
        const job = jobs.get(id);
        return job ? json({ id, ...job }) : json({ error: 'NotFound' }, 404);
      }
      const page = pages.get(url);
      return page === undefined
        ? new Response('not found', { status: 404 })
        : new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    },

    finish(id: string, status: 'completed' | 'failed' = 'completed') {
      jobs.set(
        id,
        status === 'completed'
          ? { status, output: [resultUrl(id)] }
          : { status, error: { name: 'PoseError', message: 'no body detected' } },
      );
    },
  };
  return fake;
}

export type FakeFashn = ReturnType<typeof createFakeFashn>;
