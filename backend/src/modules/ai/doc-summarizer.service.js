const crypto = require('crypto');
const aiService = require('./ai.service');
const textSummarizerService = require('./text-summarizer.service');
const cache = require('../../utils/cache.util');
const config = require('../../config');

const { countWords, VALID_STYLES } = textSummarizerService;

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
]);

const FOCUS_MODES = ['all', 'executive', 'risks', 'data'];
const FOCUS_INSTRUCTIONS = {
  all: 'Cover the entire document evenly with balanced context and takeaways.',
  executive: 'Focus strictly on executive decisions, strategic conclusions, and bottom-line impact.',
  risks: 'Highlight legal/business risks, caveats, open questions, obligations, and deadlines.',
  data: 'Focus on numbers, KPIs, tables, benchmarks, financial figures, and key comparisons.',
};

const STYLE_INSTRUCTIONS = {
  tldr: 'Produce a crisp 2-3 sentence executive summary in "overview" and 2-3 tight key points in "bullets". Keep "actionItems" empty unless tasks are clearly stated.',
  bullets: 'Produce a 1-sentence "overview" and 4-6 high-signal bullets in "bullets". Keep "actionItems" empty unless tasks are explicit.',
  actions: 'Extract concrete next steps, owners, and deadlines into "actionItems". Put a 1-sentence "overview" and 2-3 context points in "bullets".',
  eli5: 'Explain the document in very simple, everyday plain language in "overview" and 3-4 easy points in "bullets".',
};

const MAX_DOC_BASE64_LENGTH = 14 * 1024 * 1024; // ~10MB raw binary PDF
const DOC_CACHE_TTL_SEC = 1800; // 30 minutes
const RE_HAS_WS = /\s/;
const RE_WS_GLOBAL = /\s+/g;

const inFlightDocs = new Map();

function normalizeDocumentInput({ base64, mimeType, fileName }) {
  const mime = String(mimeType || '').toLowerCase().trim().split(';')[0];
  const ext = String(fileName || '').toLowerCase();

  let resolvedMime = mime;
  if (!ALLOWED_DOC_MIMES.has(resolvedMime)) {
    if (ext.endsWith('.pdf')) resolvedMime = 'application/pdf';
    else if (ext.endsWith('.md')) resolvedMime = 'text/markdown';
    else if (ext.endsWith('.csv')) resolvedMime = 'text/csv';
    else if (ext.endsWith('.txt')) resolvedMime = 'text/plain';
  }

  if (!ALLOWED_DOC_MIMES.has(resolvedMime)) {
    throw Object.assign(
      new Error('Unsupported document type. Please choose a PDF, TXT, Markdown, or CSV file.'),
      { statusCode: 400 }
    );
  }

  let cleanBase64 = typeof base64 === 'string' ? base64.trim() : '';
  const dataPrefixIdx = cleanBase64.indexOf('base64,');
  if (dataPrefixIdx !== -1) {
    cleanBase64 = cleanBase64.slice(dataPrefixIdx + 7);
  }
  if (RE_HAS_WS.test(cleanBase64)) {
    cleanBase64 = cleanBase64.replace(RE_WS_GLOBAL, '');
  }

  if (!cleanBase64 || cleanBase64.length < 8) {
    throw Object.assign(new Error('Document payload is empty or invalid.'), { statusCode: 400 });
  }
  if (cleanBase64.length > MAX_DOC_BASE64_LENGTH) {
    throw Object.assign(
      new Error('Document exceeds the 10 MB size limit. Please choose a smaller file.'),
      { statusCode: 400 }
    );
  }

  return {
    base64: cleanBase64,
    mimeType: resolvedMime,
    fileName: String(fileName || 'Document').trim() || 'Document',
  };
}

class DocSummarizerService {
  async summarizeDocument({ base64, mimeType, fileName, style = 'tldr', focus = 'all' }) {
    const normalizedStyle = VALID_STYLES.includes(style) ? style : 'tldr';
    const normalizedFocus = FOCUS_MODES.includes(focus) ? focus : 'all';
    const doc = normalizeDocumentInput({ base64, mimeType, fileName });

    // Plain-text documents (.txt / .md / .csv) reuse the optimized 300k-char chunked text summarizer
    if (doc.mimeType !== 'application/pdf') {
      const decodedText = Buffer.from(doc.base64, 'base64').toString('utf8').trim();
      const textResult = await textSummarizerService.summarize({
        text: decodedText,
        style: normalizedStyle,
      });
      return {
        ...textResult,
        sourceType: 'doc',
        fileName: doc.fileName,
        docFocus: normalizedFocus,
        mimeType: doc.mimeType,
      };
    }

    // Native PDF path via Gemini multimodal inlineData
    const hash = crypto.createHash('sha256');
    hash.update(`doc:${normalizedStyle}:${normalizedFocus}:${doc.mimeType}:`);
    hash.update(doc.base64);
    const requestHash = hash.digest('hex');
    const cacheKey = `cache:doc:${requestHash}`;

    const cached = await cache.getJson(cacheKey);
    if (cached && cached.overview) {
      return { ...cached, cached: true };
    }

    if (inFlightDocs.has(requestHash)) {
      return inFlightDocs.get(requestHash);
    }

    const work = this._summarizePdf({
      doc,
      normalizedStyle,
      normalizedFocus,
      cacheKey,
    }).finally(() => {
      inFlightDocs.delete(requestHash);
    });

    inFlightDocs.set(requestHash, work);
    return work;
  }

