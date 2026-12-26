import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Linking, Share } from 'react-native';
import { isHttpsUrl } from '@/domain/url';
import { deleteTemporaryFile, downloadToCache } from './files';

/** Thin wrappers around device capabilities so screens stay free of SDK details and permissions logic. */

export type PickImageResult = { status: 'picked'; uri: string } | { status: 'canceled' } | { status: 'failed' };

/**
 * Opens the system photo picker. It runs outside the app and only hands over the chosen photo, so no
 * photo-library permission is needed. The system crop step is not used: it would cut full-body photos.
 */
export async function pickImage(): Promise<PickImageResult> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.8 });
    if (result.canceled) return { status: 'canceled' };
    const uri = result.assets[0]?.uri;
    return uri ? { status: 'picked', uri } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

export type SaveImageResult =
  | { status: 'saved' }
  /** `canAskAgain: false` = the system will not show the prompt again; offer `openSettings()`. */
  | { status: 'denied'; canAskAgain: boolean };

/** Saves an image (local file or https URL) to the photo library. Only asks for add-only access. */
export async function saveImageToLibrary(uri: string): Promise<SaveImageResult> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) return { status: 'denied', canAskAgain: permission.canAskAgain };
  if (!isHttpsUrl(uri)) {
    await MediaLibrary.saveToLibraryAsync(uri);
    return { status: 'saved' };
  }
  const temporary = await downloadToCache(uri);
  try {
    await MediaLibrary.saveToLibraryAsync(temporary);
  } finally {
    deleteTemporaryFile(temporary);
  }
  return { status: 'saved' };
}

/** Opens the native share sheet with an image (local file or https URL). */
export async function shareImage(uri: string): Promise<'shared' | 'unavailable'> {
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  // A downloaded copy stays in the cache: the receiving app may still read it after the sheet closes.
  await Sharing.shareAsync(isHttpsUrl(uri) ? await downloadToCache(uri) : uri);
  return 'shared';
}

export async function shareText(message: string): Promise<void> {
  await Share.share({ message });
}

export async function copyText(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}

/** Opens an external link. Only https URLs are allowed; returns false if it was rejected or could not be opened. */
export async function openExternalUrl(url: string): Promise<boolean> {
  if (!isHttpsUrl(url)) return false;
  try {
    await Linking.openURL(url.trim());
    return true;
  } catch {
    return false;
  }
}

/** Opens this app's page in the system settings. Returns false if that was not possible. */
export async function openSettings(): Promise<boolean> {
  try {
    await Linking.openSettings();
    return true;
  } catch {
    return false;
  }
}
