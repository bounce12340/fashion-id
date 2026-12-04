import { buildOutfits } from '@/domain/catalog';
import type { Outfit, RawCatalog } from '@/domain/catalog';
import seed from './seed-catalog.json';

/** Fallback when an outfit has no dedicated "shop this look" link. */
export const DEFAULT_SHOP_URL = 'https://amazon.com/?tag=fashionid-20';

/** Seed outfits with their items resolved. Replace this module when a real catalog API exists. */
export const OUTFITS: readonly Outfit[] = buildOutfits(seed as RawCatalog);
