/** Only full https links are accepted (no http/file/data/other schemes, no whitespace). */
export function isHttpsUrl(value: string): boolean {
  return /^https:\/\/[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$/i.test(value.trim());
}

/** Image formats the try-on provider accepts. The proxy forwards URLs with these extensions unchanged. */
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

/** Lower-case file extension of a URI/URL path without the dot, or null. Ignores query and hash. */
export function fileExtension(uri: string): string | null {
  const path = uri.split(/[?#]/)[0];
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(path);
  return match ? match[1].toLowerCase() : null;
}

/** File extension of an image URL, or null when the URL does not point straight at an image file. */
export function imageExtension(url: string): string | null {
  const ext = fileExtension(url.trim());
  return ext && IMAGE_EXTENSIONS.includes(ext) ? ext : null;
}

/** False for product pages (and image URLs without a file name), which the proxy has to resolve first. */
export function isImageFileUrl(url: string): boolean {
  return imageExtension(url) !== null;
}
