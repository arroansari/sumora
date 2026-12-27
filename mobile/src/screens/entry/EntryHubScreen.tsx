import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Keyboard,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
  Platform,
  Alert,
  StatusBar,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { usePlatform } from '../../context/PlatformContext';
import { FontFamily } from '../../theme/typography';
import { aiApi, TextSummaryResult, TextSummaryStyle } from '../../services/api';
import { SpaceIcon } from '../../components/atoms/SpaceIcon';
import { RootStackParamList } from '../../types/navigation.types';
import { SpaceType } from '../../types/models.types';
import {
  ENTRY_SPACES,
  DIGEST_STARTER_SAMPLES,
  MIN_SUMMARY_WORDS,
  MAX_SUMMARY_CHARS,
  countWords,
  estimateMinutesSaved,
} from './spaceCatalog';
import { DigestBentoHub } from './components/DigestBentoHub';
import { TextSummaryModal } from './components/TextSummaryModal';
import { TextEditorModal } from './components/TextEditorModal';
import { ArticleUrlModal } from './components/ArticleUrlModal';
import { AccountQuickModal } from './components/AccountQuickModal';
import {
  SavedTextSummaryItem,
  loadSavedSummaries,
  upsertSavedSummary,
  togglePinSummary,
  deleteSavedSummary,
} from './savedSummariesStorage';

type EntryHubScreenProps = NativeStackScreenProps<RootStackParamList, 'EntryHub'>;

