const mockDeleteTemporary = jest.fn();
const mockResize = jest.fn();
const mockSave = jest.fn();
const mockSource = { width: 0, height: 0, fail: false, pngBase64: 'iVBO' };

jest.mock('../files', () => ({ deleteTemporaryFile: mockDeleteTemporary }));
jest.mock('expo-image-manipulator', () => {
  const image = (width: number, height: number) => ({
    width, height, release: jest.fn(),
    saveAsync: async (options: { format: string }) => {
      mockSave(options);
      const isPng = options.format === 'png';
      return { uri: `file:///cache/ImageManipulator/x.${isPng ? 'png' : 'jpg'}`, width, height, base64: isPng ? mockSource.pngBase64 : 'AAAA' };
    },
  });
  return {
    SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
    ImageManipulator: {
      manipulate: () => ({
        renderAsync: async () => {
          if (mockSource.fail) throw new Error('cannot decode');
          return image(mockSource.width, mockSource.height);
        },
        resize: (size: { width: number; height: number }) => {
          mockResize(size);
          return { renderAsync: async () => image(size.width, size.height) };
        },
      }),
    },
  };
});

import { MAX_PNG_BASE64_LENGTH } from '@/domain/image';
import { imageToUploadDataUrl } from '../images';

beforeEach(() => {
  jest.clearAllMocks();
  mockSource.fail = false;
  mockSource.pngBase64 = 'iVBO';
});

describe('imageToUploadDataUrl', () => {
  it('shrinks large photos, sends JPEG and removes the temporary copy', async () => {
    Object.assign(mockSource, { width: 3024, height: 4032 });
    await expect(imageToUploadDataUrl('file:///a.heic')).resolves.toBe('data:image/jpeg;base64,AAAA');
    expect(mockResize).toHaveBeenCalledWith({ width: 1200, height: 1600 });
    expect(mockSave).toHaveBeenCalledWith({ base64: true, compress: 0.85, format: 'jpeg' });
    expect(mockDeleteTemporary).toHaveBeenCalledWith('file:///cache/ImageManipulator/x.jpg');
  });

  it('does not enlarge small photos', async () => {
    Object.assign(mockSource, { width: 600, height: 800 });
    await imageToUploadDataUrl('file:///a.jpg');
    expect(mockResize).not.toHaveBeenCalled();
  });

  it('keeps PNG for sources that can be transparent: JPEG turns transparency black on Android', async () => {
    Object.assign(mockSource, { width: 600, height: 800 });
    for (const source of ['file:///cutout.png', 'file:///cutout.WEBP']) {
      await expect(imageToUploadDataUrl(source)).resolves.toBe('data:image/png;base64,iVBO');
    }
    expect(mockDeleteTemporary).toHaveBeenCalledWith('file:///cache/ImageManipulator/x.png');
  });

  it('falls back to JPEG when two such PNGs would not fit into one upload', async () => {
    Object.assign(mockSource, { width: 600, height: 800, pngBase64: 'A'.repeat(MAX_PNG_BASE64_LENGTH + 1) });
    await expect(imageToUploadDataUrl('file:///photo.png')).resolves.toBe('data:image/jpeg;base64,AAAA');
    expect(mockDeleteTemporary).toHaveBeenCalledTimes(2);
  });

  it('reports an unreadable photo as invalid_image', async () => {
    mockSource.fail = true;
    await expect(imageToUploadDataUrl('file:///a.txt')).rejects.toMatchObject({ code: 'invalid_image' });
  });
});
