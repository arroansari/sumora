import React, { useMemo, useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  StyleSheet,
  Image,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../context/ThemeContext';
import { FontFamily } from '../../../theme/typography';
import { TextSummaryStyle } from '../../../services/api';
import {
  SUMMARY_STYLE_OPTIONS,
  DIGEST_STARTER_SAMPLES,
  MIN_SUMMARY_WORDS,
  MAX_SUMMARY_CHARS,
  countWords,
  estimateMinutesSaved,
} from '../spaceCatalog';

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
  const { colors, isDark, accentTheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const brandAccent = colors.primary;
  const brandSoft = isDark ? 'rgba(139, 108, 255, 0.20)' : '#EDE9FF';

  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (!visible) {
      setKeyboardVisible(false);
      return;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  const words = useMemo(() => (visible ? countWords(value) : 0), [visible, value]);
  const chars = value.length;
  const overLimit = chars > MAX_SUMMARY_CHARS;
  const underMinWords = words < MIN_SUMMARY_WORDS;
  const wordsNeeded = Math.max(0, MIN_SUMMARY_WORDS - words);
  const progressPct = Math.min(100, Math.round((words / MIN_SUMMARY_WORDS) * 100));
  const estMinutesSaved = useMemo(() => estimateMinutesSaved(words), [words]);
  const canSubmit = !submitting && !overLimit && !underMinWords;

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <StatusBar barStyle="light-content" />

        {/* Seamless Status-Bar-Merged Gradient Header */}
        <View
          style={[
            styles.header,
            {
              paddingTop: insets.top + 8,
              backgroundColor: colors.sectionDark || colors.primary,
            },
          ]}>
          {accentTheme.assets.header && (
            <Image
              source={accentTheme.assets.header}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          )}

          <TouchableOpacity
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.headerPillBtn}>
            <Text style={styles.headerPillText}>← Done</Text>
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Text Editor</Text>
            <Text style={styles.headerSub}>
              {words > 0 ? `${words.toLocaleString()} words` : 'Up to 300k chars'}
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => onChangeText('')}
            disabled={value.length === 0 || submitting}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={[styles.headerClearBtn, value.length === 0 && styles.headerClearDisabled]}>
            <Text style={styles.headerClearText}>Clear</Text>
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={0}>
          {/* Spacious Writing Canvas (tapping footer/header dismisses keyboard) */}
          <View style={styles.editorWrap}>
            <View
              style={[
                styles.editorCard,
                {
                  backgroundColor: colors.card,
                  borderColor: overLimit ? colors.danger : colors.border,
                },
              ]}>
              <TextInput
                style={[styles.editorInput, { color: colors.textPrimary }]}
                value={value}
                onChangeText={onChangeText}
                placeholder="Paste long articles, chapters, notes, emails, or meeting transcripts here…"
                placeholderTextColor={colors.textMuted}
                multiline
                textAlignVertical="top"
                autoFocus
                editable={!submitting}
              />
              {value.length === 0 && (
                <View style={styles.starterRow}>
                  {DIGEST_STARTER_SAMPLES.map((sample) => (
                    <TouchableOpacity
                      key={sample.id}
                      testID={`editor-starter-${sample.id}`}
                      activeOpacity={0.8}
                      onPress={() => onChangeText(sample.text)}
                      style={[
                        styles.starterChip,
                        sample.id === 'meeting'
                          ? { backgroundColor: isDark ? 'rgba(139,108,255,0.20)' : '#EDE9FF' }
                          : { backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
                      ]}>
                      <Text
                        style={[
                          styles.starterChipText,
                          sample.id === 'meeting'
                            ? { color: isDark ? '#A78BFA' : '#6C47FF' }
                            : { color: colors.textSecondary },
                        ]}>
                        {sample.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </View>

          {/* Momentum & Delight Footer */}
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View
            style={[
              styles.footer,
              {
                borderTopColor: colors.border,
                backgroundColor: colors.card,
                paddingBottom: keyboardVisible ? 12 : Math.max(insets.bottom, 14),
              },
            ]}>
            <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${progressPct}%`,
                    backgroundColor: overLimit
                      ? colors.danger
                      : !underMinWords
                        ? colors.success
                        : brandAccent,
                  },
                ]}
              />
            </View>

            <View style={styles.metaRow}>
              <Text
                style={[
                  styles.counterText,
                  {
                    color: overLimit
                      ? colors.danger
                      : !underMinWords
                        ? colors.success
                        : colors.textMuted,
                  },
                ]}>
                {overLimit
                  ? `${chars.toLocaleString()} / ${MAX_SUMMARY_CHARS.toLocaleString()} chars (over limit)`
                  : !underMinWords
                    ? `~${Math.max(1, estMinutesSaved)} min read → 20 sec digest`
                    : `${words} / ${MIN_SUMMARY_WORDS} min words · ${chars.toLocaleString()} chars`}
              </Text>
              {keyboardVisible ? (
                <TouchableOpacity
                  onPress={Keyboard.dismiss}
                  hitSlop={{ top: 8, bottom: 8, left: 10, right: 6 }}>
                  <Text style={[styles.limitWarn, { color: brandAccent }]}>Hide Keyboard ⌄</Text>
                </TouchableOpacity>
              ) : !overLimit && underMinWords && words > 0 ? (
                <Text style={[styles.limitWarn, { color: brandAccent }]}>+{wordsNeeded} more</Text>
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
                        backgroundColor: active ? brandSoft : colors.background,
                        borderColor: active ? brandAccent : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.styleChipText,
                        { color: active ? brandAccent : colors.textSecondary },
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
                { backgroundColor: brandAccent, shadowColor: brandAccent },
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
          </TouchableWithoutFeedback>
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
    paddingHorizontal: 16,
    paddingBottom: 15,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 6,
  },
  headerPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.30)',
    zIndex: 1,
  },
  headerPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  headerCenter: {
    alignItems: 'center',
    zIndex: 1,
  },
  headerTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 16,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  headerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.80)',
    marginTop: 1,
  },
  headerClearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    zIndex: 1,
  },
  headerClearDisabled: {
    opacity: 0.45,
  },
  headerClearText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  editorWrap: {
    flex: 1,
    padding: 14,
  },
  editorCard: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
  },
  editorInput: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 14.5,
    lineHeight: 22,
    padding: 0,
  },
  starterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
  },
  starterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  starterChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
  },
  progressTrack: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counterText: {
    fontFamily: FontFamily.semiBold,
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
    flex: 1,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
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
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 4,
  },
  ctaDisabled: {
    opacity: 0.42,
  },
  ctaText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
