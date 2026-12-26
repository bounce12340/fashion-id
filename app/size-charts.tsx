import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MAX_CUSTOM_CHARTS } from '@/domain/sizeCharts';
import type { CustomSizeChart, CustomSizeChartDraft } from '@/domain/sizeCharts';
import { useLanguage } from '@/i18n/LanguageProvider';
import { format } from '@/i18n/format';
import { deleteSizeChart, loadSizeCharts, saveSizeChart } from '@/services/storage';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { ModalScreen } from '@/ui/ModalScreen';
import { SizeChartForm } from '@/ui/SizeChartForm';
import { confirmDiscard, useUnsavedGuard } from '@/ui/useUnsavedGuard';

/** Size charts typed in by the user: the list, and the editor for one of them. */
export default function SizeChartsScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const [charts, setCharts] = useState<CustomSizeChart[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** null = list, 'new' = empty editor. */
  const [editing, setEditing] = useState<CustomSizeChart | 'new' | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setCharts(await loadSizeCharts());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function closeEditor() {
    setEditing(null);
    setDirty(false);
  }

  const leaveEditor = useCallback(() => {
    if (dirty) confirmDiscard(t, closeEditor);
    else closeEditor();
  }, [dirty, t]);

  // Android back leaves the editor first, like the "Back" button.
  useEffect(() => {
    if (!editing) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      leaveEditor();
      return true;
    });
    return () => subscription.remove();
  }, [editing, leaveEditor]);

  function handleAdd() {
    if ((charts?.length ?? 0) >= MAX_CUSTOM_CHARTS) Alert.alert(format(t.charts_limit, { max: MAX_CUSTOM_CHARTS }));
    else setEditing('new');
  }

  async function handleSubmit(draft: CustomSizeChartDraft) {
    try {
      const result = await saveSizeChart(draft, editing && editing !== 'new' ? editing.id : undefined);
      if (result.status === 'limit_reached') {
        Alert.alert(format(t.charts_limit, { max: MAX_CUSTOM_CHARTS }));
        return;
      }
    } catch {
      Alert.alert(t.charts_saveFailed);
      return;
    }
    closeEditor();
    await load();
  }

  function handleDelete(chart: CustomSizeChart) {
    Alert.alert(format(t.charts_deleteTitle, { name: chart.name }), t.charts_deleteMsg, [
      { text: t.common_cancel, style: 'cancel' },
      {
        text: t.common_delete,
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteSizeChart(chart.id);
            await load();
          } catch {
            Alert.alert(t.common_error);
          }
        },
      },
    ]);
  }

  if (editing) {
    return (
      <ModalScreen
        title={editing === 'new' ? t.charts_newTitle : t.charts_editTitle}
        onBack={leaveEditor}
        onClose={() => router.back()}
      >
        <SizeChartForm
          initial={editing === 'new' ? undefined : editing}
          defaultUnit={profile?.unit ?? 'in'}
          onDirtyChange={setDirty}
          onSubmit={handleSubmit}
        />
      </ModalScreen>
    );
  }

  return (
    <ModalScreen title={t.charts_title} onClose={() => router.back()}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.subtitle}>{t.charts_subtitle}</Text>
        {failed ? (
          <View style={styles.message}>
            <Text style={styles.messageText}>{t.charts_loadFailed}</Text>
            <TouchableOpacity style={styles.addBtn} onPress={load} accessibilityRole="button">
              <Text style={styles.addText}>{t.common_retry}</Text>
            </TouchableOpacity>
          </View>
        ) : charts === null ? (
          <ActivityIndicator color={Colors.gold} style={styles.message} />
        ) : (
          <>
            {charts.length === 0 ? (
              <View style={styles.message}>
                <Text style={styles.messageText}>{t.charts_empty}</Text>
              </View>
            ) : null}
            {charts.map((chart) => (
              <View key={chart.id} style={styles.row}>
                <TouchableOpacity style={styles.rowMain} onPress={() => setEditing(chart)} accessibilityRole="button">
                  <Text style={styles.rowName}>{chart.name}</Text>
                  <Text style={styles.rowInfo}>{format(t.charts_rowCount, { n: chart.rows.length, unit: chart.unit })}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleDelete(chart)}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.common_delete} ${chart.name}`}
                >
                  <Text style={styles.deleteText}>{t.common_delete}</Text>
                </TouchableOpacity>
              </View>
            ))}
            <TouchableOpacity style={styles.addBtn} onPress={handleAdd} accessibilityRole="button">
              <Text style={styles.addText}>{t.charts_add}</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </ModalScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingTop: 4, paddingBottom: 48 },
  subtitle: { fontSize: 13, color: Colors.medGray, lineHeight: 18, marginBottom: 20 },
  message: { paddingVertical: 32, alignItems: 'center' },
  messageText: { fontSize: 14, color: Colors.medGray, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.white, borderRadius: 8, padding: 14, marginBottom: 8 },
  rowMain: { flex: 1 },
  rowName: { fontSize: 14, fontWeight: '600', color: Colors.black, marginBottom: 2 },
  rowInfo: { fontSize: 12, color: Colors.medGray },
  deleteText: { fontSize: 13, color: Colors.error },
  addBtn: { backgroundColor: Colors.black, paddingVertical: 16, paddingHorizontal: 24, borderRadius: 2, alignItems: 'center', marginTop: 12 },
  addText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
});