  async _summarizePdf({ doc, normalizedStyle, normalizedFocus, cacheKey }) {
    const systemInstruction =
      'You are Sumora Document AI, an accurate PDF analysis and summarization assistant. ' +
      'Only state facts, figures, clauses, and takeaways actually present in the attached PDF. Never fabricate numbers or citations. ' +
      'Return valid JSON matching the exact schema requested.';

    const prompt = [
      'DOC_MODE: pdf',
      `STYLE_PRESET: ${normalizedStyle}`,
      `DOC_FOCUS: ${normalizedFocus}`,
      `FILE_NAME: ${doc.fileName}`,
      `FOCUS_INSTRUCTION: ${FOCUS_INSTRUCTIONS[normalizedFocus]}`,
      `TASK: ${STYLE_INSTRUCTIONS[normalizedStyle]}`,
      'OUTPUT JSON SCHEMA:',
      '{',
      '  "title": "Short descriptive document title (max 10 words)",',
      '  "overview": "Concise summary grounded strictly in the PDF",',
      '  "bullets": ["Key point 1", "Key point 2"],',
      '  "actionItems": ["Concrete action item or obligation if present"],',
      '  "pageEstimate": 1',
      '}',
    ].join('\n\n');

    let raw;
    let providerName = config.ai.provider || 'gemini';
    try {
      raw = await aiService.generateStructuredJson({
        prompt,
        systemInstruction,
        images: [{ base64: doc.base64, mimeType: doc.mimeType }],
      });
      providerName = aiService.getActiveProvider()?.name || providerName;
    } catch (err) {
      throw Object.assign(
        new Error(
          err?.message || 'Could not analyze this PDF. Ensure it is not password-protected.'
        ),
        { statusCode: 502 }
      );
    }

    const overview = typeof raw?.overview === 'string' ? raw.overview.trim() : '';
    const bullets = Array.isArray(raw?.bullets)
      ? raw.bullets.filter((b) => typeof b === 'string' && b.trim())
      : [];
    const actionItems = Array.isArray(raw?.actionItems)
      ? raw.actionItems.filter((a) => typeof a === 'string' && a.trim())
      : [];
    const pageCount = Number.isFinite(raw?.pageEstimate) && raw.pageEstimate > 0
      ? Math.round(raw.pageEstimate)
      : undefined;

    const outputWords =
      countWords(overview) +
      bullets.reduce((acc, b) => acc + countWords(b), 0) +
      actionItems.reduce((acc, a) => acc + countWords(a), 0);
    // Conservative estimate for word count so "time saved" reflects reading a multi-page PDF
    const approxSourceWords = pageCount ? Math.max(pageCount * 350, outputWords * 4) : Math.max(850, outputWords * 5);
    const readSeconds = Math.max(15, Math.round((outputWords / 220) * 60));
    const estimatedReadTime =
      readSeconds < 60 ? `${readSeconds} sec read` : `${Math.ceil(readSeconds / 60)} min read`;

    const result = {
      title:
        typeof raw?.title === 'string' && raw.title.trim()
          ? raw.title.trim()
          : doc.fileName.replace(/\.[^.]+$/, ''),
      overview,
      bullets,
      actionItems,
      style: normalizedStyle,
      sourceType: 'doc',
      sourceUrl: null,
      fileName: doc.fileName,
      docFocus: normalizedFocus,
      mimeType: doc.mimeType,
      pageCount,
      wordCount: approxSourceWords,
      charCount: approxSourceWords * 6,
      truncated: false,
      estimatedReadTime,
      provider: providerName,
      cached: false,
    };

    cache.setJson(cacheKey, result, DOC_CACHE_TTL_SEC).catch(() => {});
    return result;
  }
}

module.exports = new DocSummarizerService();
module.exports.ALLOWED_DOC_MIMES = ALLOWED_DOC_MIMES;
module.exports.FOCUS_MODES = FOCUS_MODES;
module.exports.normalizeDocumentInput = normalizeDocumentInput;
