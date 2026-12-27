import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
  StatusBar,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppTheme } from '../../context/ThemeContext';
import { FontFamily } from '../../theme/typography';
import { aiApi, TextSummaryResult, TextSummaryStyle } from '../../services/api';
import { RootStackParamList } from '../../types/navigation.types';
import {
  SUMMARY_STYLE_OPTIONS,
  MIN_SUMMARY_WORDS,
  countWords,
} from './spaceCatalog';
import {
  SelectedOcrImage,
  MAX_LOCAL_OCR_PAGES,
  MAX_CLOUD_OCR_PAGES,
  OCR_LANGUAGE_OPTIONS,
  createSampleOcrPage,
  pickOcrImages,
} from './ocrImageAdapter';
import {
  isOnDeviceOcrAvailable,
  getOnDeviceOcrEngineLabel,
  extractTextOnDevice,
  OnDeviceOcrResult,
} from './onDeviceOcr';
import { upsertSavedSummary, togglePinSummary, deleteSavedSummary } from './savedSummariesStorage';
import { TextSummaryModal } from './components/TextSummaryModal';
import { TextEditorModal } from './components/TextEditorModal';

type Props = NativeStackScreenProps<RootStackParamList, 'OcrScanner'>;
type OcrEngineMode = 'on-device' | 'cloud';

const MAX_OCR_CACHE_ENTRIES = 8;

interface PageThumbCardProps {
  page: SelectedOcrImage;
  index: number;
  brand: string;
  colors: any;
  onRemove: (id: string) => void;
}

const PageThumbCard = React.memo<PageThumbCardProps>(({ page, index, brand, colors, onRemove }) => (
  <View
    style={[
      styles.pageCard,
      { backgroundColor: colors.card, borderColor: colors.border },
    ]}>
    {page.uri ? (
      <Image source={{ uri: page.uri }} style={styles.pageThumb} resizeMode="cover" />
    ) : (
      <View style={styles.sampleThumb}>
        <Text style={[styles.pageTag, { color: brand }]}>Page {index + 1}</Text>
        <View style={styles.sampleLines}>
          <View style={[styles.sampleLine, { backgroundColor: colors.surfaceSubtle }]} />
          <View style={[styles.sampleLineShort, { backgroundColor: colors.surfaceSubtle }]} />
          <View style={[styles.sampleLine, { backgroundColor: colors.surfaceSubtle }]} />
        </View>
        <Text numberOfLines={1} style={[styles.pageName, { color: colors.textSecondary }]}>
          {page.label}
        </Text>
      </View>
    )}
    <TouchableOpacity
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      onPress={() => onRemove(page.id)}
      style={styles.removeBadge}>
      <Text style={styles.removeBadgeText}>✕</Text>
    </TouchableOpacity>
  </View>
));

