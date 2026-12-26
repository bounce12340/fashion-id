import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { generateFashionId } from '@/domain/fashionId';
import { ProfileExistsError, applyProfileEdit, createProfile as buildProfile, withPhoto } from '@/domain/profile';
import { PHOTO_SLOTS } from '@/domain/types';
import type { PhotoSlot, Profile, ProfileDraft, ProfilePhotos } from '@/domain/types';
import { deletePhoto, persistPhoto } from '@/services/files';
import { deleteAccountData, loadProfile, saveProfile } from '@/services/storage';
import { cancelTryOn } from '@/services/tryon';

/** 'error' = a profile may exist but could not be read. It is not the same as "ready without a profile". */
export type ProfileStatus = 'loading' | 'ready' | 'error';

interface ProfileContextValue {
  status: ProfileStatus;
  profile: Profile | null;
  /** Reads the profile from storage again (after status 'error'). Never rejects. */
  reload(): Promise<void>;
  /**
   * Onboarding only: generates a new Fashion ID and persists the picked photos.
   * Rejects with ProfileExistsError instead of replacing an existing profile.
   */
  createProfile(draft: ProfileDraft, pickedPhotos: ProfilePhotos): Promise<Profile>;
  /** Edits measurements/style. The Fashion ID and photos are preserved. */
  updateProfile(draft: ProfileDraft): Promise<void>;
  /** Replaces (sourceUri) or removes (null) one photo and cleans up the old file. */
  setPhoto(slot: PhotoSlot, sourceUri: string | null): Promise<void>;
  /** Deletes all personal data on this device. Also works in status 'error', to start over. */
  deleteAccount(): Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ProfileStatus>('loading');
  const [profile, setProfile] = useState<Profile | null>(null);
  const creating = useRef(false);

  const reload = useCallback(async () => {
    setStatus('loading');
    try {
      setProfile(await loadProfile());
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const createProfile = useCallback(async (draft: ProfileDraft, pickedPhotos: ProfilePhotos) => {
    if (creating.current) throw new Error('A profile is already being created');
    creating.current = true;
    const photos: ProfilePhotos = {};
    try {
      // Storage decides, not React state: it also covers a profile that failed to load.
      if (await loadProfile()) throw new ProfileExistsError();
      for (const slot of PHOTO_SLOTS) {
        const uri = pickedPhotos[slot];
        if (uri) photos[slot] = await persistPhoto(uri, slot);
      }
      const created = buildProfile(draft, generateFashionId(), photos);
      await saveProfile(created);
      setProfile(created);
      setStatus('ready');
      return created;
    } catch (error) {
      // Nothing refers to these copies yet; a retry makes new ones.
      for (const uri of Object.values(photos)) await deletePhoto(uri);
      throw error;
    } finally {
      creating.current = false;
    }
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
      try {
        await saveProfile(next);
      } catch (error) {
        if (stored && stored !== previous) await deletePhoto(stored);
        throw error;
      }
      setProfile(next);
      if (previous && previous !== stored) await deletePhoto(previous);
    },
    [profile],
  );

  const deleteAccount = useCallback(async () => {
    // A try-on that finishes later would otherwise write a picture of the user back to the device.
    await cancelTryOn();
    await deleteAccountData();
    setProfile(null);
    setStatus('ready');
  }, []);

  const value = useMemo(
    () => ({ status, profile, reload, createProfile, updateProfile, setPhoto, deleteAccount }),
    [status, profile, reload, createProfile, updateProfile, setPhoto, deleteAccount],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const value = useContext(ProfileContext);
  if (!value) throw new Error('useProfile must be used inside <ProfileProvider>');
  return value;
}
