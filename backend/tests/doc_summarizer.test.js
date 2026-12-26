const assert = require('assert');
const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/config/db');
const { signAccessToken } = require('../src/utils/jwt.util');
const { aiService, docSummarizerService } = require('../src/modules/ai');
const { normalizeDocumentInput } = require('../src/modules/ai/doc-summarizer.service');

// Minimal valid PDF base64 fixture
const SAMPLE_PDF_BASE64 = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');

const SAMPLE_MD_TEXT =
  '# Q4 Strategy Notes\n' +
  'Our primary objective for Q1 is growing daily active retention from 28 percent to 42 percent by shipping calm, low-friction summarization workflows across YouTube, Digest, Reddit, Cinema, Books, Photo OCR, and PDF Documents. ' +
  'Engineering has completed Redis result caching, zero-allocation word counting, and virtualized summary library rendering so repeat opens and searches remain instantaneous on both iOS and Android devices. ' +
  'Next milestones include launching PDF contract risk extraction, validating offline AsyncStorage durability across upgrades, auditing crash reporting, and delivering refreshed onboarding copy ahead of January 20 release. ' +
  'Every feature ships with automated regression tests, strict input validation, and graceful degradation when external AI providers encounter temporary rate limits.';

async function runTests() {
  console.log('--- Running Doc Summarizer Tests ---');

  // 1. Mime inference & data URI stripping
  const inferred = normalizeDocumentInput({
    base64: `data:application/octet-stream;base64,${SAMPLE_PDF_BASE64}`,
    mimeType: 'application/octet-stream',
    fileName: 'report.pdf',
  });
  assert.strictEqual(inferred.mimeType, 'application/pdf');
  assert.strictEqual(inferred.base64, SAMPLE_PDF_BASE64);

  // 2. Rejects unsupported extensions/mimes
  assert.throws(() =>
    normalizeDocumentInput({
      base64: SAMPLE_PDF_BASE64,
      mimeType: 'application/zip',
      fileName: 'archive.zip',
    })
  );

  const originalProvider = aiService.activeProviderName;
  aiService.setActiveProvider('mock');
  const originalFindUnique = prisma.user.findUnique;
  prisma.user.findUnique = async () => ({
    id: 'doc-test-user',
    email: 'doc@example.com',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  try {
    // 3. Direct PDF summarization
    const pdfRes = await docSummarizerService.summarizeDocument({
      base64: SAMPLE_PDF_BASE64,
      mimeType: 'application/pdf',
      fileName: 'Q4_Strategy.pdf',
      style: 'actions',
      focus: 'executive',
    });
    assert.strictEqual(pdfRes.sourceType, 'doc');
    assert.strictEqual(pdfRes.docFocus, 'executive');
    assert.strictEqual(pdfRes.fileName, 'Q4_Strategy.pdf');
    assert.strictEqual(pdfRes.pageCount, 8);
    assert.ok(pdfRes.actionItems.length > 0);

    // 4. Plain-text Markdown document reuses text summarizer pipeline
    const mdRes = await docSummarizerService.summarizeDocument({
      base64: Buffer.from(SAMPLE_MD_TEXT, 'utf8').toString('base64'),
      mimeType: 'text/markdown',
      fileName: 'notes.md',
      style: 'bullets',
      focus: 'all',
    });
    assert.strictEqual(mdRes.sourceType, 'doc');
    assert.strictEqual(mdRes.fileName, 'notes.md');
    assert.ok(mdRes.overview.length > 10);

    // 5. Route requires auth
    const unauth = await request(app)
      .post('/api/ai/doc-summarize')
      .send({ base64: SAMPLE_PDF_BASE64, mimeType: 'application/pdf', fileName: 'x.pdf' });
    assert.strictEqual(unauth.status, 401);

    // 6. Route succeeds with valid PDF
    const token = signAccessToken({ id: 'doc-test-user', email: 'doc@example.com' });
    const okRes = await request(app)
      .post('/api/ai/doc-summarize')
      .set('Authorization', `Bearer ${token}`)
      .send({
        base64: SAMPLE_PDF_BASE64,
        mimeType: 'application/pdf',
        fileName: 'Strategy.pdf',
        style: 'tldr',
        focus: 'risks',
      });
    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(okRes.body.success, true);
    assert.strictEqual(okRes.body.data.sourceType, 'doc');
    assert.strictEqual(okRes.body.data.docFocus, 'risks');

    // 7. Route rejects unsupported file type
    const badRes = await request(app)
      .post('/api/ai/doc-summarize')
      .set('Authorization', `Bearer ${token}`)
      .send({
        base64: SAMPLE_PDF_BASE64,
        mimeType: 'application/zip',
        fileName: 'bad.zip',
      });
    assert.strictEqual(badRes.status, 400);
  } finally {
    aiService.setActiveProvider(originalProvider);
    prisma.user.findUnique = originalFindUnique;
  }

  console.log('✓ All Doc Summarizer tests passed!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('✗ Doc Summarizer tests failed:', err);
  process.exit(1);
});
