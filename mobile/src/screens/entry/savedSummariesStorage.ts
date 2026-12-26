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

export async function loadSavedSummaries(): Promise<SavedTextSummaryItem[]> {
  try {
    const raw = await AsyncStorage.getItem(SUMMARIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string');
  } catch {
    return [];
  }
}

async function persistSummaries(items: SavedTextSummaryItem[]): Promise<void> {
  await AsyncStorage.setItem(SUMMARIES_KEY, JSON.stringify(items.slice(0, MAX_SAVED_ITEMS)));
}

export async function upsertSavedSummary(
  result: TextSummaryResult,
  existingId?: string
): Promise<{ items: SavedTextSummaryItem[]; savedItem: SavedTextSummaryItem }> {
  const current = await loadSavedSummaries();
  const nowIso = new Date().toISOString();

  if (existingId) {
    const found = current.find((it) => it.id === existingId);
    if (found) {
      const updated: SavedTextSummaryItem = { ...found, ...result, id: existingId };
      const next = current.map((it) => (it.id === existingId ? updated : it));
      await persistSummaries(next);
      return { items: next, savedItem: updated };
    }
  }

  const savedItem: SavedTextSummaryItem = {
    ...result,
    id: `ts_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: nowIso,
    pinned: false,
  };

  // Avoid exact duplicate right at the top
  const deduped = current.filter(
    (it) => !(it.title === result.title && it.style === result.style && it.overview === result.overview)
  );
  const next = [savedItem, ...deduped].slice(0, MAX_SAVED_ITEMS);
  await persistSummaries(next);
  return { items: next, savedItem };
}

export async function togglePinSummary(id: string): Promise<SavedTextSummaryItem[]> {
  const current = await loadSavedSummaries();
  const next = current.map((it) => (it.id === id ? { ...it, pinned: !it.pinned } : it));
  await persistSummaries(next);
  return next;
}

export async function deleteSavedSummary(id: string): Promise<SavedTextSummaryItem[]> {
  const current = await loadSavedSummaries();
  const next = current.filter((it) => it.id !== id);
  await persistSummaries(next);
  return next;
}

export async function loadPreferredViewMode(): Promise<SavedViewMode> {
  try {
    const val = await AsyncStorage.getItem(VIEW_MODE_KEY);
    return val === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export async function savePreferredViewMode(mode: SavedViewMode): Promise<void> {
  try {
    await AsyncStorage.setItem(VIEW_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function formatSavedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffDays === 0 && now.getDate() === date.getDate()) return 'Today';
  if (diffDays <= 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
