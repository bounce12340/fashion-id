import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseStoredProfile } from '@/domain/profile';
import { PHOTO_SLOTS } from '@/domain/types';
import type { Profile, ProfilePhotos } from '@/domain/types';
import {
  deleteAllPhotos,
  fileExists,
  fromStoredPhotoRef,
  isPersistedPhoto,
  persistPhoto,
  toStoredPhotoRef,
} from './files';

/** All AsyncStorage access lives here. Screens use src/state hooks or these functions, never AsyncStorage. */

const PROFILE_KEY = 'fashion_id_profile';
const LANGUAGE_KEY = '@fashion_id_language';
const TRYON_CONSENT_KEY = '@fashion_id_tryon_consent';

/** Bump when the consent text changes materially; users are then asked again. */
export const TRYON_CONSENT_VERSION = 1;

// ── Profile ──────────────────────────────────────────────────────────────────

export async function saveProfile(profile: Profile): Promise<void> {
  const photos: ProfilePhotos = {};
  for (const slot of PHOTO_SLOTS) {
    const uri = profile.photos[slot];
    if (uri) photos[slot] = toStoredPhotoRef(uri);
  }
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify({ ...profile, photos }));
}

/**
 * Loads the profile and resolves photo references to URIs. Legacy profiles that still point at
 * image-picker cache files are migrated into the document directory (or the photo is dropped
 * if the OS already purged it).
 */
export async function loadProfile(): Promise<Profile | null> {
  const raw = await AsyncStorage.getItem(PROFILE_KEY);
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const profile = parseStoredProfile(parsed);
  if (!profile) return null;

  const photos: ProfilePhotos = {};
  let migrated = false;
  for (const slot of PHOTO_SLOTS) {
    const ref = profile.photos[slot];
    if (!ref) continue;
    const uri = fromStoredPhotoRef(ref);
    if (!uri || !fileExists(uri)) {
      migrated = true; // file is gone — forget the reference
      continue;
    }
    if (isPersistedPhoto(uri)) {
      photos[slot] = uri;
      continue;
    }
    try {
      photos[slot] = await persistPhoto(uri, slot);
    } catch {
      // Could not copy the legacy cache file; drop it rather than keep a dangling URI.
    }
    migrated = true;
  }

  const resolved: Profile = { ...profile, photos };
  if (migrated) await saveProfile(resolved);
  return resolved;
}

/** Account deletion: profile, persisted photos and the try-on consent. The UI language is kept. */
export async function deleteAccountData(): Promise<void> {
  await AsyncStorage.multiRemove([PROFILE_KEY, TRYON_CONSENT_KEY]);
  await deleteAllPhotos();
}

// ── Language ─────────────────────────────────────────────────────────────────

export async function loadLanguage(): Promise<string | null> {
  return AsyncStorage.getItem(LANGUAGE_KEY);
}

export async function saveLanguage(language: string): Promise<void> {
  await AsyncStorage.setItem(LANGUAGE_KEY, language);
}

// ── Try-on consent ───────────────────────────────────────────────────────────

export async function hasTryOnConsent(): Promise<boolean> {
  const raw = await AsyncStorage.getItem(TRYON_CONSENT_KEY);
  if (!raw) return false;
  try {
    const stored: unknown = JSON.parse(raw);
    return (
      typeof stored === 'object' &&
      stored !== null &&
      (stored as { version?: unknown }).version === TRYON_CONSENT_VERSION
    );
  } catch {
    return false;
  }
}

export async function grantTryOnConsent(): Promise<void> {
  await AsyncStorage.setItem(
    TRYON_CONSENT_KEY,
    JSON.stringify({ version: TRYON_CONSENT_VERSION, acceptedAt: new Date().toISOString() }),
  );
}

export async function revokeTryOnConsent(): Promise<void> {
  await AsyncStorage.removeItem(TRYON_CONSENT_KEY);
}