export const EntryHubScreen: React.FC<EntryHubScreenProps> = ({ navigation }) => {
  const { colors, isDark } = useAppTheme();
  const { user, logout } = useAuth();
  const { setActiveSpace } = usePlatform();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [quickDigestInput, setQuickDigestInput] = useState<string>('');
  const [activeInputKind, setActiveInputKind] = useState<'text' | 'url'>('text');
  const [pasteTextInput, setPasteTextInput] = useState<string>('');
  const [articleUrlInput, setArticleUrlInput] = useState<string>('');
  const [summaryStyle, setSummaryStyle] = useState<TextSummaryStyle>('tldr');
  const [summaryResult, setSummaryResult] = useState<TextSummaryResult | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [reloadingStyle, setReloadingStyle] = useState<boolean>(false);
  const [keyboardVisible, setKeyboardVisible] = useState<boolean>(false);

  // Modals
  const [editorModalVisible, setEditorModalVisible] = useState<boolean>(false);
  const [articleModalVisible, setArticleModalVisible] = useState<boolean>(false);
  const [summaryModalVisible, setSummaryModalVisible] = useState<boolean>(false);
  const [accountModalVisible, setAccountModalVisible] = useState<boolean>(false);

  // Saved Library state
  const [savedItems, setSavedItems] = useState<SavedTextSummaryItem[]>([]);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);

  const styleResultCacheRef = useRef<Map<string, TextSummaryResult>>(new Map());

  useFocusEffect(
    useCallback(() => {
      loadSavedSummaries().then(setSavedItems).catch(() => {});
    }, [])
  );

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

  const totalMinutesSaved = useMemo(
    () => savedItems.reduce((sum, item) => sum + estimateMinutesSaved(item.wordCount || 0), 0),
    [savedItems]
  );

  const userInitial = (user?.email?.trim()?.[0] || 'S').toUpperCase();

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

  const handleOpenFeed = useCallback(
    (space: SpaceType) => {
      Keyboard.dismiss();
      setActiveSpace(space);
      navigation.navigate('MainTabs');
    },
    [setActiveSpace, navigation]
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

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* ── Unified Brand Header (Saved + 1-Tap Account/Logout Avatar) ── */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>S</Text>
          </View>
          <Text style={styles.brandName}>Sumora</Text>
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            testID="open-saved-library-btn"
            activeOpacity={0.82}
            onPress={() => {
              Keyboard.dismiss();
              navigation.navigate('SavedSummaries');
            }}
            style={[
              styles.savedPill,
              {
                backgroundColor: isDark ? 'rgba(109, 74, 255, 0.22)' : '#EDE9FE',
                borderColor: isDark ? 'rgba(167, 139, 250, 0.45)' : '#C4B5FD',
              },
            ]}>
            <Text style={[styles.savedPillText, { color: colors.primary }]}>
              Saved ({savedItems.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="entry-hub-avatar-btn"
            accessibilityRole="button"
            accessibilityLabel="Account and Log Out"
            activeOpacity={0.82}
            onPress={() => {
              Keyboard.dismiss();
              setAccountModalVisible(true);
            }}
            style={styles.avatarBtn}>
            <Text style={styles.avatarText}>{userInitial}</Text>
          </TouchableOpacity>
        </View>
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
            {/* ── Section 1: Instant AI Summarizers (Exact 2×2 Artwork & Icons) ── */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>AI Summarizers</Text>
              <Text style={[styles.sectionHint, { color: colors.primary }]}>Instant</Text>
            </View>

            <View style={styles.bentoWrap}>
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
            </View>

            {/* ── Section 2: Explore Feeds (Exact 4 SpaceIcons, hidden while typing) ── */}
            {!keyboardVisible && (
              <View style={styles.feedsSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionLabel}>Explore Feeds</Text>
                  <Text style={styles.sectionSubHint}>Follow &amp; browse</Text>
                </View>

                <View style={styles.feedsRow}>
                  {ENTRY_SPACES.map((space) => (
                    <TouchableOpacity
                      key={space.id}
                      testID={`feed-tile-${space.id.toLowerCase()}`}
                      activeOpacity={0.82}
                      accessibilityRole="button"
                      accessibilityLabel={space.title}
                      onPress={() => handleOpenFeed(space.id)}
                      style={styles.feedTile}>
                      <SpaceIcon space={space.id} size={38} />
                      <Text numberOfLines={1} style={styles.feedTileLabel}>
                        {space.shortLabel}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

      {/* ── Quick Account & Logout Sheet ── */}
      <AccountQuickModal
        visible={accountModalVisible}
        email={user?.email}
        savedCount={savedItems.length}
        onClose={() => setAccountModalVisible(false)}
        onOpenSaved={() => navigation.navigate('SavedSummaries')}
        onOpenProfile={() => navigation.navigate('MainTabs', { screen: 'Profile' } as any)}
        onLogout={logout}
      />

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
        allowRestyle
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

const createStyles = (colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 8,
      paddingBottom: 12,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
    },
    brandMark: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.28,
      shadowRadius: 8,
      elevation: 4,
    },
    brandMarkText: {
      fontFamily: FontFamily.extraBold,
      fontSize: 16,
      color: '#FFFFFF',
      includeFontPadding: false,
    },
    brandName: {
      fontFamily: FontFamily.extraBold,
      fontSize: 18,
      color: colors.textPrimary,
      letterSpacing: -0.3,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    savedPill: {
      paddingHorizontal: 12,
      paddingVertical: 6.5,
      borderRadius: 999,
      borderWidth: 1,
    },
    savedPillText: {
      fontFamily: FontFamily.bold,
      fontSize: 11.5,
      letterSpacing: 0.1,
    },
    avatarBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: isDark ? 'rgba(255,255,255,0.22)' : '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.28,
      shadowRadius: 6,
      elevation: 3,
    },
    avatarText: {
      fontFamily: FontFamily.extraBold,
      fontSize: 13.5,
      color: '#FFFFFF',
      includeFontPadding: false,
    },
    body: {
      flex: 1,
      paddingHorizontal: 18,
      gap: 10,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
    },
    sectionLabel: {
      fontFamily: FontFamily.extraBold,
      fontSize: 11.5,
      letterSpacing: 0.7,
      textTransform: 'uppercase',
      color: colors.textMuted,
    },
    sectionHint: {
      fontFamily: FontFamily.bold,
      fontSize: 11.5,
    },
    sectionSubHint: {
      fontFamily: FontFamily.semiBold,
      fontSize: 11.5,
      color: colors.textMuted,
    },
    bentoWrap: {
      flex: 1,
      minHeight: 0,
    },
    feedsSection: {
      gap: 9,
      paddingTop: 4,
    },
    feedsRow: {
      flexDirection: 'row',
      gap: 9,
    },
    feedTile: {
      flex: 1,
      backgroundColor: colors.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 11,
      paddingHorizontal: 4,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      shadowColor: isDark ? '#000000' : colors.primary,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: isDark ? 0.35 : 0.07,
      shadowRadius: 12,
      elevation: 2,
    },
    feedTileLabel: {
      fontFamily: FontFamily.bold,
      fontSize: 11.5,
      color: colors.textPrimary,
      letterSpacing: -0.1,
    },
  });
