import { Platform } from 'react-native';
import {
  User,
  VideoItem,
  VideoSummary,
  SummaryStatus,
  ConnectedAccount,
  TrackedSource,
  NotificationPreference,
  RedditPostItem,
  RedditSummary,
  ContentPostItem,
  SpaceType,
} from '../types/models.types';

// Default host: production HTTPS URL in release builds, local dev servers in __DEV__
const PROD_API_URL = 'https://api.sumora.app/api';
const DEV_HOST = Platform.OS === 'android' ? 'http://10.0.2.2:5001/api' : 'http://localhost:5001/api';
const DEFAULT_HOST = __DEV__ ? DEV_HOST : PROD_API_URL;
const DEFAULT_TIMEOUT_MS = 15000;
const PROACTIVE_REFRESH_LEEWAY_MS = 30000;

export interface AuthSessionResponse {
  user: User;
  token: string;
  accessToken: string;
  refreshToken: string;
  expiresIn?: string;
}

export interface AuthTokensUpdate {
  accessToken: string;
  refreshToken: string;
  user?: User;
}

export interface AuthHandlers {
  onTokensRefreshed?: (tokens: AuthTokensUpdate) => void | Promise<void>;
  onAuthFailure?: () => void | Promise<void>;
}

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  skipAuthRefresh?: boolean;
  skipAuthHeader?: boolean;
  _retried?: boolean;
}

export class ApiError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let API_BASE_URL = DEFAULT_HOST;
let authToken: string | null = null;
let refreshToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let authHandlers: AuthHandlers = {};

export function setApiBaseUrl(url: string) {
  API_BASE_URL = url;
}

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setRefreshToken(token: string | null) {
  refreshToken = token;
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

export function setAuthTokens(tokens: { accessToken?: string | null; refreshToken?: string | null }) {
  if ('accessToken' in tokens) {
    authToken = tokens.accessToken ?? null;
  }
  if ('refreshToken' in tokens) {
    refreshToken = tokens.refreshToken ?? null;
  }
}

export function clearAuthTokens() {
  authToken = null;
  refreshToken = null;
}

export function configureAuthHandlers(handlers: AuthHandlers) {
  authHandlers = handlers;
}

function decodeBase64Url(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4;
    const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
    const maybeAtob = (globalThis as { atob?: (b64: string) => string }).atob;
    if (typeof maybeAtob === 'function') {
      return maybeAtob(padded);
    }
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    let output = '';
    for (let i = 0; i < padded.length; i += 4) {
      const e1 = chars.indexOf(padded[i]);
      const e2 = chars.indexOf(padded[i + 1]);
      const e3 = chars.indexOf(padded[i + 2]);
      const e4 = chars.indexOf(padded[i + 3]);
      if (e1 < 0 || e2 < 0) return null;
      output += String.fromCharCode((e1 << 2) | (e2 >> 4));
      if (e3 >= 0 && padded[i + 2] !== '=') {
        output += String.fromCharCode(((e2 & 15) << 4) | (e3 >> 2));
      }
      if (e4 >= 0 && padded[i + 3] !== '=') {
        output += String.fromCharCode(((e3 & 3) << 6) | e4);
      }
    }
    return output;
  } catch {
    return null;
  }
}

function isTokenExpiringSoon(token: string, leewayMs = PROACTIVE_REFRESH_LEEWAY_MS): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const decodedJson = decodeBase64Url(parts[1]);
  if (!decodedJson) return false;
  try {
    const payload = JSON.parse(decodedJson);
    if (typeof payload?.exp !== 'number') return false;
    return payload.exp * 1000 <= Date.now() + leewayMs;
  } catch {
    return false;
  }
}

