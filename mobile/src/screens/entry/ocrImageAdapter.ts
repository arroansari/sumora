export interface SelectedOcrImage {
  id: string;
  uri?: string;
  base64: string;
  mimeType: string;
  label: string;
  isSample?: boolean;
}

export type PickerOutcome =
  | { status: 'picked'; images: SelectedOcrImage[] }
  | { status: 'cancelled' }
  | { status: 'unavailable'; reason: string };

export const MAX_OCR_PAGES = 5;
export const OCR_LANGUAGE_OPTIONS = ['Auto', 'English', 'Hindi', 'Spanish'] as const;

// OCR-tuned capture settings: sharp enough for small book text while cutting upload size ~55%
const OCR_MAX_DIMENSION = 1280;
const OCR_IMAGE_QUALITY = 0.65;
const MAX_SINGLE_BASE64_LENGTH = 8 * 1024 * 1024; // ~6MB raw binary

// Cache native module lookup once instead of calling require() on every tap
let cachedPickerModule: any = undefined;
function getImagePickerModule(): any {
  if (cachedPickerModule !== undefined) return cachedPickerModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cachedPickerModule = require('react-native-image-picker');
  } catch {
    cachedPickerModule = null;
  }
  return cachedPickerModule;
}

// Tiny valid 1x1 PNG used only for previewing the OCR pipeline
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const SAMPLE_LABELS = [
  'Whiteboard Note',
  'Book Page',
  'Slide Capture',
  'Screenshot',
  'Handwritten Memo',
];

export function createSampleOcrPage(pageNumber: number): SelectedOcrImage {
  return {
    id: `sample_${Date.now()}_${pageNumber}`,
    base64: SAMPLE_PNG_BASE64,
    mimeType: 'image/png',
    label: SAMPLE_LABELS[(pageNumber - 1) % SAMPLE_LABELS.length],
    isSample: true,
  };
}

/**
 * Picks compressed photo(s) tuned for fast, accurate Gemini Vision OCR uploads.
 */
export async function pickOcrImages(
  source: 'camera' | 'gallery',
  remainingSlots: number
): Promise<PickerOutcome> {
  if (remainingSlots <= 0) {
    return { status: 'cancelled' };
  }

  const picker = getImagePickerModule();
  if (!picker) {
    return {
      status: 'unavailable',
      reason:
        'Native camera/photo picker isn’t available yet. Tap "+ Try Sample Page" to test OCR.',
    };
  }

  const options = {
    mediaType: 'photo',
    includeBase64: true,
    quality: OCR_IMAGE_QUALITY,
    maxWidth: OCR_MAX_DIMENSION,
    maxHeight: OCR_MAX_DIMENSION,
    selectionLimit: source === 'gallery' ? remainingSlots : 1,
  };

  try {
    const response =
      source === 'camera'
        ? await picker.launchCamera(options)
        : await picker.launchImageLibrary(options);

    if (response?.didCancel) return { status: 'cancelled' };
    if (response?.errorCode) {
      return {
        status: 'unavailable',
        reason: response?.errorMessage || 'Could not access camera or photo library.',
      };
    }

    const assets = Array.isArray(response?.assets) ? response.assets : [];
    const picked: SelectedOcrImage[] = [];
    let skippedOversize = 0;

    for (let i = 0; i < assets.length && picked.length < remainingSlots; i++) {
      const a = assets[i];
      if (!a?.base64) continue;
      if (a.base64.length > MAX_SINGLE_BASE64_LENGTH) {
        skippedOversize++;
        continue;
      }
      picked.push({
        id: `img_${Date.now()}_${i}`,
        uri: a.uri,
        base64: a.base64,
        mimeType: a.type || 'image/jpeg',
        label: a.fileName || `Page ${i + 1}`,
      });
    }

    if (picked.length === 0) {
      if (skippedOversize > 0) {
        return {
          status: 'unavailable',
          reason: 'Selected image(s) exceeded 6 MB after compression. Please pick a smaller image.',
        };
      }
      return { status: 'cancelled' };
    }
    return { status: 'picked', images: picked };
  } catch {
    return {
      status: 'unavailable',
      reason: 'Could not launch the image picker on this device.',
    };
  }
}
