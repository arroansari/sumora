import React, { useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../context/ThemeContext';
import { createAccountQuickModalStyles } from './AccountQuickModal.styles';

const HIT_SLOP_10 = { top: 10, bottom: 10, left: 10, right: 10 };

interface AccountQuickModalProps {
  visible: boolean;
  email?: string | null;
  savedCount: number;
  onClose: () => void;
  onOpenSaved: () => void;
  onOpenProfile: () => void;
  onLogout: () => Promise<void> | void;
}

export const AccountQuickModal = React.memo<AccountQuickModalProps>(
  ({ visible, email, savedCount, onClose, onOpenSaved, onOpenProfile, onLogout }) => {
    const { colors, isDark, toggleTheme } = useAppTheme();
    const insets = useSafeAreaInsets();
    const styles = useMemo(() => createAccountQuickModalStyles(colors, isDark), [colors, isDark]);
    const initial = (email?.trim()?.[0] || 'S').toUpperCase();

    const confirmLogout = useCallback(() => {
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
    }, [onClose, onLogout]);

    const handleOpenSaved = useCallback(() => {
      onClose();
      onOpenSaved();
    }, [onClose, onOpenSaved]);

    const handleOpenProfile = useCallback(() => {
      onClose();
      onOpenProfile();
    }, [onClose, onOpenProfile]);

    if (!visible) return null;

    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={styles.backdrop}>
            <TouchableWithoutFeedback>
              <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
                <View style={styles.grabber} />

                <View style={styles.userRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initial}</Text>
                  </View>
                  <View style={styles.userCopy}>
                    <Text numberOfLines={1} style={styles.userEmail}>
                      {email || 'Sumora Account'}
                    </Text>
                    <Text style={styles.userMeta}>Synced across your devices</Text>
                  </View>
                  <TouchableOpacity onPress={onClose} hitSlop={HIT_SLOP_10} style={styles.closeBtn}>
                    <Text style={styles.closeText}>✕</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.actionsList}>
                  <TouchableOpacity activeOpacity={0.8} onPress={handleOpenSaved} style={styles.actionRow}>
                    <Text style={styles.actionLabel}>Saved Summaries ({savedCount})</Text>
                    <Text style={styles.chevron}>›</Text>
                  </TouchableOpacity>

                  <TouchableOpacity activeOpacity={0.8} onPress={toggleTheme} style={styles.actionRow}>
                    <Text style={styles.actionLabel}>Appearance</Text>
                    <Text style={styles.actionValue}>{isDark ? 'Dark' : 'Light'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    testID="account-sheet-profile-btn"
                    activeOpacity={0.8}
                    onPress={handleOpenProfile}
                    style={styles.actionRow}>
                    <Text style={styles.actionLabel}>Profile &amp; Settings</Text>
                    <Text style={styles.chevron}>›</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  testID="account-sheet-logout-btn"
                  activeOpacity={0.85}
                  onPress={confirmLogout}
                  style={styles.logoutBtn}>
                  <Text style={styles.logoutText}>Log Out</Text>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    );
  }
);
