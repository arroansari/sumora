import {
  authApi,
  videosApi,
  sourcesApi,
  setAuthTokens,
  clearAuthTokens,
  getAuthToken,
  getRefreshToken,
  configureAuthHandlers,
} from '../src/services/api';

function encodeBase64Url(input: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  for (let i = 0; i < input.length; i += 3) {
    const a = input.charCodeAt(i);
    const b = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
    const c = i + 2 < input.length ? input.charCodeAt(i + 2) : 0;
    const triplet = (a << 16) | (b << 8) | c;
    output += chars[(triplet >> 18) & 63];
    output += chars[(triplet >> 12) & 63];
    output += i + 1 < input.length ? chars[(triplet >> 6) & 63] : '=';
    output += i + 2 < input.length ? chars[triplet & 63] : '=';
  }
  return output.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeJwt(expOffsetSec: number): string {
  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = encodeBase64Url(
    JSON.stringify({ userId: 'u-1', type: 'access', exp: Math.floor(Date.now() / 1000) + expOffsetSec })
  );
  return `${header}.${payload}.sig`;
}

function jsonResponse(body: any, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as any;
}

describe('Shared API Auth & Single-Flight Refresh Interceptor', () => {
  const g = globalThis as { fetch?: any };
  const origFetch = g.fetch;

  beforeEach(() => {
    clearAuthTokens();
    configureAuthHandlers({});
  });

  afterEach(() => {
    g.fetch = origFetch;
  });

  test('concurrent 401 calls share one refresh request and replay cleanly', async () => {
    const expiredOrRejectedAccess = makeJwt(300);
    const rotatedAccess = makeJwt(900);
    setAuthTokens({ accessToken: expiredOrRejectedAccess, refreshToken: 'refresh-old' });

    let refreshCount = 0;
    const refreshedUpdates: Array<{ accessToken: string; refreshToken: string }> = [];
    configureAuthHandlers({
      onTokensRefreshed: ({ accessToken, refreshToken }) => {
        refreshedUpdates.push({ accessToken, refreshToken });
      },
    });

    g.fetch = jest.fn(async (url: any, init: any) => {
      const target = String(url);
      if (target.endsWith('/auth/refresh')) {
        refreshCount += 1;
        await new Promise<void>((r) => setTimeout(() => r(), 15));
        return jsonResponse({
          data: {
            accessToken: rotatedAccess,
            refreshToken: 'refresh-new',
            user: { id: 'u-1', email: 'test@sumora.app' },
          },
        });
      }
      if (init?.headers?.Authorization === `Bearer ${expiredOrRejectedAccess}`) {
        return jsonResponse({ error: 'Unauthorized', message: 'Invalid or expired token' }, 401);
      }
      if (init?.headers?.Authorization === `Bearer ${rotatedAccess}`) {
        if (target.includes('/videos')) {
          return jsonResponse({ data: [{ id: 'v1', videoId: 'v1', title: 'OK' }], pagination: { totalPages: 1 } });
        }
        return jsonResponse({ data: [{ id: 's1', sourceId: 'UC1', sourceName: 'Ch' }] });
      }
      return jsonResponse({ message: 'unexpected' }, 500);
    });

    const [feed, sources] = await Promise.all([
      videosApi.getFeed(1, 20),
      sourcesApi.list({ platform: 'youtube' }),
    ]);

    expect(refreshCount).toBe(1);
    expect(feed.videos).toHaveLength(1);
    expect(sources).toHaveLength(1);
    expect(getAuthToken()).toBe(rotatedAccess);
    expect(getRefreshToken()).toBe('refresh-new');
    expect(refreshedUpdates).toEqual([{ accessToken: rotatedAccess, refreshToken: 'refresh-new' }]);
  });

  test('proactively refreshes near-expiry access token before API call', async () => {
    const nearlyExpiredAccess = makeJwt(5); // within 30s leeway
    const freshAccess = makeJwt(900);
    setAuthTokens({ accessToken: nearlyExpiredAccess, refreshToken: 'refresh-proactive' });

    const calls: string[] = [];
    g.fetch = jest.fn(async (url: any, init: any) => {
      const target = String(url);
      calls.push(target);
      if (target.endsWith('/auth/refresh')) {
        return jsonResponse({
          data: { accessToken: freshAccess, refreshToken: 'refresh-proactive-2' },
        });
      }
      expect(init?.headers?.Authorization).toBe(`Bearer ${freshAccess}`);
      return jsonResponse({ data: { id: 'u-1', email: 'me@sumora.app' } });
    });

    const me = await authApi.getMe();
    expect(me.email).toBe('me@sumora.app');
    expect(calls.length).toBe(2);
    expect(calls[0]).toContain('/auth/refresh');
    expect(calls[1]).toContain('/auth/me');
  });

  test('clears tokens and triggers onAuthFailure when refresh token is revoked (401)', async () => {
    setAuthTokens({ accessToken: makeJwt(300), refreshToken: 'refresh-revoked' });
    let failedCallbackCount = 0;
    configureAuthHandlers({
      onAuthFailure: () => {
        failedCallbackCount += 1;
      },
    });

    g.fetch = jest.fn(async (url: any) => {
      const target = String(url);
      if (target.endsWith('/auth/refresh')) {
        return jsonResponse({ error: 'Unauthorized', message: 'Refresh token revoked' }, 401);
      }
      return jsonResponse({ error: 'Unauthorized', message: 'Expired' }, 401);
    });

    await expect(authApi.getMe()).rejects.toThrow('Refresh token revoked');
    expect(failedCallbackCount).toBe(1);
    expect(getAuthToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  test('replays 401 without extra refresh when another call already rotated authToken', async () => {
    const staleToken = makeJwt(300);
    const newerToken = makeJwt(900);
    setAuthTokens({ accessToken: staleToken, refreshToken: 'refresh-keep' });

    let refreshHits = 0;
    g.fetch = jest.fn(async (url: any, init: any) => {
      const target = String(url);
      if (target.endsWith('/auth/refresh')) {
        refreshHits += 1;
        return jsonResponse({ data: { accessToken: newerToken, refreshToken: 'refresh-keep-2' } });
      }
      if (init?.headers?.Authorization === `Bearer ${staleToken}`) {
        // Simulate concurrent rotation finishing while this fetch was in-flight
        setAuthTokens({ accessToken: newerToken, refreshToken: 'refresh-keep-2' });
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
      expect(init?.headers?.Authorization).toBe(`Bearer ${newerToken}`);
      return jsonResponse({ data: { id: 'u-1', email: 'sync@sumora.app' } });
    });

    const me = await authApi.getMe();
    expect(me.email).toBe('sync@sumora.app');
    expect(refreshHits).toBe(0);
  });

  test('authApi.changePassword updates active tokens and notifies persistence handler', async () => {
    const initialJwt = makeJwt(600);
    const updatedJwt = makeJwt(900);
    setAuthTokens({ accessToken: initialJwt, refreshToken: 'refresh-old' });

    const persistedUpdates: Array<{ accessToken: string; refreshToken: string }> = [];
    configureAuthHandlers({
      onTokensRefreshed: ({ accessToken, refreshToken }) => {
        persistedUpdates.push({ accessToken, refreshToken });
      },
    });

    g.fetch = jest.fn(async (url: any, init: any) => {
      expect(String(url)).toMatch(/\/auth\/change-password$/);
      expect(init?.headers?.Authorization).toBe(`Bearer ${initialJwt}`);
      return jsonResponse({
        data: {
          user: { id: 'u-1', email: 'sync@sumora.app', createdAt: '2026-01-01T00:00:00.000Z' },
          token: updatedJwt,
          accessToken: updatedJwt,
          refreshToken: 'refresh-updated',
        },
      });
    });

    const result = await authApi.changePassword({
      currentPassword: 'Password123!',
      newPassword: 'NewPassword123!',
    });

    expect(result.accessToken).toBe(updatedJwt);
    expect(getAuthToken()).toBe(updatedJwt);
    expect(getRefreshToken()).toBe('refresh-updated');
    expect(persistedUpdates).toEqual([{ accessToken: updatedJwt, refreshToken: 'refresh-updated' }]);
  });

  test('authApi.changePassword surfaces 400 wrong-password errors without triggering refresh or logout', async () => {
    const activeJwt = makeJwt(600);
    setAuthTokens({ accessToken: activeJwt, refreshToken: 'refresh-active' });

    let authFailureCount = 0;
    let refreshHits = 0;
    configureAuthHandlers({
      onAuthFailure: () => {
        authFailureCount += 1;
      },
    });

    g.fetch = jest.fn(async (url: any) => {
      if (String(url).endsWith('/auth/refresh')) {
        refreshHits += 1;
      }
      return jsonResponse({ error: 'InvalidPasswordError', message: 'Current password is incorrect' }, 400);
    });

    await expect(
      authApi.changePassword({ currentPassword: 'Wrong', newPassword: 'NewPassword123!' })
    ).rejects.toThrow('Current password is incorrect');
    expect(refreshHits).toBe(0);
    expect(authFailureCount).toBe(0);
    expect(getAuthToken()).toBe(activeJwt);
  });
});
