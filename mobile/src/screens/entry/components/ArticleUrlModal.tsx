import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Keyboard,
  ScrollView,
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
import { SUMMARY_STYLE_OPTIONS } from '../spaceCatalog';
import { createArticleUrlModalStyles } from './ArticleUrlModal.styles';

const ARTICLE_ART = require('../../../assets/images/digest/digest_article.jpg');
const HIT_SLOP_10 = { top: 10, bottom: 10, left: 10, right: 10 };

interface ArticleUrlModalProps {
  visible: boolean;
  value: string;
  onChangeText: (text: string) => void;
  stylePreset: TextSummaryStyle;
  onChangeStyle: (style: TextSummaryStyle) => void;
  submitting: boolean;
  onSummarize: () => void;
  onClose: () => void;
}

export const ArticleUrlModal = React.memo<ArticleUrlModalProps>(
  ({ visible, value, onChangeText, stylePreset, onChangeStyle, submitting, onSummarize, onClose }) => {
    const { colors, isDark, accentTheme } = useAppTheme();
    const insets = useSafeAreaInsets();
    const styles = useMemo(() => createArticleUrlModalStyles(colors, isDark), [colors, isDark]);
    const canSubmit = value.trim().length > 0 && !submitting;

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

    const handleSubmit = useCallback(() => {
      Keyboard.dismiss();
      onSummarize();
    }, [onSummarize]);

    const handleClose = useCallback(() => {
      Keyboard.dismiss();
      onClose();
    }, [onClose]);

    const handleClear = useCallback(() => {
      onChangeText('');
    }, [onChangeText]);

    if (!visible) return null;

    return (
      <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={handleClose}>
        <View style={styles.container}>
          <StatusBar barStyle="light-content" />

          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
              {accentTheme.assets.header && (
                <Image
                  source={accentTheme.assets.header}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              )}

              <TouchableOpacity onPress={handleClose} hitSlop={HIT_SLOP_10} style={styles.headerPillBtn}>
                <Text style={styles.headerPillText}>← Back</Text>
              </TouchableOpacity>

              <View style={styles.headerCenter}>
                <Text style={styles.headerTitle}>Web Article</Text>
                <Text style={styles.headerSub}>Blogs, news &amp; Substack</Text>
              </View>

              <TouchableOpacity
                disabled={value.length === 0 || submitting}
                onPress={handleClear}
                hitSlop={HIT_SLOP_10}
                style={[styles.headerClearBtn, value.length === 0 && styles.disabled]}>
                <Text style={styles.headerClearText}>Clear</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>

          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
              <ScrollView
                style={styles.flex}
                contentContainerStyle={[
                  styles.scrollBody,
                  { paddingBottom: keyboardVisible ? 12 : Math.max(insets.bottom, 18) },
                ]}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}>
                <View style={styles.topStack}>
                  {!keyboardVisible && (
                    <View style={styles.bannerWrap}>
                      <Image source={ARTICLE_ART} style={styles.bannerImg} resizeMode="cover" />
                    </View>
                  )}

                  <View style={styles.copyBlock}>
                    <Text style={styles.title}>Summarize any web article</Text>
                    <Text style={styles.subtitle}>
                      Paste a blog, newsletter, or news URL to pull out crisp takeaways without ads or clutter.
                    </Text>
                  </View>

                  <View style={[styles.inputRow, value.trim().length > 0 && styles.inputRowActive]}>
                    <Text style={styles.inputIcon}>↗</Text>
                    <TextInput
                      testID="article-modal-url-input"
                      style={styles.input}
                      value={value}
                      onChangeText={onChangeText}
                      placeholder="https://example.com/article"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="url"
                      returnKeyType="go"
                      blurOnSubmit
                      onSubmitEditing={handleSubmit}
                      editable={!submitting}
                    />
                  </View>

                  <View style={styles.styleBlock}>
                    <Text style={styles.labelUpper}>Summary Format</Text>
                    <View style={styles.styleRow}>
                      {SUMMARY_STYLE_OPTIONS.map((opt) => {
                        const active = opt.id === stylePreset;
                        return (
                          <TouchableOpacity
                            key={opt.id}
                            activeOpacity={0.8}
                            onPress={() => {
                              Keyboard.dismiss();
                              onChangeStyle(opt.id);
                            }}
                            style={[styles.styleChip, active && styles.styleChipActive]}>
                            <Text style={[styles.styleChipText, active && styles.styleChipTextActive]}>
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </View>

                <TouchableOpacity
                  testID="article-modal-submit-btn"
                  activeOpacity={0.86}
                  disabled={!canSubmit}
                  onPress={handleSubmit}
                  style={[styles.ctaBtn, !canSubmit && styles.disabled]}>
                  {submitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.ctaText}>Summarize Article →</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </TouchableWithoutFeedback>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    );
  }
);
