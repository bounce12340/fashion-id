import type { Profile } from '@/domain/types';

const mockStore = new Map<string, string>();
const mockLog: string[] = [];
const mockFailing = { photos: false };

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
    removeItem: async (key: string) => { mockStore.delete(key); },
    multiRemove: async (keys: string[]) => {
      mockLog.push('keys');
      keys.forEach((key) => mockStore.delete(key));
    },
  },
}));

jest.mock('../files', () => ({
  deleteAllPhotos: async () => {
    if (mockFailing.photos) throw new Error('locked');
    mockLog.push('photos');
  },
  deleteAllHistoryImages: async () => { mockLog.push('history'); },
  deleteCachedImages: async () => { mockLog.push('cache'); },
  fileExists: () => true,
  fromStoredPhotoRef: (ref: string) => ref,
  isPersistedPhoto: () => true,
  persistPhoto: async (uri: string) => uri,
  toStoredPhotoRef: (uri: string) => uri,
}));

import {
  deleteAccountData,
  deleteSizeChart,
  grantTryOnConsent,
  hasTryOnConsent,
  loadPendingTryOn,
  loadProfile,
  loadSizeCharts,
  saveLanguage,
  savePendingTryOn,
  saveProfile,
  saveSizeChart,
  saveTryOnHistoryEntries,
} from '../storage';

const PROFILE: Profile = {
  fashionId: 'FID-ABCDEF', firstName: 'Ava', unit: 'in', bust: 36, waist: 28, hips: 38, bodyRatio: 'equal', styleTags: [], photos: {},
};
const CHART = { name: 'My shop', unit: 'cm', rows: [{ size: 'M', bust: { min: 88, max: 92 } }] } as const;

beforeEach(() => {
  mockStore.clear();
  mockLog.length = 0;
  mockFailing.photos = false;
});

describe('loadProfile', () => {
  it('tells "no profile" apart from an unreadable one', async () => {
    await expect(loadProfile()).resolves.toBeNull();
    await saveProfile(PROFILE);
    await expect(loadProfile()).resolves.toMatchObject(PROFILE);
    for (const broken of ['{', '{}']) {
      mockStore.set('fashion_id_profile', broken);
      await expect(loadProfile()).rejects.toThrow();
    }
  });
});

describe('deleteAccountData', () => {
  async function fill() {
    await saveProfile(PROFILE);
    await grantTryOnConsent();
    await savePendingTryOn({ requestId: 'r', id: 'j', startedAt: Date.now(), shopUrl: null });
    await saveTryOnHistoryEntries([{ id: 'j', fileName: 'a.png', createdAt: 1, shopUrl: null }]);
    await saveSizeChart(CHART);
    await saveLanguage('ja');
  }

  it('deletes files before keys and keeps only the language', async () => {
    await fill();
    await deleteAccountData();
    expect(mockLog).toEqual(['photos', 'history', 'cache', 'keys']);
    expect([...mockStore.keys()]).toEqual(['@fashion_id_language']);
  });

  it('keeps the profile when a file cannot be deleted, so the user can retry', async () => {
    await fill();
    mockFailing.photos = true;
    await expect(deleteAccountData()).rejects.toThrow('locked');
    await expect(loadProfile()).resolves.not.toBeNull();
  });
});

describe('pending try-on and consent', () => {
  it('removes an expired job', async () => {
    await savePendingTryOn({ requestId: 'r', id: 'j', startedAt: 0, shopUrl: null });
    await expect(loadPendingTryOn(25 * 3_600_000)).resolves.toBeNull();
    expect(mockStore.size).toBe(0);
  });

  it('does not take damaged data for consent', async () => {
    await expect(hasTryOnConsent()).resolves.toBe(false);
    mockStore.set('@fashion_id_tryon_consent', 'null');
    await expect(hasTryOnConsent()).resolves.toBe(false);
    await grantTryOnConsent();
    await expect(hasTryOnConsent()).resolves.toBe(true);
  });
});

describe('size charts', () => {
  it('creates, updates and deletes', async () => {
    const created = await saveSizeChart(CHART);
    if (created.status !== 'saved') throw new Error('not saved');
    await saveSizeChart({ ...CHART, name: 'Renamed' }, created.chart.id);
    await expect(loadSizeCharts()).resolves.toEqual([{ ...CHART, id: created.chart.id, name: 'Renamed' }]);
    await deleteSizeChart(created.chart.id);
    await expect(loadSizeCharts()).resolves.toEqual([]);
  });

  it('stops at ten charts', async () => {
    for (let i = 0; i < 10; i++) await saveSizeChart(CHART);
    await expect(saveSizeChart(CHART)).resolves.toEqual({ status: 'limit_reached' });
  });
});
