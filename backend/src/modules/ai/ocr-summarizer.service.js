const crypto = require('crypto');
const aiService = require('./ai.service');
const cache = require('../../utils/cache.util');
const config = require('../../config');
const { countWords, VALID_STYLES } = require('./text-summarizer.service');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
const MAX_IMAGES = 5;
const MAX_IMAGE_BASE64_LENGTH = 8 * 1024 * 1024; // ~6MB raw binary per image
const MAX_TOTAL_BASE64_LENGTH = 11 * 1024 * 1024; // Keep under route 12MB parser
const OCR_CACHE_TTL_SEC = 1800; // 30 minutes
const RE_HAS_WS = /\s/;
const RE_WS_GLOBAL = /\s+/g;

const STYLE_INSTRUCTIONS = {
  tldr: 'Produce a crisp 2-3 sentence executive summary in "overview" and 2-3 tight key points in "bullets". Keep "actionItems" empty unless tasks are clearly visible.',
  bullets: 'Produce a 1-sentence "overview" and 4-6 scannable high-signal bullets in "bullets". Keep "actionItems" empty unless tasks are visible.',
  actions: 'Extract concrete next steps, owners, and deadlines from the images into "actionItems". Put a 1-sentence "overview" and 2-3 context points in "bullets".',
  eli5: 'Explain the extracted text in very simple, everyday plain language in "overview" and 3-4 easy points in "bullets".',
};

const inFlightOcr = new Map();

function normalizeImageInput(raw) {
  const mime = String(raw?.mimeType || '').toLowerCase().trim();
  const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw Object.assign(
      new Error('Unsupported image format. Please use JPEG, PNG, WebP, or HEIC.'),
      { statusCode: 400 }
    );
  }

  let base64 = typeof raw?.base64 === 'string' ? raw.base64.trim() : '';
  const dataPrefixIdx = base64.indexOf('base64,');
  if (dataPrefixIdx !== -1) {
    base64 = base64.slice(dataPrefixIdx + 7);
  }
  // Skip regex copy on already-clean multi-MB base64 strings
  if (RE_HAS_WS.test(base64)) {
    base64 = base64.replace(RE_WS_GLOBAL, '');
  }

  if (!base64 || base64.length < 16) {
    throw Object.assign(new Error('Image payload appears empty or invalid.'), { statusCode: 400 });
  }
  if (base64.length > MAX_IMAGE_BASE64_LENGTH) {
    throw Object.assign(
      new Error('One of the images is too large. Please keep each photo under 6 MB.'),
      { statusCode: 400 }
    );
  }

  return { base64, mimeType: normalizedMime };
}

class OcrSummarizerService {
  async summarizeImages({ images = [], style = 'tldr', language = 'Auto' }) {
    if (!Array.isArray(images) || images.length === 0) {
      throw Object.assign(
        new Error('Please select or capture at least 1 photo or screenshot.'),
        { statusCode: 400 }
      );
    }
    if (images.length > MAX_IMAGES) {
      throw Object.assign(
        new Error(`You can scan up to ${MAX_IMAGES} pages at once.`),
        { statusCode: 400 }
      );
    }

    const normalizedStyle = VALID_STYLES.includes(style) ? style : 'tldr';
    const langHint = String(language || 'Auto').trim() || 'Auto';
    const normalizedImages = images.map(normalizeImageInput);
    const totalBase64Len = normalizedImages.reduce((sum, img) => sum + img.base64.length, 0);
    if (totalBase64Len > MAX_TOTAL_BASE64_LENGTH) {
      throw Object.assign(
        new Error('Combined images are too large. Please scan fewer or smaller photos.'),
        { statusCode: 400 }
      );
    }

    const hash = crypto.createHash('sha256');
    hash.update(`ocr:${normalizedStyle}:${langHint}:`);
    for (const img of normalizedImages) {
      hash.update(`${img.mimeType}:${img.base64.length}:`);
      hash.update(img.base64);
    }
    const requestHash = hash.digest('hex');
    const cacheKey = `cache:ocr:${requestHash}`;

    const cached = await cache.getJson(cacheKey);
    if (cached && cached.overview) {
      return { ...cached, cached: true };
    }

    if (inFlightOcr.has(requestHash)) {
      return inFlightOcr.get(requestHash);
    }

    const promise = this._executeOcr({
      normalizedImages,
      normalizedStyle,
      langHint,
      cacheKey,
    }).finally(() => {
      inFlightOcr.delete(requestHash);
    });

    inFlightOcr.set(requestHash, promise);
    return promise;
  }

