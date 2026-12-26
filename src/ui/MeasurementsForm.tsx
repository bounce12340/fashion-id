import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Edge } from 'react-native-safe-area-context';
import {
  MAX_NAME_LENGTH,
  MEASUREMENT_EXAMPLES,
  MEASUREMENT_FIELDS,
  REQUIRED_MEASUREMENTS,
  convertUnit,
  parseMeasurement,
  roundTo,
  validateProfileForm,
} from '@/domain/measurements';
import type { MeasurementField, ProfileFormErrors } from '@/domain/measurements';
import { BODY_RATIOS, STYLE_TAGS } from '@/domain/types';
import type { BodyRatio, ProfileDraft, StyleTag, Unit } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { bodyRatioLabel, format, measurementErrorMessage, styleTagLabel } from '@/i18n/format';
import type { Translations } from '@/i18n/translations';
import { Colors } from '@/theme/colors';

const FIELD_LABEL_KEYS: Record<MeasurementField, keyof Translations> = {
  bust: 'meas_bust',
  waist: 'meas_waist',
  hips: 'meas_hips',
  height: 'meas_height',
  shoulderWidth: 'meas_shoulder',
  armLength: 'meas_armLength',
};

const UNITS: readonly Unit[] = ['in', 'cm'];

function initialValues(draft?: ProfileDraft): Record<MeasurementField, string> {
  const text = (value: number | undefined) => (value ? String(value) : '');
  return {
    bust: text(draft?.bust),
    waist: text(draft?.waist),
    hips: text(draft?.hips),
    height: text(draft?.height),
    shoulderWidth: text(draft?.shoulderWidth),
    armLength: text(draft?.armLength),
  };
}

interface Props {
  /** Pre-fills the form (edit mode). */
  initial?: ProfileDraft;
  stepLabel?: string;
  title: string;
  subtitle: string;
  submitLabel: string;
  edges?: readonly Edge[];
  /** Shown above the scrolling form, e.g. a modal header. */
  header?: ReactNode;
  /** Reports whether the form differs from `initial`. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Called only with a fully validated draft. */
  onSubmit: (draft: ProfileDraft) => void | Promise<void>;
}

