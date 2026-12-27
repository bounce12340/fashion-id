/**
 * 模擬的手機：只取代原生模組與網路，App 自己的程式（畫面、狀態、服務）全部照正式版執行。
 * 網路的另一端是正式的 proxy handler，再後面才是假的 FASHN。
 */
import { createHandler } from '../../server/handler.mjs';
import { createMemorySubmissions } from '../../server/usageCounter.mjs';
import { createFakeFashn } from '../fakeFashn';

export const PROXY_URL = 'https://proxy.example';
/** 縮圖後要上傳的照片內容；開頭是真正的 JPEG 標記，proxy 會檢查。 */
const JPEG_BASE64 = '/9j/4AAQSkZJRgABAQ==';

function createPhone() {
  return {
    /** AsyncStorage 的內容。重新啟動 App 時會保留。 */
    storage: new Map<string, string>(),
    /** 檔案系統：每個檔案與資料夾的 URI。 */
    files: new Set<string>(['file:///docs', 'file:///cache']),
    locale: 'en-US',
    online: true,
    /** Proxy 處理完下一次試穿後，回應送到之前就斷線。 */
    losesNextSubmitAnswer: false,
    storageBroken: false,
    /** 從圖片網址下載檔案時失敗。 */
    downloadsFail: false,
    /** 下載一直沒有結束。 */
    downloadsHang: false,
    /** 選圖視窗接下來的結果；null = 使用者取消。 */
    nextPhoto: 'file:///cache/ImagePicker/photo.jpg' as string | null,
    /** 照片縮圖後的內容（base64）。 */
    uploadBase64: JPEG_BASE64,
    photoLibrary: [] as string[],
    photoPermission: { granted: true, canAskAgain: true },
    openedUrls: [] as string[],
    /** Proxy 端的設定與儲存。 */
    proxyEnv: { FASHN_API_KEY: 'fashn-test-key' } as Record<string, string>,
    proxyReports: new Map<string, string>(),
    proxySubmissions: createMemorySubmissions(),
    fashn: createFakeFashn(),
  };
}

const mockPhone = createPhone();
export const phone = mockPhone;

export function resetPhone(): void {
  Object.assign(mockPhone, createPhone());
}

export function filesIn(folder: string): string[] {
  return [...mockPhone.files].filter((uri) => uri.startsWith(`${folder}/`));
}

/** App 看到的網路：proxy 的網址交給正式的 handler，其他一律連不上。 */
export function createNetwork(): typeof fetch {
  const handle = createHandler({ fetchImpl: (url: string, init?: RequestInit) => mockPhone.fashn.fetch(url, init) });
  const reports = {
    put: async (key: string, value: string) => void mockPhone.proxyReports.set(key, value),
  };
  return async (input, init) => {
    const url = String(input);
    if (!mockPhone.online || !url.startsWith(PROXY_URL)) throw new TypeError('Network request failed');
    const { proxySubmissions: submissions } = mockPhone;
    const response = await handle(new Request(url, init), mockPhone.proxyEnv, { clientIp: '203.0.113.7', reports, submissions });
    if (init?.method === 'POST' && mockPhone.losesNextSubmitAnswer) {
      mockPhone.losesNextSubmitAnswer = false;
      mockPhone.online = false;
      throw new TypeError('Network request failed');
    }
    return response;
  };
}

function mockCheckStorage(): void {
  if (mockPhone.storageBroken) throw new Error('disk error');
}

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => {
      mockCheckStorage();
      return mockPhone.storage.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
      mockCheckStorage();
      mockPhone.storage.set(key, value);
    },
    removeItem: async (key: string) => {
      mockCheckStorage();
      mockPhone.storage.delete(key);
    },
    multiRemove: async (keys: string[]) => {
      mockCheckStorage();
      keys.forEach((key) => mockPhone.storage.delete(key));
    },
  },
}));

jest.mock('expo-file-system', () => {
  class Node {
    uri: string;
    constructor(...parts: (string | Node)[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    get name() { return this.uri.slice(this.uri.lastIndexOf('/') + 1); }
    get exists() { return mockPhone.files.has(this.uri); }
    create() { mockPhone.files.add(this.uri); }
    delete() {
      if (!this.exists) throw new Error('does not exist');
      for (const uri of [...mockPhone.files]) {
        if (uri === this.uri || uri.startsWith(`${this.uri}/`)) mockPhone.files.delete(uri);
      }
    }
  }
  class File extends Node {
    copy(destination: File) {
      if (!this.exists) throw new Error('does not exist');
      destination.create();
    }
    static async downloadFileAsync(_url: string, destination: File) {
      if (!mockPhone.online || mockPhone.downloadsFail) throw new Error('download failed');
      if (mockPhone.downloadsHang) await new Promise(() => {});
      destination.create();
      return destination;
    }
  }
  class Directory extends Node {
    list() {
      return [...mockPhone.files]
        .filter((uri) => uri.startsWith(`${this.uri}/`) && !uri.slice(this.uri.length + 1).includes('/'))
        .map((uri) => (/\.\w+$/.test(uri) ? new File(uri) : new Directory(uri)));
    }
  }
  return { File, Directory, Paths: { document: new Directory('file:///docs'), cache: new Directory('file:///cache') } };
});

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: async () => {
    const uri = mockPhone.nextPhoto;
    if (uri === null) return { canceled: true, assets: null };
    // 真的選圖元件會先把照片複製到快取資料夾。
    mockPhone.files.add('file:///cache/ImagePicker');
    mockPhone.files.add(uri);
    return { canceled: false, assets: [{ uri }] };
  },
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
  ImageManipulator: {
    manipulate: (source: unknown) => ({
      resize(this: unknown) { return this; },
      renderAsync: async () => {
        if (typeof source === 'string' && !mockPhone.files.has(source)) throw new Error('cannot decode');
        return {
          width: 1200,
          height: 1600,
          release() {},
          saveAsync: async () => ({ uri: 'file:///cache/ImageManipulator/upload.jpg', base64: mockPhone.uploadBase64 }),
        };
      },
    }),
  },
}));

jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: async () => mockPhone.photoPermission,
  saveToLibraryAsync: async (uri: string) => void mockPhone.photoLibrary.push(uri),
}));

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: mockPhone.locale }] }));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual('node:crypto').randomUUID() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: async () => true }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async () => {} }));
