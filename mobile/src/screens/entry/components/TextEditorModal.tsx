import React, { useMemo, useState, useEffect, useCallback } from 'react';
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
import { TextSummaryStyle } from '../../../services/api';
import {
  SUMMARY_STYLE_OPTIONS,
  DIGEST_STARTER_SAMPLES,
  MIN_SUMMARY_WORDS,
  MAX_SUMMARY_CHARS,
  countWords,
  estimateMinutesSaved,
} from '../spaceCatalog';
import { createTextEditorModalStyles } from './TextEditorModal.styles';

const HIT_SLOP_10 = { top: 10, bottom: 10, left: 10, right: 10 };
const HIT_SLOP_HIDE_KB = { top: 8, bottom: 8, left: 10, right: 6 };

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

export const TextEditorModal = React.memo<TextEditorModalProps>(
  ({ visible, value, onChangeText, stylePreset, onChangeStyle, submitting, onSummarize, onClose }) => {
    const { colors, isDark, accentTheme } = useAppTheme();
    const insets = useSafeAreaInsets();
    const styles = useMemo(() => createTextEditorModalStyles(colors, isDark), [colors, isDark]);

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

    const handleClear = useCallback(() => {
      onChangeText('');
    }, [onChangeText]);

    const handleClose = useCallback(() => {
      Keyboard.dismiss();
      onClose();
    }, [onClose]);

    const progressColor = overLimit
      ? colors.danger
      : !underMinWords
        ? colors.success
        : colors.primary;

    if (!visible) return null;

    return (
      <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={handleClose}>
        <View style={styles.container}>
          <StatusBar barStyle="light-content" />

          <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
            {accentTheme.assets.header && (
              <Image
                source={accentTheme.assets.header}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
              />
            )}

            <TouchableOpacity onPress={handleClose} hitSlop={HIT_SLOP_10} style={styles.headerPillBtn}>
              <Text style={styles.headerPillText}>← Done</Text>
            </TouchableOpacity>

            <View style={styles.headerCenter}>
              <Text style={styles.headerTitle}>Text Editor</Text>
              <Text style={styles.headerSub}>
                {words > 0 ? `${words.toLocaleString()} words` : 'Up to 300k chars'}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleClear}
              disabled={value.length === 0 || submitting}
              hitSlop={HIT_SLOP_10}
              style={[styles.headerClearBtn, value.length === 0 && styles.headerClearDisabled]}>
              <Text style={styles.headerClearText}>Clear</Text>
            </TouchableOpacity>
          </View>

          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={0}>
            <View style={styles.editorWrap}>
              <View style={[styles.editorCard, overLimit && styles.editorCardError]}>
                <TextInput
                  style={styles.editorInput}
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
                    {DIGEST_STARTER_SAMPLES.map((sample) => {
                      const isPrimary = sample.id === 'meeting';
                      return (
                        <TouchableOpacity
                          key={sample.id}
                          testID={`editor-starter-${sample.id}`}
                          activeOpacity={0.8}
                          onPress={() => onChangeText(sample.text)}
                          style={[
                            styles.starterChip,
                            isPrimary ? styles.starterChipPrimary : styles.starterChipSecondary,
                          ]}>
                          <Text
                            style={[
                              styles.starterChipText,
                              isPrimary ? styles.starterChipTextPrimary : styles.starterChipTextSecondary,
                            ]}>
                            {sample.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            </View>

            <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
              <View
                style={[
                  styles.footer,
                  { paddingBottom: keyboardVisible ? 12 : Math.max(insets.bottom, 14) },
                ]}>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${progressPct}%`, backgroundColor: progressColor },
                    ]}
                  />
                </View>

                <View style={styles.metaRow}>
                  <Text
                    style={[
                      styles.counterText,
                      overLimit
                        ? styles.counterDanger
                        : !underMinWords
                          ? styles.counterSuccess
                          : null,
                    ]}>
                    {overLimit
                      ? `${chars.toLocaleString()} / ${MAX_SUMMARY_CHARS.toLocaleString()} chars (over limit)`
                      : !underMinWords
                        ? `~${Math.max(1, estMinutesSaved)} min read → 20 sec digest`
                        : `${words} / ${MIN_SUMMARY_WORDS} min words · ${chars.toLocaleString()} chars`}
                  </Text>
                  {keyboardVisible ? (
                    <TouchableOpacity onPress={Keyboard.dismiss} hitSlop={HIT_SLOP_HIDE_KB}>
                      <Text style={styles.limitWarn}>Hide Keyboard ⌄</Text>
                    </TouchableOpacity>
                  ) : !overLimit && underMinWords && words > 0 ? (
                    <Text style={styles.limitWarn}>+{wordsNeeded} more</Text>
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
                        style={[styles.styleChip, active && styles.styleChipActive]}>
                        <Text style={[styles.styleChipText, active && styles.styleChipTextActive]}>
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
                  style={[styles.ctaBtn, !canSubmit && styles.ctaDisabled]}>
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
  }
);
