const axios = require('axios');
const aiService = require('./ai.service');
const config = require('../../config');

const VALID_STYLES = ['tldr', 'bullets', 'actions', 'eli5'];
const MAX_INPUT_CHARS = 300000;
const SINGLE_PASS_CHARS = 120000;
const CHUNK_TARGET_CHARS = 95000;
const MIN_INPUT_CHARS = 20;
const MIN_INPUT_WORDS = 100;
const MAX_FETCH_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8000;

const STYLE_INSTRUCTIONS = {
  tldr: 'Produce a crisp 2-3 sentence executive summary in "overview" and 2-3 tight key points in "bullets". Keep "actionItems" empty unless tasks are explicitly mentioned.',
  bullets: 'Produce a 1-sentence "overview" and 4-6 clear, scannable, high-signal bullets in "bullets". Keep "actionItems" empty unless tasks are explicitly mentioned.',
  actions: 'Focus heavily on concrete next steps, decisions, owners, and deadlines. Put a 1-sentence "overview", 2-3 context points in "bullets", and concrete actionable tasks in "actionItems".',
  eli5: 'Explain the core message in very simple, everyday plain language suitable for a beginner. Avoid jargon in "overview" and use 3-4 easy-to-read points in "bullets".',
};

function isPrivateOrBlockedHost(hostname) {
  const host = (hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // IPv4 private / link-local / loopback ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function validateArticleUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw Object.assign(new Error('Please enter a valid web URL (starting with https:// or http://).'), { statusCode: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw Object.assign(new Error('Only http:// and https:// article URLs are supported.'), { statusCode: 400 });
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    throw Object.assign(new Error('Private or local network URLs cannot be fetched.'), { statusCode: 400 });
  }
  return parsed.toString();
}

function decodeHtmlEntities(text) {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : ' ';
    });
}

function extractReadableTextFromHtml(html) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';

  // Remove non-content blocks first
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|h[1-6]|li|br|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(cleaned)
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

  return { title, text };
}

async function fetchArticleText(rawUrl) {
  const safeUrl = validateArticleUrl(rawUrl);
  let response;
  try {
    response = await axios.get(safeUrl, {
      timeout: FETCH_TIMEOUT_MS,
      maxContentLength: MAX_FETCH_BYTES,
      maxRedirects: 4,
      responseType: 'text',
      headers: {
        'User-Agent': 'SumoraBot/1.0 (+https://sumora.app)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
      },
    });
  } catch (err) {
    const status = err?.response?.status;
    throw Object.assign(
      new Error(status ? `Could not fetch article (HTTP ${status}). Try pasting the article text instead.` : 'Could not reach that URL. Check the link or paste the text instead.'),
      { statusCode: 400 }
    );
  }

  const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
  const body = typeof response.data === 'string' ? response.data : '';
  if (!body) {
    throw Object.assign(new Error('That page returned empty content. Try pasting the text directly.'), { statusCode: 400 });
  }

  if (contentType.includes('text/plain')) {
    return { title: new URL(safeUrl).hostname, text: body.trim(), url: safeUrl };
  }

  const { title, text } = extractReadableTextFromHtml(body);
  if (!text || text.length < MIN_INPUT_CHARS) {
    throw Object.assign(
      new Error('Could not extract enough readable text from this page (it may require JavaScript or login). Try pasting the text directly.'),
      { statusCode: 400 }
    );
  }

  return { title: title || new URL(safeUrl).hostname, text, url: safeUrl };
}

function buildExtractiveFallback({ text, style, titleHint }) {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 18);

  const fallbackOverview =
    sentences.slice(0, style === 'eli5' ? 2 : 3).join(' ') || text.slice(0, 260).trim();
  const bullets = sentences.slice(0, style === 'bullets' ? 5 : 4).map((s) =>
    s.length > 180 ? `${s.slice(0, 177).trim()}...` : s
  );
  const actionCandidates = sentences.filter((s) =>
    /\b(need|must|should|will|action|todo|next|deadline|by\s+[A-Z]|assign|update|verify|finalize|launch)\b/i.test(s)
  );
  const actionItems =
    style === 'actions'
      ? (actionCandidates.length ? actionCandidates : sentences.slice(0, 3)).slice(0, 5)
      : [];

  const title =
    titleHint ||
    (sentences[0] ? sentences[0].slice(0, 68).replace(/[.,;:]+$/, '') : 'Quick Summary');

  return {
    title,
    overview: fallbackOverview,
    bullets,
    actionItems,
  };
}

function splitTextIntoChunks(text, targetSize = CHUNK_TARGET_CHARS) {
  const chunks = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(cursor + targetSize, text.length);
    if (end < text.length) {
      const paragraphBreak = text.lastIndexOf('\n', end);
      const sentenceBreak = text.lastIndexOf('. ', end);
      const bestBreak = paragraphBreak > cursor + targetSize * 0.6
        ? paragraphBreak + 1
        : sentenceBreak > cursor + targetSize * 0.6
          ? sentenceBreak + 2
          : end;
      end = bestBreak;
    }
    const piece = text.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
  }
  return chunks;
}

