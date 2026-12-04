import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { PhotoSlot } from '@/domain/types';
import { fileExtension, imageMimeType } from '@/domain/url';

/**
 * All file-system access lives here (expo-file-system). Screens never import it directly.
 *
 * Profile photos are copied out of the image-picker cache (which the OS may purge) into
 * `<documentDirectory>/profile-photos/`. Storage keeps only the file NAME, because the absolute
 * document path can change between app updates on iOS; URIs are rebuilt on load.
 */

const PHOTO_DIR_NAME = 'profile-photos';
const isWeb = Platform.OS === 'web';

function photoDirectory(): Directory {
  return new Directory(Paths.document, PHOTO_DIR_NAME);
}

function ensurePhotoDirectory(): Directory {
  const dir = photoDirectory();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function isPersistedPhoto(uri: string): boolean {
  return uri.includes(`/${PHOTO_DIR_NAME}/`);
}

/** Copies a picked image into the document directory and returns the new URI. */
export async function persistPhoto(sourceUri: string, slot: PhotoSlot): Promise<string> {
  if (isWeb || isPersistedPhoto(sourceUri)) return sourceUri;
  const dir = ensurePhotoDirectory();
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
  const dir = photoDirectory();
  if (dir.exists) dir.delete();
}

/** Reads a local image as a `data:<mime>;base64,...` URL (what the try-on proxy expects). */
export async function fileToDataUrl(uri: string): Promise<string> {
  const base64 = await new File(uri).base64();
  return `data:${imageMimeType(uri)};base64,${base64}`;
}

/** Downloads a remote image into the cache directory and returns the local URI. */
export async function downloadToCache(url: string, baseName: string): Promise<string> {
  const extension = fileExtension(url) ?? 'png';
  const destination = new File(Paths.cache, `${baseName}-${Date.now()}.${extension}`);
  const file = await File.downloadFileAsync(url, destination);
  return file.uri;
}
