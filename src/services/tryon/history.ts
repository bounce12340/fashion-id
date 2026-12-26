import { TryOnError, addHistoryEntry } from '@/domain/tryon';
import type { TryOnHistoryEntry } from '@/domain/tryon';
import { withTimeout } from './tryOnClient';

/**
 * Local copies of finished try-ons. The provider deletes its files after a while, so results are only
 * kept if they are downloaded. Storage and file access are injected for unit tests.
 */

export interface TryOnHistoryItem extends TryOnHistoryEntry {
  /** Local file URI. */
  uri: string;
}

export interface TryOnHistoryDeps {
  loadEntries(): Promise<TryOnHistoryEntry[]>;
  saveEntries(entries: readonly TryOnHistoryEntry[]): Promise<void>;
  /** Downloads a result and returns the stored file name. */
  download(url: string, createdAt: number): Promise<string>;
  /** null = the file no longer exists. */
  fileUri(fileName: string): string | null;
  deleteFile(fileName: string): Promise<void>;
  /** Limit for a download; the caller then shows the remote image instead. */
  downloadTimeoutMs?: number;
}

export interface TryOnHistory {
  /** Newest first. Entries whose file is gone are left out. */
  list(): Promise<TryOnHistoryItem[]>;
  /** Rejects with 'aborted' (and leaves nothing behind) when the signal fires before the entry is saved. */
  add(
    result: { id: string; url: string; createdAt: number; shopUrl: string | null },
    signal?: AbortSignal,
  ): Promise<TryOnHistoryItem>;
  remove(id: string): Promise<void>;
}

export function createTryOnHistory(deps: TryOnHistoryDeps): TryOnHistory {
  // Changes read, modify and write the whole list, so they must not overlap.
  let queue: Promise<unknown> = Promise.resolve();
  function enqueue<T>(change: () => Promise<T>): Promise<T> {
    const run = queue.then(change, change);
    queue = run.catch(() => undefined);
    return run;
  }

  /** Best effort: an orphaned file is removed with the account at the latest. */
  async function discardFile(fileName: string): Promise<void> {
    await deps.deleteFile(fileName).catch(() => undefined);
  }

  return {
    async list() {
      const entries = await deps.loadEntries();
      return entries.flatMap((entry) => {
        const uri = deps.fileUri(entry.fileName);
        return uri ? [{ ...entry, uri }] : [];
      });
    },

    async add({ id, url, createdAt, shopUrl }, signal) {
      const fileName = await withTimeout(deps.downloadTimeoutMs ?? 60_000, signal, async (downloadSignal) => {
        const downloaded = await deps.download(url, createdAt);
        // The download itself cannot be stopped, so remove a file that nobody waits for any more.
        if (downloadSignal.aborted) await discardFile(downloaded);
        return downloaded;
      });
      return enqueue(async () => {
        try {
          const uri = deps.fileUri(fileName);
          if (!uri) throw new Error('The downloaded file is missing');
          const entry: TryOnHistoryEntry = { id, fileName, createdAt, shopUrl };
          const { entries, removed } = addHistoryEntry(await deps.loadEntries(), entry);
          if (signal?.aborted) throw new TryOnError('aborted');
          await deps.saveEntries(entries);
          for (const old of removed) await discardFile(old.fileName);
          return { ...entry, uri };
        } catch (error) {
          await discardFile(fileName);
          throw error;
        }
      });
    },

    remove(id) {
      return enqueue(async () => {
        const entries = await deps.loadEntries();
        const target = entries.find((entry) => entry.id === id);
        if (!target) return;
        // File first: if it cannot be deleted the entry stays visible and the user can retry.
        await deps.deleteFile(target.fileName);
        await deps.saveEntries(entries.filter((entry) => entry.id !== id));
      });
    },
  };
}