export const OcrScannerScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, isDark, accentTheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const brand = colors.primary;
  const brandSoft = isDark ? 'rgba(139, 108, 255, 0.20)' : '#EDE9FF';
  const emeraldSoft = isDark ? 'rgba(16, 185, 129, 0.16)' : '#E6F8F1';

  const localOcrAvailable = useMemo(() => isOnDeviceOcrAvailable(), []);
  const localEngineLabel = useMemo(() => getOnDeviceOcrEngineLabel(), []);

  const [engineMode, setEngineMode] = useState<OcrEngineMode>(
    localOcrAvailable ? 'on-device' : 'cloud'
  );
  const [pages, setPages] = useState<SelectedOcrImage[]>([]);
  const [language, setLanguage] = useState<string>('Auto');
  const [stylePreset, setStylePreset] = useState<TextSummaryStyle>('tldr');
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanStage, setScanStage] = useState<1 | 2 | 3>(1);
  const [scanModeActive, setScanModeActive] = useState<OcrEngineMode>(
    localOcrAvailable ? 'on-device' : 'cloud'
  );

  const [result, setResult] = useState<TextSummaryResult | null>(null);
  const [summaryVisible, setSummaryVisible] = useState<boolean>(false);
  const [reloadingStyle, setReloadingStyle] = useState<boolean>(false);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [isPinned, setIsPinned] = useState<boolean>(false);

  // Editable extracted OCR text modal state
  const [editorVisible, setEditorVisible] = useState<boolean>(false);
  const [editorText, setEditorText] = useState<string>('');
  const [editorSubmitting, setEditorSubmitting] = useState<boolean>(false);

  // Cache OCR outputs per style + keep last extracted on-device text to avoid re-scanning
  const ocrCacheRef = useRef<Map<string, TextSummaryResult>>(new Map());
  const localExtractRef = useRef<{ key: string; data: OnDeviceOcrResult } | null>(null);
  const stageTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const mountedRef = useRef(true);

  const maxPages = engineMode === 'on-device' ? MAX_LOCAL_OCR_PAGES : MAX_CLOUD_OCR_PAGES;

  const clearStageTimers = useCallback(() => {
    for (let i = 0; i < stageTimersRef.current.length; i++) {
      clearTimeout(stageTimersRef.current[i]);
    }
    stageTimersRef.current = [];
  }, []);

  const invalidateBatchCaches = useCallback(() => {
    ocrCacheRef.current.clear();
    localExtractRef.current = null;
  }, []);

  React.useEffect(() => {
    mountedRef.current = true;
    const cacheMap = ocrCacheRef.current;
    return () => {
      mountedRef.current = false;
      clearStageTimers();
      cacheMap.clear();
    };
  }, [clearStageTimers]);

  const remainingSlots = Math.max(0, maxPages - pages.length);
  const canScan = pages.length > 0 && !scanning;
  const hasRealUrisOnly = useMemo(
    () => pages.length > 0 && pages.every((p) => Boolean(p.uri) && !p.isSample),
    [pages]
  );

  const handleEngineSwitch = useCallback(
    (next: OcrEngineMode) => {
      if (next === 'on-device' && !localOcrAvailable) {
        Alert.alert(
          'Rebuild Required',
          `On-device OCR (${localEngineLabel}) requires a fresh native build. Falling back to AI Vision for now.`
        );
        return;
      }
      if (next === 'cloud' && pages.length > MAX_CLOUD_OCR_PAGES) {
        Alert.alert(
          `AI Vision Limit (${MAX_CLOUD_OCR_PAGES} pages)`,
          `Remove extra pages to use AI Vision, or keep all ${pages.length} pages with free On-Device OCR.`
        );
        return;
      }
      setEngineMode(next);
    },
    [localOcrAvailable, localEngineLabel, pages.length]
  );

  const handlePick = useCallback(
    async (source: 'camera' | 'gallery') => {
      if (remainingSlots <= 0) {
        Alert.alert('Page Limit Reached', `You can scan up to ${maxPages} pages in this mode.`);
        return;
      }
      // Keep base64 when total pages stay within cloud fallback cap to save RAM on large batches
      const includeBase64 = engineMode === 'cloud' || pages.length < MAX_CLOUD_OCR_PAGES;
      const outcome = await pickOcrImages(source, remainingSlots, { includeBase64 });
      if (outcome.status === 'picked') {
        invalidateBatchCaches();
        setPages((prev) => [...prev, ...outcome.images].slice(0, maxPages));
      } else if (outcome.status === 'unavailable') {
        Alert.alert('Native Picker Setup Needed', outcome.reason);
      }
    },
    [remainingSlots, maxPages, engineMode, pages.length, invalidateBatchCaches]
  );

  const handleAddSample = useCallback(() => {
    if (remainingSlots <= 0) {
      Alert.alert('Page Limit Reached', `You can scan up to ${maxPages} pages in this mode.`);
      return;
    }
    invalidateBatchCaches();
    setPages((prev) => [...prev, createSampleOcrPage(prev.length + 1)]);
  }, [remainingSlots, maxPages, invalidateBatchCaches]);

  const handleRemovePage = useCallback(
    (id: string) => {
      invalidateBatchCaches();
      setPages((prev) => prev.filter((p) => p.id !== id));
    },
    [invalidateBatchCaches]
  );

  const handleClear = useCallback(() => {
    invalidateBatchCaches();
    setPages([]);
  }, [invalidateBatchCaches]);

  const saveAndShowResult = useCallback(
    async (
      res: TextSummaryResult,
      cacheKey: string,
      styleToUse: TextSummaryStyle,
      isModalSwitch: boolean
    ) => {
      if (!mountedRef.current) return;
      if (ocrCacheRef.current.size >= MAX_OCR_CACHE_ENTRIES) {
        ocrCacheRef.current.clear();
      }
      ocrCacheRef.current.set(cacheKey, res);
      const { savedItem } = await upsertSavedSummary(
        res,
        isModalSwitch && activeSavedId ? activeSavedId : undefined
      );
      if (!mountedRef.current) return;
      setActiveSavedId(savedItem.id);
      setIsPinned(savedItem.pinned);
      setStylePreset(styleToUse);
      setResult(res);
      setSummaryVisible(true);
    },
    [activeSavedId]
  );

  const runCloudOcr = useCallback(
    async (styleToUse: TextSummaryStyle, isModalSwitch: boolean, cacheKey: string) => {
      const cloudPages = pages.slice(0, MAX_CLOUD_OCR_PAGES);
      const missingBase64 = cloudPages.some((p) => !p.base64);
      if (missingBase64) {
        throw new Error(
          'Re-select up to 5 photos in AI Vision mode to upload them for cloud OCR.'
        );
      }

      setScanModeActive('cloud');
      if (!isModalSwitch) {
        setScanStage(1);
        stageTimersRef.current = [
          setTimeout(() => {
            if (mountedRef.current) setScanStage(2);
          }, 450),
          setTimeout(() => {
            if (mountedRef.current) setScanStage(3);
          }, 1600),
        ];
      }

      const res = await aiApi.ocrSummarize({
        images: cloudPages.map((p) => ({ base64: p.base64!, mimeType: p.mimeType })),
        style: styleToUse,
        language,
      });
      await saveAndShowResult(res, cacheKey, styleToUse, isModalSwitch);
    },
    [pages, language, saveAndShowResult]
  );

  const runOcr = useCallback(
    async (
      styleOverride?: TextSummaryStyle,
      isModalSwitch = false,
      forceMode?: OcrEngineMode
    ) => {
      if (pages.length === 0) return;
      const styleToUse = styleOverride || stylePreset;
      const effectiveMode: OcrEngineMode =
        forceMode ?? (engineMode === 'on-device' && localOcrAvailable && hasRealUrisOnly ? 'on-device' : 'cloud');
      const batchKey = `${language}:${pages.map((p) => p.id).join(',')}`;
      const cacheKey = `${effectiveMode}:${styleToUse}:${batchKey}`;

      const cached = ocrCacheRef.current.get(cacheKey);
      if (cached) {
        setStylePreset(styleToUse);
        setResult(cached);
        setSummaryVisible(true);
        return;
      }

      clearStageTimers();
      setScanModeActive(effectiveMode);
      if (isModalSwitch) {
        setReloadingStyle(true);
      } else {
        setScanning(true);
        setScanStage(1);
      }

      try {
        if (effectiveMode === 'on-device') {
          let extracted =
            localExtractRef.current?.key === batchKey ? localExtractRef.current.data : null;

          if (!extracted) {
            setScanStage(2);
            const uris = pages.map((p) => p.uri!).filter(Boolean);
            const localRes = await extractTextOnDevice(uris, language);
            if (!mountedRef.current) return;
            if (!localRes) {
              // Native module unexpectedly absent — fall back seamlessly to cloud OCR
              await runCloudOcr(styleToUse, isModalSwitch, cacheKey);
              return;
            }
            extracted = localRes;
            localExtractRef.current = { key: batchKey, data: localRes };
          }

          const wordCount = countWords(extracted.text);
          const canCloudFallback =
            pages.length <= MAX_CLOUD_OCR_PAGES && pages.every((p) => Boolean(p.base64));

          if (wordCount === 0) {
            if (canCloudFallback) {
              Alert.alert(
                'No Clear Text Detected',
                `${localEngineLabel} couldn’t read printed text from these image(s). Try Gemini Vision for handwriting or diagrams?`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Use AI Vision',
                    onPress: () => runOcr(styleToUse, isModalSwitch, 'cloud'),
                  },
                ]
              );
            } else {
              Alert.alert(
                'No Text Detected',
                'Try sharper, brighter photos or switch to AI Vision (up to 5 pages).'
              );
            }
            return;
          }

          if (wordCount < MIN_SUMMARY_WORDS) {
            const buttons: Array<{ text: string; style?: 'cancel' | 'default'; onPress?: () => void }> = [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Edit Text',
                onPress: () => {
                  setEditorText(extracted!.text);
                  setEditorVisible(true);
                },
              },
            ];
            if (canCloudFallback) {
              buttons.push({
                text: 'Use AI Vision',
                onPress: () => runOcr(styleToUse, isModalSwitch, 'cloud'),
              });
            }
            Alert.alert(
              `Found ${wordCount} Words`,
              `On-device OCR extracted ${wordCount} words (${MIN_SUMMARY_WORDS} min for AI Digest). Edit/add notes or use AI Vision for direct image summary.`,
              buttons
            );
            return;
          }

          setScanStage(3);
          const summaryRes = await aiApi.summarizeText({
            text: extracted.text,
            style: styleToUse,
          });
          if (!mountedRef.current) return;

          const merged: TextSummaryResult = {
            ...summaryRes,
            sourceType: 'ocr',
            extractedText: extracted.text,
            confidence: extracted.confidence,
            pageCount: pages.length,
            provider: `${summaryRes.provider} + ${localEngineLabel}`,
          };
          await saveAndShowResult(merged, cacheKey, styleToUse, isModalSwitch);
        } else {
          await runCloudOcr(styleToUse, isModalSwitch, cacheKey);
        }
      } catch (err: any) {
        if (mountedRef.current) {
          Alert.alert(
            'OCR Failed',
            err?.message || 'Could not extract text from these image(s). Try clearer photos.'
          );
        }
      } finally {
        clearStageTimers();
        if (mountedRef.current) {
          setScanning(false);
          setReloadingStyle(false);
        }
      }
    },
    [
      pages,
      stylePreset,
      engineMode,
      localOcrAvailable,
      hasRealUrisOnly,
      language,
      localEngineLabel,
      clearStageTimers,
      saveAndShowResult,
      runCloudOcr,
    ]
  );

  const handleEditExtractedText = useCallback((text: string) => {
    setSummaryVisible(false);
    setEditorText(text);
    setEditorVisible(true);
  }, []);

  const handleSummarizeEditedText = useCallback(async () => {
    const trimmed = editorText.trim();
    if (!trimmed) return;
    setEditorSubmitting(true);
    try {
      const summaryRes = await aiApi.summarizeText({
        text: trimmed,
        style: stylePreset,
      });
      if (!mountedRef.current) return;
      const merged: TextSummaryResult = {
        ...summaryRes,
        sourceType: 'ocr',
        extractedText: trimmed,
        confidence: localExtractRef.current?.data.confidence ?? result?.confidence,
        pageCount: pages.length || result?.pageCount || 1,
      };
      const { savedItem } = await upsertSavedSummary(merged);
      if (!mountedRef.current) return;
      setEditorVisible(false);
      setActiveSavedId(savedItem.id);
      setIsPinned(savedItem.pinned);
      setResult(merged);
      setSummaryVisible(true);
    } catch (err: any) {
      if (mountedRef.current) {
        Alert.alert('Summarize Failed', err?.message || 'Could not summarize edited OCR text.');
      }
    } finally {
      if (mountedRef.current) setEditorSubmitting(false);
    }
  }, [editorText, stylePreset, pages.length, result?.confidence, result?.pageCount]);

  const handleTogglePin = useCallback(async () => {
    if (!activeSavedId) return;
    const next = await togglePinSummary(activeSavedId);
    const updated = next.find((it) => it.id === activeSavedId);
    setIsPinned(Boolean(updated?.pinned));
  }, [activeSavedId]);

  const handleDelete = useCallback(() => {
    if (!activeSavedId) return;
    Alert.alert('Delete Summary?', 'This OCR summary will be removed from your library.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteSavedSummary(activeSavedId);
          setActiveSavedId(null);
          setSummaryVisible(false);
        },
      },
    ]);
  }, [activeSavedId]);

  const stageLabel = useMemo(() => {
    if (scanStage === 1) return 'Preparing images…';
    if (scanStage === 2) {
      return scanModeActive === 'on-device'
        ? `Reading locally with ${localEngineLabel}…`
        : 'Extracting text with Gemini Vision…';
    }
    return `Building ${SUMMARY_STYLE_OPTIONS.find((s) => s.id === stylePreset)?.label || 'TL;DR'} summary…`;
  }, [scanStage, scanModeActive, localEngineLabel, stylePreset]);

  const headerSubtitle = useMemo(() => {
    if (scanning) {
      return scanModeActive === 'on-device' ? localEngineLabel : 'Gemini Vision';
    }
    return `${pages.length} / ${maxPages} pages · ${engineMode === 'on-device' ? localEngineLabel : 'Cloud'}`;
  }, [scanning, scanModeActive, localEngineLabel, pages.length, maxPages, engineMode]);

  return (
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
          testID="ocr-back-btn"
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.headerPillBtn}>
          <Text style={styles.headerPillText}>← Back</Text>
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Photo &amp; OCR</Text>
          <Text style={styles.headerSub}>{headerSubtitle}</Text>
        </View>

        <TouchableOpacity
          disabled={pages.length === 0 || scanning}
          onPress={handleClear}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={[styles.headerClearBtn, pages.length === 0 && styles.headerClearDisabled]}>
          <Text style={styles.headerClearText}>Clear</Text>
        </TouchableOpacity>
      </View>

      {scanning ? (
        <View style={styles.scanningWrap}>
          <View style={[styles.scanGlyphBox, { backgroundColor: brandSoft }]}>
            <ActivityIndicator size="large" color={brand} />
          </View>
          <Text style={[styles.scanTitle, { color: colors.textPrimary }]}>
            Reading {pages.length} page{pages.length === 1 ? '' : 's'}…
          </Text>
          <Text style={[styles.scanSub, { color: colors.textSecondary }]}>{stageLabel}</Text>

          <View style={[styles.stageCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {[
              { step: 1, label: 'Preparing images' },
              {
                step: 2,
                label:
                  scanModeActive === 'on-device'
                    ? `On-device OCR (${localEngineLabel})`
                    : 'Gemini Vision OCR',
              },
              { step: 3, label: 'Building AI summary' },
            ].map((row) => {
              const done = scanStage > row.step;
              const active = scanStage === row.step;
              return (
                <View key={row.step} style={styles.stageRow}>
                  <Text
                    style={[
                      styles.stageLabel,
                      { color: done || active ? colors.textPrimary : colors.textMuted },
                    ]}>
                    {row.step}. {row.label}
                  </Text>
                  <Text
                    style={[
                      styles.stageStatus,
                      {
                        color: done ? colors.success : active ? brand : colors.textMuted,
                      },
                    ]}>
                    {done ? '✓ Done' : active ? 'Running…' : 'Waiting'}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={[styles.body, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}>
            {/* Engine Switcher: Free On-Device OCR vs Gemini Vision Fallback */}
            <View
              style={[
                styles.engineBar,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <TouchableOpacity
                testID="ocr-engine-local-btn"
                activeOpacity={0.85}
                onPress={() => handleEngineSwitch('on-device')}
                style={[
                  styles.engineOption,
                  engineMode === 'on-device' && { backgroundColor: emeraldSoft, borderColor: colors.success },
                ]}>
                <Text
                  style={[
                    styles.engineTitle,
                    { color: engineMode === 'on-device' ? colors.success : colors.textSecondary },
                  ]}>
                  On-Device · Free
                </Text>
                <Text style={[styles.engineSub, { color: colors.textMuted }]}>
                  {localOcrAvailable ? `${localEngineLabel} · up to ${MAX_LOCAL_OCR_PAGES}p` : 'Rebuild needed'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="ocr-engine-cloud-btn"
                activeOpacity={0.85}
                onPress={() => handleEngineSwitch('cloud')}
                style={[
                  styles.engineOption,
                  engineMode === 'cloud' && { backgroundColor: brandSoft, borderColor: brand },
                ]}>
                <Text
                  style={[
                    styles.engineTitle,
                    { color: engineMode === 'cloud' ? brand : colors.textSecondary },
                  ]}>
                  AI Vision
                </Text>
                <Text style={[styles.engineSub, { color: colors.textMuted }]}>
                  Handwriting · up to {MAX_CLOUD_OCR_PAGES}p
                </Text>
              </TouchableOpacity>
            </View>

            {/* Capture / Gallery Actions */}
            <View style={styles.captureGrid}>
              <TouchableOpacity
                testID="ocr-camera-btn"
                activeOpacity={0.85}
                onPress={() => handlePick('camera')}
                style={[styles.captureCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.captureIcon, { backgroundColor: brandSoft }]}>
                  <Text style={[styles.captureIconText, { color: brand }]}>◎</Text>
                </View>
                <Text style={[styles.captureTitle, { color: colors.textPrimary }]}>Take Photo</Text>
                <Text style={[styles.captureSub, { color: colors.textMuted }]}>Books &amp; whiteboards</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="ocr-gallery-btn"
                activeOpacity={0.85}
                onPress={() => handlePick('gallery')}
                style={[styles.captureCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.captureIcon, { backgroundColor: emeraldSoft }]}>
                  <Text style={[styles.captureIconText, { color: colors.success }]}>⊞</Text>
                </View>
                <Text style={[styles.captureTitle, { color: colors.textPrimary }]}>Pick Photos</Text>
                <Text style={[styles.captureSub, { color: colors.textMuted }]}>Screenshots &amp; slides</Text>
              </TouchableOpacity>
            </View>

            {/* Multi-Page Queue */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Selected Pages ({pages.length}/{maxPages})
                </Text>
                <TouchableOpacity
                  testID="ocr-add-sample-btn"
                  onPress={handleAddSample}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={[styles.sampleLink, { color: brand }]}>+ Try Sample Page</Text>
                </TouchableOpacity>
              </View>

              {pages.length === 0 ? (
                <View
                  style={[
                    styles.emptyQueue,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}>
                  <Text style={[styles.emptyQueueTitle, { color: colors.textPrimary }]}>
                    No pages queued yet
                  </Text>
                  <Text style={[styles.emptyQueueSub, { color: colors.textSecondary }]}>
                    {engineMode === 'on-device'
                      ? `Extract text locally with ${localEngineLabel} (free & offline, up to ${maxPages} pages), then send only the text to AI.`
                      : `Send up to ${maxPages} photos directly to Gemini Vision for handwriting or complex tables.`}
                  </Text>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.pageStrip}>
                  {pages.map((page, index) => (
                    <PageThumbCard
                      key={page.id}
                      page={page}
                      index={index}
                      brand={brand}
                      colors={colors}
                      onRemove={handleRemovePage}
                    />
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Language Hint */}
            <View style={styles.sectionBlock}>
              <Text style={[styles.labelUpper, { color: colors.textMuted }]}>Text Language</Text>
              <View style={styles.chipRow}>
                {OCR_LANGUAGE_OPTIONS.map((lang) => {
                  const active = language === lang;
                  return (
                    <TouchableOpacity
                      key={lang}
                      activeOpacity={0.8}
                      onPress={() => {
                        localExtractRef.current = null;
                        setLanguage(lang);
                      }}
                      style={[
                        styles.langChip,
                        {
                          backgroundColor: active ? brandSoft : colors.card,
                          borderColor: active ? brand : colors.border,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.langChipText,
                          { color: active ? brand : colors.textSecondary },
                        ]}>
                        {lang}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Summary Format */}
            <View style={styles.sectionBlock}>
              <Text style={[styles.labelUpper, { color: colors.textMuted }]}>Summary Format</Text>
              <View style={styles.formatRow}>
                {SUMMARY_STYLE_OPTIONS.map((opt) => {
                  const active = stylePreset === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      activeOpacity={0.8}
                      onPress={() => setStylePreset(opt.id)}
                      style={[
                        styles.formatChip,
                        {
                          backgroundColor: active ? brandSoft : colors.card,
                          borderColor: active ? brand : colors.border,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.formatChipText,
                          { color: active ? brand : colors.textSecondary },
                        ]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <TouchableOpacity
            testID="ocr-submit-btn"
            activeOpacity={0.86}
            disabled={!canScan}
            onPress={() => runOcr()}
            style={[
              styles.ctaBtn,
              { backgroundColor: brand, shadowColor: brand },
              !canScan && styles.ctaDisabled,
            ]}>
            <Text style={styles.ctaText}>
              {pages.length === 0
                ? 'Add a Photo to Scan'
                : `Extract & Summarize (${pages.length}) →`}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <TextSummaryModal
        visible={summaryVisible}
        result={result}
        activeStyle={stylePreset}
        loadingStyle={reloadingStyle}
        savedBadge={Boolean(activeSavedId)}
        isPinned={isPinned}
        onTogglePin={activeSavedId ? handleTogglePin : undefined}
        onDelete={activeSavedId ? handleDelete : undefined}
        onEditExtractedText={handleEditExtractedText}
        onChangeStyle={(nextStyle) => {
          if (nextStyle === stylePreset) return;
          runOcr(nextStyle, true);
        }}
        onClose={() => setSummaryVisible(false)}
      />

      <TextEditorModal
        visible={editorVisible}
        value={editorText}
        onChangeText={setEditorText}
        stylePreset={stylePreset}
        onChangeStyle={setStylePreset}
        submitting={editorSubmitting}
        onSummarize={handleSummarizeEditedText}
        onClose={() => setEditorVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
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
  headerClearDisabled: { opacity: 0.45 },
  headerClearText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  body: {
    flex: 1,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
    gap: 12,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 12,
    gap: 16,
  },
  engineBar: {
    flexDirection: 'row',
    borderRadius: 16,
    borderWidth: 1,
    padding: 4,
    gap: 6,
  },
  engineOption: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  engineTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 12.5,
  },
  engineSub: {
    fontFamily: FontFamily.medium,
    fontSize: 10.5,
    marginTop: 1,
  },
  captureGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  captureCard: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 18,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 6,
  },
  captureIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  captureIconText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 20,
  },
  captureTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 14,
  },
  captureSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
  },
  sectionBlock: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 14,
  },
  sampleLink: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
  emptyQueue: {
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  emptyQueueTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 13.5,
  },
  emptyQueueSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  pageStrip: {
    gap: 10,
    paddingVertical: 4,
    paddingRight: 8,
  },
  pageCard: {
    width: 104,
    height: 124,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'visible',
    position: 'relative',
  },
  pageThumb: {
    width: '100%',
    height: '100%',
    borderRadius: 17,
  },
  sampleThumb: {
    flex: 1,
    padding: 10,
    justifyContent: 'space-between',
  },
  pageTag: {
    fontFamily: FontFamily.extraBold,
    fontSize: 10.5,
  },
  sampleLines: { gap: 5 },
  sampleLine: { height: 6, width: '100%', borderRadius: 3 },
  sampleLineShort: { height: 6, width: '68%', borderRadius: 3 },
  pageName: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
  },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  removeBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontFamily: FontFamily.extraBold,
  },
  labelUpper: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  langChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  langChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  formatRow: {
    flexDirection: 'row',
    gap: 8,
  },
  formatChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  formatChipText: {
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
  ctaDisabled: { opacity: 0.45 },
  ctaText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  scanningWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 14,
  },
  scanGlyphBox: {
    width: 78,
    height: 78,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 20,
    letterSpacing: -0.3,
  },
  scanSub: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
  },
  stageCard: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    marginTop: 8,
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stageLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
  },
  stageStatus: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
});
