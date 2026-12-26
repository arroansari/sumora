import React, { useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../context/ThemeContext';
import { FontFamily } from '../../../theme/typography';
import { TextSummaryStyle } from '../../../services/api';
import { SUMMARY_STYLE_OPTIONS, MIN_SUMMARY_WORDS, MAX_SUMMARY_CHARS, countWords } from '../spaceCatalog';

interface TextEditorModalProps {
  visible: boolean;
  value: string;
  onChangeText: (text: string) => void;
  stylePreset: TextSummaryStyle;
  onChangeStyle: (style: TextSummaryStyle) => void;
  submitting: boolean;
  onSummarize: () => void;
  onClose: () => void;
}

export const TextEditorModal: React.FC<TextEditorModalProps> = ({
  visible,
  value,
  onChangeText,
  stylePreset,
  onChangeStyle,
  submitting,
  onSummarize,
  onClose,
}) => {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const accent = isDark ? '#38BDF8' : '#0284C7';
  const accentSoft = isDark ? 'rgba(56, 189, 248, 0.18)' : '#E0F2FE';

  const words = useMemo(() => (visible ? countWords(value) : 0), [visible, value]);
  const chars = value.length;
  const overLimit = chars > MAX_SUMMARY_CHARS;
  const underMinWords = words < MIN_SUMMARY_WORDS;
  const wordsNeeded = Math.max(0, MIN_SUMMARY_WORDS - words);
  const canSubmit = !submitting && !overLimit && !underMinWords;

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: Math.max(insets.top, 12) }]}>
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
          <TouchableOpacity
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={[styles.pillBtn, { backgroundColor: colors.surfaceSubtle }]}>
            <Text style={[styles.pillBtnText, { color: colors.textPrimary }]}>Done</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Text Editor</Text>
          <TouchableOpacity
            onPress={() => onChangeText('')}
            disabled={value.length === 0 || submitting}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text
              style={[
                styles.clearText,
                { color: value.length > 0 ? colors.danger : colors.textMuted },
              ]}>
              Clear
            </Text>
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 6 : 0}>
          <View style={styles.editorWrap}>
            <TextInput
              style={[
                styles.editorInput,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.card,
                  borderColor: overLimit ? colors.danger : colors.border,
                },
              ]}
              value={value}
              onChangeText={onChangeText}
              placeholder="Paste long articles, chapters, notes, emails, or transcripts here…"
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              autoFocus
              editable={!submitting}
            />
          </View>

          <View
            style={[
              styles.footer,
              {
                borderTopColor: colors.border,
                backgroundColor: colors.card,
                paddingBottom: Math.max(insets.bottom, 14),
              },
            ]}>
            <View style={styles.metaRow}>
              <Text
                style={[
                  styles.counterText,
                  {
                    color: overLimit
                      ? colors.danger
                      : underMinWords && words > 0
                      ? colors.warning
                      : colors.textMuted,
                  },
                ]}>
                {underMinWords
                  ? `${words} / ${MIN_SUMMARY_WORDS} min words · ${chars.toLocaleString()} chars`
                  : `${words.toLocaleString()} words · ${chars.toLocaleString()} / ${MAX_SUMMARY_CHARS.toLocaleString()} chars`}
              </Text>
              {overLimit ? (
                <Text style={[styles.limitWarn, { color: colors.danger }]}>Too long</Text>
              ) : underMinWords && words > 0 ? (
                <Text style={[styles.limitWarn, { color: colors.warning }]}>
                  +{wordsNeeded} needed
                </Text>
              ) : null}
            </View>

            <View style={styles.styleRow}>
              {SUMMARY_STYLE_OPTIONS.map((opt) => {
                const active = opt.id === stylePreset;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    activeOpacity={0.8}
                    onPress={() => onChangeStyle(opt.id)}
                    style={[
                      styles.styleChip,
                      {
                        backgroundColor: active ? accentSoft : colors.background,
                        borderColor: active ? accent : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.styleChipText,
                        { color: active ? accent : colors.textSecondary },
                      ]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              activeOpacity={0.86}
              disabled={!canSubmit}
              onPress={onSummarize}
              style={[
                styles.ctaBtn,
                { backgroundColor: accent },
                !canSubmit && styles.ctaDisabled,
              ]}>
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.ctaText}>
                  {overLimit
                    ? 'Text Exceeds Limit'
                    : underMinWords && words > 0
                    ? `Add ${wordsNeeded} More Word${wordsNeeded === 1 ? '' : 's'}`
                    : 'Summarize Text →'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  pillBtn: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pillBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
  headerTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
  },
  clearText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    minWidth: 42,
    textAlign: 'right',
  },
  editorWrap: {
    flex: 1,
    padding: 14,
  },
  editorInput: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    fontFamily: FontFamily.regular,
    fontSize: 14.5,
    lineHeight: 22,
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counterText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
  },
  limitWarn: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  styleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  styleChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  styleChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  ctaBtn: {
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaDisabled: {
    opacity: 0.65,
  },
  ctaText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
