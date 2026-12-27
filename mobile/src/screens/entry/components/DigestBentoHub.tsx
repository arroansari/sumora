import React, { useMemo, useRef } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  TextInput,
  TextInputInstance,
  Keyboard,
  ActivityIndicator,
  StyleSheet,
  ImageSourcePropType,
} from 'react-native';
import { useAppTheme } from '../../../context/ThemeContext';
import { FontFamily } from '../../../theme/typography';

const DIGEST_ARTWORK = {
  text: require('../../../assets/images/digest/digest_text.jpg'),
  article: require('../../../assets/images/digest/digest_article.jpg'),
  pdf: require('../../../assets/images/digest/digest_pdf.jpg'),
  ocr: require('../../../assets/images/digest/digest_ocr.jpg'),
} as const;

interface ToolCardSpec {
  id: 'text' | 'article' | 'pdf' | 'ocr';
  testID: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  badge: string;
  badgeColor: string;
  badgeBgLight: string;
  badgeBgDark: string;
  badgeBorder: string;
  accentBorder: string;
  image: ImageSourcePropType;
}

const TOOL_CARDS: ToolCardSpec[] = [
  {
    id: 'text',
    testID: 'digest-card-text',
    title: 'Text & Notes',
    shortTitle: 'Text',
    subtitle: 'Emails, essays & chats',
    badge: 'Long Text',
    badgeColor: '#0284C7',
    badgeBgLight: 'rgba(255,255,255,0.95)',
    badgeBgDark: 'rgba(15,23,42,0.82)',
    badgeBorder: '#BAE6FD',
    accentBorder: 'rgba(2, 132, 199, 0.24)',
    image: DIGEST_ARTWORK.text,
  },
  {
    id: 'article',
    testID: 'digest-card-article',
    title: 'Web Article',
    shortTitle: 'Article',
    subtitle: 'Blogs, news & Substack',
    badge: 'URL',
    badgeColor: '#7C3AED',
    badgeBgLight: 'rgba(255,255,255,0.95)',
    badgeBgDark: 'rgba(30,27,75,0.82)',
    badgeBorder: '#DDD6FE',
    accentBorder: 'rgba(124, 58, 237, 0.24)',
    image: DIGEST_ARTWORK.article,
  },
  {
    id: 'pdf',
    testID: 'digest-card-pdf',
    title: 'PDF & Docs',
    shortTitle: 'PDF',
    subtitle: 'Papers, decks & contracts',
    badge: '10 MB',
    badgeColor: '#B45309',
    badgeBgLight: 'rgba(255,255,255,0.95)',
    badgeBgDark: 'rgba(69,26,3,0.82)',
    badgeBorder: '#FDE68A',
    accentBorder: 'rgba(217, 119, 6, 0.24)',
    image: DIGEST_ARTWORK.pdf,
  },
  {
    id: 'ocr',
    testID: 'digest-card-ocr',
    title: 'Photo OCR',
    shortTitle: 'OCR',
    subtitle: 'Books, slides & notes',
    badge: 'On-Device',
    badgeColor: '#047857',
    badgeBgLight: 'rgba(255,255,255,0.95)',
    badgeBgDark: 'rgba(6,78,59,0.82)',
    badgeBorder: '#A7F3D0',
    accentBorder: 'rgba(16, 185, 129, 0.26)',
    image: DIGEST_ARTWORK.ocr,
  },
];

interface DigestBentoHubProps {
  quickInput: string;
  onChangeQuickInput: (value: string) => void;
  onSubmitQuickInput: () => void;
  submitting: boolean;
  savedCount: number;
  totalMinutesSaved: number;
  keyboardVisible?: boolean;
  onPressText: () => void;
  onPressArticle: () => void;
  onPressPdf: () => void;
  onPressOcr: () => void;
  onPressSample: () => void;
  onPressFullEditor: () => void;
}

