import { BODY_RATIOS, PHOTO_SLOTS, STYLE_TAGS } from './types';
import type { BodyRatio, PhotoSlot, Profile, ProfileDraft, ProfilePhotos, StyleTag } from './types';

function pickDraft(draft: ProfileDraft): ProfileDraft {
  return {
    firstName: draft.firstName.trim(),
    unit: draft.unit,
    bust: draft.bust,
    waist: draft.waist,
    hips: draft.hips,
    height: draft.height,
    shoulderWidth: draft.shoulderWidth,
    armLength: draft.armLength,
    bodyRatio: draft.bodyRatio,
    styleTags: [...draft.styleTags],
  };
}

/** Thrown instead of replacing a profile that already exists on this device. */
export class ProfileExistsError extends Error {
  constructor() {
    super('A profile already exists on this device');
    this.name = 'ProfileExistsError';
    Object.setPrototypeOf(this, ProfileExistsError.prototype);
  }
}

export function isProfileExistsError(error: unknown): boolean {
  return error instanceof Error && error.name === 'ProfileExistsError';
}

/** Builds a brand-new profile (onboarding only). */
export function createProfile(draft: ProfileDraft, fashionId: string, photos: ProfilePhotos = {}): Profile {
  return { ...pickDraft(draft), fashionId, photos: { ...photos } };
}

/** Applies an edit from the measurements form. The Fashion ID and photos are never touched. */
export function applyProfileEdit(profile: Profile, draft: ProfileDraft): Profile {
  return { ...pickDraft(draft), fashionId: profile.fashionId, photos: { ...profile.photos } };
}

export function toDraft(profile: Profile): ProfileDraft {
  return pickDraft(profile);
}

export function withPhoto(profile: Profile, slot: PhotoSlot, uri: string | null): Profile {
  const photos: ProfilePhotos = { ...profile.photos };
  if (uri) photos[slot] = uri;
  else delete photos[slot];
  return { ...profile, photos };
}

export function countPhotos(profile: Profile): number {
  return PHOTO_SLOTS.filter((slot) => Boolean(profile.photos[slot])).length;
}

/** False for legacy profiles that were saved with NaN/empty measurements. */
export function hasValidMeasurements(profile: Profile): boolean {
  return [profile.bust, profile.waist, profile.hips].every((n) => Number.isFinite(n) && n > 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positiveNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function optionalNumber(value: unknown): number | undefined {
  const n = positiveNumber(value);
  return n > 0 ? n : undefined;
}

/**
 * Defensive parser for whatever is in storage. Handles the legacy shape
 * (`frontPhoto` / `sidePhoto` / `backPhoto`, NaN serialized as null) and never returns NaN.
 * Invalid required measurements become 0, which the UI treats as "missing".
 */
export function parseStoredProfile(raw: unknown): Profile | null {
  if (!isRecord(raw) || typeof raw.fashionId !== 'string' || raw.fashionId === '') return null;

  const storedPhotos = isRecord(raw.photos) ? raw.photos : {};
  const photos: ProfilePhotos = {};
  for (const slot of PHOTO_SLOTS) {
    const value = storedPhotos[slot] ?? raw[`${slot}Photo`];
    if (typeof value === 'string' && value !== '') photos[slot] = value;
  }

  const bodyRatio = BODY_RATIOS.find((r) => r === raw.bodyRatio) ?? ('equal' satisfies BodyRatio);
  const styleTags = Array.isArray(raw.styleTags)
    ? raw.styleTags.filter((tag): tag is StyleTag => STYLE_TAGS.some((known) => known === tag))
    : [];

  return {
    fashionId: raw.fashionId,
    firstName: typeof raw.firstName === 'string' ? raw.firstName : '',
    unit: raw.unit === 'cm' ? 'cm' : 'in',
    bust: positiveNumber(raw.bust),
    waist: positiveNumber(raw.waist),
    hips: positiveNumber(raw.hips),
    height: optionalNumber(raw.height),
    shoulderWidth: optionalNumber(raw.shoulderWidth),
    armLength: optionalNumber(raw.armLength),
    bodyRatio,
    styleTags,
    photos,
  };
}

/** Human-readable JSON export. Photo files are not embedded; only which slots are filled. */
export function serializeProfileForExport(profile: Profile, exportedAt: Date): string {
  const { photos, ...rest } = profile;
  return JSON.stringify(
    {
      exportedAt: exportedAt.toISOString(),
      profile: rest,
      photos: PHOTO_SLOTS.filter((slot) => Boolean(photos[slot])),
    },
    null,
    2,
  );
}