/** Measurements + style form shared by onboarding (create) and Settings (edit). */
export function MeasurementsForm({ initial, stepLabel, title, subtitle, submitLabel, edges, header, onDirtyChange, onSubmit }: Props) {
  const { t } = useLanguage();
  const [unit, setUnit] = useState<Unit>(initial?.unit ?? 'in');
  const [firstName, setFirstName] = useState(initial?.firstName ?? '');
  const [values, setValues] = useState(() => initialValues(initial));
  const [bodyRatio, setBodyRatio] = useState<BodyRatio>(initial?.bodyRatio ?? 'equal');
  const [styleTags, setStyleTags] = useState<StyleTag[]>(initial?.styleTags ?? []);
  const [errors, setErrors] = useState<ProfileFormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const snapshot = JSON.stringify([unit, firstName, values, bodyRatio, [...styleTags].sort()]);
  const original = useRef(snapshot);
  const dirty = snapshot !== original.current;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  function changeUnit(next: Unit) {
    if (next === unit) return;
    // Convert what was already typed so "36 in" does not silently become "36 cm".
    setValues((prev) => {
      const converted = { ...prev };
      for (const field of MEASUREMENT_FIELDS) {
        const parsed = parseMeasurement(prev[field]);
        if (parsed !== null) converted[field] = String(roundTo(convertUnit(parsed, unit, next)));
      }
      return converted;
    });
    setUnit(next);
    setErrors({});
  }

  function changeValue(field: MeasurementField, text: string) {
    setValues((prev) => ({ ...prev, [field]: text }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  function toggleTag(tag: StyleTag) {
    setStyleTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]));
  }

  async function handleSubmit() {
    const result = validateProfileForm({ firstName, unit, bodyRatio, styleTags, measurements: values });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit(result.draft);
    } finally {
      setSubmitting(false);
    }
  }

  const requiredFilled = REQUIRED_MEASUREMENTS.every((field) => values[field].trim() !== '');
  const canSubmit = firstName.trim() !== '' && requiredFilled && styleTags.length > 0 && !submitting;
  const hasErrors = Object.values(errors).some(Boolean);

  return (
    <SafeAreaView style={styles.safe} edges={edges}>
      {header}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {stepLabel ? <Text style={styles.step}>{stepLabel}</Text> : null}
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          <View style={styles.unitToggle}>
            {UNITS.map((u) => (
              <TouchableOpacity key={u} style={[styles.unitBtn, unit === u && styles.unitBtnActive]} onPress={() => changeUnit(u)}>
                <Text style={[styles.unitBtnText, unit === u && styles.unitBtnTextActive]}>{u}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <InputField
            label={t.meas_firstName}
            value={firstName}
            onChangeText={(text) => {
              setFirstName(text);
              if (errors.firstName) setErrors((prev) => ({ ...prev, firstName: undefined }));
            }}
            placeholder={t.meas_firstNamePlaceholder}
            maxLength={MAX_NAME_LENGTH}
            keyboardType="default"
            error={errors.firstName ? measurementErrorMessage(t, errors.firstName, unit) : undefined}
          />

          {MEASUREMENT_FIELDS.map((field) => {
            const optional = !REQUIRED_MEASUREMENTS.includes(field);
            const error = errors[field];
            return (
              <InputField
                key={field}
                label={`${t[FIELD_LABEL_KEYS[field]]} (${unit})${optional ? ` — ${t.meas_optional}` : ''}`}
                value={values[field]}
                onChangeText={(text) => changeValue(field, text)}
                placeholder={format(t.meas_example, { value: MEASUREMENT_EXAMPLES[field][unit] })}
                keyboardType="decimal-pad"
                error={error ? measurementErrorMessage(t, error, unit) : undefined}
              />
            );
          })}

          <Text style={styles.label}>{t.meas_bodyRatio}</Text>
          <View style={styles.ratioRow}>
            {BODY_RATIOS.map((ratio) => (
              <TouchableOpacity key={ratio} style={[styles.ratioBtn, bodyRatio === ratio && styles.ratioBtnActive]} onPress={() => setBodyRatio(ratio)}>
                <Text style={[styles.ratioBtnText, bodyRatio === ratio && styles.ratioBtnTextActive]}>{bodyRatioLabel(t, ratio)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>{t.meas_styleTags}</Text>
          <View style={styles.tagRow}>
            {STYLE_TAGS.map((tag) => (
              <TouchableOpacity key={tag} style={[styles.tag, styleTags.includes(tag) && styles.tagActive]} onPress={() => toggleTag(tag)}>
                <Text style={[styles.tagText, styleTags.includes(tag) && styles.tagTextActive]}>{styleTagLabel(t, tag)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {hasErrors && <Text style={styles.errorSummary}>{t.meas_errSummary}</Text>}

          <TouchableOpacity style={[styles.nextBtn, !canSubmit && styles.nextBtnDisabled]} onPress={handleSubmit} disabled={!canSubmit}>
            <Text style={styles.nextBtnText}>{submitLabel}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function InputField({ label, value, onChangeText, placeholder, keyboardType, maxLength, error }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType: 'default' | 'decimal-pad';
  maxLength?: number;
  error?: string;
}) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, error ? styles.inputError : null]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.medGray}
        keyboardType={keyboardType}
        maxLength={maxLength}
        accessibilityLabel={label}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  flex: { flex: 1 },
  scroll: { padding: 24, paddingBottom: 48 },
  step: { fontSize: 11, letterSpacing: 3, color: Colors.goldText, fontWeight: '700', marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '300', color: Colors.black, marginBottom: 8 },
  subtitle: { fontSize: 13, color: Colors.medGray, marginBottom: 24, lineHeight: 18 },
  unitToggle: { flexDirection: 'row', marginBottom: 20, gap: 8 },
  unitBtn: { paddingHorizontal: 20, paddingVertical: 8, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 2 },
  unitBtnActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  unitBtnText: { color: Colors.medGray, fontSize: 13, fontWeight: '600' },
  unitBtnTextActive: { color: Colors.white },
  inputGroup: { marginBottom: 16 },
  label: { fontSize: 12, fontWeight: '600', letterSpacing: 1, color: Colors.medGray, marginBottom: 6, textTransform: 'uppercase' },
  input: { borderBottomWidth: 1, borderColor: Colors.lightGray, paddingVertical: 10, fontSize: 16, color: Colors.black },
  inputError: { borderColor: Colors.error },
  errorText: { fontSize: 12, color: Colors.error, marginTop: 4 },
  errorSummary: { fontSize: 13, color: Colors.error, marginBottom: 12, textAlign: 'center' },
  ratioRow: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  ratioBtn: { flex: 1, paddingVertical: 10, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 2, alignItems: 'center' },
  ratioBtnActive: { borderColor: Colors.black, backgroundColor: Colors.black },
  ratioBtnText: { fontSize: 12, color: Colors.medGray, fontWeight: '600' },
  ratioBtnTextActive: { color: Colors.white },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 32 },
  tag: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 20 },
  tagActive: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  tagText: { fontSize: 13, color: Colors.medGray },
  tagTextActive: { color: Colors.black, fontWeight: '600' },
  nextBtn: { backgroundColor: Colors.black, padding: 16, alignItems: 'center', borderRadius: 2 },
  nextBtnDisabled: { backgroundColor: Colors.disabled },
  nextBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
});
