import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatMeasurement } from '@/domain/measurements';
import { hasValidMeasurements } from '@/domain/profile';
import type { CustomSizeChart } from '@/domain/sizeCharts';
import { STANDARD_US_CHART, formatSizeRange, recommendSize, resolveChart } from '@/domain/sizing';
import type { DimensionFit } from '@/domain/sizing';
import type { Unit } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { fitDimensionLabel, fitNoteTemplate, format } from '@/i18n/format';
import { loadSizeCharts } from '@/services/storage';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';

export default function SizeCheckScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const [checked, setChecked] = useState(false);

  const [customCharts, setCustomCharts] = useState<CustomSizeChart[]>([]);
  const [chartsFailed, setChartsFailed] = useState(false);
  /** null = the built-in chart. */
  const [chartId, setChartId] = useState<string | null>(null);

  // On focus, because charts are added and edited in a modal on top of this screen.
  useFocusEffect(
    useCallback(() => {
      loadSizeCharts().then(
        (charts) => {
          setCustomCharts(charts);
          setChartsFailed(false);
        },
        () => setChartsFailed(true),
      );
    }, []),
  );

  // Falls back to the built-in chart when the selected one was deleted.
  const customChart = customCharts.find((chart) => chart.id === chartId);
  const chart = customChart ?? STANDARD_US_CHART;

  // Derived from the profile, so the result follows later measurement edits automatically.
  const recommendation = useMemo(
    () => (checked && profile ? recommendSize(profile, chart) : null),
    [checked, profile, chart],
  );

  if (!profile) return null;
  const unit = profile.unit;
  const measurementsOk = hasValidMeasurements(profile);

  function fitNote(fit: DimensionFit, size: string, bodyUnit: Unit): string {
    return format(fitNoteTemplate(t, fit.status), {
      dimension: fitDimensionLabel(t, fit.dimension),
      value: formatMeasurement(fit.value, bodyUnit),
      size,
      range: formatSizeRange(fit.range, bodyUnit),
    });
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t.size_title}</Text>
        <Text style={styles.subtitle}>{t.size_subtitle}</Text>

        <Text style={styles.label}>{t.size_chart} ({unit})</Text>
        <View style={styles.chartPicker}>
          <ChartChip label={t.size_standardName} selected={!customChart} onPress={() => setChartId(null)} />
          {customCharts.map((custom) => (
            <ChartChip key={custom.id} label={custom.name} selected={custom === customChart} onPress={() => setChartId(custom.id)} />
          ))}
          <ChartChip label={t.size_manageCharts} onPress={() => router.push('/size-charts')} />
        </View>
        {chartsFailed && <Text style={styles.chartsFailed}>{t.charts_loadFailed}</Text>}
        <View style={styles.chartTable}>
          <View style={styles.chartRow}>
            <Text style={[styles.chartCell, styles.chartHeader]}>{t.size_sizeHeader}</Text>
            <Text style={[styles.chartCell, styles.chartHeader]}>{t.size_bustHeader}</Text>
            <Text style={[styles.chartCell, styles.chartHeader]}>{t.size_waistHeader}</Text>
            <Text style={[styles.chartCell, styles.chartHeader]}>{t.size_hipsHeader}</Text>
          </View>
          {resolveChart(chart, unit).map((row, index) => (
            <View key={index} style={styles.chartRow}>
              <Text style={[styles.chartCell, styles.chartSizeLabel]}>{row.size}</Text>
              <Text style={styles.chartCell}>{row.bust ? formatSizeRange(row.bust) : '—'}</Text>
              <Text style={styles.chartCell}>{row.waist ? formatSizeRange(row.waist) : '—'}</Text>
              <Text style={styles.chartCell}>{row.hips ? formatSizeRange(row.hips) : '—'}</Text>
            </View>
          ))}
        </View>

        <TouchableOpacity style={styles.checkBtn} onPress={() => setChecked(true)} accessibilityRole="button">
          <Text style={styles.checkBtnText}>{t.size_findMySize}</Text>
        </TouchableOpacity>

        {checked && !recommendation && (
          <View style={styles.resultBox}>
            <Text style={styles.resultNote}>{t.size_needMeasurements}</Text>
          </View>
        )}

        {recommendation && (
          <View style={styles.resultBox}>
            <Text style={styles.resultLabel}>{t.size_recommendedSize}</Text>
            <Text style={styles.resultSize}>{recommendation.size}</Text>
            {recommendation.outOfChart && (
              <Text style={styles.outOfChart}>
                {format(recommendation.outOfChart === 'above' ? t.size_outAbove : t.size_outBelow, { size: recommendation.size })}
              </Text>
            )}
            {recommendation.fits.map((fit) => (
              <Text key={fit.dimension} style={styles.resultNote}>• {fitNote(fit, recommendation.size, unit)}</Text>
            ))}
            <View style={styles.fitBars}>
              {recommendation.fits.map((fit) => (
                <FitBar
                  key={fit.dimension}
                  label={fitDimensionLabel(t, fit.dimension)}
                  value={formatMeasurement(fit.value, unit)}
                  fit={fit}
                />
              ))}
            </View>
            <Text style={styles.disclaimer}>{t.size_disclaimer}</Text>
          </View>
        )}

        {measurementsOk && (
          <View style={styles.yourMeasurements}>
            <Text style={styles.label}>{t.size_yourMeasurements}</Text>
            <View style={styles.measRow}>
              <MeasChip label={t.size_bustHeader} value={formatMeasurement(profile.bust, unit)} />
              <MeasChip label={t.size_waistHeader} value={formatMeasurement(profile.waist, unit)} />
              <MeasChip label={t.size_hipsHeader} value={formatMeasurement(profile.hips, unit)} />
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ChartChip({ label, selected = false, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.chartChip, selected && styles.chartChipSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chartChipText, selected && styles.chartChipTextSelected]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function FitBar({ label, value, fit }: { label: string; value: string; fit: DimensionFit }) {
  return (
    <View style={fitStyles.row}>
      <Text style={fitStyles.label}>{label}</Text>
      <View style={fitStyles.bar}>
        <View
          style={[
            fitStyles.fill,
            { width: `${Math.round(fit.position * 100)}%`, backgroundColor: fit.status === 'within' ? Colors.gold : Colors.error },
          ]}
        />
      </View>
      <Text style={fitStyles.value}>{value}</Text>
    </View>
  );
}

const fitStyles = StyleSheet.create({
  row: { marginBottom: 10 },
  label: { fontSize: 12, color: Colors.medGray, marginBottom: 4 },
  bar: { height: 6, backgroundColor: Colors.lightGray, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  value: { fontSize: 11, color: Colors.medGray, marginTop: 2, textAlign: 'right' },
});

function MeasChip({ label, value }: { label: string; value: string }) {
  return (
    <View style={measStyles.chip}>
      <Text style={measStyles.label}>{label}</Text>
      <Text style={measStyles.value}>{value}</Text>
    </View>
  );
}

const measStyles = StyleSheet.create({
  chip: { flex: 1, backgroundColor: Colors.white, borderRadius: 8, padding: 12, alignItems: 'center' },
  label: { fontSize: 10, color: Colors.medGray, letterSpacing: 1, marginBottom: 4 },
  value: { fontSize: 15, fontWeight: '600', color: Colors.black },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  scroll: { padding: 20, paddingBottom: 48 },
  pageTitle: { fontSize: 12, letterSpacing: 4, fontWeight: '700', color: Colors.black, marginBottom: 4 },
  subtitle: { fontSize: 14, color: Colors.medGray, marginBottom: 28 },
  label: { fontSize: 10, letterSpacing: 2, fontWeight: '700', color: Colors.medGray, marginBottom: 10 },
  chartPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chartChip: { maxWidth: '100%', paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 20 },
  chartChipSelected: { backgroundColor: Colors.black, borderColor: Colors.black },
  chartChipText: { fontSize: 12, color: Colors.medGray, fontWeight: '600' },
  chartChipTextSelected: { color: Colors.white },
  chartsFailed: { fontSize: 12, color: Colors.error, marginBottom: 12 },
  chartTable: { backgroundColor: Colors.white, borderRadius: 8, overflow: 'hidden', marginBottom: 20 },
  chartRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.lightGray },
  chartCell: { flex: 1, paddingVertical: 10, paddingHorizontal: 4, fontSize: 12, color: Colors.black, textAlign: 'center' },
  chartHeader: { fontWeight: '700', color: Colors.medGray, fontSize: 10, backgroundColor: Colors.lightGray },
  chartSizeLabel: { fontWeight: '700', color: Colors.goldText },
  checkBtn: { backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center', marginBottom: 20 },
  checkBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  resultBox: { backgroundColor: Colors.white, borderRadius: 8, padding: 20, marginBottom: 20 },
  resultLabel: { fontSize: 10, letterSpacing: 3, fontWeight: '700', color: Colors.goldText, marginBottom: 8 },
  resultSize: { fontSize: 48, fontWeight: '300', color: Colors.black, marginBottom: 8 },
  outOfChart: { fontSize: 13, color: Colors.error, lineHeight: 20, marginBottom: 8 },
  resultNote: { fontSize: 13, color: Colors.medGray, lineHeight: 20, marginBottom: 4 },
  fitBars: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: Colors.lightGray },
  disclaimer: { fontSize: 11, color: Colors.medGray, lineHeight: 16, marginTop: 8 },
  yourMeasurements: { marginTop: 8 },
  measRow: { flexDirection: 'row', gap: 8 },
});
