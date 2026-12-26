import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PHOTO_SLOTS } from '@/domain/types';
import type { PhotoSlot, ProfilePhotos } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { photoSlotLabel } from '@/i18n/format';
import { Colors } from '@/theme/colors';

interface Props {
  photos: ProfilePhotos;
  onPick: (slot: PhotoSlot) => void;
  /** When provided, filled slots show a "Remove" action. */
  onRemove?: (slot: PhotoSlot) => void;
  disabled?: boolean;
}

/** The front / side / back photo row used by onboarding and "Manage Photos". */
export function PhotoSlots({ photos, onPick, onRemove, disabled }: Props) {
  const { t } = useLanguage();
  return (
    <View style={styles.photoRow}>
      {PHOTO_SLOTS.map((slot) => {
        const uri = photos[slot];
        return (
          <View key={slot} style={styles.column}>
            <TouchableOpacity style={styles.photoSlot} onPress={() => onPick(slot)} disabled={disabled} accessibilityRole="button" accessibilityLabel={photoSlotLabel(t, slot)}>
              {uri ? (
                <Image source={{ uri }} style={styles.photoPreview} />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Text style={styles.photoIcon}>+</Text>
                </View>
              )}
            </TouchableOpacity>
            <Text style={styles.photoLabel}>{photoSlotLabel(t, slot)}</Text>
            {onRemove && uri ? (
              <TouchableOpacity style={styles.removeBtn} onPress={() => onRemove(slot)} disabled={disabled} accessibilityRole="button">
                <Text style={styles.removeText}>{t.photos_remove}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  column: { flex: 1 },
  photoSlot: { aspectRatio: 3 / 4, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 4, overflow: 'hidden' },
  photoPreview: { width: '100%', height: '100%' },
  photoPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.white },
  photoIcon: { fontSize: 28, color: Colors.lightGray, fontWeight: '300' },
  photoLabel: { fontSize: 11, color: Colors.medGray, marginTop: 6, textAlign: 'center', fontWeight: '600', letterSpacing: 1 },
  removeBtn: { paddingVertical: 8, alignItems: 'center' },
  removeText: { fontSize: 12, color: Colors.error },
});
