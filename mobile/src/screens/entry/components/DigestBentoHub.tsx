import React, { useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  TextInput,
  TextInputInstance,
  Keyboard,
  ActivityIndicator,
  ImageSourcePropType,
} from 'react-native';
import { useAppTheme } from '../../../context/ThemeContext';
import { createDigestBentoStyles } from './DigestBentoHub.styles';

const DIGEST_ARTWORK = {
  text: require('../../../assets/images/digest/digest_text.jpg'),
  article: require('../../../assets/images/digest/digest_article.jpg'),
  pdf: require('../../../assets/images/digest/digest_pdf.jpg'),
  ocr: require('../../../assets/images/digest/digest_ocr.jpg'),
} as const;

const HIT_SLOP_8 = { top: 8, bottom: 8, left: 8, right: 8 };
const HIT_SLOP_CLEAR = { top: 8, bottom: 8, left: 6, right: 6 };

type ToolCardId = 'text' | 'article' | 'pdf' | 'ocr';

interface ToolCardSpec {
  id: ToolCardId;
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

const TOP_ROW_CARDS = TOOL_CARDS.slice(0, 2);
const BOTTOM_ROW_CARDS = TOOL_CARDS.slice(2, 4);

type BentoStyles = ReturnType<typeof createDigestBentoStyles>;

interface ToolCardProps {
  card: ToolCardSpec;
  styles: BentoStyles;
  isDark: boolean;
  darkBorderColor: string;
  onPress: () => void;
}

const DigestToolCard = React.memo<ToolCardProps>(
  ({ card, styles, isDark, darkBorderColor, onPress }) => (
    <TouchableOpacity
      testID={card.testID}
      activeOpacity={0.84}
      onPress={onPress}
      style={[
        styles.card,
        {
          borderColor: isDark ? darkBorderColor : card.accentBorder,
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
          <Text numberOfLines={1} style={styles.cardTitle}>
            {card.title}
          </Text>
          <Text style={[styles.cardChevron, { color: card.badgeColor }]}>›</Text>
        </View>
        <Text numberOfLines={1} style={styles.cardSub}>
          {card.subtitle}
        </Text>
      </View>
    </TouchableOpacity>
  )
);

const CompactToolChip = React.memo<ToolCardProps>(
  ({ card, styles, isDark, darkBorderColor, onPress }) => (
    <TouchableOpacity
      testID={card.testID}
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        styles.compactChip,
        { borderColor: isDark ? darkBorderColor : card.accentBorder },
      ]}>
      <Image source={card.image} style={styles.compactThumb} resizeMode="cover" />
      <Text numberOfLines={1} style={styles.compactLabel}>
        {card.shortTitle}
      </Text>
    </TouchableOpacity>
  )
);

export interface DigestBentoHubProps {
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

export const DigestBentoHub = React.memo<DigestBentoHubProps>(
  ({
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
    const styles = useMemo(() => createDigestBentoStyles(colors, isDark), [colors, isDark]);
    const quickInputRef = useRef<TextInputInstance>(null);

    const hasText = quickInput.trim().length > 0;
    const isUrlInput = useMemo(() => {
      const trimmed = quickInput.trim().toLowerCase();
      return trimmed.startsWith('http://') || trimmed.startsWith('https://');
    }, [quickInput]);

    const handlers = useMemo<Record<ToolCardId, () => void>>(
      () => ({
        text: onPressText,
        article: onPressArticle,
        pdf: onPressPdf,
        ocr: onPressOcr,
      }),
      [onPressText, onPressArticle, onPressPdf, onPressOcr]
    );

    const handleActionPress = useCallback(() => {
      if (submitting) return;
      if (hasText) {
        Keyboard.dismiss();
        onSubmitQuickInput();
      } else {
        // Focuses input so native OS Paste popover appears with zero extra native deps
        quickInputRef.current?.focus();
      }
    }, [submitting, hasText, onSubmitQuickInput]);

    const handleSubmitEditing = useCallback(() => {
      Keyboard.dismiss();
      onSubmitQuickInput();
    }, [onSubmitQuickInput]);

    const handleClear = useCallback(() => {
      onChangeQuickInput('');
    }, [onChangeQuickInput]);

    return (
      <View style={styles.root}>
        {keyboardVisible ? (
          <View style={styles.compactStrip}>
            {TOOL_CARDS.map((card) => (
              <CompactToolChip
                key={card.id}
                card={card}
                styles={styles}
                isDark={isDark}
                darkBorderColor={colors.border}
                onPress={handlers[card.id]}
              />
            ))}
          </View>
        ) : (
          <View style={styles.grid}>
            <View style={styles.row}>
              {TOP_ROW_CARDS.map((card) => (
                <DigestToolCard
                  key={card.id}
                  card={card}
                  styles={styles}
                  isDark={isDark}
                  darkBorderColor={colors.border}
                  onPress={handlers[card.id]}
                />
              ))}
            </View>
            <View style={styles.row}>
              {BOTTOM_ROW_CARDS.map((card) => (
                <DigestToolCard
                  key={card.id}
                  card={card}
                  styles={styles}
                  isDark={isDark}
                  darkBorderColor={colors.border}
                  onPress={handlers[card.id]}
                />
              ))}
            </View>
          </View>
        )}

        <View
          style={[
            styles.quickBar,
            (isUrlInput || keyboardVisible) && styles.quickBarFocused,
            keyboardVisible && styles.quickBarExpanded,
          ]}>
          {isUrlInput ? (
            <View style={styles.urlModeChip}>
              <Text style={styles.urlModeChipText}>URL</Text>
            </View>
          ) : (
            <Text style={styles.quickSparkle}>✦</Text>
          )}

          <TextInput
            ref={quickInputRef}
            testID="digest-quick-input"
            style={styles.quickInput}
            value={quickInput}
            onChangeText={onChangeQuickInput}
            placeholder="Quick paste text or article URL…"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            blurOnSubmit
            onSubmitEditing={handleSubmitEditing}
            editable={!submitting}
          />

          {hasText && !submitting && (
            <TouchableOpacity onPress={handleClear} hitSlop={HIT_SLOP_CLEAR}>
              <Text style={styles.clearText}>✕</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            testID="digest-quick-go-btn"
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleActionPress}
            style={[styles.actionBtn, hasText ? styles.actionBtnGo : styles.actionBtnPaste]}>
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={hasText ? styles.actionBtnTextGo : styles.actionBtnTextPaste}>
                {hasText ? 'Go →' : 'Paste'}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.momentumRow}>
          <Text numberOfLines={1} style={styles.momentumLeft}>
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
            hitSlop={HIT_SLOP_8}>
            <Text style={styles.momentumLink}>
              {keyboardVisible ? 'Full Editor ⤢' : 'Try sample →'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
);
