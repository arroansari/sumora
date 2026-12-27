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
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { usePlatform } from '../../context/PlatformContext';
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
import { createEntryHubStyles } from './EntryHubScreen.styles';

type EntryHubScreenProps = NativeStackScreenProps<RootStackParamList, 'EntryHub'>;

const MAX_SESSION_STYLE_CACHE = 16;

interface FeedTileProps {
  space: (typeof ENTRY_SPACES)[number];
  styles: ReturnType<typeof createEntryHubStyles>;
  onSelect: (space: SpaceType) => void;
}

const FeedTile = React.memo<FeedTileProps>(({ space, styles, onSelect }) => (
  <TouchableOpacity
    testID={`feed-tile-${space.id.toLowerCase()}`}
    activeOpacity={0.82}
    accessibilityRole="button"
    accessibilityLabel={space.title}
    onPress={() => onSelect(space.id)}
    style={styles.feedTile}>
    <SpaceIcon space={space.id} size={38} />
    <Text numberOfLines={1} style={styles.feedTileLabel}>
      {space.shortLabel}
    </Text>
  </TouchableOpacity>
));

export const EntryHubScreen: React.FC<EntryHubScreenProps> = ({ navigation }) => {
  const { colors, isDark } = useAppTheme();
  const { user, logout } = useAuth();
  const { setActiveSpace } = usePlatform();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createEntryHubStyles(colors, isDark), [colors, isDark]);

  const [quickDigestInput, setQuickDigestInput] = useState<string>('');
  const [activeInputKind, setActiveInputKind] = useState<'text' | 'url'>('text');
  const [pasteTextInput, setPasteTextInput] = useState<string>('');
  const [articleUrlInput, setArticleUrlInput] = useState<string>('');
  const [summaryStyle, setSummaryStyle] = useState<TextSummaryStyle>('tldr');
  const [summaryResult, setSummaryResult] = useState<TextSummaryResult | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [reloadingStyle, setReloadingStyle] = useState<boolean>(false);
  const [keyboardVisible, setKeyboardVisible] = useState<boolean>(false);

  const [editorModalVisible, setEditorModalVisible] = useState<boolean>(false);
  const [articleModalVisible, setArticleModalVisible] = useState<boolean>(false);
  const [summaryModalVisible, setSummaryModalVisible] = useState<boolean>(false);
  const [accountModalVisible, setAccountModalVisible] = useState<boolean>(false);

  const [savedItems, setSavedItems] = useState<SavedTextSummaryItem[]>([]);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);

  const styleResultCacheRef = useRef<Map<string, TextSummaryResult>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const cache = styleResultCacheRef.current;
    return () => {
      mountedRef.current = false;
      cache.clear();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSavedSummaries()
        .then((items) => {
          if (mountedRef.current) setSavedItems(items);
        })
        .catch(() => {});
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

  const userInitial = useMemo(() => (user?.email?.trim()?.[0] || 'S').toUpperCase(), [user?.email]);

  const activeIsPinned = useMemo(
    () => Boolean(activeSavedId && savedItems.some((it) => it.id === activeSavedId && it.pinned)),
    [activeSavedId, savedItems]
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
        if (!mountedRef.current) return;
        if (result.provider !== 'extractive-fallback') {
          if (styleResultCacheRef.current.size >= MAX_SESSION_STYLE_CACHE) {
            styleResultCacheRef.current.clear();
          }
          styleResultCacheRef.current.set(sessionKey, result);
        }
        const { items: updatedList, savedItem } = await upsertSavedSummary(
          result,
          isModalSwitch && activeSavedId ? activeSavedId : undefined
        );
        if (!mountedRef.current) return;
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
        if (mountedRef.current) {
          Alert.alert(
            'Summary Failed',
            err?.message || 'Could not summarize that input. Please try again.'
          );
        }
      } finally {
        if (mountedRef.current) {
          setSubmitting(false);
          setReloadingStyle(false);
        }
      }
    },
    [activeInputKind, articleUrlInput, pasteTextInput, summaryStyle, activeSavedId]
  );

  // Stable callbacks prevent DigestBentoHub & memoized modals from re-rendering unnecessarily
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

  const handleOpenTextEditor = useCallback(() => {
    Keyboard.dismiss();
    setActiveInputKind('text');
    setEditorModalVisible(true);
  }, []);

  const handleOpenArticleModal = useCallback(() => {
    Keyboard.dismiss();
    setActiveInputKind('url');
    setArticleModalVisible(true);
  }, []);

  const handleOpenPdfScanner = useCallback(() => {
    Keyboard.dismiss();
    navigation.navigate('DocumentScanner');
  }, [navigation]);

  const handleOpenOcrScanner = useCallback(() => {
    Keyboard.dismiss();
    navigation.navigate('OcrScanner');
  }, [navigation]);

  const handleTrySample = useCallback(() => {
    Keyboard.dismiss();
    setActiveInputKind('text');
    setPasteTextInput(DIGEST_STARTER_SAMPLES[0].text);
    setEditorModalVisible(true);
  }, []);

  const handleOpenFullEditorFromQuick = useCallback(() => {
    Keyboard.dismiss();
    setActiveInputKind('text');
    setPasteTextInput(quickDigestInput);
    setQuickDigestInput('');
    setEditorModalVisible(true);
  }, [quickDigestInput]);

  const handleOpenSaved = useCallback(() => {
    Keyboard.dismiss();
    navigation.navigate('SavedSummaries');
  }, [navigation]);

  const handleOpenAccount = useCallback(() => {
    Keyboard.dismiss();
    setAccountModalVisible(true);
  }, []);

  const handleCloseAccount = useCallback(() => {
    setAccountModalVisible(false);
  }, []);

  const handleOpenProfile = useCallback(() => {
    navigation.navigate('MainTabs', { screen: 'Profile' } as any);
  }, [navigation]);

  const handleOpenFeed = useCallback(
    (space: SpaceType) => {
      Keyboard.dismiss();
      setActiveSpace(space);
      navigation.navigate('MainTabs');
    },
    [setActiveSpace, navigation]
  );

  const handleCloseEditor = useCallback(() => setEditorModalVisible(false), []);
  const handleCloseArticle = useCallback(() => setArticleModalVisible(false), []);
  const handleCloseSummary = useCallback(() => setSummaryModalVisible(false), []);

  const handleSummarizeFromEditor = useCallback(() => {
    runTextOrUrlSummary(summaryStyle, false, 'text');
  }, [runTextOrUrlSummary, summaryStyle]);

  const handleSummarizeFromArticle = useCallback(() => {
    runTextOrUrlSummary(summaryStyle, false, 'url');
  }, [runTextOrUrlSummary, summaryStyle]);

  const handleChangeSummaryStyle = useCallback(
    (nextStyle: TextSummaryStyle) => {
      if (nextStyle === summaryStyle) return;
      runTextOrUrlSummary(nextStyle, true);
    },
    [summaryStyle, runTextOrUrlSummary]
  );

  const handleTogglePinSaved = useCallback(async () => {
    if (!activeSavedId) return;
    const next = await togglePinSummary(activeSavedId);
    if (mountedRef.current) setSavedItems(next);
  }, [activeSavedId]);

  const handleDeleteSaved = useCallback(() => {
    if (!activeSavedId) return;
    Alert.alert('Delete Summary?', 'This saved summary will be removed from your library.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const next = await deleteSavedSummary(activeSavedId);
          if (!mountedRef.current) return;
          setSavedItems(next);
          setSummaryModalVisible(false);
          setActiveSavedId(null);
        },
      },
    ]);
  }, [activeSavedId]);

  const containerStyle = useMemo(
    () => [styles.container, { paddingTop: insets.top }],
    [styles.container, insets.top]
  );

  const bodyStyle = useMemo(
    () => [styles.body, { paddingBottom: keyboardVisible ? 10 : Math.max(insets.bottom, 16) }],
    [styles.body, keyboardVisible, insets.bottom]
  );

  return (
    <View style={containerStyle}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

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
            onPress={handleOpenSaved}
            style={styles.savedPill}>
            <Text style={styles.savedPillText}>Saved ({savedItems.length})</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="entry-hub-avatar-btn"
            accessibilityRole="button"
            accessibilityLabel="Account and Log Out"
            activeOpacity={0.82}
            onPress={handleOpenAccount}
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
          <View style={bodyStyle}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>AI Summarizers</Text>
              <Text style={styles.sectionHint}>Instant</Text>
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
                onPressText={handleOpenTextEditor}
                onPressArticle={handleOpenArticleModal}
                onPressPdf={handleOpenPdfScanner}
                onPressOcr={handleOpenOcrScanner}
                onPressSample={handleTrySample}
                onPressFullEditor={handleOpenFullEditorFromQuick}
              />
            </View>

            {!keyboardVisible && (
              <View style={styles.feedsSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionLabel}>Explore Feeds</Text>
                  <Text style={styles.sectionSubHint}>Follow &amp; browse</Text>
                </View>

                <View style={styles.feedsRow}>
                  {ENTRY_SPACES.map((space) => (
                    <FeedTile
                      key={space.id}
                      space={space}
                      styles={styles}
                      onSelect={handleOpenFeed}
                    />
                  ))}
                </View>
              </View>
            )}
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

      <AccountQuickModal
        visible={accountModalVisible}
        email={user?.email}
        savedCount={savedItems.length}
        onClose={handleCloseAccount}
        onOpenSaved={handleOpenSaved}
        onOpenProfile={handleOpenProfile}
        onLogout={logout}
      />

      <TextEditorModal
        visible={editorModalVisible}
        value={pasteTextInput}
        onChangeText={setPasteTextInput}
        stylePreset={summaryStyle}
        onChangeStyle={setSummaryStyle}
        submitting={submitting}
        onSummarize={handleSummarizeFromEditor}
        onClose={handleCloseEditor}
      />

      <ArticleUrlModal
        visible={articleModalVisible}
        value={articleUrlInput}
        onChangeText={setArticleUrlInput}
        stylePreset={summaryStyle}
        onChangeStyle={setSummaryStyle}
        submitting={submitting}
        onSummarize={handleSummarizeFromArticle}
        onClose={handleCloseArticle}
      />

      <TextSummaryModal
        visible={summaryModalVisible}
        result={summaryResult}
        activeStyle={summaryStyle}
        loadingStyle={reloadingStyle}
        allowRestyle
        savedBadge={Boolean(activeSavedId)}
        isPinned={activeIsPinned}
        onTogglePin={activeSavedId ? handleTogglePinSaved : undefined}
        onDelete={activeSavedId ? handleDeleteSaved : undefined}
        onChangeStyle={handleChangeSummaryStyle}
        onClose={handleCloseSummary}
      />
    </View>
  );
};
