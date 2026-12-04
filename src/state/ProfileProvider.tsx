import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { generateFashionId } from '@/domain/fashionId';
import { applyProfileEdit, createProfile as buildProfile, withPhoto } from '@/domain/profile';
import { PHOTO_SLOTS } from '@/domain/types';
import type { PhotoSlot, Profile, ProfileDraft, ProfilePhotos } from '@/domain/types';
import { deletePhoto, persistPhoto } from '@/services/files';
import { deleteAccountData, loadProfile, saveProfile } from '@/services/storage';

interface ProfileContextValue {
  status: 'loading' | 'ready';
  profile: Profile | null;
  /** Onboarding only: generates a new Fashion ID and persists the picked photos. */
  createProfile(draft: ProfileDraft, pickedPhotos: ProfilePhotos): Promise<Profile>;
  /** Edits measurements/style. The Fashion ID and photos are preserved. */
  updateProfile(draft: ProfileDraft): Promise<void>;
  /** Replaces (sourceUri) or removes (null) one photo and cleans up the old file. */
  setPhoto(slot: PhotoSlot, sourceUri: string | null): Promise<void>;
  deleteAccount(): Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    let active = true;
    loadProfile()
      .catch(() => null)
      .then((loaded) => {
        if (!active) return;
        setProfile(loaded);
        setStatus('ready');
      });
    return () => {
      active = false;
    };
  }, []);

  const createProfile = useCallback(async (draft: ProfileDraft, pickedPhotos: ProfilePhotos) => {
    const photos: ProfilePhotos = {};
    for (const slot of PHOTO_SLOTS) {
      const uri = pickedPhotos[slot];
      if (uri) photos[slot] = await persistPhoto(uri, slot);
    }
    const created = buildProfile(draft, generateFashionId(), photos);
    await saveProfile(created);
    setProfile(created);
    return created;
  }, []);

  const updateProfile = useCallback(
    async (draft: ProfileDraft) => {
      if (!profile) throw new Error('No profile to update');
      const next = applyProfileEdit(profile, draft);
      await saveProfile(next);
      setProfile(next);
    },
    [profile],
  );

  const setPhoto = useCallback(
    async (slot: PhotoSlot, sourceUri: string | null) => {
      if (!profile) throw new Error('No profile to update');
      const previous = profile.photos[slot];
      const stored = sourceUri ? await persistPhoto(sourceUri, slot) : null;
      const next = withPhoto(profile, slot, stored);
      await saveProfile(next);
      setProfile(next);
      if (previous && previous !== stored) await deletePhoto(previous);
    },
    [profile],
  );

  const deleteAccount = useCallback(async () => {
    await deleteAccountData();
    setProfile(null);
  }, []);

  const value = useMemo(
    () => ({ status, profile, createProfile, updateProfile, setPhoto, deleteAccount }),
    [status, profile, createProfile, updateProfile, setPhoto, deleteAccount],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const value = useContext(ProfileContext);
  if (!value) throw new Error('useProfile must be used inside <ProfileProvider>');
  return value;
}
