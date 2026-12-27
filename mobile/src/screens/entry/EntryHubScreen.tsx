import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
  Platform,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppTheme } from '../../context/ThemeContext';
import { FontFamily } from '../../theme/typography';
import { usePlatform } from '../../context/PlatformContext';
import { videosApi, aiApi, TextSummaryResult, TextSummaryStyle } from '../../services/api';
import { SpaceIcon } from '../../components/atoms/SpaceIcon';
import { RootStackParamList } from '../../types/navigation.types';
import { SpaceType } from '../../types/models.types';
import {
  ENTRY_SPACES,
  MULTI_INPUT_OPTIONS,
  DIGEST_STARTER_SAMPLES,
  MIN_SUMMARY_WORDS,
  MAX_SUMMARY_CHARS,
  MultiInputKind,
  countWords,
  estimateMinutesSaved,
  getEntrySpaceMeta,
  detectSpaceFromInput,
} from './spaceCatalog';
import { TextSummaryModal } from './components/TextSummaryModal';
import { TextEditorModal } from './components/TextEditorModal';
import { ArticleUrlModal } from './components/ArticleUrlModal';
import { DigestBentoHub } from './components/DigestBentoHub';
import {
  SavedTextSummaryItem,
  loadSavedSummaries,
  upsertSavedSummary,
  togglePinSummary,
  deleteSavedSummary,
} from './savedSummariesStorage';
import { createEntryHubStyles } from './EntryHubScreen.styles';

type EntryHubScreenProps = NativeStackScreenProps<RootStackParamList, 'EntryHub'>;
type RailCategoryId = SpaceType | 'TOOLS';

const TOOLS_ACCENT = '#6D4AFF';
const TOOLS_SOFT_LIGHT = '#EDE9FE';
const TOOLS_SOFT_DARK = 'rgba(109, 74, 255, 0.22)';

