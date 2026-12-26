import AsyncStorage from '@react-native-async-storage/async-storage';
import { TextSummaryResult } from '../../services/api';

export type SavedViewMode = 'list' | 'grid';

export interface SavedTextSummaryItem extends TextSummaryResult {
  id: string;
  createdAt: string;
  pinned: boolean;
}

const SUMMARIES_KEY = 'sumora:saved_text_summaries_v1';
const VIEW_MODE_KEY = 'sumora:saved_text_view_mode_v1';
const MAX_SAVED_ITEMS = 100;

// In-memory cache avoids repeated AsyncStorage bridge reads & JSON.parse on focus/updates
let summariesCache: SavedTextSummaryItem[] | null = null;
let viewModeCache: SavedViewMode | null = null;
let hydrationPromise: Promise<SavedTextSummaryItem[]> | null = null;

/**
 * Returns cached summaries immediately if already hydrated; otherwise loads once.
 */
export async function loadSavedSummaries(): Promise<SavedTextSummaryItem[]> {
  if (summariesCache !== null) {
    return summariesCache;
  }
  if (!hydrationPromise) {
    hydrationPromise = AsyncStorage.getItem(SUMMARIES_KEY)
      .then((raw) => {
        if (!raw) {
          summariesCache = [];
          return summariesCache;
        }
        const parsed = JSON.parse(raw);
        summariesCache = Array.isArray(parsed)
          ? parsed.filter(
              (item) => item && typeof item.id === 'string' && typeof item.title === 'string'
            )
          : [];
        return summariesCache;
      })
      .catch(() => {
        summariesCache = [];
        return summariesCache;
      })
      .finally(() => {
        hydrationPromise = null;
      });
  }
  return hydrationPromise;
}

function persistSummariesAsync(items: SavedTextSummaryItem[]): void {
  summariesCache = items.slice(0, MAX_SAVED_ITEMS);
  AsyncStorage.setItem(SUMMARIES_KEY, JSON.stringify(summariesCache)).catch(() => {});
}

export async function upsertSavedSummary(
  result: TextSummaryResult,
  existingId?: string
): Promise<{ items: SavedTextSummaryItem[]; savedItem: SavedTextSummaryItem }> {
  const current = await loadSavedSummaries();

  if (existingId) {
    const found = current.find((it) => it.id === existingId);
    if (found) {
      const updated: SavedTextSummaryItem = { ...found, ...result, id: existingId };
      const next = current.map((it) => (it.id === existingId ? updated : it));
      persistSummariesAsync(next);
      return { items: next, savedItem: updated };
    }
  }

  const savedItem: SavedTextSummaryItem = {
    ...result,
    id: `ts_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    pinned: false,
  };

  const deduped = current.filter(
    (it) =>
      !(it.title === result.title && it.style === result.style && it.overview === result.overview)
  );
  const next = [savedItem, ...deduped].slice(0, MAX_SAVED_ITEMS);
  persistSummariesAsync(next);
  return { items: next, savedItem };
}

export async function togglePinSummary(id: string): Promise<SavedTextSummaryItem[]> {
  const current = await loadSavedSummaries();
  const next = current.map((it) => (it.id === id ? { ...it, pinned: !it.pinned } : it));
  persistSummariesAsync(next);
  return next;
}

export async function deleteSavedSummary(id: string): Promise<SavedTextSummaryItem[]> {
  const current = await loadSavedSummaries();
  const next = current.filter((it) => it.id !== id);
  persistSummariesAsync(next);
  return next;
}

export async function loadPreferredViewMode(): Promise<SavedViewMode> {
  if (viewModeCache !== null) {
    return viewModeCache;
  }
  try {
    const val = await AsyncStorage.getItem(VIEW_MODE_KEY);
    viewModeCache = val === 'list' ? 'list' : 'grid';
    return viewModeCache;
  } catch {
    viewModeCache = 'grid';
    return viewModeCache;
  }
}

export async function savePreferredViewMode(mode: SavedViewMode): Promise<void> {
  viewModeCache = mode;
  AsyncStorage.setItem(VIEW_MODE_KEY, mode).catch(() => {});
}

export function formatSavedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / 86400000);
  if (diffDays === 0 && now.getDate() === date.getDate()) return 'Today';
  if (diffDays <= 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function resetSavedSummariesCacheForTest(): void {
  summariesCache = null;
  viewModeCache = null;
  hydrationPromise = null;
}
