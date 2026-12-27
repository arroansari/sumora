import { NativeModules, Platform } from 'react-native';

export interface OnDeviceOcrResult {
  text: string;
  pageTexts: string[];
  confidence: 'high' | 'medium' | 'low';
  engine: 'apple-vision' | 'mlkit';
  usedLanguage: string;
}

interface SumoraOcrNativeInterface {
  recognizeText: (uris: string[], language: string) => Promise<OnDeviceOcrResult>;
}

function getNativeOcrModule(): SumoraOcrNativeInterface | null {
  const mod = NativeModules?.SumoraOcrModule as Partial<SumoraOcrNativeInterface> | undefined;
  if (mod && typeof mod.recognizeText === 'function') {
    return mod as SumoraOcrNativeInterface;
  }
  return null;
}

/**
 * True when the platform-native OCR bridge is linked in the running binary
 * (Apple Vision on iOS, Google ML Kit on Android).
 */
export function isOnDeviceOcrAvailable(): boolean {
  return getNativeOcrModule() !== null;
}

export function getOnDeviceOcrEngineLabel(): string {
  return Platform.OS === 'ios' ? 'Apple Vision' : 'ML Kit';
}

/**
 * Extracts text from local image URIs completely on-device (free & offline).
 * Returns null if the native module isn't linked in the current binary.
 */
export async function extractTextOnDevice(
  uris: string[],
  language: string = 'Auto'
): Promise<OnDeviceOcrResult | null> {
  const mod = getNativeOcrModule();
  if (!mod) return null;
  const cleanUris = uris.filter((u) => typeof u === 'string' && u.trim().length > 0);
  if (cleanUris.length === 0) {
    return {
      text: '',
      pageTexts: [],
      confidence: 'low',
      engine: Platform.OS === 'ios' ? 'apple-vision' : 'mlkit',
      usedLanguage: language,
    };
  }
  return mod.recognizeText(cleanUris, language);
}
