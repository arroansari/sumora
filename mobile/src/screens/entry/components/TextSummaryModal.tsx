import React, { useCallback, useMemo, useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  ScrollView,
  TouchableOpacity,
  Share,
  ActivityIndicator,
  StyleSheet,
  Image,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../context/ThemeContext';
import { TextSummaryResult, TextSummaryStyle } from '../../../services/api';
import { SUMMARY_STYLE_OPTIONS } from '../spaceCatalog';
import { createTextSummaryModalStyles } from './TextSummaryModal.styles';

const HIT_SLOP_10 = { top: 10, bottom: 10, left: 10, right: 10 };

interface TextSummaryModalProps {
  visible: boolean;
  result: TextSummaryResult | null;
  activeStyle: TextSummaryStyle;
  loadingStyle: boolean;
  allowRestyle?: boolean;
  savedBadge?: boolean;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onDelete?: () => void;
  onEditExtractedText?: (text: string) => void;
  onChangeStyle: (style: TextSummaryStyle) => void;
  onClose: () => void;
}

export const TextSummaryModal = React.memo<TextSummaryModalProps>(
  ({
    visible,
    result,
    activeStyle,
    loadingStyle,
    allowRestyle = true,
    savedBadge = false,
    isPinned = false,
    onTogglePin,
    onDelete,
    onEditExtractedText,
    onChangeStyle,
    onClose,
  }) => {
    const { colors, isDark, accentTheme } = useAppTheme();
    const insets = useSafeAreaInsets();
    const styles = useMemo(() => createTextSummaryModalStyles(colors, isDark), [colors, isDark]);
    const [showRawOcr, setShowRawOcr] = useState(false);

    useEffect(() => {
      setShowRawOcr(false);
    }, [result?.title, visible]);

    const handleShare = useCallback(async () => {
      if (!result) return;
      const parts = [
        result.title,
        '',
        result.overview,
        ...(result.bullets.length ? ['', 'Key Points:', ...result.bullets.map((b) => `• ${b}`)] : []),
        ...(result.actionItems.length
          ? ['', 'Action Items:', ...result.actionItems.map((a) => `□ ${a}`)]
          : []),
      ];
      await Share.share({ message: parts.join('\n') }).catch(() => {});
    }, [result]);

    const toggleRawOcr = useCallback(() => {
      setShowRawOcr((prev) => !prev);
    }, []);

    const activeStyleLabel = useMemo(
      () => SUMMARY_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label,
      [activeStyle]
    );

    if (!visible) return null;

    return (
      <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
        <View style={styles.container}>
          <StatusBar barStyle="light-content" />

          <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
            {accentTheme.assets.header && (
              <Image
                source={accentTheme.assets.header}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
              />
            )}
            <TouchableOpacity onPress={onClose} hitSlop={HIT_SLOP_10} style={styles.pillBtn}>
              <Text style={styles.pillBtnText}>← Close</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>
              {savedBadge ? '✓ Saved Summary' : '✦ AI Summary'}
            </Text>
            {onTogglePin ? (
              <TouchableOpacity onPress={onTogglePin} hitSlop={HIT_SLOP_10} style={styles.pinHeaderBtn}>
                <Text style={[styles.pinHeaderIcon, isPinned && styles.pinHeaderIconActive]}>
                  {isPinned ? '★' : '☆'}
                </Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.readTimeText}>{result?.estimatedReadTime || ''}</Text>
            )}
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 24) },
            ]}
            showsVerticalScrollIndicator={false}>
            {allowRestyle && (
              <View style={styles.styleRow}>
                {SUMMARY_STYLE_OPTIONS.map((opt) => {
                  const selected = opt.id === activeStyle;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      disabled={loadingStyle}
                      activeOpacity={0.8}
                      onPress={() => onChangeStyle(opt.id)}
                      style={[styles.styleChip, selected && styles.styleChipActive]}>
                      <Text style={[styles.styleChipText, selected && styles.styleChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {loadingStyle ? (
              <View style={styles.loadingCard}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>
                  Re-framing summary as {activeStyleLabel}...
                </Text>
              </View>
            ) : result ? (
              <>
                <View style={styles.titleBlock}>
                  <Text style={styles.title}>{result.title}</Text>
                  <Text style={styles.meta}>
                    {result.sourceType === 'url'
                      ? 'Article URL'
                      : result.sourceType === 'ocr'
                      ? `Photo OCR${result.pageCount ? ` (${result.pageCount}p)` : ''}`
                      : result.sourceType === 'doc'
                      ? `${result.fileName || 'Document'}${result.docFocus ? ` · ${result.docFocus}` : ''}`
                      : 'Pasted Text'}{' '}
                    · {result.wordCount} words
                    {result.confidence ? ` · ${result.confidence} conf.` : ''}
                    {result.truncated ? ' (trimmed)' : ''}
                  </Text>
                </View>

                {result.overview.length > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.sectionLabel}>Overview</Text>
                    <Text style={styles.bodyText}>{result.overview}</Text>
                  </View>
                )}

                {result.bullets.length > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.sectionLabel}>Key Points</Text>
                    {result.bullets.map((item, idx) => (
                      <View key={`${idx}-${item.slice(0, 12)}`} style={styles.listRow}>
                        <Text style={styles.bulletDot}>•</Text>
                        <Text style={styles.listText}>{item}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {result.actionItems.length > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.sectionLabel}>Action Items</Text>
                    {result.actionItems.map((item, idx) => (
                      <View key={`${idx}-${item.slice(0, 12)}`} style={styles.listRow}>
                        <View style={styles.checkBox} />
                        <Text style={styles.listText}>{item}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {result.extractedText && result.extractedText.length > 0 && (
                  <View style={styles.card}>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={toggleRawOcr}
                      style={styles.ocrToggleRow}>
                      <Text style={styles.sectionLabel}>Extracted OCR Text</Text>
                      <Text style={[styles.meta, styles.metaAccent]}>
                        {showRawOcr ? 'Hide ▲' : 'View ▼'}
                      </Text>
                    </TouchableOpacity>
                    {showRawOcr && (
                      <>
                        <Text selectable style={styles.bodyText}>
                          {result.extractedText}
                        </Text>
                        {onEditExtractedText && (
                          <TouchableOpacity
                            testID="edit-extracted-ocr-btn"
                            activeOpacity={0.82}
                            onPress={() => onEditExtractedText(result.extractedText || '')}
                            style={styles.editExtractedBtn}>
                            <Text style={styles.editExtractedBtnText}>
                              Edit Text &amp; Re-summarize ↗
                            </Text>
                          </TouchableOpacity>
                        )}
                      </>
                    )}
                  </View>
                )}

                <View style={styles.actionRow}>
                  {onDelete && (
                    <TouchableOpacity activeOpacity={0.85} onPress={onDelete} style={styles.deleteBtn}>
                      <Text style={styles.deleteBtnText}>Delete</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity activeOpacity={0.85} onPress={handleShare} style={styles.secondaryBtn}>
                    <Text style={styles.secondaryBtnText}>Share / Copy</Text>
                  </TouchableOpacity>
                  <TouchableOpacity activeOpacity={0.85} onPress={onClose} style={styles.primaryBtn}>
                    <Text style={styles.primaryBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    );
  }
);
