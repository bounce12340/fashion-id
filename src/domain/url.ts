/** Only full https links are accepted (no http/file/data/other schemes, no whitespace). */
export function isHttpsUrl(value: string): boolean {
  return /^https:\/\/[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$/i.test(value.trim());
}

const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Lower-case file extension of a URI/URL path without the dot, or null. Ignores query and hash. */
export function fileExtension(uri: string): string | null {
  const path = uri.split(/[?#]/)[0];
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(path);
  return match ? match[1].toLowerCase() : null;
}

/** Best-effort image MIME type from the file extension; image pickers export JPEG by default. */
export function imageMimeType(uri: string): string {
  const ext = fileExtension(uri);
  return (ext && IMAGE_MIME_BY_EXTENSION[ext]) || 'image/jpeg';
}
