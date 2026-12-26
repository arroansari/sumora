import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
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
import { aiApi, DocFocusMode, TextSummaryResult, TextSummaryStyle } from '../../services/api';
import { RootStackParamList } from '../../types/navigation.types';
import { SUMMARY_STYLE_OPTIONS } from './spaceCatalog';
import {
  SelectedDocument,
  DOC_FOCUS_OPTIONS,
  DOC_SUPPORTED_EXTS,
  createSampleDocument,
  formatFileSize,
  getDocExtensionLabel,
  pickDocumentFromNative,
} from './documentPickerAdapter';
import { upsertSavedSummary, togglePinSummary, deleteSavedSummary } from './savedSummariesStorage';
import { TextSummaryModal } from './components/TextSummaryModal';

type Props = NativeStackScreenProps<RootStackParamList, 'DocumentScanner'>;
const MAX_DOC_CACHE_ENTRIES = 8;

export const DocumentScannerScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, isDark, accentTheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const brand = colors.primary;
  const brandSoft = isDark ? 'rgba(139, 108, 255, 0.20)' : '#EDE9FF';
  const amber = isDark ? '#FBBF24' : '#D97706';
  const amberSoft = isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7';

  const [doc, setDoc] = useState<SelectedDocument | null>(null);
  const [focusMode, setFocusMode] = useState<DocFocusMode>('all');
  const [stylePreset, setStylePreset] = useState<TextSummaryStyle>('tldr');
  const [processing, setProcessing] = useState<boolean>(false);
  const [stage, setStage] = useState<1 | 2 | 3>(1);

  const [result, setResult] = useState<TextSummaryResult | null>(null);
  const [summaryVisible, setSummaryVisible] = useState<boolean>(false);
  const [reloadingStyle, setReloadingStyle] = useState<boolean>(false);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [isPinned, setIsPinned] = useState<boolean>(false);

  const cacheRef = useRef<Map<string, TextSummaryResult>>(new Map());
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const mountedRef = useRef(true);

  const clearTimers = useCallback(() => {
    for (let i = 0; i < timersRef.current.length; i++) {
      clearTimeout(timersRef.current[i]);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const map = cacheRef.current;
    return () => {
      mountedRef.current = false;
      clearTimers();
      map.clear();
    };
  }, [clearTimers]);

  const handlePickNative = useCallback(async () => {
    const outcome = await pickDocumentFromNative();
    if (outcome.status === 'picked') {
      cacheRef.current.clear();
      setDoc(outcome.document);
    } else if (outcome.status === 'unavailable') {
      Alert.alert('File Browser Setup Needed', outcome.reason);
    }
  }, []);

  const handleUseSample = useCallback(() => {
    cacheRef.current.clear();
    setDoc(createSampleDocument());
  }, []);

  const handleClear = useCallback(() => {
    cacheRef.current.clear();
    setDoc(null);
  }, []);

  const runSummarize = useCallback(
    async (styleOverride?: TextSummaryStyle, isModalSwitch = false) => {
      if (!doc) return;
      const styleToUse = styleOverride || stylePreset;
      const cacheKey = `${styleToUse}:${focusMode}:${doc.fileName}:${doc.sizeBytes}`;
      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        setStylePreset(styleToUse);
        setResult(cached);
        setSummaryVisible(true);
        return;
      }

      clearTimers();
      if (isModalSwitch) {
        setReloadingStyle(true);
      } else {
        setProcessing(true);
        setStage(1);
        timersRef.current = [
          setTimeout(() => {
            if (mountedRef.current) setStage(2);
          }, 420),
          setTimeout(() => {
            if (mountedRef.current) setStage(3);
          }, 1500),
        ];
      }

      try {
        const res = await aiApi.docSummarize({
          base64: doc.base64,
          mimeType: doc.mimeType,
          fileName: doc.fileName,
          style: styleToUse,
          focus: focusMode,
        });
        if (!mountedRef.current) return;
        if (cacheRef.current.size >= MAX_DOC_CACHE_ENTRIES) {
          cacheRef.current.clear();
        }
        cacheRef.current.set(cacheKey, res);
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
      } catch (err: any) {
        if (mountedRef.current) {
          Alert.alert(
            'Document Summary Failed',
            err?.message || 'Could not analyze this document. Please try another file.'
          );
        }
      } finally {
        clearTimers();
        if (mountedRef.current) {
          setProcessing(false);
          setReloadingStyle(false);
        }
      }
    },
    [doc, stylePreset, focusMode, activeSavedId, clearTimers]
  );

  const handleTogglePin = useCallback(async () => {
    if (!activeSavedId) return;
    const next = await togglePinSummary(activeSavedId);
    const found = next.find((it) => it.id === activeSavedId);
    setIsPinned(Boolean(found?.pinned));
  }, [activeSavedId]);

  const handleDelete = useCallback(() => {
    if (!activeSavedId) return;
    Alert.alert('Delete Summary?', 'This document summary will be removed from your library.', [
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

  const stageText = useMemo(() => {
    const label = SUMMARY_STYLE_OPTIONS.find((s) => s.id === stylePreset)?.label || 'TL;DR';
    if (stage === 1) return 'Loading document…';
    if (stage === 2) return 'Reading pages & structure…';
    return `Distilling ${label} digest…`;
  }, [stage, stylePreset]);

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
          testID="doc-back-btn"
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.headerPillBtn}>
          <Text style={styles.headerPillText}>← Back</Text>
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>PDF &amp; Docs</Text>
          <Text style={styles.headerSub}>Up to 10 MB · PDF, TXT, MD</Text>
        </View>

        <TouchableOpacity
          disabled={!doc || processing}
          onPress={handleClear}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={[styles.headerClearBtn, !doc && styles.headerClearDisabled]}>
          <Text style={styles.headerClearText}>Clear</Text>
        </TouchableOpacity>
      </View>

      {processing ? (
        <View style={styles.processingWrap}>
          <View style={[styles.processingIcon, { backgroundColor: amberSoft }]}>
            <ActivityIndicator size="large" color={amber} />
          </View>
          <Text style={[styles.processingTitle, { color: colors.textPrimary }]}>
            Analyzing Document…
          </Text>
          <Text style={[styles.processingSub, { color: colors.textSecondary }]}>{stageText}</Text>

          <View style={[styles.stageCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {[
              { step: 1, label: 'Loading file' },
              { step: 2, label: 'Reading pages & tables' },
              { step: 3, label: 'Distilling digest' },
            ].map((row) => {
              const done = stage > row.step;
              const active = stage === row.step;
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
                      { color: done ? colors.success : active ? brand : colors.textMuted },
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
            {/* Upload Drop Zone */}
            <TouchableOpacity
              testID="doc-pick-btn"
              activeOpacity={0.86}
              onPress={handlePickNative}
              style={[
                styles.dropZone,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <View style={[styles.dropIcon, { backgroundColor: amberSoft }]}>
                <Text style={[styles.dropIconText, { color: amber }]}>▤</Text>
              </View>
              <Text style={[styles.dropTitle, { color: colors.textPrimary }]}>
                Choose a Document
              </Text>
              <Text style={[styles.dropSub, { color: colors.textSecondary }]}>
                Research papers, contracts, decks, or notes
              </Text>
              <View style={styles.extRow}>
                {DOC_SUPPORTED_EXTS.map((ext) => (
                  <View key={ext} style={[styles.extPill, { backgroundColor: brandSoft }]}>
                    <Text style={[styles.extPillText, { color: brand }]}>{ext}</Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>

            {/* Sample Starter Row */}
            <View style={styles.sampleRow}>
              <Text style={[styles.sampleHint, { color: colors.textMuted }]}>Want a quick preview?</Text>
              <TouchableOpacity
                testID="doc-add-sample-btn"
                onPress={handleUseSample}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={[styles.sampleLink, { color: brand }]}>+ Try Sample Doc</Text>
              </TouchableOpacity>
            </View>

            {/* Selected File Card */}
            {doc && (
              <View style={[styles.fileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.fileBadge, { backgroundColor: amberSoft }]}>
                  <Text style={[styles.fileBadgeText, { color: amber }]}>
                    {getDocExtensionLabel(doc.fileName)}
                  </Text>
                </View>
                <View style={styles.fileInfo}>
                  <Text numberOfLines={1} style={[styles.fileName, { color: colors.textPrimary }]}>
                    {doc.fileName}
                  </Text>
                  <Text style={[styles.fileMeta, { color: colors.textMuted }]}>
                    {formatFileSize(doc.sizeBytes)} · Ready to analyze
                  </Text>
                </View>
                <TouchableOpacity
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={handleClear}>
                  <Text style={[styles.removeText, { color: colors.danger }]}>✕</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Document Focus */}
            <View style={styles.sectionBlock}>
              <Text style={[styles.labelUpper, { color: colors.textMuted }]}>Document Focus</Text>
              <View style={styles.chipRow}>
                {DOC_FOCUS_OPTIONS.map((opt) => {
                  const active = focusMode === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      activeOpacity={0.8}
                      onPress={() => setFocusMode(opt.id)}
                      style={[
                        styles.focusChip,
                        {
                          backgroundColor: active ? brandSoft : colors.card,
                          borderColor: active ? brand : colors.border,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.focusChipText,
                          { color: active ? brand : colors.textSecondary },
                        ]}>
                        {opt.label}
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
            testID="doc-submit-btn"
            activeOpacity={0.86}
            disabled={!doc || processing}
            onPress={() => runSummarize()}
            style={[
              styles.ctaBtn,
              { backgroundColor: brand, shadowColor: brand },
              (!doc || processing) && styles.ctaDisabled,
            ]}>
            <Text style={styles.ctaText}>
              {doc ? 'Summarize Document →' : 'Choose a Document First'}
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
        onChangeStyle={(nextStyle) => {
          if (nextStyle === stylePreset) return;
          runSummarize(nextStyle, true);
        }}
        onClose={() => setSummaryVisible(false)}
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
  dropZone: {
    borderRadius: 24,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingVertical: 24,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 8,
  },
  dropIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  dropIconText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 22,
  },
  dropTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15.5,
  },
  dropSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    textAlign: 'center',
  },
  extRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  extPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  extPillText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 10.5,
    letterSpacing: 0.4,
  },
  sampleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: -6,
  },
  sampleHint: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
  },
  sampleLink: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
  fileCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fileBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileBadgeText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 11,
  },
  fileInfo: {
    flex: 1,
    gap: 2,
  },
  fileName: {
    fontFamily: FontFamily.extraBold,
    fontSize: 13.5,
  },
  fileMeta: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
  },
  removeText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 14,
    paddingHorizontal: 6,
  },
  sectionBlock: { gap: 10 },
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
  focusChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  focusChipText: {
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
  processingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 14,
  },
  processingIcon: {
    width: 78,
    height: 78,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  processingTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 20,
    letterSpacing: -0.3,
  },
  processingSub: {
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
