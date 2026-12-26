import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MAX_TRYON_HISTORY } from '@/domain/tryon';
import { useLanguage } from '@/i18n/LanguageProvider';
import { format, formatDateTime } from '@/i18n/format';
import { deleteTryOnHistoryItem, listTryOnHistory } from '@/services/tryon';
import type { TryOnHistoryItem } from '@/services/tryon';
import { Colors } from '@/theme/colors';
import { ModalScreen } from '@/ui/ModalScreen';
import { TryOnResultView } from '@/ui/TryOnResultView';

/** Finished try-ons stored on this device: a grid, and one result at a time with all its actions. */
export default function TryOnHistoryScreen() {
  const { t, language } = useLanguage();
  const [items, setItems] = useState<TryOnHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items?.find((item) => item.id === selectedId) ?? null;

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setItems(await listTryOnHistory());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Android back leaves the open result first, like the "Back" button.
  useEffect(() => {
    if (!selectedId) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedId(null);
      return true;
    });
    return () => subscription.remove();
  }, [selectedId]);

  function handleDelete(id: string) {
    Alert.alert(t.history_deleteTitle, t.history_deleteMsg, [
      { text: t.common_cancel, style: 'cancel' },
      {
        text: t.common_delete,
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTryOnHistoryItem(id);
            setSelectedId(null);
            await load();
          } catch {
            Alert.alert(t.common_error);
          }
        },
      },
    ]);
  }

  if (selected) {
    return (
      <ModalScreen title={t.history_title} onBack={() => setSelectedId(null)} onClose={() => router.back()}>
        <ScrollView key={selected.id} contentContainerStyle={styles.scroll}>
          <Text style={styles.date}>{formatDateTime(language, selected.createdAt)}</Text>
          <TryOnResultView tryOnId={selected.id} imageUri={selected.uri} shopUrl={selected.shopUrl} />
          <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(selected.id)} accessibilityRole="button">
            <Text style={styles.deleteText}>{t.common_delete}</Text>
          </TouchableOpacity>
        </ScrollView>
      </ModalScreen>
    );
  }

  return (
    <ModalScreen title={t.history_title} onClose={() => router.back()}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.subtitle}>{format(t.history_subtitle, { max: MAX_TRYON_HISTORY })}</Text>
        {failed ? (
          <View style={styles.message}>
            <Text style={styles.messageText}>{t.history_loadFailed}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={load} accessibilityRole="button">
              <Text style={styles.retryText}>{t.common_retry}</Text>
            </TouchableOpacity>
          </View>
        ) : items === null ? (
          <ActivityIndicator color={Colors.gold} style={styles.message} />
        ) : items.length === 0 ? (
          <View style={styles.message}>
            <Text style={styles.messageText}>{t.history_empty}</Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {items.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={styles.card}
                onPress={() => setSelectedId(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`${t.tryon_aiLabel} ${formatDateTime(language, item.createdAt)}`}
              >
                <Image source={{ uri: item.uri }} style={styles.thumb} resizeMode="cover" />
                <Text style={styles.cardDate}>{formatDateTime(language, item.createdAt)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </ModalScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingTop: 4, paddingBottom: 48 },
  subtitle: { fontSize: 13, color: Colors.medGray, lineHeight: 18, marginBottom: 20 },
  date: { fontSize: 13, color: Colors.medGray, marginBottom: 12 },
  message: { paddingVertical: 48, alignItems: 'center' },
  messageText: { fontSize: 14, color: Colors.medGray, lineHeight: 21, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 2, backgroundColor: Colors.black },
  retryText: { color: Colors.white, fontSize: 13, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '48%', backgroundColor: Colors.white, borderRadius: 8, overflow: 'hidden' },
  thumb: { width: '100%', aspectRatio: 3 / 4, backgroundColor: Colors.lightGray },
  cardDate: { fontSize: 11, color: Colors.medGray, padding: 10 },
  deleteBtn: { borderWidth: 1, borderColor: Colors.error, borderRadius: 4, padding: 14, alignItems: 'center', marginTop: 8 },
  deleteText: { color: Colors.error, fontSize: 14, fontWeight: '600' },
});
