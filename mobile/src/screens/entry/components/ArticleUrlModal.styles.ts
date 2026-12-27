import { StyleSheet } from 'react-native';
import { ThemeColors } from '../../../theme/colors';
import { FontFamily } from '../../../theme/typography';

export const ARTICLE_ACCENT = '#7C3AED';

export const createArticleUrlModalStyles = (colors: ThemeColors, isDark: boolean) =>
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
      paddingHorizontal: 16,
      paddingBottom: 15,
      borderBottomLeftRadius: 28,
      borderBottomRightRadius: 28,
      overflow: 'hidden',
      position: 'relative',
      backgroundColor: colors.sectionDark || ARTICLE_ACCENT,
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
    headerClearText: {
      fontFamily: FontFamily.bold,
      fontSize: 12,
      color: '#FFFFFF',
    },
    disabled: {
      opacity: 0.42,
    },
    scrollBody: {
      flexGrow: 1,
      paddingHorizontal: 18,
      paddingTop: 18,
      justifyContent: 'space-between',
      gap: 16,
    },
    topStack: {
      gap: 16,
    },
    bannerWrap: {
      height: 148,
      borderRadius: 22,
      overflow: 'hidden',
    },
    bannerImg: {
      width: '100%',
      height: '100%',
    },
    copyBlock: {
      gap: 5,
    },
    title: {
      fontFamily: FontFamily.extraBold,
      fontSize: 21,
      letterSpacing: -0.4,
      color: colors.textPrimary,
    },
    subtitle: {
      fontFamily: FontFamily.regular,
      fontSize: 13.5,
      lineHeight: 20,
      color: colors.textSecondary,
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 16,
      borderWidth: 1.3,
      paddingHorizontal: 14,
      height: 52,
      gap: 10,
      backgroundColor: colors.card,
      borderColor: colors.border,
    },
    inputRowActive: {
      borderColor: ARTICLE_ACCENT,
    },
    inputIcon: {
      fontFamily: FontFamily.extraBold,
      fontSize: 16,
      color: ARTICLE_ACCENT,
    },
    input: {
      flex: 1,
      fontFamily: FontFamily.regular,
      fontSize: 14,
      padding: 0,
      color: colors.textPrimary,
    },
    styleBlock: {
      gap: 8,
    },
    labelUpper: {
      fontFamily: FontFamily.bold,
      fontSize: 11,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.textMuted,
    },
    styleRow: {
      flexDirection: 'row',
      gap: 8,
    },
    styleChip: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      backgroundColor: colors.card,
      borderColor: colors.border,
    },
    styleChipActive: {
      backgroundColor: isDark ? 'rgba(124, 58, 237, 0.22)' : '#EDE9FE',
      borderColor: ARTICLE_ACCENT,
    },
    styleChipText: {
      fontFamily: FontFamily.bold,
      fontSize: 12,
      color: colors.textSecondary,
    },
    styleChipTextActive: {
      color: ARTICLE_ACCENT,
    },
    ctaBtn: {
      height: 52,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: ARTICLE_ACCENT,
      shadowColor: ARTICLE_ACCENT,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.28,
      shadowRadius: 14,
      elevation: 4,
    },
    ctaText: {
      fontFamily: FontFamily.extraBold,
      fontSize: 15,
      color: '#FFFFFF',
    },
  });
