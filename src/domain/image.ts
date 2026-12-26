import { fileExtension } from './url';

/** Longest side of an image sent to the try-on proxy. Larger photos only add upload time and proxy CPU. */
export const MAX_UPLOAD_SIDE = 1600;
export const UPLOAD_JPEG_QUALITY = 0.85;
/** Two images of this size still fit into one request (the proxy accepts 15 MB). */
export const MAX_PNG_BASE64_LENGTH = 6_000_000;

/** True when the file format supports transparency. Whether the picture uses it is not known. */
export function canBeTransparent(uri: string): boolean {
  return ['png', 'webp', 'gif'].includes(fileExtension(uri) ?? '');
}

/** Size that fits inside `maxSide` with the same aspect ratio, or null when no downscaling is needed. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } | null {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return null;
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
