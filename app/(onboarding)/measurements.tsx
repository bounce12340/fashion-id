import { router } from 'expo-router';
import { useLanguage } from '@/i18n/LanguageProvider';
import { useOnboardingDraft } from '@/state/OnboardingDraft';
import { MeasurementsForm } from '@/ui/MeasurementsForm';

export default function MeasurementsScreen() {
  const { t } = useLanguage();
  const { draft, setDraft } = useOnboardingDraft();

  return (
    <MeasurementsForm
      initial={draft ?? undefined}
      stepLabel={t.meas_step}
      title={t.meas_title}
      subtitle={t.meas_subtitle}
      submitLabel={t.meas_continue}
      onSubmit={(validated) => {
        setDraft(validated);
        router.push('/(onboarding)/photos');
      }}
    />
  );
}
