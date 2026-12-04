import { env } from '@/config/env';
import type { GarmentCategory } from '@/domain/tryon';
import { fileToDataUrl } from '@/services/files';
import { createTryOnClient } from './tryOnClient';

const client = createTryOnClient({ baseUrl: env.tryOnProxyUrl });

export const isTryOnConfigured = client.configured;

export type GarmentSource = { kind: 'file'; uri: string } | { kind: 'url'; url: string };

export interface RunTryOnInput {
  modelPhotoUri: string;
  garment: GarmentSource;
  category: GarmentCategory;
}

/**
 * Encodes local images and runs a try-on through the proxy.
 * Rejects with a TryOnError; pass an AbortSignal to cancel (code 'aborted').
 */
export async function runTryOn(input: RunTryOnInput, signal?: AbortSignal): Promise<string> {
  const modelImage = await fileToDataUrl(input.modelPhotoUri);
  const garmentImage = input.garment.kind === 'url' ? input.garment.url : await fileToDataUrl(input.garment.uri);
  return client.run({ modelImage, garmentImage, category: input.category }, { signal });
}