async function parseResponseBody(response: Response): Promise<any> {
  const contentType = response.headers.get('content-type') || '';
  if (response.status !== 204 && contentType.includes('application/json')) {
    return response.json().catch(() => null);
  }
  const rawText = await response.text().catch(() => '');
  return rawText ? { message: rawText } : {};
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => {
      try {
        controller.abort();
      } catch {}
    }, timeoutMs);
  }

  try {
    return await fetch(url, {
      ...options,
      signal: options.signal ?? controller?.signal,
    });
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw new ApiError(`Request timed out after ${Math.round(timeoutMs / 1000)}s`, 408, 'RequestTimeout');
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Single-flight refresh token rotation shared across all concurrent API requests.
 */
export async function refreshSessionTokens(): Promise<string | null> {
  if (!refreshToken) {
    return null;
  }
  if (refreshInFlight) {
    return refreshInFlight;
  }

  const activeRefreshToken = refreshToken;
  refreshInFlight = (async () => {
    try {
      const response = await fetchWithTimeout(
        `${API_BASE_URL}/auth/refresh`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: activeRefreshToken }),
        },
        DEFAULT_TIMEOUT_MS
      );

      const data = await parseResponseBody(response);

      if (!response.ok) {
        const message = data?.message || data?.error || `HTTP Error ${response.status}`;
        if (response.status === 401 || response.status === 403) {
          clearAuthTokens();
          await Promise.resolve(authHandlers.onAuthFailure?.()).catch(() => {});
        }
        throw new ApiError(message, response.status, data?.error);
      }

      const nextAccess = data?.data?.accessToken || data?.data?.token || null;
      const nextRefresh = data?.data?.refreshToken || activeRefreshToken;
      const nextUser = data?.data?.user;

      if (!nextAccess) {
        throw new ApiError('Invalid refresh response from server', 500, 'InvalidRefreshPayload');
      }

      setAuthTokens({ accessToken: nextAccess, refreshToken: nextRefresh });
      await Promise.resolve(
        authHandlers.onTokensRefreshed?.({
          accessToken: nextAccess,
          refreshToken: nextRefresh,
          user: nextUser,
        })
      ).catch(() => {});

      return nextAccess;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipAuthRefresh = false,
    skipAuthHeader = false,
    _retried = false,
    headers: customHeaders,
    ...fetchOptions
  } = options;

  // Proactive refresh before sending if access token is missing or near expiry
  if (
    !skipAuthRefresh &&
    !skipAuthHeader &&
    refreshToken &&
    (!authToken || isTokenExpiringSoon(authToken))
  ) {
    await refreshSessionTokens();
  }

  const url = `${API_BASE_URL}${endpoint}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(customHeaders as Record<string, string>),
  };

  const tokenUsed = authToken;
  if (!skipAuthHeader && tokenUsed) {
    headers.Authorization = `Bearer ${tokenUsed}`;
  }

  try {
    const response = await fetchWithTimeout(url, { ...fetchOptions, headers }, timeoutMs);

    // Reactive 401 refresh + single transparent replay for every authenticated API call
    if (response.status === 401 && !skipAuthRefresh && !skipAuthHeader && !_retried) {
      if (authToken && tokenUsed && authToken !== tokenUsed) {
        return request<T>(endpoint, { ...options, _retried: true });
      }
      if (refreshToken) {
        await refreshSessionTokens();
        return request<T>(endpoint, { ...options, _retried: true });
      }
      clearAuthTokens();
      await Promise.resolve(authHandlers.onAuthFailure?.()).catch(() => {});
    }

    const data = await parseResponseBody(response);

    if (!response.ok) {
      throw new ApiError(
        data?.message || data?.error || `HTTP Error ${response.status}`,
        response.status,
        data?.error
      );
    }

    return (data || {}) as T;
  } catch (error: any) {
    const message = error?.message || 'Network request failed';
    console.warn(`[API] Request failed for ${endpoint}:`, message);
    throw error instanceof Error ? error : new Error(message);
  }
}

function applyAuthSessionResponse(session: AuthSessionResponse): AuthSessionResponse {
  const accessToken = session.accessToken || session.token;
  setAuthTokens({
    accessToken,
    refreshToken: session.refreshToken ?? null,
  });
  return {
    ...session,
    token: accessToken,
    accessToken,
  };
}

// Authentication API
export const authApi = {
  login: async (credentials: { email: string; password: string }): Promise<AuthSessionResponse> => {
    const res = await request<{ data: AuthSessionResponse }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
      skipAuthRefresh: true,
      skipAuthHeader: true,
    });
    return applyAuthSessionResponse(res.data);
  },

  register: async (credentials: { email: string; password: string }): Promise<AuthSessionResponse> => {
    const res = await request<{ data: AuthSessionResponse }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(credentials),
      skipAuthRefresh: true,
      skipAuthHeader: true,
    });
    return applyAuthSessionResponse(res.data);
  },

  changePassword: async (payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<AuthSessionResponse> => {
    const res = await request<{ data: AuthSessionResponse }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const normalized = applyAuthSessionResponse(res.data);
    await authHandlers.onTokensRefreshed?.({
      accessToken: normalized.accessToken,
      refreshToken: normalized.refreshToken,
      user: normalized.user,
    });
    return normalized;
  },

  refresh: async (overrideRefreshToken?: string): Promise<string | null> => {
    if (overrideRefreshToken) {
      setRefreshToken(overrideRefreshToken);
    }
    return refreshSessionTokens();
  },

  getMe: async (): Promise<User> => {
    const res = await request<{ data: User }>('/auth/me');
    return res.data;
  },

  logout: async (opts?: { refreshToken?: string | null; allDevices?: boolean }): Promise<void> => {
    const tokenToRevoke = opts?.refreshToken ?? refreshToken;
    try {
      await request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({
          ...(tokenToRevoke ? { refreshToken: tokenToRevoke } : {}),
          ...(opts?.allDevices ? { allDevices: true } : {}),
        }),
        skipAuthRefresh: true,
      });
    } finally {
      clearAuthTokens();
    }
  },

  deleteAccount: async (): Promise<{ message: string }> => {
    try {
      return await request<{ message: string }>('/auth/account', { method: 'DELETE' });
    } finally {
      clearAuthTokens();
    }
  },
};

// Integrations API
export const integrationsApi = {
  list: async (): Promise<ConnectedAccount[]> => {
    const res = await request<{ data: ConnectedAccount[] }>('/integrations');
    return res.data;
  },

  getYouTubeConnectUrl: async (): Promise<{ authUrl: string }> => {
    const res = await request<{ data: { authUrl: string } }>('/integrations/youtube/connect');
    return res.data;
  },

  syncYouTube: async (): Promise<{ syncedChannelsCount: number; sources: TrackedSource[] }> => {
    const res = await request<{ data: { syncedChannelsCount: number; sources: TrackedSource[] } }>(
      '/integrations/youtube/sync',
      { method: 'POST' }
    );
    return res.data;
  },

  disconnect: async (id: string): Promise<{ success: boolean }> => {
    return request<{ success: boolean }>(`/integrations/${id}`, {
      method: 'DELETE',
    });
  },

  backfillChannel: async (channelId?: string): Promise<{ channelsProcessed: number; videosUpserted: number }> => {
    const url = channelId
      ? `/integrations/youtube/backfill?channelId=${encodeURIComponent(channelId)}`
      : '/integrations/youtube/backfill';
    const res = await request<{ data: { channelsProcessed: number; videosUpserted: number } }>(url, {
      method: 'POST',
    });
    return res.data;
  },
};

// Tracked Sources API
export const sourcesApi = {
  list: async (opts?: { platform?: string }): Promise<TrackedSource[]> => {
    const query = opts?.platform ? `?platform=${encodeURIComponent(opts.platform)}` : '';
    const res = await request<{ data: TrackedSource[] }>(`/sources${query}`);
    return res.data;
  },

  add: async (source: { platform: string; sourceId: string; sourceName: string }): Promise<TrackedSource> => {
    const res = await request<{ data: TrackedSource }>('/sources', {
      method: 'POST',
      body: JSON.stringify(source),
    });
    return res.data;
  },

  remove: async (id: string): Promise<{ success: boolean }> => {
    return request<{ success: boolean }>(`/sources/${id}`, {
      method: 'DELETE',
    });
  },

  toggle: async (id: string): Promise<TrackedSource> => {
    const res = await request<{ data: TrackedSource }>(`/sources/${id}/toggle`, {
      method: 'POST',
    });
    return res.data;
  },
};

// Videos & Summaries API
export const videosApi = {
  getFeed: async (
    page = 1,
    limit = 20,
    opts: { channelId?: string; from?: string; to?: string; search?: string; sort?: string; cursor?: string } = {}
  ): Promise<{ videos: VideoItem[]; totalPages: number; nextCursor?: string | null; hasMore?: boolean }> => {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (opts.channelId) params.set('channelId', opts.channelId);
    if (opts.from)      params.set('from', opts.from);
    if (opts.to)        params.set('to', opts.to);
    if (opts.search)    params.set('search', opts.search);
    if (opts.sort)      params.set('sort', opts.sort);
    if (opts.cursor)    params.set('cursor', opts.cursor);

    const res = await request<{
      data: VideoItem[];
      pagination: { totalPages?: number; nextCursor?: string | null; hasMore?: boolean };
    }>(`/videos?${params.toString()}`);
    return {
      videos: res.data,
      totalPages: res.pagination?.totalPages || 1,
      nextCursor: res.pagination?.nextCursor ?? null,
      hasMore: res.pagination?.hasMore,
    };
  },

  getPopularVideos: async (channelId: string, limit = 10): Promise<VideoItem[]> => {
    try {
      const res = await request<{ data: VideoItem[] }>(
        `/videos/channel/${encodeURIComponent(channelId)}/popular?limit=${limit}`
      );
      if (res?.data && res.data.length > 0) return res.data;
    } catch {}

    try {
      const feed = await videosApi.getFeed(1, limit, { channelId, sort: 'popular' });
      if (feed?.videos && feed.videos.length > 0) return feed.videos;
    } catch {}

    const fallback = await videosApi.getFeed(1, limit, { channelId });
    return fallback.videos;
  },

  getVideo: async (videoId: string): Promise<VideoItem> => {
    const res = await request<{ data: VideoItem }>(`/videos/${videoId}`);
    return res.data;
  },

  searchYouTube: async (
    query: string,
    opts: { channelName?: string; channelId?: string; limit?: number } = {}
  ): Promise<VideoItem[]> => {
    const params = new URLSearchParams({
      q: query,
      limit: String(opts.limit || 15),
    });
    if (opts.channelName) params.set('channelName', opts.channelName);
    if (opts.channelId) params.set('channelId', opts.channelId);

    const res = await request<{ data: VideoItem[] }>(`/videos/search/youtube?${params.toString()}`);
    return res.data || [];
  },

  getSummary: async (videoId: string): Promise<{ summary: VideoSummary; summaryStatus: string }> => {
    const res = await request<{ data: { summary: VideoSummary; summaryStatus: string } }>(
      `/videos/${videoId}/summary`
    );
    return res.data;
  },

  getSummaryStatus: async (
    videoId: string
  ): Promise<{ videoId?: string; status: SummaryStatus; transcriptStatus?: string; message: string; updatedAt?: string }> => {
    const res = await request<{
      data: { videoId?: string; status: SummaryStatus; transcriptStatus?: string; message: string; updatedAt?: string };
    }>(`/videos/${videoId}/summary/status`);
    return res.data;
  },

  getSummaryStreamUrl: (videoId: string): string => {
    return `${API_BASE_URL}/videos/${videoId}/summary/stream`;
  },

  prefetchTranscript: async (videoId: string): Promise<void> => {
    await request(`/transcripts/${videoId}/prefetch`, { method: 'POST' });
  },

  triggerSummarize: async (videoId: string): Promise<{ status: string; message: string }> => {
    return request<{ status: string; message: string }>(`/videos/${videoId}/summarize`, {
      method: 'POST',
    });
  },

  submitTranscript: async (
    videoId: string,
    payload: { text?: string; srt?: string; language?: string }
  ): Promise<any> => {
    return request(`/transcripts/${videoId}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  importByUrl: async (url: string, channelId?: string): Promise<VideoItem> => {
    const res = await request<{ data: VideoItem }>('/videos/import', {
      method: 'POST',
      body: JSON.stringify({ url, channelId }),
    });
    return res.data;
  },

  syncFeed: async (
    priorityChannelIds: string[] = []
  ): Promise<{ channelsSynced: number; totalChannels: number; newVideosCount: number }> => {
    const res = await request<{
      data: { channelsSynced: number; totalChannels: number; newVideosCount: number };
    }>('/videos/sync-feed', {
      method: 'POST',
      body: JSON.stringify({ priorityChannelIds }),
    });
    return res.data;
  },
};

