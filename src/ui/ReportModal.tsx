import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { MAX_REPORT_COMMENT_LENGTH, REPORT_REASONS, isTryOnError } from '@/domain/tryon';
import type { ReportReason } from '@/domain/tryon';
import { useLanguage } from '@/i18n/LanguageProvider';
import { reportReasonLabel, tryOnErrorMessage } from '@/i18n/format';
import type { Translations } from '@/i18n/translations';
import { reportTryOn } from '@/services/tryon';
import { Colors } from '@/theme/colors';

function failureMessage(t: Translations, error: unknown): string {
  const code = isTryOnError(error) ? error.code : 'server';
  return code === 'network' || code === 'rate_limited' ? tryOnErrorMessage(t, code) : t.report_failed;
}

/** Lets the user flag a generated image. Mount it only while it is open, so every report starts empty. */
export function ReportModal({ tryOnId, onClose }: { tryOnId: string; onClose: () => void }) {
  const { t } = useLanguage();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<'editing' | 'sending' | 'done'>('editing');
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  async function handleSubmit() {
    if (!reason || sending.current) return;
    sending.current = true;
    setStatus('sending');
    setError(null);
    try {
      await reportTryOn({ id: tryOnId, reason, comment });
      setStatus('done');
    } catch (failure) {
      setError(failureMessage(t, failure));
      setStatus('editing');
    } finally {
      sending.current = false;
    }
  }

  const locked = status === 'sending';
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView style={styles.card} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title} accessibilityRole="header">{t.report_title}</Text>
          {status === 'done' ? (
            <>
              <Text style={styles.body}>{t.report_done}</Text>
              <TouchableOpacity style={styles.submitBtn} onPress={onClose} accessibilityRole="button">
                <Text style={styles.submitText}>{t.common_close}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.body}>{t.report_intro}</Text>
              {REPORT_REASONS.map((value) => (
                <TouchableOpacity
                  key={value}
                  style={[styles.reason, reason === value && styles.reasonSelected]}
                  onPress={() => setReason(value)}
                  disabled={locked}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: reason === value }}
                >
                  <Text style={[styles.reasonText, reason === value && styles.reasonTextSelected]}>{reportReasonLabel(t, value)}</Text>
                </TouchableOpacity>
              ))}
              <TextInput
                style={styles.comment}
                value={comment}
                onChangeText={setComment}
                placeholder={t.report_comment}
                placeholderTextColor={Colors.medGray}
                accessibilityLabel={t.report_comment}
                maxLength={MAX_REPORT_COMMENT_LENGTH}
                multiline
                editable={!locked}
              />
              {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
              <TouchableOpacity
                style={[styles.submitBtn, (!reason || locked) && styles.submitBtnDisabled]}
                onPress={handleSubmit}
                disabled={!reason || locked}
                accessibilityRole="button"
              >
                <Text style={styles.submitText}>{locked ? t.report_sending : t.report_submit}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose} accessibilityRole="button">
                <Text style={styles.cancelText}>{t.common_cancel}</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(26,26,26,0.6)', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 48 },
  card: { flexGrow: 0, backgroundColor: Colors.ivory, borderRadius: 8 },
  content: { padding: 24 },
  title: { fontSize: 22, fontWeight: '300', color: Colors.black, marginBottom: 12 },
  body: { fontSize: 13, color: Colors.medGray, lineHeight: 20, marginBottom: 16 },
  reason: { borderWidth: 1, borderColor: Colors.lightGray, backgroundColor: Colors.white, borderRadius: 4, padding: 12, marginBottom: 8 },
  reasonSelected: { backgroundColor: Colors.black, borderColor: Colors.black },
  reasonText: { fontSize: 14, color: Colors.black },
  reasonTextSelected: { color: Colors.white },
  comment: { borderWidth: 1, borderColor: Colors.lightGray, backgroundColor: Colors.white, borderRadius: 4, padding: 12, minHeight: 80, fontSize: 14, color: Colors.black, textAlignVertical: 'top', marginTop: 8, marginBottom: 16 },
  error: { fontSize: 13, color: Colors.error, marginBottom: 12 },
  submitBtn: { backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center' },
  submitBtnDisabled: { backgroundColor: Colors.disabled },
  submitText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  cancelBtn: { padding: 16, alignItems: 'center' },
  cancelText: { color: Colors.medGray, fontSize: 13 },
});
