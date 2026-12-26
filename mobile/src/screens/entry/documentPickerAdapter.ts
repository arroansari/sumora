import { DocFocusMode } from '../../services/api';

export interface SelectedDocument {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
  isSample?: boolean;
}

export type DocPickerOutcome =
  | { status: 'picked'; document: SelectedDocument }
  | { status: 'cancelled' }
  | { status: 'unavailable'; reason: string };

export const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

export const DOC_FOCUS_OPTIONS: Array<{ id: DocFocusMode; label: string }> = [
  { id: 'all', label: 'All Pages' },
  { id: 'executive', label: 'Executive' },
  { id: 'risks', label: 'Key Risks' },
  { id: 'data', label: 'Tables & Data' },
];

export const DOC_SUPPORTED_EXTS = ['PDF', 'TXT', 'MD', 'CSV'] as const;

let cachedDocPicker: any = undefined;
function getDocPickerModule(): any {
  if (cachedDocPicker !== undefined) return cachedDocPicker;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cachedDocPicker = require('@react-native-documents/picker');
  } catch {
    cachedDocPicker = null;
  }
  return cachedDocPicker;
}

// Valid sample Markdown document (>120 words) so users can test POST /api/ai/doc-summarize immediately
const SAMPLE_MD_CONTENT =
  '# Q4 Product Strategy & 2027 Roadmap\n\n' +
  'Our primary focus for Q1 is lifting daily active retention from 28 percent to 42 percent by delivering calm, instant summarization tools across YouTube, Digest, Reddit, Cinema, Books, Photo OCR, and PDF Documents. ' +
  'Engineering completed Redis result caching, zero-allocation word counting, and virtualized library rendering so repeated opens and searches stay instantaneous on both iOS and Android devices.\n\n' +
  'Key risks include third-party LLM rate limits during peak launches and large multi-page PDF upload times on slow mobile networks. ' +
  'Mitigations include bounded chunk concurrency, route-scoped upload limits, client-side size validation, and automatic fallback responses whenever primary providers return temporary errors. ' +
  'Next steps: finalize contract risk extraction, verify offline AsyncStorage durability across upgrades, and prepare updated App Store screenshots before the January 20 release.';

// Base64 encoder safe for React Native Hermes without requiring Node Buffer
function utf8ToBase64(input: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const utf8 = unescape(encodeURIComponent(input));
  let output = '';
  for (let i = 0; i < utf8.length; i += 3) {
    const a = utf8.charCodeAt(i);
    const b = i + 1 < utf8.length ? utf8.charCodeAt(i + 1) : 0;
    const c = i + 2 < utf8.length ? utf8.charCodeAt(i + 2) : 0;
    const triplet = (a << 16) | (b << 8) | c;
    output += chars[(triplet >> 18) & 63];
    output += chars[(triplet >> 12) & 63];
    output += i + 1 < utf8.length ? chars[(triplet >> 6) & 63] : '=';
    output += i + 2 < utf8.length ? chars[triplet & 63] : '=';
  }
  return output;
}

/**
 * Reads a local `file://` URI into a raw base64 string using built-in fetch + FileReader
 * (zero extra native file-reader pod required).
 */
async function readLocalFileAsBase64(fileUri: string): Promise<string> {
  const response = await fetch(fileUri);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf('base64,');
      if (commaIdx !== -1) {
        resolve(result.slice(commaIdx + 7));
      } else if (result) {
        resolve(result);
      } else {
        reject(new Error('Could not read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read file contents.'));
    reader.readAsDataURL(blob);
  });
}

function inferMimeType(name: string, reportedMime?: string | null): string {
  const mime = (reportedMime || '').toLowerCase().trim();
  if (
    mime === 'application/pdf' ||
    mime === 'text/plain' ||
    mime === 'text/markdown' ||
    mime === 'text/csv'
  ) {
    return mime;
  }
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.csv')) return 'text/csv';
  return 'text/plain';
}

export function createSampleDocument(): SelectedDocument {
  const base64 = utf8ToBase64(SAMPLE_MD_CONTENT);
  return {
    fileName: 'Q4_Product_Strategy.md',
    mimeType: 'text/markdown',
    sizeBytes: SAMPLE_MD_CONTENT.length,
    base64,
    isSample: true,
  };
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getDocExtensionLabel(fileName: string): string {
  const parts = fileName.split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1].toUpperCase() : 'DOC';
  return ext.slice(0, 4);
}

/**
 * Picks a real PDF / TXT / MD / CSV document via `@react-native-documents/picker` v12,
 * imports a local sandbox copy, validates the 10 MB cap, and encodes to base64.
 */
export async function pickDocumentFromNative(): Promise<DocPickerOutcome> {
  const picker = getDocPickerModule();
  if (!picker || typeof picker.pick !== 'function') {
    return {
      status: 'unavailable',
      reason: 'Native file browser isn’t linked yet. Tap "+ Try Sample Doc" to test now.',
    };
  }

  try {
    const allowedTypes = [
      picker.types?.pdf,
      picker.types?.plainText,
      picker.types?.csv,
      'public.plain-text',
      'net.daringfireball.markdown',
    ].filter(Boolean);

    const results = await picker.pick({
      type: allowedTypes.length ? allowedTypes : undefined,
      mode: 'import',
    });

    const first = Array.isArray(results) ? results[0] : results;
    if (!first?.uri) return { status: 'cancelled' };

    const fileName = String(first.name || 'Document.pdf');
    const sizeBytes = typeof first.size === 'number' ? first.size : 0;

    if (sizeBytes > MAX_DOC_BYTES) {
      return {
        status: 'unavailable',
        reason: 'This file is larger than 10 MB. Please choose a smaller document.',
      };
    }

    let readableUri = first.uri;
    if (typeof picker.keepLocalCopy === 'function') {
      try {
        const copies = await picker.keepLocalCopy({
          files: [{ uri: first.uri, fileName }],
          destination: 'cachesDirectory',
        });
        const localCopy = Array.isArray(copies) ? copies[0] : null;
        if (localCopy?.status === 'success' && localCopy.localUri) {
          readableUri = localCopy.localUri;
        }
      } catch {
        // Fallback to imported URI directly
      }
    }

    const base64 = await readLocalFileAsBase64(readableUri);
    if (!base64 || base64.length > 14 * 1024 * 1024) {
      return {
        status: 'unavailable',
        reason: 'Could not load this document or it exceeded the 10 MB limit.',
      };
    }

    return {
      status: 'picked',
      document: {
        fileName,
        mimeType: inferMimeType(fileName, first.type),
        sizeBytes: sizeBytes || Math.round(base64.length * 0.75),
        base64,
      },
    };
  } catch (err: any) {
    if (
      picker.isErrorWithCode?.(err) &&
      err.code === picker.errorCodes?.OPERATION_CANCELED
    ) {
      return { status: 'cancelled' };
    }
    return {
      status: 'unavailable',
      reason: err?.message || 'Could not open this document. Please try another PDF or text file.',
    };
  }
}
