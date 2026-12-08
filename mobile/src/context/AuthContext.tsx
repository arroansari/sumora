import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { User } from '../types/models.types';
import {
  authApi,
  notificationsApi,
  setAuthTokens,
  clearAuthTokens,
  configureAuthHandlers,
} from '../services/api';

import {
  AUTH_STORAGE_KEYS,
  loadStoredSession,
  saveStoredSession,
  saveStoredUser,
  getStoredRefreshToken,
  clearStoredSessionStorage,
} from '../utils/tokenStorage';

async function registerCurrentDevice(): Promise<void> {
  try {
    let deviceToken = await AsyncStorage.getItem(AUTH_STORAGE_KEYS.DEVICE_TOKEN);
    if (!deviceToken) {
      const randomStr =
        Math.random().toString(36).substring(2, 12) + Math.random().toString(36).substring(2, 12);
      deviceToken = `sumora_${Platform.OS}_${randomStr}`;
      await AsyncStorage.setItem(AUTH_STORAGE_KEYS.DEVICE_TOKEN, deviceToken);
    }
    await notificationsApi.registerDevice(deviceToken, Platform.OS === 'ios' ? 'ios' : 'android');
  } catch (err: any) {
    console.warn('[AuthContext] Device registration warning:', err.message);
  }
}

async function clearStoredSession(): Promise<void> {
  clearAuthTokens();
  await clearStoredSessionStorage();
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isRestoring: boolean;
  login: (credentials: { email: string; password: string }) => Promise<void>;
  register: (credentials: { email: string; password: string }) => Promise<void>;
  changePassword: (payload: { currentPassword: string; newPassword: string }) => Promise<void>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const persistSession = useCallback(
    async (nextUser: User | undefined, nextAccessToken: string, nextRefreshToken: string | null) => {
      setAuthTokens({
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
      });
      if (isMountedRef.current) {
        setToken(nextAccessToken);
        if (nextUser) {
          setUser(nextUser);
        }
      }
      await saveStoredSession({
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
        user: nextUser,
      });
    },
    []
  );

  // Bridge background API token rotation / expiry events directly to AuthContext & AsyncStorage
  useEffect(() => {
    configureAuthHandlers({
      onTokensRefreshed: async ({ accessToken, refreshToken: rotatedRefreshToken, user: refreshedUser }) => {
        await persistSession(refreshedUser, accessToken, rotatedRefreshToken);
      },
      onAuthFailure: async () => {
        await clearStoredSession();
        if (isMountedRef.current) {
          setToken(null);
          setUser(null);
        }
      },
    });
    return () => {
      configureAuthHandlers({});
    };
  }, [persistSession]);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const { accessToken: savedToken, refreshToken: savedRefreshToken, user: parsedUser } =
          await loadStoredSession();

        if (!savedToken && !savedRefreshToken) {
          return;
        }

        setAuthTokens({
          accessToken: savedToken,
          refreshToken: savedRefreshToken,
        });

        if (active) {
          if (savedToken) setToken(savedToken);
          if (parsedUser) setUser(parsedUser);
        }

        // Validate session on backend; common request() automatically rotates tokens via refreshToken if access JWT expired
        try {
          const freshUser = await authApi.getMe();
          if (active) {
            setUser(freshUser);
            await saveStoredUser(freshUser);
            registerCurrentDevice().catch(() => { });
          }
        } catch (err: any) {
          const status = err?.status;
          const msg = (err?.message || '').toLowerCase();
          const isAuthFailure =
            status === 401 ||
            status === 403 ||
            msg.includes('unauthorized') ||
            msg.includes('expired') ||
            msg.includes('revoked') ||
            msg.includes('token') ||
            msg.includes('not found');
          if (isAuthFailure) {
            await clearStoredSession();
            if (active) {
              setToken(null);
              setUser(null);
            }
          }
        }
      } catch (err) {
        console.warn('[AuthContext] Failed to restore session:', err);
      } finally {
        if (active) {
          setIsRestoring(false);
        }
      }
    }

    restoreSession();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (credentials: { email: string; password: string }) => {
      setIsLoading(true);
      try {
        const data = await authApi.login(credentials);
        await persistSession(data.user, data.accessToken || data.token, data.refreshToken || null);
        registerCurrentDevice().catch(() => { });
      } finally {
        setIsLoading(false);
      }
    },
    [persistSession]
  );

  const register = useCallback(
    async (credentials: { email: string; password: string }) => {
      setIsLoading(true);
      try {
        const data = await authApi.register(credentials);
        await persistSession(data.user, data.accessToken || data.token, data.refreshToken || null);
        registerCurrentDevice().catch(() => { });
      } finally {
        setIsLoading(false);
      }
    },
    [persistSession]
  );

  const changePassword = useCallback(
    async (payload: { currentPassword: string; newPassword: string }) => {
      const data = await authApi.changePassword(payload);
      await persistSession(data.user, data.accessToken || data.token, data.refreshToken || null);
    },
    [persistSession]
  );

  const performLogout = useCallback(async (allDevices: boolean) => {
    setIsLoading(true);
    try {
      const [deviceToken, storedRefresh] = await Promise.all([
        AsyncStorage.getItem(AUTH_STORAGE_KEYS.DEVICE_TOKEN).catch(() => null),
        getStoredRefreshToken(),
      ]);
      if (deviceToken) {
        await notificationsApi.unregisterDevice(deviceToken).catch(() => { });
        await AsyncStorage.removeItem(AUTH_STORAGE_KEYS.DEVICE_TOKEN).catch(() => { });
      }
      await authApi.logout({
        refreshToken: storedRefresh,
        ...(allDevices ? { allDevices: true } : {}),
      });
    } catch {
      // Clear local session cleanly even if offline
    } finally {
      await clearStoredSession();
      if (isMountedRef.current) {
        setUser(null);
        setToken(null);
      }
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => performLogout(false), [performLogout]);

  const logoutAllDevices = useCallback(async () => performLogout(true), [performLogout]);

  const deleteAccount = useCallback(async () => {
    setIsLoading(true);
    try {
      const deviceToken = await AsyncStorage.getItem(AUTH_STORAGE_KEYS.DEVICE_TOKEN).catch(() => null);
      if (deviceToken) {
        await notificationsApi.unregisterDevice(deviceToken).catch(() => { });
        await AsyncStorage.removeItem(AUTH_STORAGE_KEYS.DEVICE_TOKEN).catch(() => { });
      }
      await authApi.deleteAccount();
    } finally {
      await clearStoredSession();
      if (isMountedRef.current) {
        setUser(null);
        setToken(null);
      }
      setIsLoading(false);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(token),
        isLoading,
        isRestoring,
        login,
        register,
        changePassword,
        logout,
        logoutAllDevices,
        deleteAccount,
      }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
