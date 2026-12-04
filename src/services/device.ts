import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Linking, Share } from 'react-native';
import { isHttpsUrl } from '@/domain/url';
import { downloadToCache } from './files';

/** Thin wrappers around device capabilities so screens stay free of SDK details and permissions logic. */

export type PickImageResult = { status: 'picked'; uri: string } | { status: 'denied' } | { status: 'canceled' };

export async function pickImage(options: { aspect?: [number, number]; allowsEditing?: boolean } = {}): Promise<PickImageResult> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (permission.status !== 'granted') return { status: 'denied' };
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images',
    quality: 0.8,
    aspect: options.aspect,
    allowsEditing: options.allowsEditing ?? false,
  });
  if (result.canceled || result.assets.length === 0) return { status: 'canceled' };
  return { status: 'picked', uri: result.assets[0].uri };
}

/** Downloads a remote image and saves it to the device photo library. */
export async function saveImageToLibrary(remoteUrl: string): Promise<'saved' | 'denied'> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (permission.status !== 'granted') return 'denied';
  const localUri = await downloadToCache(remoteUrl, 'tryon');
  await MediaLibrary.saveToLibraryAsync(localUri);
  return 'saved';
}

/** Downloads a remote image and opens the native share sheet with the file. */
export async function shareImage(remoteUrl: string): Promise<'shared' | 'unavailable'> {
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  const localUri = await downloadToCache(remoteUrl, 'tryon');
  await Sharing.shareAsync(localUri);
  return 'shared';
}

export async function shareText(message: string): Promise<void> {
  await Share.share({ message });
}

export async function copyText(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}

/** Opens an external link. Only https URLs are allowed; returns false if the URL was rejected. */
export async function openExternalUrl(url: string): Promise<boolean> {
  if (!isHttpsUrl(url)) return false;
  try {
    await Linking.openURL(url.trim());
    return true;
  } catch {
    return false;
  }
}
