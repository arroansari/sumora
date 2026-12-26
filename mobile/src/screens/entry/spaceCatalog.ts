import { SpaceType } from '../../types/models.types';

export interface EntrySpaceMeta {
  id: SpaceType;
  shortLabel: string;
  title: string;
  badge: string;
  tagline: string;
  placeholder: string;
  accentColor: string;
  softBgLight: string;
  softBgDark: string;
  bullets: string[];
  supportsUrlImport: boolean;
}

export const ENTRY_SPACES: EntrySpaceMeta[] = [
  {
    id: 'YOUTUBE',
    shortLabel: 'YouTube',
    title: 'YouTube AI Summary',
    badge: 'Popular',
    tagline: 'Chapter breakdowns & instant video digests from creators you follow.',
    placeholder: 'Paste a YouTube video or channel URL…',
    accentColor: '#7C3AED',
    softBgLight: '#ECE9FE',
    softBgDark: 'rgba(124, 58, 237, 0.20)',
    bullets: [
      'Time-stamped chapters & key takeaways',
      'Paste any video link for an instant summary',
      'Synced with your followed channels',
    ],
    supportsUrlImport: true,
  },
  {
    id: 'REDDIT',
    shortLabel: 'Reddit',
    title: 'Reddit Discussions',
    badge: 'Debate & Verdict',
    tagline: 'Community debates & consensus distilled from top subreddits.',
    placeholder: 'Paste a Reddit thread URL or r/subreddit…',
    accentColor: '#FF4500',
    softBgLight: '#FFE8D6',
    softBgDark: 'rgba(255, 69, 0, 0.20)',
    bullets: [
      'TL;DR verdict from hundreds of comments',
      'Pros, cons & contrarian views separated',
      'Skip endless thread scrolling',
    ],
    supportsUrlImport: true,
  },
  {
    id: 'TMDB',
    shortLabel: 'Cinema',
    title: 'Cinema & OTT',
    badge: 'Spoiler-Free',
    tagline: 'TMDB spoiler-free critic consensus & streaming release radar.',
    placeholder: 'Open Cinema & OTT to explore trending titles…',
    accentColor: '#D97706',
    softBgLight: '#FEF3C7',
    softBgDark: 'rgba(217, 119, 6, 0.20)',
    bullets: [
      '60-second spoiler-free critic consensus',
      'Worth-watching scores vs audience hype',
      'Trending theatrical & OTT release alerts',
    ],
    supportsUrlImport: false,
  },
  {
    id: 'OPEN_LIBRARY',
    shortLabel: 'Books',
    title: 'Book Insights',
    badge: '5-Min Read',
    tagline: 'Non-fiction mental models & 5-minute actionable takeaways.',
    placeholder: 'Open Book Insights to browse top picks…',
    accentColor: '#10B981',
    softBgLight: '#D1FAE5',
    softBgDark: 'rgba(16, 185, 129, 0.20)',
    bullets: [
      'Core mental models distilled clearly',
      'Actionable takeaways from top non-fiction',
      'Built for a fast daily reading habit',
    ],
    supportsUrlImport: false,
  },
];

export function getEntrySpaceMeta(space: SpaceType): EntrySpaceMeta {
  return ENTRY_SPACES.find((s) => s.id === space) || ENTRY_SPACES[0];
}

export function detectSpaceFromInput(rawInput: string): SpaceType | null {
  const input = rawInput.trim().toLowerCase();
  if (!input) return null;
  if (input.includes('youtube.com') || input.includes('youtu.be')) {
    return 'YOUTUBE';
  }
  if (input.includes('reddit.com') || input.startsWith('r/')) {
    return 'REDDIT';
  }
  return null;
}

export type MultiInputKind = 'text' | 'url' | 'pdf' | 'ocr';

export interface MultiInputOption {
  id: MultiInputKind;
  label: string;
  status: 'Live' | 'Soon';
  accentColor: string;
  softBgLight: string;
  softBgDark: string;
  iconGlyph: string;
}

