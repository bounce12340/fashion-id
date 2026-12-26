import { act, createElement } from 'react';
import type { ReactElement } from 'react';
import type { Profile, ProfileDraft } from '@/domain/types';

const mockStorage = {
  loadProfile: jest.fn<Promise<Profile | null>, []>(),
  saveProfile: jest.fn(async () => undefined),
  deleteAccountData: jest.fn(async () => undefined),
};
const mockDeletePhoto = jest.fn(async () => undefined);
const mockCancelTryOn = jest.fn(async () => undefined);

jest.mock('@/services/storage', () => mockStorage);
jest.mock('@/services/files', () => ({
  persistPhoto: async (_uri: string, slot: string) => `file:///docs/profile-photos/${slot}.jpg`,
  deletePhoto: mockDeletePhoto,
}));
jest.mock('@/services/tryon', () => ({ cancelTryOn: mockCancelTryOn }));

import { ProfileProvider, useProfile } from '../ProfileProvider';

/** The package ships without types; this is all that is used here. */
interface Renderer {
  unmount(): void;
}
const { create } = jest.requireActual<{ create(element: ReactElement): Renderer }>('react-test-renderer');

const DRAFT: ProfileDraft = { firstName: 'Ava', unit: 'in', bust: 36, waist: 28, hips: 38, bodyRatio: 'equal', styleTags: ['Casual'] };
const EXISTING: Profile = { ...DRAFT, fashionId: 'FID-ABCDEF', photos: {} };

let current: ReturnType<typeof useProfile>;
let renderer: Renderer;

function Probe() {
  current = useProfile();
  return null;
}

async function render() {
  // React 19 prints a deprecation notice for react-test-renderer on every create().
  jest.spyOn(console, 'error').mockImplementationOnce(() => {});
  await act(async () => {
    renderer = create(createElement(ProfileProvider, null, createElement(Probe)));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  jest.clearAllMocks();
  mockStorage.loadProfile.mockResolvedValue(null);
});

afterEach(() => act(async () => renderer.unmount()));

it('separates "no profile" from "could not be read" and recovers with reload()', async () => {
  mockStorage.loadProfile.mockRejectedValueOnce(new Error('disk'));
  await render();
  expect(current).toMatchObject({ status: 'error', profile: null });

  mockStorage.loadProfile.mockResolvedValue(EXISTING);
  await act(async () => current.reload());
  expect(current).toMatchObject({ status: 'ready', profile: EXISTING });
});

it('creates a profile when there is none', async () => {
  await render();
  expect(current).toMatchObject({ status: 'ready', profile: null });
  await act(async () => { await current.createProfile(DRAFT, { front: 'file:///cache/a.jpg' }); });
  expect(current.profile).toMatchObject({ firstName: 'Ava', photos: { front: 'file:///docs/profile-photos/front.jpg' } });
});

it('never replaces an existing or unreadable profile', async () => {
  mockStorage.loadProfile.mockResolvedValue(EXISTING);
  await render();
  await expect(current.createProfile(DRAFT, {})).rejects.toMatchObject({ name: 'ProfileExistsError' });
  mockStorage.loadProfile.mockRejectedValue(new Error('disk'));
  await expect(current.createProfile(DRAFT, {})).rejects.toThrow('disk');
  expect(mockStorage.saveProfile).not.toHaveBeenCalled();
});

it('removes copied photos when the profile cannot be saved', async () => {
  await render();
  mockStorage.saveProfile.mockRejectedValueOnce(new Error('full'));
  await expect(current.createProfile(DRAFT, { front: 'file:///cache/a.jpg' })).rejects.toThrow('full');
  expect(mockDeletePhoto).toHaveBeenCalledWith('file:///docs/profile-photos/front.jpg');
});

it('stops a running try-on before deleting the account', async () => {
  mockStorage.loadProfile.mockResolvedValue(EXISTING);
  await render();
  await act(async () => current.deleteAccount());
  expect(mockCancelTryOn.mock.invocationCallOrder[0]).toBeLessThan(mockStorage.deleteAccountData.mock.invocationCallOrder[0]);
  expect(current).toMatchObject({ status: 'ready', profile: null });
});
