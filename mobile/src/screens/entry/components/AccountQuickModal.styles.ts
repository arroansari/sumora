import { StyleSheet } from 'react-native';
import { ThemeColors } from '../../../theme/colors';
import { FontFamily } from '../../../theme/typography';

export const createAccountQuickModalStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 12, 34, 0.42)',
      justifyContent: 'flex-end',
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      borderTopWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      paddingHorizontal: 18,
      paddingTop: 10,
      gap: 14,
    },
    grabber: {
      width: 38,
      height: 4,
      borderRadius: 999,
      alignSelf: 'center',
      marginBottom: 4,
      backgroundColor: colors.border,
    },
    userRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    avatarText: {
      fontFamily: FontFamily.extraBold,
      fontSize: 18,
      color: '#FFFFFF',
    },
    userCopy: {
      flex: 1,
      gap: 2,
    },
    userEmail: {
      fontFamily: FontFamily.extraBold,
      fontSize: 15,
      color: colors.textPrimary,
    },
    userMeta: {
      fontFamily: FontFamily.medium,
      fontSize: 12,
      color: colors.textMuted,
    },
    closeBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceSubtle,
    },
    closeText: {
      fontFamily: FontFamily.bold,
      fontSize: 12,
      color: colors.textSecondary,
    },
    actionsList: {
      gap: 8,
    },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      height: 48,
      borderRadius: 14,
      borderWidth: 1,
      backgroundColor: colors.background,
      borderColor: colors.border,
    },
    actionLabel: {
      fontFamily: FontFamily.bold,
      fontSize: 14,
      color: colors.textPrimary,
    },
    actionValue: {
      fontFamily: FontFamily.bold,
      fontSize: 13,
      color: colors.primary,
    },
    chevron: {
      fontFamily: FontFamily.bold,
      fontSize: 19,
      color: colors.textMuted,
    },
    logoutBtn: {
      height: 48,
      borderRadius: 14,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 2,
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2',
      borderColor: isDark ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
    },
    logoutText: {
      fontFamily: FontFamily.extraBold,
      fontSize: 14.5,
      color: colors.danger,
    },
  });
