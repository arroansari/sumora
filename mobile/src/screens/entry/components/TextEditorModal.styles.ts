import { StyleSheet } from 'react-native';
import { ThemeColors } from '../../../theme/colors';
import { FontFamily } from '../../../theme/typography';

export const createTextEditorModalStyles = (colors: ThemeColors, isDark: boolean) =>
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
      backgroundColor: colors.sectionDark || colors.primary,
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
      color: 'rgba(255, 255, 255, 0.80)',
      marginTop: 1,
    },
    headerClearBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6.5,
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
      zIndex: 1,
    },
    headerClearDisabled: {
      opacity: 0.45,
    },
    headerClearText: {
      fontFamily: FontFamily.bold,
      fontSize: 12,
      color: '#FFFFFF',
    },
    editorWrap: {
      flex: 1,
      padding: 14,
    },
    editorCard: {
      flex: 1,
      borderRadius: 22,
      borderWidth: 1,
      padding: 16,
      backgroundColor: colors.card,
      borderColor: colors.border,
    },
    editorCardError: {
      borderColor: colors.danger,
    },
    editorInput: {
      flex: 1,
      fontFamily: FontFamily.regular,
      fontSize: 14.5,
      lineHeight: 22,
      padding: 0,
      color: colors.textPrimary,
    },
    starterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingTop: 10,
    },
    starterChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
    },
    starterChipPrimary: {
      backgroundColor: isDark ? 'rgba(139,108,255,0.20)' : '#EDE9FF',
    },
    starterChipSecondary: {
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.border,
    },
    starterChipText: {
      fontFamily: FontFamily.bold,
      fontSize: 11.5,
    },
    starterChipTextPrimary: {
      color: isDark ? '#A78BFA' : '#6C47FF',
    },
    starterChipTextSecondary: {
      color: colors.textSecondary,
    },
    footer: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.card,
      paddingHorizontal: 16,
      paddingTop: 12,
      gap: 10,
    },
    progressTrack: {
      height: 4,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: colors.surfaceSubtle,
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    counterText: {
      fontFamily: FontFamily.semiBold,
      fontSize: 12,
      color: colors.textMuted,
    },
    counterSuccess: {
      color: colors.success,
    },
    counterDanger: {
      color: colors.danger,
    },
    limitWarn: {
      fontFamily: FontFamily.bold,
      fontSize: 12,
      color: colors.primary,
    },
    styleRow: {
      flexDirection: 'row',
      gap: 8,
    },
    styleChip: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: 11,
      borderWidth: 1,
      alignItems: 'center',
      backgroundColor: colors.background,
      borderColor: colors.border,
    },
    styleChipActive: {
      backgroundColor: isDark ? 'rgba(139, 108, 255, 0.20)' : '#EDE9FF',
      borderColor: colors.primary,
    },
    styleChipText: {
      fontFamily: FontFamily.bold,
      fontSize: 12,
      color: colors.textSecondary,
    },
    styleChipTextActive: {
      color: colors.primary,
    },
    ctaBtn: {
      height: 48,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.28,
      shadowRadius: 12,
      elevation: 4,
    },
    ctaDisabled: {
      opacity: 0.42,
    },
    ctaText: {
      fontFamily: FontFamily.extraBold,
      fontSize: 15,
      color: '#FFFFFF',
    },
  });
