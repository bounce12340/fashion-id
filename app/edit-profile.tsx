import { Redirect, router } from 'expo-router';
import { Alert } from 'react-native';
import { toDraft } from '@/domain/profile';
import { useLanguage } from '@/i18n/LanguageProvider';
import { useProfile } from '@/state/ProfileProvider';
import { MeasurementsForm } from '@/ui/MeasurementsForm';

/**
 * Settings → "Edit Measurements & Profile".
 * Unlike onboarding this UPDATES the existing profile: same Fashion ID, same photos.
 */
export default function EditProfileScreen() {
  const { t } = useLanguage();
  const { profile, updateProfile } = useProfile();

  if (!profile) return <Redirect href="/" />;

  return (
    <MeasurementsForm
      initial={toDraft(profile)}
      stepLabel={t.meas_editStep}
      title={t.meas_title}
      subtitle={t.meas_editSubtitle}
      submitLabel={t.meas_save}
      edges={['bottom']}
      onSubmit={async (draft) => {
        try {
          await updateProfile(draft);
          router.back();
        } catch {
          Alert.alert(t.common_error);
        }
      }}
    />
  );
}
