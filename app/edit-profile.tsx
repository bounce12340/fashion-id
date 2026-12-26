import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { toDraft } from '@/domain/profile';
import type { Profile } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { useProfile } from '@/state/ProfileProvider';
import { MeasurementsForm } from '@/ui/MeasurementsForm';
import { MODAL_EDGES, ModalHeader } from '@/ui/ModalScreen';
import { useUnsavedGuard } from '@/ui/useUnsavedGuard';

/**
 * Settings → "Edit Measurements & Profile".
 * Unlike onboarding this UPDATES the existing profile: same Fashion ID, same photos.
 */
export default function EditProfileScreen() {
  const { profile } = useProfile();
  return profile ? <EditProfile profile={profile} /> : <Redirect href="/" />;
}

function EditProfile({ profile }: { profile: Profile }) {
  const { t } = useLanguage();
  const { updateProfile } = useProfile();
  const [dirty, setDirty] = useState(false);
  const allowLeave = useUnsavedGuard(dirty);

  return (
    <MeasurementsForm
      initial={toDraft(profile)}
      header={<ModalHeader title={t.meas_editStep} onClose={() => router.back()} />}
      title={t.meas_title}
      subtitle={t.meas_editSubtitle}
      submitLabel={t.meas_save}
      edges={MODAL_EDGES}
      onDirtyChange={setDirty}
      onSubmit={async (draft) => {
        try {
          await updateProfile(draft);
        } catch {
          Alert.alert(t.common_error);
          return;
        }
        allowLeave();
        router.back();
      }}
    />
  );
}
