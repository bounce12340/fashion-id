const mockLaunch = jest.fn();
const mockRequestPermission = jest.fn();
const mockSaveToLibrary = jest.fn(async () => undefined);
const mockShare = jest.fn(async () => undefined);
const mockDownload = jest.fn(async () => 'file:///cache/tryon-1.png');
const mockDeleteTemporary = jest.fn();

jest.mock('expo-clipboard', () => ({}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: mockLaunch }));
jest.mock('expo-media-library', () => ({ requestPermissionsAsync: mockRequestPermission, saveToLibraryAsync: mockSaveToLibrary }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: mockShare }));
jest.mock('react-native', () => ({ Linking: {}, Share: {} }));
jest.mock('../files', () => ({ downloadToCache: mockDownload, deleteTemporaryFile: mockDeleteTemporary }));

import { pickImage, saveImageToLibrary, shareImage } from '../device';

beforeEach(() => jest.clearAllMocks());

describe('pickImage', () => {
  it('opens the system picker without cropping', async () => {
    mockLaunch.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///a.jpg' }] });
    await expect(pickImage()).resolves.toEqual({ status: 'picked', uri: 'file:///a.jpg' });
    expect(mockLaunch.mock.calls[0][0]).not.toHaveProperty('allowsEditing');
  });

  it('reports cancel and failure', async () => {
    mockLaunch.mockResolvedValueOnce({ canceled: true, assets: null });
    await expect(pickImage()).resolves.toEqual({ status: 'canceled' });
    mockLaunch.mockRejectedValueOnce(new Error('no activity'));
    await expect(pickImage()).resolves.toEqual({ status: 'failed' });
  });
});

describe('saveImageToLibrary', () => {
  it('asks for add-only access and reports whether asking again is possible', async () => {
    mockRequestPermission.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(saveImageToLibrary('file:///a.png')).resolves.toEqual({ status: 'denied', canAskAgain: false });
    expect(mockRequestPermission).toHaveBeenCalledWith(true);
    expect(mockSaveToLibrary).not.toHaveBeenCalled();
  });

  it('uses a local file directly and removes the copy of a remote one', async () => {
    mockRequestPermission.mockResolvedValue({ granted: true, canAskAgain: true });
    await saveImageToLibrary('file:///a.png');
    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockSaveToLibrary).toHaveBeenLastCalledWith('file:///a.png');
    await saveImageToLibrary('https://cdn.example.com/a.png');
    expect(mockSaveToLibrary).toHaveBeenLastCalledWith('file:///cache/tryon-1.png');
    expect(mockDeleteTemporary).toHaveBeenCalledWith('file:///cache/tryon-1.png');
  });
});

describe('shareImage', () => {
  it('shares local files without downloading', async () => {
    await expect(shareImage('file:///a.png')).resolves.toBe('shared');
    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockShare).toHaveBeenCalledWith('file:///a.png');
  });
});
