import AsyncStorage from '@react-native-async-storage/async-storage';
import { User } from '../types/models.types';

// Keep legacy AsyncStorage keys so existing authenticated sessions upgrade seamlessly.
export const AUTH_STORAGE_KEYS = {
  ACCESS_TOKEN: '@sumora_auth_token',
  REFRESH_TOKEN: '@sumora_refresh_token',
  USER: '@sumora_auth_user',
  DEVICE_TOKEN: '@sumora_device_token',
} as const;

export interface StoredSession {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
}

export async function loadStoredSession(): Promise<StoredSession> {
  const [accessToken, refreshToken, rawUser] = await Promise.all([
    AsyncStorage.getItem(AUTH_STORAGE_KEYS.ACCESS_TOKEN),
    AsyncStorage.getItem(AUTH_STORAGE_KEYS.REFRESH_TOKEN),
    AsyncStorage.getItem(AUTH_STORAGE_KEYS.USER),
  ]);

  let user: User | null = null;
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as User;
    } catch {
      user = null;
    }
  }

  return { accessToken, refreshToken, user };
}

export async function saveStoredSession(params: {
  accessToken: string;
  refreshToken?: string | null;
  user?: User;
}): Promise<void> {
  const writes: Promise<void>[] = [
    AsyncStorage.setItem(AUTH_STORAGE_KEYS.ACCESS_TOKEN, params.accessToken),
  ];

  if (params.refreshToken) {
    writes.push(AsyncStorage.setItem(AUTH_STORAGE_KEYS.REFRESH_TOKEN, params.refreshToken));
  } else {
    writes.push(AsyncStorage.removeItem(AUTH_STORAGE_KEYS.REFRESH_TOKEN));
  }

  if (params.user) {
    writes.push(AsyncStorage.setItem(AUTH_STORAGE_KEYS.USER, JSON.stringify(params.user)));
  }

  await Promise.all(writes);
}

export async function saveStoredUser(user: User): Promise<void> {
  await AsyncStorage.setItem(AUTH_STORAGE_KEYS.USER, JSON.stringify(user));
}

export async function getStoredRefreshToken(): Promise<string | null> {
  return AsyncStorage.getItem(AUTH_STORAGE_KEYS.REFRESH_TOKEN).catch(() => null);
}

export async function clearStoredSessionStorage(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(AUTH_STORAGE_KEYS.ACCESS_TOKEN),
    AsyncStorage.removeItem(AUTH_STORAGE_KEYS.REFRESH_TOKEN),
    AsyncStorage.removeItem(AUTH_STORAGE_KEYS.USER),
  ]).catch(() => {});
}
