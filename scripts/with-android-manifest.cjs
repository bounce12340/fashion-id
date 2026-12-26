/**
 * Expo config plugin：app.json 表達不了的兩項 AndroidManifest 設定。
 *
 * 1. WRITE_EXTERNAL_STORAGE 只保留到 Android 12L（API 32）。
 *    expo-media-library 在 API 32 以下存相簿前會檢查這個權限，封鎖它會讓「儲存」失敗；
 *    API 33 起不需要任何權限，所以用 maxSdkVersion 讓新系統完全不宣告。
 * 2. 系統設定的「應用程式語言」清單。
 *    expo-localization 的 supportedLocales.android 會同時把語系寫進 resourceConfigurations，
 *    而 aapt2 不接受 zh-Hant／zh-Hans（invalid config … for -c option），打包會失敗，所以自己寫。
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const WRITE_PERMISSION = 'android.permission.WRITE_EXTERNAL_STORAGE';
const LAST_SDK_NEEDING_WRITE = '32';

function limitWritePermission(androidManifest) {
  const { manifest } = androidManifest;
  const others = (manifest['uses-permission'] ?? []).filter((entry) => entry.$['android:name'] !== WRITE_PERMISSION);
  manifest['uses-permission'] = [
    ...others,
    { $: { 'android:name': WRITE_PERMISSION, 'android:maxSdkVersion': LAST_SDK_NEEDING_WRITE } },
  ];
  return androidManifest;
}

function localeConfigXml(locales) {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<locale-config xmlns:android="http://schemas.android.com/apk/res/android">',
    ...locales.map((locale) => `  <locale android:name="${locale}"/>`),
    '</locale-config>',
    '',
  ].join('\n');
}

module.exports = function withAndroidManifestSettings(config) {
  const locales = Object.keys(config.locales ?? {});

  config = withAndroidManifest(config, (mod) => {
    limitWritePermission(mod.modResults);
    AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults).$['android:localeConfig'] = '@xml/locales_config';
    return mod;
  });

  return withDangerousMod(config, [
    'android',
    (mod) => {
      const folder = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'locales_config.xml'), localeConfigXml(locales));
      return mod;
    },
  ]);
};
module.exports.limitWritePermission = limitWritePermission;
module.exports.localeConfigXml = localeConfigXml;
