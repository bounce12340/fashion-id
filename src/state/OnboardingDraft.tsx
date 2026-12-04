import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { ProfileDraft } from '@/domain/types';

/** Holds the validated measurements between the onboarding steps (instead of stringly-typed route params). */
interface OnboardingDraftValue {
  draft: ProfileDraft | null;
  setDraft(draft: ProfileDraft | null): void;
}

const OnboardingDraftContext = createContext<OnboardingDraftValue | null>(null);

export function OnboardingDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const value = useMemo(() => ({ draft, setDraft }), [draft]);
  return <OnboardingDraftContext.Provider value={value}>{children}</OnboardingDraftContext.Provider>;
}

export function useOnboardingDraft(): OnboardingDraftValue {
  const value = useContext(OnboardingDraftContext);
  if (!value) throw new Error('useOnboardingDraft must be used inside <OnboardingDraftProvider>');
  return value;
}
