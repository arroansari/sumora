import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Animated,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  StatusBar,
  LayoutAnimation,
  UIManager,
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
  SUMMARY_STYLE_OPTIONS,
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
import {
  SavedTextSummaryItem,
  loadSavedSummaries,
  upsertSavedSummary,
  togglePinSummary,
  deleteSavedSummary,
} from './savedSummariesStorage';
import { createEntryHubStyles } from './EntryHubScreen.styles';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type EntryHubScreenProps = NativeStackScreenProps<RootStackParamList, 'EntryHub'>;
type RailCategoryId = SpaceType | 'TOOLS';

const TOOLS_ACCENT = '#0284C7';
const TOOLS_SOFT_LIGHT = '#E0F2FE';
const TOOLS_SOFT_DARK = 'rgba(2, 132, 199, 0.22)';

export const EntryHubScreen: React.FC<EntryHubScreenProps> = ({ navigation, route }) => {
  const { colors, isDark } = useAppTheme();
  const { activeSpace, setActiveSpace } = usePlatform();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createEntryHubStyles(colors, isDark), [colors, isDark]);

  const [selectedRail, setSelectedRail] = useState<RailCategoryId>(activeSpace);
  const [promptInput, setPromptInput] = useState<string>('');
  const [autoDetectedSpace, setAutoDetectedSpace] = useState<SpaceType | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Dedicated "Text AI" Calm NoteGPT Studio state
  const [activeInputKind, setActiveInputKind] = useState<MultiInputKind>('text');
  const [studioTab, setStudioTab] = useState<'text' | 'url' | 'more'>('text');
  const [styleMenuOpen, setStyleMenuOpen] = useState<boolean>(false);
  const [pasteTextInput, setPasteTextInput] = useState<string>('');
  const [articleUrlInput, setArticleUrlInput] = useState<string>('');
  const [summaryStyle, setSummaryStyle] = useState<TextSummaryStyle>('tldr');
  const [summaryResult, setSummaryResult] = useState<TextSummaryResult | null>(null);
  const [summaryModalVisible, setSummaryModalVisible] = useState<boolean>(false);
  const [editorModalVisible, setEditorModalVisible] = useState<boolean>(false);
  const [reloadingStyle, setReloadingStyle] = useState<boolean>(false);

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
      setStudioTab('text');
      setActiveInputKind('text');
    }
  }, [route?.params?.openDigest]);

  useEffect(() => {
    setSelectedRail((prev) => (prev === 'TOOLS' ? prev : activeSpace));
  }, [activeSpace]);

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

  const activeAccent = isToolsMode ? currentInputMeta.accentColor : currentMeta.accentColor;
  const activeSoftBg = isToolsMode
    ? isDark
      ? currentInputMeta.softBgDark
      : currentInputMeta.softBgLight
    : isDark
      ? currentMeta.softBgDark
      : currentMeta.softBgLight;

  const wordCount = useMemo(() => countWords(pasteTextInput), [pasteTextInput]);

  const wordsNeeded = Math.max(0, MIN_SUMMARY_WORDS - wordCount);
  const isTextTooShort =
    isToolsMode && studioTab === 'text' && wordCount < MIN_SUMMARY_WORDS;
  const isTextTooLong =
    isToolsMode && studioTab === 'text' && pasteTextInput.length > MAX_SUMMARY_CHARS;
  const isUrlEmpty = isToolsMode && studioTab === 'url' && !articleUrlInput.trim();
  const wordProgressPct = Math.min(100, Math.round((wordCount / MIN_SUMMARY_WORDS) * 100));
  const estMinutesSaved = useMemo(() => estimateMinutesSaved(wordCount), [wordCount]);
  const isDigestReady = isToolsMode && studioTab === 'text' && !isTextTooShort && !isTextTooLong;

  const isCtaDisabled = submitting || isTextTooShort || isTextTooLong || isUrlEmpty || (isToolsMode && studioTab === 'more');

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

  const handleSelectInputKind = useCallback((kind: MultiInputKind) => {
    if (kind === 'pdf') {
      Alert.alert('Coming Soon', 'PDF & document summarization will be available in the next update.');
      return;
    }
    if (kind === 'ocr') {
      Alert.alert('Coming Soon', 'Screenshot & photo OCR summarization will be available in the next update.');
      return;
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setActiveInputKind(kind);
  }, []);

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
    async (styleOverride?: TextSummaryStyle, isModalSwitch = false) => {
      const styleToUse = styleOverride || summaryStyle;
      const isUrlMode = activeInputKind === 'url';
      const trimmedText = pasteTextInput.trim();
      const trimmedUrl = articleUrlInput.trim();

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
        setSummaryStyle(styleToUse);
        setSummaryResult(cachedLocal);
        setViewingFromLibrary(false);
        setEditorModalVisible(false);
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
        setSavedItems(updatedList);
        setActiveSavedId(savedItem.id);
        setViewingFromLibrary(false);
        setSummaryStyle(styleToUse);
        setSummaryResult(result);
        setEditorModalVisible(false);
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

  const ctaLabel = isToolsMode
    ? activeInputKind === 'url'
      ? 'Summarize Article'
      : isTextTooLong
        ? 'Text Exceeds Limit'
        : isTextTooShort && wordCount > 0
          ? `Add ${wordsNeeded} More Word${wordsNeeded === 1 ? '' : 's'}`
          : 'Summarize Text'
    : `Open ${currentMeta.shortLabel} Feed`;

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
        <View style={[styles.body, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.introRow}>
            <Text style={styles.introHeadline}>
              {isToolsMode ? 'Turn walls of text into gold' : 'Choose your focus'}
            </Text>
            <Text style={styles.introSub}>
              {isToolsMode
                ? 'Save minutes every single time you read.'
                : 'Select one space at a time to dive right in.'}
            </Text>
          </View>

          {/* ── Active Space Focus Hero Card ── */}
          <Animated.View
            style={[
              styles.heroCard,
              {
                borderColor: `${activeAccent}45`,
                opacity: cardOpacity,
                transform: [{ translateY: cardTranslateY }],
              },
            ]}>
            {/* Clean surface in Digest mode (no harsh arc behind Expand) */}
            {!isToolsMode && (
              <>
                <View pointerEvents="none" style={[styles.ambientGlow, { backgroundColor: activeAccent }]} />
                <View
                  pointerEvents="none"
                  style={[styles.ambientGlowInner, { backgroundColor: activeAccent }]}
                />
              </>
            )}

            {isToolsMode ? (
              <View style={styles.studioContainer}>
                {/* Quiet Segmented Control + Expand */}
                <View style={styles.studioTopBar}>
                  <View style={styles.studioSeg}>
                    {(['text', 'url', 'more'] as const).map((tab) => {
                      const active = studioTab === tab;
                      const label = tab === 'text' ? 'Text' : tab === 'url' ? 'Article' : 'More';
                      return (
                        <TouchableOpacity
                          key={tab}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          testID={`studio-tab-${tab}`}
                          onPress={() => {
                            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                            setStyleMenuOpen(false);
                            setStudioTab(tab);
                            if (tab === 'text' || tab === 'url') {
                              setActiveInputKind(tab);
                            }
                          }}
                          style={[styles.studioSegBtn, active && styles.studioSegBtnActive]}>
                          <Text style={[styles.studioSegText, active && styles.studioSegTextActive]}>
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {studioTab === 'text' && (
                    <TouchableOpacity
                      testID="expand-text-editor-btn"
                      activeOpacity={0.8}
                      onPress={() => {
                        setStyleMenuOpen(false);
                        setEditorModalVisible(true);
                      }}
                      style={styles.studioExpandBtn}>
                      <Text style={styles.studioExpandText}>⤢ Expand</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Open Content Surface */}
                {studioTab === 'more' ? (
                  <View style={styles.studioMoreWrap}>
                    <Text style={styles.studioMoreLabel}>Smart Tools</Text>
                    <TouchableOpacity
                      testID="open-doc-scanner-btn"
                      activeOpacity={0.8}
                      onPress={() => navigation.navigate('DocumentScanner')}
                      style={[
                        styles.studioComingCard,
                        { borderColor: `${colors.primary}45` },
                      ]}>
                      <View>
                        <Text style={styles.studioComingTitle}>PDF &amp; Documents</Text>
                        <Text style={styles.studioComingSub}>Research papers, decks &amp; contracts</Text>
                      </View>
                      <Text style={[styles.studioSoonTag, { color: colors.primary }]}>Open →</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      testID="open-ocr-scanner-btn"
                      activeOpacity={0.8}
                      onPress={() => navigation.navigate('OcrScanner')}
                      style={[
                        styles.studioComingCard,
                        { borderColor: `${colors.primary}45` },
                      ]}>
                      <View>
                        <Text style={styles.studioComingTitle}>Photo &amp; Screenshot OCR</Text>
                        <Text style={styles.studioComingSub}>Snap book pages or whiteboards</Text>
                      </View>
                      <Text style={[styles.studioSoonTag, { color: colors.primary }]}>Open →</Text>
                    </TouchableOpacity>
                  </View>
                ) : studioTab === 'url' ? (
                  <View style={styles.studioUrlWrap}>
                    <Text style={styles.studioUrlTitle}>Summarize any web article</Text>
                    <Text style={styles.studioUrlSub}>
                      Drop a blog, news, or Substack URL to distill its key insights cleanly.
                    </Text>
                    <View style={styles.studioUrlInputRow}>
                      <TextInput
                        style={styles.studioUrlInput}
                        value={articleUrlInput}
                        onChangeText={setArticleUrlInput}
                        placeholder="https://..."
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        returnKeyType="go"
                        onSubmitEditing={handleOpenSpace}
                        editable={!submitting}
                      />
                      {articleUrlInput.length > 0 && !submitting && (
                        <TouchableOpacity
                          onPress={() => setArticleUrlInput('')}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={styles.clearBtn}>
                          <Text style={styles.clearBtnText}>✕</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ) : (
                  <View style={styles.studioEditorArea}>
                    <TextInput
                      style={styles.studioTextInput}
                      value={pasteTextInput}
                      onChangeText={(v) => {
                        if (styleMenuOpen) setStyleMenuOpen(false);
                        setPasteTextInput(v);
                      }}
                      placeholder={`Paste at least ${MIN_SUMMARY_WORDS} words — notes, emails, or long articles…`}
                      placeholderTextColor={colors.textMuted}
                      multiline
                      textAlignVertical="top"
                      editable={!submitting}
                    />
                    {pasteTextInput.length === 0 ? (
                      <View style={styles.starterRow}>
                        {DIGEST_STARTER_SAMPLES.map((sample) => (
                          <TouchableOpacity
                            key={sample.id}
                            testID={`starter-sample-${sample.id}`}
                            activeOpacity={0.8}
                            onPress={() => {
                              setStyleMenuOpen(false);
                              setPasteTextInput(sample.text);
                            }}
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
                    ) : (
                      <View style={styles.studioClearRow}>
                        <TouchableOpacity
                          onPress={() => setPasteTextInput('')}
                          hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}>
                          <Text style={styles.studioClearText}>Clear</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}

                {/* Goal-Gradient Progress Bar + Unified Bottom Toolbar */}
                {studioTab !== 'more' && (
                  <View style={styles.studioBottomGroup}>
                    {studioTab === 'text' && (
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${wordProgressPct}%`,
                              backgroundColor: isTextTooLong
                                ? colors.danger
                                : isDigestReady
                                  ? colors.success
                                  : colors.primary,
                            },
                          ]}
                        />
                      </View>
                    )}

                    <View style={styles.studioFooter}>
                      {styleMenuOpen && (
                        <View style={styles.studioStylePopover}>
                          {SUMMARY_STYLE_OPTIONS.map((opt) => {
                            const selected = opt.id === summaryStyle;
                            return (
                              <TouchableOpacity
                                key={opt.id}
                                activeOpacity={0.8}
                                onPress={() => {
                                  setSummaryStyle(opt.id);
                                  setStyleMenuOpen(false);
                                }}
                                style={[
                                  styles.studioStyleOption,
                                  selected && { backgroundColor: activeSoftBg },
                                ]}>
                                <Text
                                  style={[
                                    styles.studioStyleOptionText,
                                    selected && { color: activeAccent },
                                  ]}>
                                  {opt.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}

                      <View style={styles.studioFooterLeft}>
                        <TouchableOpacity
                          testID="studio-format-btn"
                          activeOpacity={0.8}
                          onPress={() => setStyleMenuOpen((prev) => !prev)}
                          style={styles.studioFormatBtn}>
                          <Text style={styles.studioFormatBtnText}>
                            {SUMMARY_STYLE_OPTIONS.find((s) => s.id === summaryStyle)?.label || 'TL;DR'}
                          </Text>
                          <Text style={styles.studioFormatCaret}>⌄</Text>
                        </TouchableOpacity>

                        <Text
                          numberOfLines={1}
                          style={[
                            styles.studioWordHint,
                            studioTab === 'text' && isTextTooLong
                              ? { color: colors.danger }
                              : isDigestReady
                                ? { color: colors.success, fontFamily: FontFamily.bold }
                                : studioTab === 'text' && isTextTooShort && wordCount > 0
                                  ? { color: colors.primary }
                                  : null,
                          ]}>
                          {studioTab === 'url'
                            ? articleUrlInput.trim()
                              ? 'Ready'
                              : 'Paste URL'
                            : isTextTooLong
                              ? 'Too long'
                              : isDigestReady
                                ? `~${Math.max(1, estMinutesSaved)}m → 20s`
                                : `${wordCount} / ${MIN_SUMMARY_WORDS} words`}
                        </Text>
                      </View>

                      <TouchableOpacity
                        activeOpacity={0.86}
                        disabled={isCtaDisabled}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: isCtaDisabled }}
                        accessibilityLabel="Summarize"
                        testID="entry-hub-cta"
                        onPress={() => {
                          setStyleMenuOpen(false);
                          handleOpenSpace();
                        }}
                        style={[
                          styles.studioSubmitBtnVivid,
                          {
                            backgroundColor: colors.primary,
                            shadowColor: colors.primary,
                          },
                          isCtaDisabled && styles.studioSubmitBtnDisabled,
                        ]}>
                        {submitting ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.studioSubmitBtnVividText}>Summarize →</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            ) : (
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
            )}

            {!isToolsMode && (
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
            )}
          </Animated.View>

          {/* ── Bottom 5-Icon Category Rail (4 Spaces + More AI Tools) ── */}
          <View style={styles.railSection}>
            <Text style={styles.railLabel}>Select a category</Text>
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
                    onPress={() => handleSelectRail(space.id)}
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
                        onPress={() => handleSelectRail('TOOLS')}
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
        </View>
      </KeyboardAvoidingView>

      {/* ── Expandable Full-Screen Text Editor Sheet ── */}
      <TextEditorModal
        visible={editorModalVisible}
        value={pasteTextInput}
        onChangeText={setPasteTextInput}
        stylePreset={summaryStyle}
        onChangeStyle={setSummaryStyle}
        submitting={submitting}
        onSummarize={() => runTextOrUrlSummary()}
        onClose={() => setEditorModalVisible(false)}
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