class TextSummarizerService {
  async summarize({ text = '', url = '', style = 'tldr' }) {
    const normalizedStyle = VALID_STYLES.includes(style) ? style : 'tldr';
    let sourceType = 'text';
    let sourceUrl = null;
    let titleHint = '';
    let contentText = String(text || '').trim();

    if (url && String(url).trim().length > 0) {
      sourceType = 'url';
      const fetched = await fetchArticleText(url);
      sourceUrl = fetched.url;
      titleHint = fetched.title;
      contentText = fetched.text;
    }

    if (contentText.length < MIN_INPUT_CHARS) {
      throw Object.assign(
        new Error(`Please paste at least ${MIN_INPUT_CHARS} characters to generate a meaningful summary.`),
        { statusCode: 400 }
      );
    }

    const words = contentText.split(/\s+/).filter(Boolean);
    const wordCount = words.length;
    if (sourceType === 'text' && wordCount < MIN_INPUT_WORDS) {
      throw Object.assign(
        new Error(
          `Please paste at least ${MIN_INPUT_WORDS} words to generate a meaningful summary (you entered ${wordCount} ${wordCount === 1 ? 'word' : 'words'}).`
        ),
        { statusCode: 400 }
      );
    }
    const charCount = contentText.length;
    const truncated = charCount > MAX_INPUT_CHARS;
    const workingText = truncated ? contentText.slice(0, MAX_INPUT_CHARS) : contentText;
    let chunked = false;

    const systemInstruction =
      'You are Sumora AI, a concise, strictly grounded summarization assistant. ' +
      'Only use information present in the provided source text. Never fabricate facts, dates, or quotes. ' +
      'Return valid JSON matching the exact requested keys.';

    let synthesisSource = workingText;

    // For very long inputs (>120k chars), extract chunk digests first so nothing gets lost
    if (workingText.length > SINGLE_PASS_CHARS) {
      chunked = true;
      const chunks = splitTextIntoChunks(workingText, CHUNK_TARGET_CHARS);
      const chunkDigests = await Promise.all(
        chunks.map(async (chunk, idx) => {
          const chunkPrompt = [
            `STYLE_PRESET: chunk`,
            `PART ${idx + 1} OF ${chunks.length}`,
            'Extract all essential facts, definitions, conclusions, and action items from this section.',
            'OUTPUT JSON SCHEMA: { "title": "Section topic", "overview": "Detailed summary", "bullets": ["Key fact 1"], "actionItems": [] }',
            'SECTION TEXT:',
            chunk,
          ].join('\n\n');
          try {
            const rawChunk = await aiService.generateStructuredJson({ prompt: chunkPrompt, systemInstruction });
            return [
              `Section ${idx + 1}: ${rawChunk?.title || ''}`,
              rawChunk?.overview || '',
              ...(Array.isArray(rawChunk?.bullets) ? rawChunk.bullets.map((b) => `- ${b}`) : []),
            ]
              .filter(Boolean)
              .join('\n');
          } catch {
            const fb = buildExtractiveFallback({ text: chunk, style: 'bullets', titleHint: `Section ${idx + 1}` });
            return [fb.overview, ...fb.bullets.map((b) => `- ${b}`)].join('\n');
          }
        })
      );
      synthesisSource = chunkDigests.join('\n\n');
    }

    const prompt = [
      `STYLE_PRESET: ${normalizedStyle}`,
      `TASK: ${STYLE_INSTRUCTIONS[normalizedStyle]}`,
      titleHint ? `SOURCE_TITLE: ${titleHint}` : '',
      chunked ? 'NOTE: Synthesize the following section digests from a very long document into one unified summary.' : '',
      'OUTPUT JSON SCHEMA:',
      '{',
      '  "title": "Short descriptive title (max 10 words)",',
      '  "overview": "Concise summary grounded in the source text",',
      '  "bullets": ["Key point 1", "Key point 2"],',
      '  "actionItems": ["Concrete action item if applicable"]',
      '}',
      'SOURCE TEXT:',
      synthesisSource,
    ]
      .filter(Boolean)
      .join('\n\n');

    let parsed;
    let providerName = config.ai.provider || 'gemini';

    try {
      const raw = await aiService.generateStructuredJson({ prompt, systemInstruction });
      providerName = aiService.getActiveProvider()?.name || providerName;
      parsed = {
        title: typeof raw?.title === 'string' && raw.title.trim() ? raw.title.trim() : titleHint || 'Summary',
        overview: typeof raw?.overview === 'string' ? raw.overview.trim() : '',
        bullets: Array.isArray(raw?.bullets) ? raw.bullets.filter((b) => typeof b === 'string' && b.trim()) : [],
        actionItems: Array.isArray(raw?.actionItems)
          ? raw.actionItems.filter((a) => typeof a === 'string' && a.trim())
          : [],
      };
    } catch (err) {
      console.warn('[TextSummarizerService] AI provider unavailable, using extractive fallback:', err?.message);
      providerName = 'extractive-fallback';
      parsed = buildExtractiveFallback({ text: synthesisSource, style: normalizedStyle, titleHint });
    }

    const outputWordCount = [parsed.overview, ...parsed.bullets, ...parsed.actionItems]
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;
    const readSeconds = Math.max(10, Math.round((outputWordCount / 220) * 60));
    const estimatedReadTime = readSeconds < 60 ? `${readSeconds} sec read` : `${Math.ceil(readSeconds / 60)} min read`;

    return {
      title: parsed.title,
      overview: parsed.overview,
      bullets: parsed.bullets,
      actionItems: parsed.actionItems,
      style: normalizedStyle,
      sourceType,
      sourceUrl,
      wordCount,
      charCount,
      truncated,
      chunked,
      estimatedReadTime,
      provider: providerName,
    };
  }
}

module.exports = new TextSummarizerService();
module.exports.VALID_STYLES = VALID_STYLES;
module.exports.validateArticleUrl = validateArticleUrl;
module.exports.extractReadableTextFromHtml = extractReadableTextFromHtml;
