import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { PhotoSlot } from '@/domain/types';
import { fileExtension, imageExtension } from '@/domain/url';

/**
 * All file-system access lives here (expo-file-system). Screens never import it directly.
 *
 * Profile photos are copied out of the image-picker cache (which the OS may purge) into
 * `<documentDirectory>/profile-photos/`. Storage keeps only the file NAME, because the absolute
 * document path can change between app updates on iOS; URIs are rebuilt on load.
 * Try-on results follow the same rule in `<documentDirectory>/tryon-history/`.
 */

const PHOTO_DIR_NAME = 'profile-photos';
const HISTORY_DIR_NAME = 'tryon-history';
/** Cache folders the picker and the image manipulator write their copies to. */
const SDK_CACHE_DIR_NAMES = ['ImagePicker', 'ImageManipulator'];
const RESULT_CACHE_PREFIX = 'tryon-';
const isWeb = Platform.OS === 'web';

function photoDirectory(): Directory {
  return new Directory(Paths.document, PHOTO_DIR_NAME);
}

function historyDirectory(): Directory {
  return new Directory(Paths.document, HISTORY_DIR_NAME);
}

function ensureDirectory(dir: Directory): Directory {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function deleteIfExists(target: File | Directory): void {
  if (target.exists) target.delete();
}

export function isPersistedPhoto(uri: string): boolean {
  return uri.includes(`/${PHOTO_DIR_NAME}/`);
}

/** Copies a picked image into the document directory and returns the new URI. */
export async function persistPhoto(sourceUri: string, slot: PhotoSlot): Promise<string> {
  if (isWeb || isPersistedPhoto(sourceUri)) return sourceUri;
  const dir = ensureDirectory(photoDirectory());
  const extension = fileExtension(sourceUri) ?? 'jpg';
  const destination = new File(dir, `${slot}-${Date.now()}.${extension}`);
  new File(sourceUri).copy(destination);
  return destination.uri;
}

/** URI -> value written to storage (file name for persisted photos). */
export function toStoredPhotoRef(uri: string): string {
  if (!isPersistedPhoto(uri)) return uri;
  return uri.slice(uri.lastIndexOf('/') + 1);
}

/** Stored value -> usable URI, or null if the file no longer exists. Legacy absolute URIs pass through. */
export function fromStoredPhotoRef(ref: string): string | null {
  if (ref.includes('/')) return ref;
  if (isWeb) return null;
  const file = new File(photoDirectory(), ref);
  return file.exists ? file.uri : null;
}

export function fileExists(uri: string): boolean {
  if (isWeb) return true;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

/** Deletes a persisted profile photo. Files outside the photo directory are never touched. */
export async function deletePhoto(uri: string): Promise<void> {
  if (isWeb || !isPersistedPhoto(uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone — nothing to clean up.
  }
}

export async function deleteAllPhotos(): Promise<void> {
  if (isWeb) return;
  deleteIfExists(photoDirectory());
}

/** Removes a temporary copy. Best effort: the OS clears the cache folder anyway. */
export function deleteTemporaryFile(uri: string): void {
  if (isWeb) return;
  try {
    deleteIfExists(new File(uri));
  } catch {
    // A leftover cache file must not turn a finished operation into a failure.
  }
}

async function download(url: string, destination: File): Promise<string> {
  try {
    return (await File.downloadFileAsync(url, destination)).uri;
  } catch (error) {
    // Android can leave a partially written file behind.
    deleteTemporaryFile(destination.uri);
    throw error;
  }
}

/** Downloads a remote try-on result into the cache directory and returns the local URI. */
export async function downloadToCache(url: string): Promise<string> {
  const extension = imageExtension(url) ?? 'png';
  return download(url, new File(Paths.cache, `${RESULT_CACHE_PREFIX}${Date.now()}.${extension}`));
}

/** Deletes every copy of picked, resized and downloaded images in the cache directory. */
export async function deleteCachedImages(): Promise<void> {
  if (isWeb) return;
  for (const name of SDK_CACHE_DIR_NAMES) deleteIfExists(new Directory(Paths.cache, name));
  if (!Paths.cache.exists) return;
  for (const entry of Paths.cache.list()) {
    if (entry instanceof File && entry.name.startsWith(RESULT_CACHE_PREFIX)) entry.delete();
  }
}

// ── Try-on history files ─────────────────────────────────────────────────────

/** Downloads a result into the history folder. Returns the file name to store. */
export async function downloadHistoryImage(url: string, createdAt: number): Promise<string> {
  const fileName = `tryon-${createdAt}.${imageExtension(url) ?? 'png'}`;
  await download(url, new File(ensureDirectory(historyDirectory()), fileName));
  return fileName;
}

/** Usable URI of a history file, or null if it no longer exists. */
export function historyImageUri(fileName: string): string | null {
  if (isWeb) return null;
  const file = new File(historyDirectory(), fileName);
  return file.exists ? file.uri : null;
}

export async function deleteHistoryImage(fileName: string): Promise<void> {
  if (isWeb) return;
  deleteIfExists(new File(historyDirectory(), fileName));
}

export async function deleteAllHistoryImages(): Promise<void> {
  if (isWeb) return;
  deleteIfExists(historyDirectory());
}
