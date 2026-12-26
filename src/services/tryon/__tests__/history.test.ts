import type { TryOnHistoryEntry } from '@/domain/tryon';
import { createTryOnHistory } from '../history';

function setup(overrides: Partial<Parameters<typeof createTryOnHistory>[0]> = {}) {
  const files = new Set<string>();
  const state = { entries: [] as TryOnHistoryEntry[] };
  const history = createTryOnHistory({
    loadEntries: async () => [...state.entries],
    saveEntries: async (entries) => { state.entries = [...entries]; },
    download: async (_url, createdAt) => {
      const name = `tryon-${createdAt}.png`;
      files.add(name);
      return name;
    },
    fileUri: (name) => (files.has(name) ? `file:///docs/tryon-history/${name}` : null),
    deleteFile: async (name) => { files.delete(name); },
    ...overrides,
  });
  return { history, files, state };
}

const result = (n: number) => ({ id: `j${n}`, url: 'https://cdn.example.com/a.png', createdAt: n, shopUrl: null });

describe('createTryOnHistory', () => {
  it('keeps 20 results and deletes the files of older ones, also when added at the same time', async () => {
    const { history, files, state } = setup();
    await Promise.all(Array.from({ length: 22 }, (_, i) => history.add(result(i + 1))));
    expect(state.entries).toHaveLength(20);
    expect(files.size).toBe(20);
    expect(files.has('tryon-2.png')).toBe(false);
    expect((await history.list())[0]).toMatchObject({ id: 'j22', uri: 'file:///docs/tryon-history/tryon-22.png' });
  });

  it('leaves out entries whose file is gone', async () => {
    const { history, files } = setup();
    await history.add(result(1));
    await history.add(result(2));
    files.delete('tryon-1.png');
    expect((await history.list()).map((item) => item.id)).toEqual(['j2']);
  });

  it('removes the entry and its file', async () => {
    const { history, files, state } = setup();
    await history.add(result(1));
    await history.remove('j1');
    await history.remove('unknown');
    expect(state.entries).toEqual([]);
    expect(files.size).toBe(0);
  });

  it('leaves no file behind when the list cannot be saved', async () => {
    const { history, files } = setup({ saveEntries: async () => { throw new Error('disk full'); } });
    await expect(history.add(result(1))).rejects.toThrow('disk full');
    expect(files.size).toBe(0);
  });

  it('stores nothing after an abort (account deleted during the download)', async () => {
    const { history, files, state } = setup();
    const controller = new AbortController();
    const adding = history.add(result(1), controller.signal);
    controller.abort();
    await expect(adding).rejects.toMatchObject({ code: 'aborted' });
    expect(state.entries).toEqual([]);
    expect(files.size).toBe(0);
  });

  describe('while the download hangs', () => {
    function setupSlowDownload(downloadTimeoutMs?: number) {
      let finish = () => {};
      const context = setup({
        downloadTimeoutMs,
        download: () => new Promise((resolve) => {
          finish = () => {
            context.files.add('tryon-1.png');
            resolve('tryon-1.png');
          };
        }),
      });
      return { ...context, finish: () => finish() };
    }

    it('stops waiting on an abort and deletes the file if it still arrives', async () => {
      const { history, files, state, finish } = setupSlowDownload();
      const controller = new AbortController();
      const adding = history.add(result(1), controller.signal);
      controller.abort();
      await expect(adding).rejects.toMatchObject({ code: 'aborted' });
      finish();
      await new Promise((resolve) => setImmediate(resolve));
      expect(files.size).toBe(0);
      expect(state.entries).toEqual([]);
    });

    it('gives up after the time limit', async () => {
      const { history, files, finish } = setupSlowDownload(5);
      await expect(history.add(result(1))).rejects.toMatchObject({ code: 'timeout' });
      finish();
      await new Promise((resolve) => setImmediate(resolve));
      expect(files.size).toBe(0);
    });
  });
});
