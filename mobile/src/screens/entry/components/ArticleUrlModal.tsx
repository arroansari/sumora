import React, { useState, useEffect } from 'react';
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
import { FontFamily } from '../../../theme/typography';
import { TextSummaryStyle } from '../../../services/api';
import { SUMMARY_STYLE_OPTIONS } from '../spaceCatalog';

const ARTICLE_ART = require('../../../assets/images/digest/digest_article.jpg');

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

export const ArticleUrlModal: React.FC<ArticleUrlModalProps> = ({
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
  const accent = '#7C3AED';
  const accentSoft = isDark ? 'rgba(124, 58, 237, 0.22)' : '#EDE9FE';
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

  if (!visible) return null;

  const handleSubmit = () => {
    Keyboard.dismiss();
    onSummarize();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <StatusBar barStyle="light-content" />

        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View
            style={[
              styles.header,
              {
                paddingTop: insets.top + 8,
                backgroundColor: colors.sectionDark || accent,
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
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.headerPillBtn}>
              <Text style={styles.headerPillText}>← Back</Text>
            </TouchableOpacity>

            <View style={styles.headerCenter}>
              <Text style={styles.headerTitle}>Web Article</Text>
              <Text style={styles.headerSub}>Blogs, news &amp; Substack</Text>
            </View>

            <TouchableOpacity
              disabled={value.length === 0 || submitting}
              onPress={() => onChangeText('')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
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
                  <Text style={[styles.title, { color: colors.textPrimary }]}>
                    Summarize any web article
                  </Text>
                  <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                    Paste a blog, newsletter, or news URL to pull out crisp takeaways without ads or clutter.
                  </Text>
                </View>

                <View
                  style={[
                    styles.inputRow,
                    {
                      backgroundColor: colors.card,
                      borderColor: value.trim() ? accent : colors.border,
                    },
                  ]}>
                  <Text style={[styles.inputIcon, { color: accent }]}>↗</Text>
                  <TextInput
                    testID="article-modal-url-input"
                    style={[styles.input, { color: colors.textPrimary }]}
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
                  <Text style={[styles.labelUpper, { color: colors.textMuted }]}>Summary Format</Text>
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
                          style={[
                            styles.styleChip,
                            {
                              backgroundColor: active ? accentSoft : colors.card,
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
                </View>
              </View>

              <TouchableOpacity
                testID="article-modal-submit-btn"
                activeOpacity={0.86}
                disabled={!canSubmit}
                onPress={handleSubmit}
                style={[
                  styles.ctaBtn,
                  { backgroundColor: accent, shadowColor: accent },
                  !canSubmit && styles.disabled,
                ]}>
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
  headerCenter: { alignItems: 'center', zIndex: 1 },
  headerTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 16,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  headerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.82)',
    marginTop: 1,
  },
  headerClearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    zIndex: 1,
  },
  headerClearText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  disabled: { opacity: 0.42 },
  scrollBody: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 18,
    justifyContent: 'space-between',
    gap: 16,
  },
  topStack: { gap: 16 },
  bannerWrap: {
    height: 148,
    borderRadius: 22,
    overflow: 'hidden',
  },
  bannerImg: {
    width: '100%',
    height: '100%',
  },
  copyBlock: { gap: 5 },
  title: {
    fontFamily: FontFamily.extraBold,
    fontSize: 21,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 20,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1.3,
    paddingHorizontal: 14,
    height: 52,
    gap: 10,
  },
  inputIcon: {
    fontFamily: FontFamily.extraBold,
    fontSize: 16,
  },
  input: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    padding: 0,
  },
  styleBlock: { gap: 8 },
  labelUpper: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  styleRow: { flexDirection: 'row', gap: 8 },
  styleChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  styleChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  ctaBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 4,
  },
  ctaText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
