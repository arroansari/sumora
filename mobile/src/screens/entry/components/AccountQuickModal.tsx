import React from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Alert,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../context/ThemeContext';
import { FontFamily } from '../../../theme/typography';

interface AccountQuickModalProps {
  visible: boolean;
  email?: string | null;
  savedCount: number;
  onClose: () => void;
  onOpenSaved: () => void;
  onOpenProfile: () => void;
  onLogout: () => Promise<void> | void;
}

export const AccountQuickModal: React.FC<AccountQuickModalProps> = ({
  visible,
  email,
  savedCount,
  onClose,
  onOpenSaved,
  onOpenProfile,
  onLogout,
}) => {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const initial = (email?.trim()?.[0] || 'S').toUpperCase();

  if (!visible) return null;

  const confirmLogout = () => {
    Alert.alert('Log Out?', 'You will need to sign back in to access your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          onClose();
          await onLogout();
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback>
            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  paddingBottom: Math.max(insets.bottom, 18),
                },
              ]}>
              <View style={[styles.grabber, { backgroundColor: colors.border }]} />

              {/* User Header */}
              <View style={styles.userRow}>
                <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
                  <Text style={styles.avatarText}>{initial}</Text>
                </View>
                <View style={styles.userCopy}>
                  <Text numberOfLines={1} style={[styles.userEmail, { color: colors.textPrimary }]}>
                    {email || 'Sumora Account'}
                  </Text>
                  <Text style={[styles.userMeta, { color: colors.textMuted }]}>
                    Synced across your devices
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={onClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}>
                  <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
                </TouchableOpacity>
              </View>

              {/* Quick Actions */}
              <View style={styles.actionsList}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    onClose();
                    onOpenSaved();
                  }}
                  style={[styles.actionRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text style={[styles.actionLabel, { color: colors.textPrimary }]}>
                    Saved Summaries ({savedCount})
                  </Text>
                  <Text style={[styles.chevron, { color: colors.textMuted }]}>›</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={toggleTheme}
                  style={[styles.actionRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text style={[styles.actionLabel, { color: colors.textPrimary }]}>
                    Appearance
                  </Text>
                  <Text style={[styles.actionValue, { color: colors.primary }]}>
                    {isDark ? 'Dark' : 'Light'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="account-sheet-profile-btn"
                  activeOpacity={0.8}
                  onPress={() => {
                    onClose();
                    onOpenProfile();
                  }}
                  style={[styles.actionRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text style={[styles.actionLabel, { color: colors.textPrimary }]}>
                    Profile &amp; Settings
                  </Text>
                  <Text style={[styles.chevron, { color: colors.textMuted }]}>›</Text>
                </TouchableOpacity>
              </View>

              {/* 1-Tap Log Out */}
              <TouchableOpacity
                testID="account-sheet-logout-btn"
                activeOpacity={0.85}
                onPress={confirmLogout}
                style={[
                  styles.logoutBtn,
                  {
                    backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2',
                    borderColor: isDark ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
                  },
                ]}>
                <Text style={[styles.logoutText, { color: colors.danger }]}>Log Out</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 12, 34, 0.42)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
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
  },
  userMeta: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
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
  },
  actionLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
  },
  actionValue: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
  },
  chevron: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
  },
  logoutBtn: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  logoutText: {
    fontFamily: FontFamily.extraBold,
    fontSize: 14.5,
  },
});
