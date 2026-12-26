import { randomUUID } from 'expo-crypto';
import { env } from '@/config/env';
import type { PendingTryOn, TryOnReport } from '@/domain/tryon';
import { deleteHistoryImage, downloadHistoryImage, historyImageUri } from '@/services/files';
import { imageToUploadDataUrl } from '@/services/images';
import {
  clearPendingTryOn,
  loadPendingTryOn,
  loadTryOnHistoryEntries,
  savePendingTryOn,
  saveTryOnHistoryEntries,
} from '@/services/storage';
import { createTryOnHistory } from './history';
import type { TryOnHistoryItem } from './history';
import { createTryOnClient } from './tryOnClient';
import { createTryOnSession } from './tryOnSession';
import type { RunTryOnInput, TryOnOutcome } from './tryOnSession';

export type { TryOnHistoryItem } from './history';
export type { GarmentSource, RunTryOnInput, TryOnOutcome } from './tryOnSession';

const client = createTryOnClient({ baseUrl: env.tryOnProxyUrl });

const history = createTryOnHistory({
  loadEntries: loadTryOnHistoryEntries,
  saveEntries: saveTryOnHistoryEntries,
  download: downloadHistoryImage,
  fileUri: historyImageUri,
  deleteFile: deleteHistoryImage,
});

const session = createTryOnSession({
  client,
  prepareImage: imageToUploadDataUrl,
  createRequestId: randomUUID,
  pending: { save: savePendingTryOn, load: () => loadPendingTryOn(), clear: clearPendingTryOn },
  history,
});

export const isTryOnConfigured = client.configured;

/**
 * Resizes the photos, runs a try-on through the proxy and stores the result in the history.
 * Rejects with a TryOnError. It keeps running when the screen goes away; use `cancelTryOn` to stop it.
 */
export function runTryOn(input: RunTryOnInput): Promise<TryOnOutcome> {
  return session.run(input);
}

/** Continues the job left over from an earlier run (app closed, connection lost). null = there is none. */
export function resumeTryOn(): Promise<TryOnOutcome | null> {
  return session.resume();
}

/** Tells whether there is a job to continue, without contacting the server. */
export function getPendingTryOn(): Promise<PendingTryOn | null> {
  return loadPendingTryOn();
}

/** Stops the running try-on (its promise rejects with code 'aborted') and forgets the job. */
export function cancelTryOn(): Promise<void> {
  return session.cancel();
}

/** Finished try-ons stored on this device, newest first. */
export function listTryOnHistory(): Promise<TryOnHistoryItem[]> {
  return history.list();
}

export function deleteTryOnHistoryItem(id: string): Promise<void> {
  return history.remove(id);
}

/** Reports a generated image to the operator. Rejects with a TryOnError. */
export function reportTryOn(report: TryOnReport): Promise<void> {
  return client.report(report);
}
