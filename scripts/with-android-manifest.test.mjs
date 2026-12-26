import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import plugin from './with-android-manifest.cjs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { expo } = readJson('../app.json');

test('WRITE_EXTERNAL_STORAGE 只宣告一次，並限制到 API 32', () => {
  const name = 'android.permission.WRITE_EXTERNAL_STORAGE';
  const input = { manifest: { 'uses-permission': [{ $: { 'android:name': 'android.permission.INTERNET' } }, { $: { 'android:name': name } }] } };
  const permissions = plugin.limitWritePermission(input).manifest['uses-permission'];
  assert.deepEqual(permissions, [
    { $: { 'android:name': 'android.permission.INTERNET' } },
    { $: { 'android:name': name, 'android:maxSdkVersion': '32' } },
  ]);
});

test('Android 12L 以下存相簿需要 WRITE_EXTERNAL_STORAGE，不可封鎖', () => {
  assert.ok(!expo.android.blockedPermissions.includes('android.permission.WRITE_EXTERNAL_STORAGE'));
});

test('iOS、Android 與 locales/ 宣告的語系一致，且每個語系的說明齊全', () => {
  const locales = Object.keys(expo.locales);
  const [, localization] = expo.plugins.find((entry) => entry[0] === 'expo-localization');
  assert.deepEqual(localization.supportedLocales.ios, locales);
  // zh-Hant／zh-Hans 會讓 aapt2 失敗，Android 的清單改由 with-android-manifest.cjs 寫入。
  assert.equal(localization.supportedLocales.android, undefined);
  for (const locale of locales) {
    assert.match(plugin.localeConfigXml(locales), new RegExp(`android:name="${locale}"`));
    const strings = readJson(`../${expo.locales[locale]}`);
    assert.deepEqual(Object.keys(strings.ios).sort(), [
      'CFBundleDisplayName',
      'NSCameraUsageDescription',
      'NSPhotoLibraryAddUsageDescription',
      'NSPhotoLibraryUsageDescription',
    ]);
    // 這些值會原樣寫進 InfoPlist.strings，直引號會讓檔案壞掉。
    for (const text of Object.values(strings.ios)) assert.ok(text.trim() && !text.includes('"'));
    assert.equal(strings.android.app_name, expo.name);
  }
});
