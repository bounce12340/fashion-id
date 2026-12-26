import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { PhotoSlot, ProfileDraft, ProfilePhotos } from '@/domain/types';

/** Holds the input of the onboarding steps (instead of stringly-typed route params), so going back loses nothing. */
interface OnboardingDraftValue {
  /** Validated measurements. */
  draft: ProfileDraft | null;
  setDraft(draft: ProfileDraft | null): void;
  /** Picked photos, not yet copied into permanent storage. */
  photos: ProfilePhotos;
  setPhoto(slot: PhotoSlot, uri: string | null): void;
  /** Call once the profile exists. */
  clear(): void;
}

const OnboardingDraftContext = createContext<OnboardingDraftValue | null>(null);

export function OnboardingDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [photos, setPhotos] = useState<ProfilePhotos>({});

  const setPhoto = useCallback((slot: PhotoSlot, uri: string | null) => {
    setPhotos((current) => ({ ...current, [slot]: uri ?? undefined }));
  }, []);

  const clear = useCallback(() => {
    setDraft(null);
    setPhotos({});
  }, []);

  const value = useMemo(() => ({ draft, setDraft, photos, setPhoto, clear }), [draft, photos, setPhoto, clear]);
  return <OnboardingDraftContext.Provider value={value}>{children}</OnboardingDraftContext.Provider>;
}

export function useOnboardingDraft(): OnboardingDraftValue {
  const value = useContext(OnboardingDraftContext);
  if (!value) throw new Error('useOnboardingDraft must be used inside <OnboardingDraftProvider>');
  return value;
}
