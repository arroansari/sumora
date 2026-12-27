import React, { useCallback } from 'react';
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
import { FontFamily } from '../../../theme/typography';
import { TextSummaryResult, TextSummaryStyle } from '../../../services/api';
import { SUMMARY_STYLE_OPTIONS } from '../spaceCatalog';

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

export const TextSummaryModal: React.FC<TextSummaryModalProps> = ({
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
  const accent = colors.primary;
  const accentSoft = isDark ? 'rgba(139, 108, 255, 0.20)' : '#EDE9FF';

  const [showRawOcr, setShowRawOcr] = React.useState(false);

  React.useEffect(() => {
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

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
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
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.pillBtn}>
            <Text style={styles.pillBtnText}>← Close</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {savedBadge ? '✓ Saved Summary' : '✦ AI Summary'}
          </Text>
          {onTogglePin ? (
            <TouchableOpacity
              onPress={onTogglePin}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.pinHeaderBtn}>
              <Text style={[styles.pinHeaderIcon, { color: isPinned ? '#FBBF24' : 'rgba(255,255,255,0.85)' }]}>
                {isPinned ? '★' : '☆'}
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.readTimeText}>
              {result?.estimatedReadTime || ''}
            </Text>
          )}
        </View>

        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) }]}
          showsVerticalScrollIndicator={false}>
          {/* Style Switcher Pills */}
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
                    style={[
                      styles.styleChip,
                      {
                        backgroundColor: selected ? accentSoft : colors.card,
                        borderColor: selected ? accent : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.styleChipText,
                        { color: selected ? accent : colors.textSecondary },
                      ]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {loadingStyle ? (
            <View style={[styles.loadingCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <ActivityIndicator size="small" color={accent} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Re-framing summary as {SUMMARY_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label}...
              </Text>
            </View>
          ) : result ? (
            <>
              <View style={styles.titleBlock}>
                <Text style={[styles.title, { color: colors.textPrimary }]}>{result.title}</Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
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
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.sectionLabel, { color: accent }]}>Overview</Text>
                  <Text style={[styles.bodyText, { color: colors.textSecondary }]}>{result.overview}</Text>
                </View>
              )}

              {result.bullets.length > 0 && (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.sectionLabel, { color: accent }]}>Key Points</Text>
                  {result.bullets.map((item, idx) => (
                    <View key={`${idx}-${item.slice(0, 12)}`} style={styles.listRow}>
                      <Text style={[styles.bulletDot, { color: accent }]}>•</Text>
                      <Text style={[styles.listText, { color: colors.textSecondary }]}>{item}</Text>
                    </View>
                  ))}
                </View>
              )}

              {result.actionItems.length > 0 && (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.sectionLabel, { color: accent }]}>Action Items</Text>
                  {result.actionItems.map((item, idx) => (
                    <View key={`${idx}-${item.slice(0, 12)}`} style={styles.listRow}>
                      <View style={[styles.checkBox, { borderColor: accent }]} />
                      <Text style={[styles.listText, { color: colors.textSecondary }]}>{item}</Text>
                    </View>
                  ))}
                </View>
              )}

              {result.extractedText && result.extractedText.length > 0 && (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setShowRawOcr((prev) => !prev)}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={[styles.sectionLabel, { color: accent }]}>Extracted OCR Text</Text>
                    <Text style={[styles.meta, { color: accent }]}>
                      {showRawOcr ? 'Hide ▲' : 'View ▼'}
                    </Text>
                  </TouchableOpacity>
                  {showRawOcr && (
                    <>
                      <Text selectable style={[styles.bodyText, { color: colors.textSecondary }]}>
                        {result.extractedText}
                      </Text>
                      {onEditExtractedText && (
                        <TouchableOpacity
                          testID="edit-extracted-ocr-btn"
                          activeOpacity={0.82}
                          onPress={() => onEditExtractedText(result.extractedText || '')}
                          style={[
                            styles.editExtractedBtn,
                            { backgroundColor: accentSoft, borderColor: accent },
                          ]}>
                          <Text style={[styles.editExtractedBtnText, { color: accent }]}>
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
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={onDelete}
                    style={[
                      styles.deleteBtn,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}>
                    <Text style={[styles.deleteBtnText, { color: colors.danger }]}>Delete</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleShare}
                  style={[styles.secondaryBtn, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.secondaryBtnText, { color: colors.textPrimary }]}>Share / Copy</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={onClose}
                  style={[styles.primaryBtn, { backgroundColor: accent }]}>
                  <Text style={styles.primaryBtnText}>Done</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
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
  pillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.30)',
    zIndex: 1,
  },
  pillBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  headerTitle: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
    color: '#FFFFFF',
    zIndex: 1,
  },
  readTimeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.85)',
    minWidth: 60,
    textAlign: 'right',
    zIndex: 1,
  },
  pinHeaderBtn: {
    minWidth: 44,
    alignItems: 'flex-end',
    zIndex: 1,
  },
  pinHeaderIcon: {
    fontSize: 20,
    lineHeight: 22,
  },
  deleteBtn: {
    paddingHorizontal: 14,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
  },
  editExtractedBtn: {
    marginTop: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  editExtractedBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  scrollContent: {
    padding: 18,
    gap: 14,
  },
  styleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  styleChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  styleChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  loadingCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
  },
  titleBlock: {
    gap: 4,
    paddingTop: 2,
  },
  title: {
    fontFamily: FontFamily.extraBold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.4,
  },
  meta: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  sectionLabel: {
    fontFamily: FontFamily.extraBold,
    fontSize: 11.5,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  bodyText: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    lineHeight: 21,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    fontFamily: FontFamily.extraBold,
    fontSize: 15,
    lineHeight: 20,
  },
  checkBox: {
    width: 14,
    height: 14,
    borderRadius: 4,
    borderWidth: 1.5,
    marginTop: 3,
  },
  listText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 20,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
  },
  primaryBtn: {
    flex: 1.3,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
});