export const EntryHubScreen: React.FC<EntryHubScreenProps> = ({ navigation, route }) => {
  const { colors, isDark } = useAppTheme();
  const { activeSpace, setActiveSpace } = usePlatform();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createEntryHubStyles(colors, isDark), [colors, isDark]);

  const [selectedRail, setSelectedRail] = useState<RailCategoryId>(activeSpace);
  const [promptInput, setPromptInput] = useState<string>('');
  const [autoDetectedSpace, setAutoDetectedSpace] = useState<SpaceType | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Dedicated "Digest" AI Reading Studio state
  const [activeInputKind, setActiveInputKind] = useState<MultiInputKind>('text');
  const [quickDigestInput, setQuickDigestInput] = useState<string>('');
  const [pasteTextInput, setPasteTextInput] = useState<string>('');
  const [articleUrlInput, setArticleUrlInput] = useState<string>('');
  const [summaryStyle, setSummaryStyle] = useState<TextSummaryStyle>('tldr');
  const [summaryResult, setSummaryResult] = useState<TextSummaryResult | null>(null);
  const [summaryModalVisible, setSummaryModalVisible] = useState<boolean>(false);
  const [editorModalVisible, setEditorModalVisible] = useState<boolean>(false);
  const [articleModalVisible, setArticleModalVisible] = useState<boolean>(false);
  const [reloadingStyle, setReloadingStyle] = useState<boolean>(false);
  const [keyboardVisible, setKeyboardVisible] = useState<boolean>(false);

  // Saved Text AI Library state
  const [savedItems, setSavedItems] = useState<SavedTextSummaryItem[]>([]);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [viewingFromLibrary, setViewingFromLibrary] = useState<boolean>(false);

  const cardOpacity = useRef(new Animated.Value(1)).current;
  const cardTranslateY = useRef(new Animated.Value(0)).current;
  // In-session cache so toggling TL;DR ↔ Bullets ↔ Actions ↔ ELI5 is 0ms instant
  const styleResultCacheRef = useRef<Map<string, TextSummaryResult>>(new Map());

  useEffect(() => {
    if (route?.params?.openDigest) {
      setSelectedRail('TOOLS');
      setActiveInputKind('text');
    }
  }, [route?.params?.openDigest]);

  useEffect(() => {
    setSelectedRail((prev) => (prev === 'TOOLS' ? prev : activeSpace));
  }, [activeSpace]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSavedSummaries().then(setSavedItems).catch(() => {});
    }, [])
  );

  const isToolsMode = selectedRail === 'TOOLS';
  const currentMeta = useMemo(
    () => getEntrySpaceMeta(isToolsMode ? activeSpace : selectedRail),
    [isToolsMode, activeSpace, selectedRail]
  );
  const currentInputMeta = useMemo(
    () => MULTI_INPUT_OPTIONS.find((opt) => opt.id === activeInputKind) || MULTI_INPUT_OPTIONS[0],
    [activeInputKind]
  );

  const activeAccent = isToolsMode ? TOOLS_ACCENT : currentMeta.accentColor;
  const activeSoftBg = isToolsMode
    ? isDark
      ? TOOLS_SOFT_DARK
      : TOOLS_SOFT_LIGHT
    : isDark
      ? currentMeta.softBgDark
      : currentMeta.softBgLight;

  const totalMinutesSaved = useMemo(
    () =>
      savedItems.reduce((sum, item) => sum + estimateMinutesSaved(item.wordCount || 0), 0),
    [savedItems]
  );

  const isCtaDisabled = submitting;

  const animateFocusTransition = useCallback(() => {
    cardOpacity.setValue(0.35);
    cardTranslateY.setValue(8);
    Animated.parallel([
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 210,
        useNativeDriver: true,
      }),
      Animated.spring(cardTranslateY, {
        toValue: 0,
        speed: 22,
        bounciness: 4,
        useNativeDriver: true,
      }),
    ]).start();
  }, [cardOpacity, cardTranslateY]);

  const handleSelectRail = useCallback(
    (category: RailCategoryId) => {
      if (category === selectedRail) return;
      setSelectedRail(category);
      setAutoDetectedSpace(null);
      animateFocusTransition();
    },
    [selectedRail, animateFocusTransition]
  );

  const handlePromptChange = useCallback(
    (value: string) => {
      setPromptInput(value);
      const detected = detectSpaceFromInput(value);
      setAutoDetectedSpace(detected);
      if (detected && detected !== selectedRail) {
        setSelectedRail(detected);
        animateFocusTransition();
      }
    },
    [selectedRail, animateFocusTransition]
  );

  const runTextOrUrlSummary = useCallback(
    async (
      styleOverride?: TextSummaryStyle,
      isModalSwitch = false,
      kindOverride?: 'text' | 'url',
      valueOverride?: string
    ) => {
      const styleToUse = styleOverride || summaryStyle;
      const isUrlMode = kindOverride ? kindOverride === 'url' : activeInputKind === 'url';
      const trimmedText = (kindOverride === 'text' && valueOverride !== undefined
        ? valueOverride
        : pasteTextInput
      ).trim();
      const trimmedUrl = (kindOverride === 'url' && valueOverride !== undefined
        ? valueOverride
        : articleUrlInput
      ).trim();

      if (isUrlMode && !trimmedUrl) {
        Alert.alert('Missing Article URL', 'Please paste a web article link starting with https://');
        return;
      }
      if (!isUrlMode) {
        const count = countWords(trimmedText);
        if (count < MIN_SUMMARY_WORDS) {
          Alert.alert(
            'Add a bit more text',
            `Please paste at least ${MIN_SUMMARY_WORDS} words to generate a meaningful summary (currently ${count} ${count === 1 ? 'word' : 'words'}).`
          );
          return;
        }
        if (trimmedText.length > MAX_SUMMARY_CHARS) {
          Alert.alert(
            'Text Too Long',
            `Please keep pasted text under ${MAX_SUMMARY_CHARS.toLocaleString()} characters.`
          );
          return;
        }
      }

      const sourcePayload = isUrlMode ? trimmedUrl : trimmedText;
      const sessionKey = `${isUrlMode ? 'url' : 'text'}:${styleToUse}:${sourcePayload.length}:${sourcePayload.slice(0, 64)}:${sourcePayload.slice(-64)}`;
      const cachedLocal = styleResultCacheRef.current.get(sessionKey);
      if (cachedLocal) {
        setActiveInputKind(isUrlMode ? 'url' : 'text');
        setSummaryStyle(styleToUse);
        setSummaryResult(cachedLocal);
        setViewingFromLibrary(false);
        setEditorModalVisible(false);
        setArticleModalVisible(false);
        setSummaryModalVisible(true);
        return;
      }

      if (isModalSwitch) {
        setReloadingStyle(true);
      } else {
        setSubmitting(true);
      }

      try {
        const result = await aiApi.summarizeText(
          isUrlMode ? { url: trimmedUrl, style: styleToUse } : { text: trimmedText, style: styleToUse }
        );
        if (result.provider !== 'extractive-fallback') {
          if (styleResultCacheRef.current.size >= 16) {
            styleResultCacheRef.current.clear();
          }
          styleResultCacheRef.current.set(sessionKey, result);
        }
        const { items: updatedList, savedItem } = await upsertSavedSummary(
          result,
          isModalSwitch && activeSavedId ? activeSavedId : undefined
        );
        setActiveInputKind(isUrlMode ? 'url' : 'text');
        setSavedItems(updatedList);
        setActiveSavedId(savedItem.id);
        setViewingFromLibrary(false);
        setSummaryStyle(styleToUse);
        setSummaryResult(result);
        setEditorModalVisible(false);
        setArticleModalVisible(false);
        setQuickDigestInput('');
        setSummaryModalVisible(true);
      } catch (err: any) {
        Alert.alert('Summary Failed', err?.message || 'Could not summarize that input. Please try again.');
      } finally {
        setSubmitting(false);
        setReloadingStyle(false);
      }
    },
    [activeInputKind, articleUrlInput, pasteTextInput, summaryStyle, activeSavedId]
  );

  const handleQuickDigestSubmit = useCallback(() => {
    const trimmed = quickDigestInput.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('http://') || lower.startsWith('https://')) {
      setActiveInputKind('url');
      setArticleUrlInput(trimmed);
      runTextOrUrlSummary(summaryStyle, false, 'url', trimmed);
      return;
    }
    setActiveInputKind('text');
    setPasteTextInput(trimmed);
    if (countWords(trimmed) >= MIN_SUMMARY_WORDS) {
      runTextOrUrlSummary(summaryStyle, false, 'text', trimmed);
    } else {
      setQuickDigestInput('');
      setEditorModalVisible(true);
    }
  }, [quickDigestInput, summaryStyle, runTextOrUrlSummary]);

  const handleTogglePinSaved = useCallback(async (id: string) => {
    const next = await togglePinSummary(id);
    setSavedItems(next);
  }, []);

  const handleDeleteSaved = useCallback((id: string) => {
    Alert.alert('Delete Summary?', 'This saved summary will be removed from your library.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const next = await deleteSavedSummary(id);
          setSavedItems(next);
          setSummaryModalVisible(false);
          setActiveSavedId(null);
        },
      },
    ]);
  }, []);

  const handleSubmitSpaceLink = useCallback(async () => {
    const trimmed = promptInput.trim();
    if (!trimmed || isToolsMode) return;
    const targetSpace = detectSpaceFromInput(trimmed) || selectedRail;

    if (targetSpace === 'YOUTUBE' && (trimmed.includes('youtube.com') || trimmed.includes('youtu.be'))) {
      setSubmitting(true);
      try {
        const imported = await videosApi.importByUrl(trimmed);
        setActiveSpace('YOUTUBE');
        setPromptInput('');
        setAutoDetectedSpace(null);
        navigation.navigate('SummaryDetail', {
          videoId: imported.videoId,
          videoTitle: imported.title,
          channelName: imported.channelName,
          thumbnailUrl: imported.thumbnailUrl,
          publishedAt: imported.publishedAt,
          summary: imported.summary ?? undefined,
        });
      } catch {
        Alert.alert('Import Failed', 'Please verify the YouTube URL is valid and try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setActiveSpace(targetSpace);
    setPromptInput('');
    setAutoDetectedSpace(null);
    navigation.navigate('MainTabs');
  }, [promptInput, isToolsMode, selectedRail, setActiveSpace, navigation]);

  const handleOpenSpace = useCallback(async () => {
    if (isToolsMode) {
      await runTextOrUrlSummary();
      return;
    }
    setActiveSpace(selectedRail);
    setPromptInput('');
    setAutoDetectedSpace(null);
    navigation.navigate('MainTabs');
  }, [isToolsMode, runTextOrUrlSummary, selectedRail, setActiveSpace, navigation]);

  const ctaLabel = `Open ${currentMeta.shortLabel} Feed`;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* ── Minimal Brand Header ── */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>S</Text>
          </View>
          <Text style={styles.brandName}>Sumora</Text>
        </View>

        {isToolsMode ? (
          <TouchableOpacity
            testID="open-saved-library-btn"
            activeOpacity={0.82}
            onPress={() => navigation.navigate('SavedSummaries')}
            style={[
              styles.headerBadgePill,
              {
                backgroundColor: activeSoftBg,
                borderColor: `${activeAccent}65`,
              },
            ]}>
            <Text style={[styles.headerBadgeText, { color: activeAccent }]}>
              Saved ({savedItems.length})
            </Text>
          </TouchableOpacity>
        ) : (
          <View
            style={[
              styles.headerBadgePill,
              {
                backgroundColor: activeSoftBg,
                borderColor: `${activeAccent}40`,
              },
            ]}>
            <Text style={[styles.headerBadgeText, { color: activeAccent }]}>
              {currentMeta.badge}
            </Text>
          </View>
        )}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View
          style={[
            styles.body,
            { paddingBottom: keyboardVisible ? 10 : Math.max(insets.bottom, 16) },
          ]}>
          {/* ── Top 5-Icon Category Rail (always visible at eye level) ── */}
          <View style={styles.railSection}>
            <View style={styles.railRowCompact}>
              {ENTRY_SPACES.map((space) => {
                const isSelected = selectedRail === space.id;
                const spaceTile = (
                  <TouchableOpacity
                    key={space.id}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={space.title}
                    onPress={() => {
                      Keyboard.dismiss();
                      handleSelectRail(space.id);
                    }}
                    style={[
                      styles.railItemCompact,
                      isSelected && [
                        styles.railItemActive,
                        {
                          borderColor: space.accentColor,
                          shadowColor: space.accentColor,
                        },
                      ],
                    ]}>
                    <SpaceIcon space={space.id} size={34} />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.railItemLabelCompact,
                        { color: isSelected ? space.accentColor : colors.textSecondary },
                      ]}>
                      {space.shortLabel}
                    </Text>
                  </TouchableOpacity>
                );

                if (space.id === 'YOUTUBE') {
                  return (
                    <React.Fragment key="youtube-and-tools">
                      {spaceTile}
                      <TouchableOpacity
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isToolsMode }}
                        accessibilityLabel="Digest"
                        testID="rail-tools-btn"
                        onPress={() => {
                          Keyboard.dismiss();
                          handleSelectRail('TOOLS');
                        }}
                        style={[
                          styles.railItemCompact,
                          isToolsMode && [
                            styles.railItemActive,
                            {
                              borderColor: TOOLS_ACCENT,
                              shadowColor: TOOLS_ACCENT,
                            },
                          ],
                        ]}>
                        <View
                          style={[
                            styles.toolsRailIcon,
                            { backgroundColor: isDark ? TOOLS_SOFT_DARK : TOOLS_SOFT_LIGHT },
                          ]}>
                          <Text style={styles.toolsRailIconGlyph}>✦</Text>
                        </View>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.railItemLabelCompact,
                            { color: isToolsMode ? TOOLS_ACCENT : colors.textSecondary },
                          ]}>
                          Digest
                        </Text>
                      </TouchableOpacity>
                    </React.Fragment>
                  );
                }
                return spaceTile;
              })}
            </View>
          </View>

          <View style={styles.introRow}>
            <Text style={styles.introHeadline}>
              {isToolsMode ? 'AI Reading Studio' : 'Choose your focus'}
            </Text>
            {!keyboardVisible && (
              <Text style={styles.introSub}>
                {isToolsMode
                  ? 'Pick what you want to summarize right now.'
                  : 'Select one space at a time to dive right in.'}
              </Text>
            )}
          </View>

          {/* ── Active Space Focus Hero Card / Digest 2×2 Visual Bento ── */}
          {isToolsMode ? (
            <Animated.View
              style={[
                styles.flex,
                {
                  opacity: cardOpacity,
                  transform: [{ translateY: cardTranslateY }],
                },
              ]}>
              <DigestBentoHub
                quickInput={quickDigestInput}
                onChangeQuickInput={setQuickDigestInput}
                onSubmitQuickInput={handleQuickDigestSubmit}
                submitting={submitting}
                savedCount={savedItems.length}
                totalMinutesSaved={totalMinutesSaved}
                keyboardVisible={keyboardVisible}
                onPressText={() => {
                  Keyboard.dismiss();
                  setActiveInputKind('text');
                  setEditorModalVisible(true);
                }}
                onPressArticle={() => {
                  Keyboard.dismiss();
                  setActiveInputKind('url');
                  setArticleModalVisible(true);
                }}
                onPressPdf={() => {
                  Keyboard.dismiss();
                  navigation.navigate('DocumentScanner');
                }}
                onPressOcr={() => {
                  Keyboard.dismiss();
                  navigation.navigate('OcrScanner');
                }}
                onPressSample={() => {
                  Keyboard.dismiss();
                  setActiveInputKind('text');
                  setPasteTextInput(DIGEST_STARTER_SAMPLES[0].text);
                  setEditorModalVisible(true);
                }}
                onPressFullEditor={() => {
                  Keyboard.dismiss();
                  setActiveInputKind('text');
                  setPasteTextInput(quickDigestInput);
                  setQuickDigestInput('');
                  setEditorModalVisible(true);
                }}
              />
            </Animated.View>
          ) : (
            <Animated.View
              style={[
                styles.heroCard,
                {
                  borderColor: `${activeAccent}45`,
                  opacity: cardOpacity,
                  transform: [{ translateY: cardTranslateY }],
                },
              ]}>
              <View pointerEvents="none" style={[styles.ambientGlow, { backgroundColor: activeAccent }]} />
              <View
                pointerEvents="none"
                style={[styles.ambientGlowInner, { backgroundColor: activeAccent }]}
              />

              <View style={styles.heroTopSection}>
                <View style={styles.heroIconRow}>
                  <SpaceIcon space={currentMeta.id} size={56} />
                  <View style={[styles.heroPill, { backgroundColor: activeSoftBg }]}>
                    <Text style={[styles.heroPillText, { color: activeAccent }]}>
                      {currentMeta.shortLabel}
                    </Text>
                  </View>
                </View>

                <View style={styles.heroTitleBlock}>
                  <Text style={styles.heroTitle}>{currentMeta.title}</Text>
                  <Text style={styles.heroTagline}>{currentMeta.tagline}</Text>
                </View>

                <View style={styles.bulletList}>
                  {currentMeta.bullets.map((bullet) => (
                    <View key={bullet} style={styles.bulletRow}>
                      <View style={[styles.bulletCheck, { backgroundColor: activeSoftBg }]}>
                        <Text style={[styles.bulletCheckText, { color: activeAccent }]}>✓</Text>
                      </View>
                      <Text style={styles.bulletText}>{bullet}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={styles.heroBottomSection}>
                <View style={styles.promptInputWrap}>
                  <Text style={[styles.promptSparkle, { color: activeAccent }]}>✦</Text>
                  <TextInput
                    style={styles.promptInput}
                    value={promptInput}
                    onChangeText={handlePromptChange}
                    placeholder={
                      currentMeta.id === 'YOUTUBE'
                        ? 'Paste video link to summarize…'
                        : currentMeta.placeholder
                    }
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="go"
                    onSubmitEditing={handleSubmitSpaceLink}
                    editable={!submitting}
                  />
                  {promptInput.length > 0 && !submitting && (
                    <TouchableOpacity
                      onPress={() => {
                        setPromptInput('');
                        setAutoDetectedSpace(null);
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={styles.clearBtn}>
                      <Text style={styles.clearBtnText}>✕</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    testID="submit-space-link-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Summarize pasted link"
                    disabled={!promptInput.trim() || submitting}
                    onPress={handleSubmitSpaceLink}
                    activeOpacity={0.85}
                    style={[
                      styles.inlineSubmitBtn,
                      { backgroundColor: activeAccent },
                      (!promptInput.trim() || submitting) && styles.inlineSubmitBtnDisabled,
                    ]}>
                    {submitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.inlineSubmitArrow}>↑</Text>
                    )}
                  </TouchableOpacity>
                </View>

                {autoDetectedSpace && (
                  <Text style={[styles.detectedHint, { color: activeAccent }]}>
                    Auto-detected {getEntrySpaceMeta(autoDetectedSpace).shortLabel} link
                  </Text>
                )}

                <View style={styles.orDividerRow}>
                  <View style={styles.orDividerLine} />
                  <Text style={styles.orDividerText}>or browse directly</Text>
                  <View style={styles.orDividerLine} />
                </View>

                <TouchableOpacity
                  activeOpacity={0.86}
                  disabled={isCtaDisabled}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isCtaDisabled }}
                  accessibilityLabel={ctaLabel}
                  testID="entry-hub-cta"
                  onPress={handleOpenSpace}
                  style={[
                    styles.ctaButton,
                    {
                      backgroundColor: activeAccent,
                      shadowColor: activeAccent,
                    },
                    isCtaDisabled && styles.ctaButtonDisabled,
                  ]}>
                  {submitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.ctaText}>{ctaLabel}</Text>
                      <Text style={styles.ctaArrow}>→</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}
        </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

      {/* ── Expandable Full-Screen Text Editor Sheet ── */}
      <TextEditorModal
        visible={editorModalVisible}
        value={pasteTextInput}
        onChangeText={setPasteTextInput}
        stylePreset={summaryStyle}
        onChangeStyle={setSummaryStyle}
        submitting={submitting}
        onSummarize={() => runTextOrUrlSummary(summaryStyle, false, 'text')}
        onClose={() => setEditorModalVisible(false)}
      />

      {/* ── Focused Web Article URL Sheet ── */}
      <ArticleUrlModal
        visible={articleModalVisible}
        value={articleUrlInput}
        onChangeText={setArticleUrlInput}
        stylePreset={summaryStyle}
        onChangeStyle={setSummaryStyle}
        submitting={submitting}
        onSummarize={() => runTextOrUrlSummary(summaryStyle, false, 'url')}
        onClose={() => setArticleModalVisible(false)}
      />

      {/* ── Text / Article Summary Output Sheet ── */}
      <TextSummaryModal
        visible={summaryModalVisible}
        result={summaryResult}
        activeStyle={summaryStyle}
        loadingStyle={reloadingStyle}
        allowRestyle={!viewingFromLibrary}
        savedBadge={Boolean(activeSavedId)}
        isPinned={Boolean(activeSavedId && savedItems.find((it) => it.id === activeSavedId)?.pinned)}
        onTogglePin={activeSavedId ? () => handleTogglePinSaved(activeSavedId) : undefined}
        onDelete={activeSavedId ? () => handleDeleteSaved(activeSavedId) : undefined}
        onChangeStyle={(nextStyle) => {
          if (nextStyle === summaryStyle) return;
          runTextOrUrlSummary(nextStyle, true);
        }}
        onClose={() => setSummaryModalVisible(false)}
      />
    </View>
  );
};