  async _executeOcr({ normalizedImages, normalizedStyle, langHint, cacheKey }) {
    const systemInstruction =
      'You are Sumora Vision OCR, a precise document transcription and summarization assistant. ' +
      'Transcribe all legible text verbatim across the provided images in page order without inventing words. ' +
      'Return valid JSON matching the exact schema requested.';

    const prompt = [
      'OCR_MODE: multimodal',
      `STYLE_PRESET: ${normalizedStyle}`,
      `PAGE_COUNT: ${normalizedImages.length}`,
      `LANGUAGE_HINT: ${langHint}`,
      `TASK: First accurately extract all visible text into "extractedText" (preserving page order and line breaks). Then follow this summary style: ${STYLE_INSTRUCTIONS[normalizedStyle]}`,
      'OUTPUT JSON SCHEMA:',
      '{',
      '  "title": "Short descriptive title (max 10 words)",',
      '  "extractedText": "Verbatim transcribed text from the image(s)",',
      '  "confidence": "high | medium | low",',
      '  "overview": "Concise summary grounded strictly in the extracted text",',
      '  "bullets": ["Key point 1", "Key point 2"],',
      '  "actionItems": ["Concrete action item if visible"]',
      '}',
    ].join('\n\n');

    let raw;
    let providerName = config.ai.provider || 'gemini';
    try {
      raw = await aiService.generateStructuredJson({
        prompt,
        systemInstruction,
        images: normalizedImages,
      });
      providerName = aiService.getActiveProvider()?.name || providerName;
    } catch (err) {
      throw Object.assign(
        new Error(
          err?.message ||
            'Could not read text from the selected image(s). Try a clearer, brighter photo.'
        ),
        { statusCode: 502 }
      );
    }

    const extractedText = typeof raw?.extractedText === 'string' ? raw.extractedText.trim() : '';
    const overview = typeof raw?.overview === 'string' ? raw.overview.trim() : '';
    const bullets = Array.isArray(raw?.bullets)
      ? raw.bullets.filter((b) => typeof b === 'string' && b.trim())
      : [];
    const actionItems = Array.isArray(raw?.actionItems)
      ? raw.actionItems.filter((a) => typeof a === 'string' && a.trim())
      : [];
    const confidence =
      raw?.confidence === 'high' || raw?.confidence === 'medium' || raw?.confidence === 'low'
        ? raw.confidence
        : extractedText.length > 80
        ? 'high'
        : extractedText.length > 20
        ? 'medium'
        : 'low';

    const wordCount = countWords(extractedText || overview);
    const charCount = (extractedText || overview).length;
    const outputWords =
      countWords(overview) +
      bullets.reduce((acc, b) => acc + countWords(b), 0) +
      actionItems.reduce((acc, a) => acc + countWords(a), 0);
    const readSeconds = Math.max(10, Math.round((outputWords / 220) * 60));
    const estimatedReadTime =
      readSeconds < 60 ? `${readSeconds} sec read` : `${Math.ceil(readSeconds / 60)} min read`;

    const result = {
      title:
        typeof raw?.title === 'string' && raw.title.trim()
          ? raw.title.trim()
          : 'Scanned Note Summary',
      overview,
      bullets,
      actionItems,
      extractedText,
      confidence,
      pageCount: normalizedImages.length,
      style: normalizedStyle,
      sourceType: 'ocr',
      sourceUrl: null,
      wordCount,
      charCount,
      truncated: false,
      estimatedReadTime,
      provider: providerName,
      cached: false,
    };

    cache.setJson(cacheKey, result, OCR_CACHE_TTL_SEC).catch(() => {});
    return result;
  }
}

module.exports = new OcrSummarizerService();
module.exports.ALLOWED_MIME_TYPES = ALLOWED_MIME_TYPES;
module.exports.MAX_IMAGES = MAX_IMAGES;
module.exports.normalizeImageInput = normalizeImageInput;
