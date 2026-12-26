import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseStoredProfile } from '@/domain/profile';
import { parseStoredSizeCharts, upsertSizeChart } from '@/domain/sizeCharts';
import type { CustomSizeChart, CustomSizeChartDraft } from '@/domain/sizeCharts';
import { parsePendingTryOn, parseTryOnHistory } from '@/domain/tryon';
import type { PendingTryOn, TryOnHistoryEntry } from '@/domain/tryon';
import { PHOTO_SLOTS } from '@/domain/types';
import type { Profile, ProfilePhotos } from '@/domain/types';
import {
  deleteAllHistoryImages,
  deleteAllPhotos,
  deleteCachedImages,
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
const PENDING_TRYON_KEY = '@fashion_id_tryon_pending';
const TRYON_HISTORY_KEY = '@fashion_id_tryon_history';
const SIZE_CHARTS_KEY = '@fashion_id_size_charts';

/** Bump when the consent text changes materially; users are then asked again. */
export const TRYON_CONSENT_VERSION = 1;

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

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
 *
 * Resolves with null only when no profile was ever saved. Unreadable data rejects instead: treating it
 * as "no profile" would send the user to onboarding and overwrite it.
 */
export async function loadProfile(): Promise<Profile | null> {
  const raw = await AsyncStorage.getItem(PROFILE_KEY);
  if (!raw) return null;

  const profile = parseStoredProfile(parseJson(raw));
  if (!profile) throw new Error('The stored profile is unreadable');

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

/**
 * Account deletion: everything except the UI language.
 * Files go first. If that fails the profile is still there, so the user sees the error and can try
 * again; the other way round, body photos could stay on the device with nothing left to delete them.
 */
export async function deleteAccountData(): Promise<void> {
  await deleteAllPhotos();
  await deleteAllHistoryImages();
  await deleteCachedImages();
  await AsyncStorage.multiRemove([
    PROFILE_KEY,
    TRYON_CONSENT_KEY,
    PENDING_TRYON_KEY,
    TRYON_HISTORY_KEY,
    SIZE_CHARTS_KEY,
  ]);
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
  const stored = parseJson(await AsyncStorage.getItem(TRYON_CONSENT_KEY));
  return (
    typeof stored === 'object' && stored !== null && (stored as { version?: unknown }).version === TRYON_CONSENT_VERSION
  );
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

// ── Pending try-on ───────────────────────────────────────────────────────────

export async function savePendingTryOn(pending: PendingTryOn): Promise<void> {
  await AsyncStorage.setItem(PENDING_TRYON_KEY, JSON.stringify(pending));
}

/** The job to continue, or null. Expired or damaged records are removed. */
export async function loadPendingTryOn(now = Date.now()): Promise<PendingTryOn | null> {
  const raw = await AsyncStorage.getItem(PENDING_TRYON_KEY);
  if (raw === null) return null;
  const pending = parsePendingTryOn(parseJson(raw), now);
  if (!pending) await clearPendingTryOn();
  return pending;
}

export async function clearPendingTryOn(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_TRYON_KEY);
}

// ── Try-on history list (files: see files.ts; use services/tryon to change it) ──

export async function loadTryOnHistoryEntries(): Promise<TryOnHistoryEntry[]> {
  return parseTryOnHistory(parseJson(await AsyncStorage.getItem(TRYON_HISTORY_KEY)));
}

export async function saveTryOnHistoryEntries(entries: readonly TryOnHistoryEntry[]): Promise<void> {
  await AsyncStorage.setItem(TRYON_HISTORY_KEY, JSON.stringify(entries));
}

// ── Custom size charts ───────────────────────────────────────────────────────

export type SaveSizeChartResult = { status: 'saved'; chart: CustomSizeChart } | { status: 'limit_reached' };

export async function loadSizeCharts(): Promise<CustomSizeChart[]> {
  return parseStoredSizeCharts(parseJson(await AsyncStorage.getItem(SIZE_CHARTS_KEY)));
}

/** Saves a chart validated by `validateSizeChartForm`. Pass `id` to replace an existing chart. */
export async function saveSizeChart(draft: CustomSizeChartDraft, id?: string): Promise<SaveSizeChartResult> {
  const chart: CustomSizeChart = {
    id: id ?? `chart-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: draft.name,
    unit: draft.unit,
    rows: draft.rows,
  };
  const charts = upsertSizeChart(await loadSizeCharts(), chart);
  if (!charts) return { status: 'limit_reached' };
  await AsyncStorage.setItem(SIZE_CHARTS_KEY, JSON.stringify(charts));
  return { status: 'saved', chart };
}

export async function deleteSizeChart(id: string): Promise<void> {
  const charts = await loadSizeCharts();
  await AsyncStorage.setItem(SIZE_CHARTS_KEY, JSON.stringify(charts.filter((chart) => chart.id !== id)));
}
