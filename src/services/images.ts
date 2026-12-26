import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImageRef } from 'expo-image-manipulator';
import { MAX_PNG_BASE64_LENGTH, MAX_UPLOAD_SIDE, UPLOAD_JPEG_QUALITY, canBeTransparent, fitWithin } from '@/domain/image';
import { TryOnError } from '@/domain/tryon';
import { deleteTemporaryFile } from './files';

async function encode(image: ImageRef, format: SaveFormat): Promise<string> {
  const saved = await image.saveAsync({ base64: true, compress: UPLOAD_JPEG_QUALITY, format });
  deleteTemporaryFile(saved.uri);
  if (!saved.base64) throw new Error('no image data');
  return saved.base64;
}

/**
 * Turns a local photo into the `data:image/...;base64,...` URL the try-on proxy expects.
 * Re-encoding also takes care of HEIC photos and of files too large to upload.
 *
 * Photos become JPEG. Cut-out garments stay PNG: JPEG has no transparency, Android would turn the
 * background black, and expo-image-manipulator cannot put a white one behind the picture.
 */
export async function imageToUploadDataUrl(uri: string): Promise<string> {
  try {
    const original = await ImageManipulator.manipulate(uri).renderAsync();
    const size = fitWithin(original.width, original.height, MAX_UPLOAD_SIDE);
    const image = size ? await ImageManipulator.manipulate(original).resize(size).renderAsync() : original;
    const png = canBeTransparent(uri) ? await encode(image, SaveFormat.PNG) : null;
    const keepPng = png !== null && png.length <= MAX_PNG_BASE64_LENGTH;
    const dataUrl = keepPng ? `data:image/png;base64,${png}` : `data:image/jpeg;base64,${await encode(image, SaveFormat.JPEG)}`;
    // Decoded photos are tens of megabytes; do not wait for garbage collection.
    if (image !== original) image.release();
    original.release();
    return dataUrl;
  } catch (error) {
    throw new TryOnError('invalid_image', error instanceof Error ? error.message : undefined);
  }
}
