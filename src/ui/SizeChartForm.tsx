import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  MAX_CHART_NAME_LENGTH,
  MAX_CHART_ROWS,
  MAX_SIZE_LABEL_LENGTH,
  emptySizeChartRow,
  toSizeChartForm,
  validateSizeChartForm,
} from '@/domain/sizeCharts';
import type { CustomSizeChartDraft, SizeChartErrorPath, SizeChartFormErrors, SizeChartFormInput, SizeChartFormRow } from '@/domain/sizeCharts';
import { FIT_DIMENSIONS } from '@/domain/sizing';
import type { FitDimension } from '@/domain/sizing';
import type { Unit } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { fitDimensionLabel, sizeChartErrorMessage } from '@/i18n/format';
import { Colors } from '@/theme/colors';

const UNITS: readonly Unit[] = ['in', 'cm'];
const INITIAL_ROWS = 3;

interface Props {
  /** The chart to edit; leave out for a new one. */
  initial?: CustomSizeChartDraft;
  /** Unit of a new chart. */
  defaultUnit: Unit;
  onDirtyChange: (dirty: boolean) => void;
  /** Called only with a validated chart. */
  onSubmit: (chart: CustomSizeChartDraft) => Promise<void>;
}

/** Editor for a size chart copied from a shop. */
export function SizeChartForm({ initial, defaultUnit, onDirtyChange, onSubmit }: Props) {
  const { t } = useLanguage();
  const [form, setForm] = useState<SizeChartFormInput>(() =>
    initial
      ? toSizeChartForm(initial)
      : { name: '', unit: defaultUnit, rows: Array.from({ length: INITIAL_ROWS }, emptySizeChartRow) },
  );
  const [errors, setErrors] = useState<SizeChartFormErrors>({});
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const original = useRef(JSON.stringify(form));

  const dirty = JSON.stringify(form) !== original.current;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  /** Errors refer to row numbers and to the old text, so any edit clears them. */
  function update(change: (current: SizeChartFormInput) => SizeChartFormInput) {
    setForm(change);
    setErrors({});
  }

  function updateRow(index: number, change: (row: SizeChartFormRow) => SizeChartFormRow) {
    update((current) => ({ ...current, rows: current.rows.map((row, i) => (i === index ? change(row) : row)) }));
  }

  async function handleSubmit() {
    if (submitting.current) return;
    const result = validateSizeChartForm(form);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      await onSubmit(result.chart);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function errorText(path: SizeChartErrorPath) {
    const error = errors[path];
    return error ? <Text style={styles.error}>{sizeChartErrorMessage(t, error, form.unit)}</Text> : null;
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>{t.charts_name}</Text>
        <TextInput
          style={styles.input}
          value={form.name}
          onChangeText={(name) => update((current) => ({ ...current, name }))}
          placeholder={t.charts_namePlaceholder}
          placeholderTextColor={Colors.medGray}
          accessibilityLabel={t.charts_name}
          maxLength={MAX_CHART_NAME_LENGTH}
        />
        {errorText('name')}

        <View style={styles.unitRow}>
          {UNITS.map((unit) => (
            <TouchableOpacity
              key={unit}
              style={[styles.unitBtn, form.unit === unit && styles.unitBtnActive]}
              onPress={() => update((current) => ({ ...current, unit }))}
              accessibilityRole="button"
              accessibilityState={{ selected: form.unit === unit }}
            >
              <Text style={[styles.unitBtnText, form.unit === unit && styles.unitBtnTextActive]}>{unit}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.hint}>{t.charts_unitHint}</Text>
        <Text style={styles.hint}>{t.charts_rowHint}</Text>

        {form.rows.map((row, index) => (
          <View key={index} style={styles.rowCard}>
            <View style={styles.sizeRow}>
              <TextInput
                style={[styles.input, styles.flex]}
                value={row.size}
                onChangeText={(size) => updateRow(index, (current) => ({ ...current, size }))}
                placeholder={`${t.charts_size} (${t.charts_sizePlaceholder})`}
                placeholderTextColor={Colors.medGray}
                accessibilityLabel={`${t.charts_size} ${index + 1}`}
                maxLength={MAX_SIZE_LABEL_LENGTH}
                autoCapitalize="characters"
                autoCorrect={false}
              />
              {form.rows.length > 1 ? (
                <TouchableOpacity
                  onPress={() => update((current) => ({ ...current, rows: current.rows.filter((_, i) => i !== index) }))}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.charts_removeRow} ${row.size || index + 1}`}
                >
                  <Text style={styles.remove}>{t.charts_removeRow}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {errorText(`${index}.size`)}
            {FIT_DIMENSIONS.map((dimension) => (
              <View key={dimension}>
                <RangeInput
                  label={fitDimensionLabel(t, dimension)}
                  rowName={`${t.charts_size} ${row.size || index + 1}`}
                  dimension={dimension}
                  row={row}
                  onChange={(next) => updateRow(index, () => next)}
                />
                {errorText(`${index}.${dimension}`)}
              </View>
            ))}
            {errorText(`${index}`)}
          </View>
        ))}

        {form.rows.length < MAX_CHART_ROWS ? (
          <TouchableOpacity
            style={styles.addRow}
            onPress={() => update((current) => ({ ...current, rows: [...current.rows, emptySizeChartRow()] }))}
            accessibilityRole="button"
          >
            <Text style={styles.addRowText}>{t.charts_addRow}</Text>
          </TouchableOpacity>
        ) : null}

        {errorText('rows')}
        {Object.keys(errors).length > 0 ? <Text style={[styles.error, styles.summary]}>{t.meas_errSummary}</Text> : null}

        <TouchableOpacity
          style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
          onPress={handleSubmit}
          disabled={saving}
          accessibilityRole="button"
        >
          <Text style={styles.saveBtnText}>{t.charts_save}</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function RangeInput({ label, rowName, dimension, row, onChange }: {
  label: string;
  /** Tells screen reader users which size the field belongs to. */
  rowName: string;
  dimension: FitDimension;
  row: SizeChartFormRow;
  onChange: (row: SizeChartFormRow) => void;
}) {
  const { t } = useLanguage();
  const input = (bound: 'min' | 'max', placeholder: string) => (
    <TextInput
      style={[styles.input, styles.number]}
      value={row.ranges[dimension][bound]}
      onChangeText={(text) =>
        onChange({ ...row, ranges: { ...row.ranges, [dimension]: { ...row.ranges[dimension], [bound]: text } } })
      }
      placeholder={placeholder}
      placeholderTextColor={Colors.medGray}
      accessibilityLabel={`${rowName} ${label} ${placeholder}`}
      keyboardType="decimal-pad"
    />
  );
  return (
    <View style={styles.rangeRow}>
      <Text style={styles.rangeLabel}>{label}</Text>
      {input('min', t.charts_min)}
      <Text style={styles.dash}>–</Text>
      {input('max', t.charts_max)}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { padding: 20, paddingTop: 4, paddingBottom: 48 },
  label: { fontSize: 10, letterSpacing: 2, fontWeight: '700', color: Colors.medGray, marginBottom: 8 },
  input: { borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: Colors.black, backgroundColor: Colors.white },
  unitRow: { flexDirection: 'row', gap: 8, marginTop: 20, marginBottom: 10 },
  unitBtn: { paddingHorizontal: 20, paddingVertical: 8, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 2 },
  unitBtnActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  unitBtnText: { color: Colors.medGray, fontSize: 13, fontWeight: '600' },
  unitBtnTextActive: { color: Colors.white },
  hint: { fontSize: 12, color: Colors.medGray, lineHeight: 18, marginBottom: 4 },
  rowCard: { backgroundColor: Colors.white, borderRadius: 8, padding: 14, marginTop: 12 },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  remove: { fontSize: 13, color: Colors.error },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  rangeLabel: { width: 72, fontSize: 13, color: Colors.black },
  number: { flex: 1, textAlign: 'center' },
  dash: { color: Colors.medGray },
  addRow: { padding: 14, alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.lightGray, borderRadius: 8, marginTop: 12, marginBottom: 20 },
  addRowText: { fontSize: 13, fontWeight: '600', color: Colors.black },
  error: { fontSize: 12, color: Colors.error, marginTop: 4 },
  summary: { textAlign: 'center', marginBottom: 12 },
  saveBtn: { backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center', marginTop: 8 },
  saveBtnDisabled: { backgroundColor: Colors.disabled },
  saveBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
});