export const MULTI_INPUT_OPTIONS: MultiInputOption[] = [
  {
    id: 'text',
    label: 'Text / Notes',
    status: 'Live',
    accentColor: '#0284C7',
    softBgLight: '#E0F2FE',
    softBgDark: 'rgba(2, 132, 199, 0.22)',
    iconGlyph: 'T',
  },
  {
    id: 'url',
    label: 'Article URL',
    status: 'Live',
    accentColor: '#7C3AED',
    softBgLight: '#ECE9FE',
    softBgDark: 'rgba(124, 58, 237, 0.22)',
    iconGlyph: '↗',
  },
  {
    id: 'pdf',
    label: 'PDF / Doc',
    status: 'Soon',
    accentColor: '#D97706',
    softBgLight: '#FEF3C7',
    softBgDark: 'rgba(217, 119, 6, 0.22)',
    iconGlyph: '▤',
  },
  {
    id: 'ocr',
    label: 'Photo OCR',
    status: 'Soon',
    accentColor: '#10B981',
    softBgLight: '#D1FAE5',
    softBgDark: 'rgba(16, 185, 129, 0.22)',
    iconGlyph: '◉',
  },
];

export const MIN_SUMMARY_WORDS = 100;
export const MAX_SUMMARY_CHARS = 300000;

export function estimateMinutesSaved(wordCount: number): number {
  if (!wordCount || wordCount < 50) return 0;
  const fullReadMinutes = wordCount / 220;
  return Math.max(1, Math.round(fullReadMinutes - 0.3));
}

export const DIGEST_STARTER_SAMPLES: Array<{ id: 'meeting' | 'article'; label: string; text: string }> = [
  {
    id: 'meeting',
    label: '✦ Try Meeting Notes',
    text:
      'Q1 Product Launch Sync: Release is shifting to January 20 to give QA two extra weeks for iOS and Android push notification verification in staging. Marketing needs updated App Store screenshots and onboarding headlines by January 10 to stay on track for store review. Infrastructure update: adding Redis feed caching lowered p95 API latency by 38 percent across home timeline requests while keeping memory headroom safely within cluster thresholds. Owners and next steps: Arman will finalize the new Entry Hub and Digest experience, Priya will refine onboarding copy and empty-state guidance, and DevOps will validate staging autoscaling limits before launch week. Risk review flagged no critical blockers.',
  },
  {
    id: 'article',
    label: '↗ Sample Article',
    text:
      'Modern knowledge workers spend nearly four hours each week reading long reports, community threads, and newsletters that often hold only a few minutes of truly actionable signal. Cognitive load rises sharply when raw text arrives without hierarchy, clear conclusions, or separated facts. Effective summarization tools do more than trim sentences: they surface core mental models, pull out concrete decisions and deadlines, and preserve original context so readers can act with confidence. Combined with instant offline bookmarking, search, and lightweight organization, structured digests transform scattered daily reading into a calm, dependable personal knowledge vault you actually revisit.',
  },
];

/**
 * Zero-allocation O(n) word counter. Avoids allocating a 50k-element array
 * on every keystroke when editing long pasted texts (up to 300k chars).
 */
export function countWords(text: string): number {
  if (!text) return 0;
  let count = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const isWs = code === 32 || (code >= 9 && code <= 13) || code === 160;
    if (!isWs) {
      if (!inWord) {
        count++;
        inWord = true;
      }
    } else {
      inWord = false;
    }
  }
  return count;
}

export const SUMMARY_STYLE_OPTIONS: Array<{ id: 'tldr' | 'bullets' | 'actions' | 'eli5'; label: string }> = [
  { id: 'tldr', label: 'TL;DR' },
  { id: 'bullets', label: 'Bullets' },
  { id: 'actions', label: 'Actions' },
  { id: 'eli5', label: 'ELI5' },
];
