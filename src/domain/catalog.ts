import type { StyleTag } from './types';

export type CatalogCategory = 'top' | 'bottom' | 'dress' | 'shoe' | 'accessory';

export interface CatalogItem {
  id: string;
  name: string;
  brand: string;
  price: number;
  imageUrl: string;
  category: CatalogCategory;
  styleTags: StyleTag[];
  affiliateUrl: string;
  measurements?: {
    bustMin?: number;
    bustMax?: number;
    waistMin?: number;
    waistMax?: number;
    hipsMin?: number;
    hipsMax?: number;
    sizes: string[];
  };
}

/** How an outfit is stored in the catalog file: item references only. */
export interface OutfitDefinition {
  id: string;
  name: string;
  itemIds: string[];
  shopUrl?: string;
}

/** An outfit with its items resolved — the only `Outfit` type the app uses. */
export interface Outfit {
  id: string;
  name: string;
  items: CatalogItem[];
  shopUrl?: string;
}

export interface RawCatalog {
  items: CatalogItem[];
  outfits: OutfitDefinition[];
}

/** Resolves item references. Unknown item ids are dropped; outfits left with no items are removed. */
export function buildOutfits(catalog: RawCatalog): Outfit[] {
  const itemsById = new Map(catalog.items.map((item) => [item.id, item]));
  const outfits: Outfit[] = [];
  for (const definition of catalog.outfits) {
    const items = definition.itemIds.flatMap((id) => {
      const item = itemsById.get(id);
      return item ? [item] : [];
    });
    if (items.length > 0) {
      outfits.push({ id: definition.id, name: definition.name, items, shopUrl: definition.shopUrl });
    }
  }
  return outfits;
}

export function outfitTotal(outfit: Outfit): number {
  return outfit.items.reduce((sum, item) => sum + item.price, 0);
}
