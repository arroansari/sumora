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

const STORAGE_KEYS = {
  TOKEN: '@sumora_auth_token',
  REFRESH_TOKEN: '@sumora_refresh_token',
  USER: '@sumora_auth_user',
};

async function registerCurrentDevice(): Promise<void> {
  try {
    let deviceToken = await AsyncStorage.getItem('@sumora_device_token');
    if (!deviceToken) {
      const randomStr =
        Math.random().toString(36).substring(2, 12) + Math.random().toString(36).substring(2, 12);
      deviceToken = `sumora_${Platform.OS}_${randomStr}`;
      await AsyncStorage.setItem('@sumora_device_token', deviceToken);
    }
    await notificationsApi.registerDevice(deviceToken, Platform.OS === 'ios' ? 'ios' : 'android');
  } catch (err: any) {
    console.warn('[AuthContext] Device registration warning:', err.message);
  }
}

async function clearStoredSession(): Promise<void> {
  clearAuthTokens();
  await Promise.all([
    AsyncStorage.removeItem(STORAGE_KEYS.TOKEN),
    AsyncStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN),
    AsyncStorage.removeItem(STORAGE_KEYS.USER),
  ]).catch(() => {});
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isRestoring: boolean;
  login: (credentials: { email: string; password: string }) => Promise<void>;
  register: (credentials: { email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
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
      const writes: Promise<void>[] = [AsyncStorage.setItem(STORAGE_KEYS.TOKEN, nextAccessToken)];
      if (nextRefreshToken) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, nextRefreshToken));
      } else {
        writes.push(AsyncStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN));
      }
      if (nextUser) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(nextUser)));
      }
      await Promise.all(writes);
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
        const [savedToken, savedRefreshToken, savedUserJson] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.TOKEN),
          AsyncStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN),
          AsyncStorage.getItem(STORAGE_KEYS.USER),
        ]);

        if (!savedToken && !savedRefreshToken) {
          return;
        }

        setAuthTokens({
          accessToken: savedToken,
          refreshToken: savedRefreshToken,
        });

        let parsedUser: User | null = null;
        if (savedUserJson) {
          try {
            parsedUser = JSON.parse(savedUserJson);
          } catch {}
        }

        if (active) {
          if (savedToken) setToken(savedToken);
          if (parsedUser) setUser(parsedUser);
        }

        // Validate session on backend; common request() automatically rotates tokens via refreshToken if access JWT expired
        try {
          const freshUser = await authApi.getMe();
          if (active) {
            setUser(freshUser);
            await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(freshUser));
            registerCurrentDevice().catch(() => {});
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
        registerCurrentDevice().catch(() => {});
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
        registerCurrentDevice().catch(() => {});
      } finally {
        setIsLoading(false);
      }
    },
    [persistSession]
  );

  const logout = useCallback(async () => {
    setIsLoading(true);
    try {
      const [deviceToken, storedRefresh] = await Promise.all([
        AsyncStorage.getItem('@sumora_device_token').catch(() => null),
        AsyncStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN).catch(() => null),
      ]);
      if (deviceToken) {
        await notificationsApi.unregisterDevice(deviceToken).catch(() => {});
        await AsyncStorage.removeItem('@sumora_device_token').catch(() => {});
      }
      await authApi.logout({ refreshToken: storedRefresh });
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

  const deleteAccount = useCallback(async () => {
    setIsLoading(true);
    try {
      const deviceToken = await AsyncStorage.getItem('@sumora_device_token').catch(() => null);
      if (deviceToken) {
        await notificationsApi.unregisterDevice(deviceToken).catch(() => {});
        await AsyncStorage.removeItem('@sumora_device_token').catch(() => {});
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
        logout,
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
