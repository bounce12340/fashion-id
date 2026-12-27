/**
 * Project-level guards: architecture dependency rules, translation consistency and seed-data integrity.
 * These run in plain Node, so they only import pure modules.
 */
import * as fs from 'fs';
import * as path from 'path';
import { buildOutfits } from '@/domain/catalog';
import type { RawCatalog } from '@/domain/catalog';
import { isHttpsUrl } from '@/domain/url';
import { format } from '@/i18n/format';
import { LANGUAGE_NAMES, TRANSLATIONS } from '@/i18n/translations';
import type { Language, Translations } from '@/i18n/translations';
import seed from '@/data/seed-catalog.json';

const ROOT = path.resolve(__dirname, '..');

function sourceFiles(dir: string): string[] {
  const absolute = path.join(ROOT, dir);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(relative);
    return /\.tsx?$/.test(entry.name) ? [relative] : [];
  });
}

function importsOf(file: string): string[] {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  return [...code.matchAll(/(?:from|import|require\()\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
}

/** Device/IO SDKs that only src/services may touch. */
const IO_MODULES = [
  '@react-native-async-storage/async-storage',
  'expo-file-system',
  'expo-media-library',
  'expo-sharing',
  'expo-clipboard',
  'expo-image-picker',
  'expo-image-manipulator',
  'expo-localization',
  'expo-crypto',
];

/** layer -> the `@/` layers it may import. */
const ALLOWED_LAYERS: Record<string, string[]> = {
  domain: [],
  config: [],
  theme: [],
  data: ['domain'],
  services: ['domain', 'config', 'services'],
  i18n: ['domain', 'services', 'i18n'],
  state: ['domain', 'services'],
  ui: ['domain', 'i18n', 'theme', 'state', 'services'],
};

describe('architecture rules', () => {
  it('finds the source tree', () => {
    expect(sourceFiles('src/domain').length).toBeGreaterThan(5);
    expect(sourceFiles('app').length).toBeGreaterThan(10);
  });

  it('src/domain is pure: only relative imports inside the domain', () => {
    for (const file of sourceFiles('src/domain')) {
      for (const specifier of importsOf(file)) {
        expect({ file, specifier, ok: /^\.\/[\w-]+$/.test(specifier) }).toEqual({ file, specifier, ok: true });
      }
    }
  });

  it.each(Object.keys(ALLOWED_LAYERS))('src/%s only depends on its allowed layers', (layer) => {
    const allowed = ALLOWED_LAYERS[layer];
    for (const file of sourceFiles(`src/${layer}`)) {
      for (const specifier of importsOf(file)) {
        const match = /^@\/([\w-]+)/.exec(specifier);
        if (!match) continue;
        expect({ file, specifier, ok: allowed.includes(match[1]) }).toEqual({ file, specifier, ok: true });
      }
    }
  });

  it('routes and UI never touch storage, the file system or the network directly', () => {
    for (const file of [...sourceFiles('app'), ...sourceFiles('src/ui'), ...sourceFiles('src/state'), ...sourceFiles('src/i18n')]) {
      const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
      for (const specifier of importsOf(file)) {
        const usesIo = IO_MODULES.some((mod) => specifier === mod || specifier.startsWith(`${mod}/`));
        expect({ file, specifier, usesIo }).toEqual({ file, specifier, usesIo: false });
      }
      expect({ file, callsFetch: /\bfetch\s*\(/.test(code) }).toEqual({ file, callsFetch: false });
    }
  });

  it('services contain no React components or hooks', () => {
    for (const file of sourceFiles('src/services')) {
      expect(file.endsWith('.tsx')).toBe(false);
      expect(importsOf(file)).not.toContain('react');
    }
  });

  it('process.env is read only in src/config/env.ts and no API key variable exists in the client', () => {
    for (const file of [...sourceFiles('app'), ...sourceFiles('src')]) {
      const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
      if (file !== 'src/config/env.ts') {
        expect({ file, readsEnv: code.includes('process.env') }).toEqual({ file, readsEnv: false });
      }
      expect({ file, hasKeyVar: /EXPO_PUBLIC_\w*(KEY|SECRET|TOKEN)/.test(code) }).toEqual({ file, hasKeyVar: false });
      expect({ file, callsFashn: code.includes('api.fashn.ai') }).toEqual({ file, callsFashn: false });
    }
    expect(fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8')).not.toMatch(/EXPO_PUBLIC_\w*KEY/);
  });
});

describe('translations', () => {
  const languages = Object.keys(TRANSLATIONS) as Language[];
  const keys = Object.keys(TRANSLATIONS.en) as (keyof Translations)[];
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  it('ships the five supported languages', () => {
    expect(languages.sort()).toEqual(['en', 'ja', 'ko', 'zhCN', 'zhTW']);
    expect(Object.keys(LANGUAGE_NAMES).sort()).toEqual(languages);
  });

  it.each(languages)('%s has every key, non-empty, with the same placeholders as English', (language) => {
    const table = TRANSLATIONS[language];
    expect(Object.keys(table).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect({ key, empty: table[key].trim() === '' }).toEqual({ key, empty: false });
      expect({ key, placeholders: placeholders(table[key]) }).toEqual({ key, placeholders: placeholders(TRANSLATIONS.en[key]) });
    }
  });

  it('formats placeholders and leaves unknown ones alone', () => {
    expect(format('Hello, {name}! {n} / 3', { name: 'Ava', n: 2 })).toBe('Hello, Ava! 2 / 3');
    expect(format('{a} {missing}', { a: 1 })).toBe('1 {missing}');
  });
});

describe('seed catalog', () => {
  const catalog = seed as RawCatalog;

  it('every outfit resolves all of its items', () => {
    const outfits = buildOutfits(catalog);
    expect(outfits).toHaveLength(catalog.outfits.length);
    outfits.forEach((outfit, index) => {
      expect(outfit.items).toHaveLength(catalog.outfits[index].itemIds.length);
    });
  });

  it('items have unique ids, positive prices and https links', () => {
    const ids = catalog.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of catalog.items) {
      expect(item.price).toBeGreaterThan(0);
      expect(isHttpsUrl(item.affiliateUrl)).toBe(true);
      expect(isHttpsUrl(item.imageUrl)).toBe(true);
    }
  });
});