export const DigestBentoHub: React.FC<DigestBentoHubProps> = ({
  quickInput,
  onChangeQuickInput,
  onSubmitQuickInput,
  submitting,
  savedCount,
  totalMinutesSaved,
  keyboardVisible = false,
  onPressText,
  onPressArticle,
  onPressPdf,
  onPressOcr,
  onPressSample,
  onPressFullEditor,
}) => {
  const { colors, isDark } = useAppTheme();
  const quickInputRef = useRef<TextInputInstance>(null);

  const hasText = quickInput.trim().length > 0;
  const isUrlInput = useMemo(() => {
    const trimmed = quickInput.trim().toLowerCase();
    return trimmed.startsWith('http://') || trimmed.startsWith('https://');
  }, [quickInput]);

  const handlers = useMemo(
    () => ({
      text: onPressText,
      article: onPressArticle,
      pdf: onPressPdf,
      ocr: onPressOcr,
    }),
    [onPressText, onPressArticle, onPressPdf, onPressOcr]
  );

  const handleActionPress = () => {
    if (submitting) return;
    if (hasText) {
      Keyboard.dismiss();
      onSubmitQuickInput();
    } else {
      // Focuses the input so iOS/Android native Paste popover appears immediately
      quickInputRef.current?.focus();
    }
  };

  return (
    <View style={styles.root}>
      {/* When keyboard is open, collapse the 2×2 cards into a sleek 4-pill switcher so nothing overlaps */}
      {keyboardVisible ? (
        <View style={styles.compactStrip}>
          {TOOL_CARDS.map((card) => (
            <TouchableOpacity
              key={card.id}
              testID={card.testID}
              activeOpacity={0.85}
              onPress={handlers[card.id]}
              style={[
                styles.compactChip,
                {
                  backgroundColor: colors.card,
                  borderColor: isDark ? colors.border : card.accentBorder,
                },
              ]}>
              <Image source={card.image} style={styles.compactThumb} resizeMode="cover" />
              <Text numberOfLines={1} style={[styles.compactLabel, { color: colors.textPrimary }]}>
                {card.shortTitle}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : (
        /* ── 2×2 Rich Illustrated Visual Bento ── */
        <View style={styles.grid}>
          {[TOOL_CARDS.slice(0, 2), TOOL_CARDS.slice(2, 4)].map((pair, rowIdx) => (
            <View key={rowIdx} style={styles.row}>
              {pair.map((card) => (
                <TouchableOpacity
                  key={card.id}
                  testID={card.testID}
                  activeOpacity={0.84}
                  onPress={handlers[card.id]}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.card,
                      borderColor: isDark ? colors.border : card.accentBorder,
                      shadowColor: isDark ? '#000000' : card.badgeColor,
                    },
                  ]}>
                  <View style={styles.artWrap}>
                    <Image source={card.image} style={styles.artImg} resizeMode="cover" />
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: isDark ? card.badgeBgDark : card.badgeBgLight,
                          borderColor: isDark ? `${card.badgeColor}60` : card.badgeBorder,
                        },
                      ]}>
                      <Text style={[styles.badgeText, { color: card.badgeColor }]}>{card.badge}</Text>
                    </View>
                  </View>
                  <View style={styles.cardCopy}>
                    <View style={styles.cardTitleRow}>
                      <Text numberOfLines={1} style={[styles.cardTitle, { color: colors.textPrimary }]}>
                        {card.title}
                      </Text>
                      <Text style={[styles.cardChevron, { color: card.badgeColor }]}>›</Text>
                    </View>
                    <Text numberOfLines={1} style={[styles.cardSub, { color: colors.textSecondary }]}>
                      {card.subtitle}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </View>
      )}

      {/* ── Smart Quick Paste Bar (Paste pill when empty → vivid Go → when filled) ── */}
      <View
        style={[
          styles.quickBar,
          keyboardVisible && styles.quickBarExpanded,
          {
            backgroundColor: colors.card,
            borderColor: isUrlInput || keyboardVisible ? `${colors.primary}65` : colors.border,
            shadowColor: isDark ? '#000000' : colors.primary,
          },
        ]}>
        {isUrlInput ? (
          <View
            style={[
              styles.urlModeChip,
              { backgroundColor: isDark ? 'rgba(124,58,237,0.22)' : '#EDE9FE' },
            ]}>
            <Text style={[styles.urlModeChipText, { color: colors.primary }]}>URL</Text>
          </View>
        ) : (
          <Text style={[styles.quickSparkle, { color: colors.primary }]}>✦</Text>
        )}

        <TextInput
          ref={quickInputRef}
          testID="digest-quick-input"
          style={[styles.quickInput, { color: colors.textPrimary }]}
          value={quickInput}
          onChangeText={onChangeQuickInput}
          placeholder="Quick paste text or article URL…"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          blurOnSubmit
          onSubmitEditing={() => {
            Keyboard.dismiss();
            onSubmitQuickInput();
          }}
          editable={!submitting}
        />

        {hasText && !submitting && (
          <TouchableOpacity
            onPress={() => onChangeQuickInput('')}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}>
            <Text style={[styles.clearText, { color: colors.textMuted }]}>✕</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          testID="digest-quick-go-btn"
          activeOpacity={0.85}
          disabled={submitting}
          onPress={handleActionPress}
          style={[
            styles.actionBtn,
            hasText
              ? { backgroundColor: colors.primary }
              : {
                  backgroundColor: isDark ? 'rgba(124,58,237,0.22)' : '#EDE9FE',
                  borderWidth: 1,
                  borderColor: isDark ? 'rgba(167,139,250,0.45)' : '#C4B5FD',
                },
          ]}>
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text
              style={[
                styles.actionBtnText,
                { color: hasText ? '#FFFFFF' : colors.primary },
              ]}>
              {hasText ? 'Go →' : 'Paste'}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {/* ── Single Clean Trust + Starter Line ── */}
      <View style={styles.momentumRow}>
        <Text
          numberOfLines={1}
          style={[styles.momentumLeft, { color: colors.textSecondary }]}>
          {keyboardVisible
            ? isUrlInput
              ? 'Detected web article link'
              : 'Paste 100+ words or any URL'
            : totalMinutesSaved > 0
              ? `⏱ ${totalMinutesSaved} min reclaimed · ${savedCount} digest${savedCount === 1 ? '' : 's'}`
              : 'Private & fast · Saved on device'}
        </Text>
        <TouchableOpacity
          testID={keyboardVisible ? 'digest-full-editor-link' : 'digest-try-sample-link'}
          activeOpacity={0.75}
          onPress={keyboardVisible ? onPressFullEditor : onPressSample}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={[styles.momentumLink, { color: colors.primary }]}>
            {keyboardVisible ? 'Full Editor ⤢' : 'Try sample →'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 12,
  },
  grid: {
    flex: 1,
    gap: 12,
    overflow: 'hidden',
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
  },
  card: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    padding: 9,
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 4,
  },
  artWrap: {
    flex: 1,
    borderRadius: 15,
    overflow: 'hidden',
    position: 'relative',
  },
  artImg: {
    width: '100%',
    height: '100%',
  },
  badgePill: {
    position: 'absolute',
    top: 7,
    left: 7,
    paddingHorizontal: 7.5,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  badgeText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 10,
    letterSpacing: 0.1,
  },
  cardCopy: {
    paddingTop: 9,
    paddingHorizontal: 3,
    paddingBottom: 2,
    gap: 2,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  cardTitle: {
    flex: 1,
    fontFamily: FontFamily.extraBold,
    fontSize: 14,
    letterSpacing: -0.2,
  },
  cardChevron: {
    fontFamily: FontFamily.extraBold,
    fontSize: 16,
    lineHeight: 18,
  },
  cardSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
  },
  compactStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  compactChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 7,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
  compactThumb: {
    width: 24,
    height: 24,
    borderRadius: 7,
  },
  compactLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    flexShrink: 1,
  },
  quickBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: 13,
    paddingRight: 7,
    height: 52,
    gap: 8,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  quickBarExpanded: {
    height: 56,
    borderWidth: 1.4,
  },
  quickSparkle: {
    fontSize: 15,
    fontFamily: FontFamily.extraBold,
  },
  urlModeChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  urlModeChipText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 10,
  },
  quickInput: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 13,
    paddingVertical: 8,
  },
  clearText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    paddingHorizontal: 4,
  },
  actionBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 12.5,
  },
  momentumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 2,
    gap: 8,
  },
  momentumLeft: {
    flex: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
  },
  momentumLink: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
});
