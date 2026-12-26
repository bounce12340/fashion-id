/** In-memory stand-in for expo-file-system. */
const mockPaths = new Set<string>();
const mockDownload = { fail: false };

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('expo-file-system', () => {
  class Node {
    uri: string;
    constructor(...parts: Array<string | Node>) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/').replace(/([^:/])\/+/g, '$1/');
    }
    get exists() { return mockPaths.has(this.uri); }
    get name() { return this.uri.replace(/\/$/, '').split('/').pop() ?? ''; }
    create() { mockPaths.add(this.uri); }
    delete() {
      if (!this.exists) throw new Error('does not exist');
      for (const path of [...mockPaths]) if (path === this.uri || path.startsWith(`${this.uri}/`)) mockPaths.delete(path);
    }
  }
  class Directory extends Node {
    list() {
      const children = [...mockPaths].filter((p) => p.startsWith(`${this.uri}/`) && !p.slice(this.uri.length + 1).includes('/'));
      return children.map((p) => (/\.\w+$/.test(p) ? new File(p) : new Directory(p)));
    }
  }
  class File extends Node {
    static async downloadFileAsync(_url: string, destination: File) {
      destination.create();
      if (mockDownload.fail) throw new Error('connection lost');
      return destination;
    }
  }
  return { Directory, File, Paths: { document: new Directory('file:///docs'), cache: new Directory('file:///cache') } };
});

import {
  deleteAllHistoryImages,
  deleteAllPhotos,
  deleteCachedImages,
  deleteHistoryImage,
  downloadHistoryImage,
  historyImageUri,
} from '../files';

beforeEach(() => {
  mockPaths.clear();
  mockDownload.fail = false;
  ['file:///docs', 'file:///cache'].forEach((path) => mockPaths.add(path));
});

it('stores, resolves and deletes a history image', async () => {
  const name = await downloadHistoryImage('https://cdn.example.com/x.JPG?sig=1', 7);
  expect(name).toBe('tryon-7.jpg');
  expect(historyImageUri(name)).toBe('file:///docs/tryon-history/tryon-7.jpg');
  await deleteHistoryImage(name);
  await deleteHistoryImage(name); // already gone
  expect(historyImageUri(name)).toBeNull();
});

it('removes a partial download', async () => {
  mockDownload.fail = true;
  await expect(downloadHistoryImage('https://cdn.example.com/x', 7)).rejects.toThrow('connection lost');
  expect(historyImageUri('tryon-7.png')).toBeNull();
});

it('account deletion removes every image and nothing else', async () => {
  const keep = ['file:///docs', 'file:///docs/other.txt', 'file:///cache', 'file:///cache/font.ttf', 'file:///cache/http'];
  const remove = [
    'file:///docs/profile-photos', 'file:///docs/profile-photos/front-1.jpg',
    'file:///docs/tryon-history', 'file:///docs/tryon-history/tryon-1.png',
    'file:///cache/ImagePicker', 'file:///cache/ImagePicker/a.jpg',
    'file:///cache/ImageManipulator', 'file:///cache/ImageManipulator/b.jpg',
    'file:///cache/tryon-123.png',
  ];
  [...keep, ...remove].forEach((path) => mockPaths.add(path));
  for (let i = 0; i < 2; i++) { // the second run finds nothing to delete and must not fail
    await deleteAllPhotos();
    await deleteAllHistoryImages();
    await deleteCachedImages();
    expect([...mockPaths].sort()).toEqual([...keep].sort());
  }
});