// Preferences & Notifications API
export const preferencesApi = {
  get: async (): Promise<NotificationPreference[]> => {
    const res = await request<{ data: NotificationPreference[] }>('/preferences');
    return res.data;
  },

  update: async (pref: { platform: string; enabled: boolean }): Promise<NotificationPreference> => {
    const res = await request<{ data: NotificationPreference }>('/preferences', {
      method: 'PUT',
      body: JSON.stringify(pref),
    });
    return res.data;
  },

  registerDevice: async (deviceToken: string, platform: 'ios' | 'android'): Promise<void> => {
    await request('/devices', {
      method: 'POST',
      body: JSON.stringify({ deviceToken, platform }),
    });
  },

  unregisterDevice: async (deviceToken: string): Promise<void> => {
    await request(`/devices/${encodeURIComponent(deviceToken)}`, {
      method: 'DELETE',
    });
  },

  sendTestPush: async (): Promise<{ success: boolean; message: string; deviceCount?: number }> => {
    const res = await request('/devices/test-push', {
      method: 'POST',
    });
    return res as { success: boolean; message: string; deviceCount?: number };
  },
};

export const notificationsApi = preferencesApi;

// Reddit Discussions & Sources API
export const redditApi = {
  getFeed: async (
    page = 1,
    limit = 20,
    opts: { subreddit?: string; filter?: string; search?: string } = {}
  ): Promise<{ posts: RedditPostItem[]; totalPages: number }> => {
    const params = new URLSearchParams({
      platform: 'REDDIT',
      page: String(page),
      limit: String(limit),
    });
    if (opts.subreddit) params.set('subreddit', opts.subreddit);
    if (opts.filter)    params.set('filter', opts.filter);
    if (opts.search)    params.set('search', opts.search);

    const res = await request<{ data: RedditPostItem[]; pagination: { totalPages: number } }>(
      `/feed?${params.toString()}`
    );
    return {
      posts: res.data,
      totalPages: res.pagination?.totalPages || 1,
    };
  },

  listSources: async (): Promise<TrackedSource[]> => {
    const res = await request<{ data: TrackedSource[] }>('/sources/reddit');
    return res.data;
  },

  addSource: async (subreddit: string): Promise<TrackedSource> => {
    const res = await request<{ data: TrackedSource }>('/sources/reddit', {
      method: 'POST',
      body: JSON.stringify({ subreddit }),
    });
    return res.data;
  },

  toggleSource: async (id: string): Promise<TrackedSource> => {
    const res = await request<{ data: TrackedSource }>(`/sources/reddit/${id}/toggle`, {
      method: 'POST',
    });
    return res.data;
  },

  removeSource: async (id: string): Promise<void> => {
    await request(`/sources/reddit/${id}`, {
      method: 'DELETE',
    });
  },

  getPostSummary: async (postId: string): Promise<RedditSummary> => {
    const res = await request<{ data: RedditSummary }>(`/reddit/posts/${postId}/summary`);
    return res.data;
  },
};

