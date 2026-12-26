/** Core domain types. Pure TypeScript: no React / React Native / Expo imports allowed in src/domain. */

export type Unit = 'in' | 'cm';

export const BODY_RATIOS = ['longer_torso', 'equal', 'longer_legs'] as const;
export type BodyRatio = (typeof BODY_RATIOS)[number];

export const STYLE_TAGS = ['Casual', 'Minimalist', 'Bold', 'Romantic', 'Formal', 'Streetwear'] as const;
export type StyleTag = (typeof STYLE_TAGS)[number];

export const PHOTO_SLOTS = ['front', 'side', 'back'] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number];

/** Photo URIs keyed by slot. A missing key means "no photo". */
export type ProfilePhotos = Partial<Record<PhotoSlot, string>>;

/** Everything the user types in the measurements form, already validated. */
export interface ProfileDraft {
  firstName: string;
  unit: Unit;
  bust: number;
  waist: number;
  hips: number;
  /** Optional: no size chart or try-on uses it. */
  height?: number;
  shoulderWidth?: number;
  armLength?: number;
  bodyRatio: BodyRatio;
  styleTags: StyleTag[];
}

export interface Profile extends ProfileDraft {
  fashionId: string;
  photos: ProfilePhotos;
}