// Universal Space API (TMDB Cinema & Open Library Books)
export const contentApi = {
  getFeed: async (
    space: SpaceType,
    page = 1,
    limit = 20,
    opts: { filter?: string; search?: string } = {}
  ): Promise<{ posts: ContentPostItem[]; totalPages: number }> => {
    const params = new URLSearchParams({
      space,
      page: String(page),
      limit: String(limit),
    });
    if (opts.filter) params.set('filter', opts.filter);
    if (opts.search) params.set('search', opts.search);

    const res = await request<{ data: ContentPostItem[]; pagination: { totalPages: number } }>(
      `/feed?${params.toString()}`
    );
    return {
      posts: res.data || [],
      totalPages: res.pagination?.totalPages || 1,
    };
  },

  getFilters: async (space: SpaceType): Promise<string[]> => {
    const res = await request<{ data: string[] }>(`/feed/filters?space=${space}`);
    return res.data || [];
  },

  getSummary: async (id: string): Promise<any> => {
    const res = await request<{ data: any }>(`/feed/${id}/summary`);
    return res.data;
  },
};

export type TextSummaryStyle = 'tldr' | 'bullets' | 'actions' | 'eli5';

export type DocFocusMode = 'all' | 'executive' | 'risks' | 'data';

export interface TextSummaryResult {
  title: string;
  overview: string;
  bullets: string[];
  actionItems: string[];
  style: TextSummaryStyle;
  sourceType: 'text' | 'url' | 'ocr' | 'doc';
  sourceUrl: string | null;
  fileName?: string;
  docFocus?: DocFocusMode;
  mimeType?: string;
  extractedText?: string;
  confidence?: 'high' | 'medium' | 'low';
  pageCount?: number;
  wordCount: number;
  charCount?: number;
  truncated: boolean;
  chunked?: boolean;
  estimatedReadTime: string;
  provider: string;
  cached?: boolean;
}

export interface OcrImagePayload {
  base64: string;
  mimeType: string;
}

// Universal AI Text, Article & OCR Summarization API
export const aiApi = {
  summarizeText: async (payload: {
    text?: string;
    url?: string;
    style?: TextSummaryStyle;
  }): Promise<TextSummaryResult> => {
    const res = await request<{ success: boolean; data: TextSummaryResult }>('/ai/summarize-text', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  ocrSummarize: async (payload: {
    images: OcrImagePayload[];
    style?: TextSummaryStyle;
    language?: string;
  }): Promise<TextSummaryResult> => {
    const res = await request<{ success: boolean; data: TextSummaryResult }>('/ai/ocr-summarize', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 45000,
    });
    return res.data;
  },

  docSummarize: async (payload: {
    base64: string;
    mimeType: string;
    fileName: string;
    style?: TextSummaryStyle;
    focus?: DocFocusMode;
  }): Promise<TextSummaryResult> => {
    const res = await request<{ success: boolean; data: TextSummaryResult }>('/ai/doc-summarize', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 50000,
    });
    return res.data;
  },
};
