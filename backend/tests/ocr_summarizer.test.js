const assert = require('assert');
const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/config/db');
const { signAccessToken } = require('../src/utils/jwt.util');
const { aiService, ocrSummarizerService } = require('../src/modules/ai');
const { normalizeImageInput } = require('../src/modules/ai/ocr-summarizer.service');

// Tiny valid 1x1 PNG base64 fixture
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function runTests() {
  console.log('--- Running OCR Summarizer Tests ---');

  // 1. Mime normalization & data URI stripping
  const norm = normalizeImageInput({
    base64: `data:image/jpg;base64,${TINY_PNG_BASE64}`,
    mimeType: 'image/jpg',
  });
  assert.strictEqual(norm.mimeType, 'image/jpeg');
  assert.strictEqual(norm.base64, TINY_PNG_BASE64);

  // 2. Rejects unsupported mime types
  assert.throws(() => normalizeImageInput({ base64: TINY_PNG_BASE64, mimeType: 'application/pdf' }));
  assert.throws(() => normalizeImageInput({ base64: 'short', mimeType: 'image/png' }));

  const originalProvider = aiService.activeProviderName;
  aiService.setActiveProvider('mock');
  const originalFindUnique = prisma.user.findUnique;
  prisma.user.findUnique = async () => ({
    id: 'ocr-test-user',
    email: 'ocr@example.com',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  try {
    // 3. Direct service test (multi-page)
    const result = await ocrSummarizerService.summarizeImages({
      images: [
        { base64: TINY_PNG_BASE64, mimeType: 'image/png' },
        { base64: TINY_PNG_BASE64, mimeType: 'image/png' },
      ],
      style: 'actions',
      language: 'English',
    });
    assert.strictEqual(result.sourceType, 'ocr');
    assert.strictEqual(result.pageCount, 2);
    assert.strictEqual(result.style, 'actions');
    assert.strictEqual(result.confidence, 'high');
    assert.ok(result.extractedText.length > 20);
    assert.ok(result.overview.length > 10);
    assert.ok(Array.isArray(result.actionItems) && result.actionItems.length > 0);

    // 4. Route requires auth
    const unauth = await request(app)
      .post('/api/ai/ocr-summarize')
      .send({ images: [{ base64: TINY_PNG_BASE64, mimeType: 'image/png' }] });
    assert.strictEqual(unauth.status, 401);

    // 5. Route rejects empty images
    const token = signAccessToken({ id: 'ocr-test-user', email: 'ocr@example.com' });
    const emptyRes = await request(app)
      .post('/api/ai/ocr-summarize')
      .set('Authorization', `Bearer ${token}`)
      .send({ images: [], style: 'tldr' });
    assert.strictEqual(emptyRes.status, 400);

    // 6. Route rejects >5 pages
    const tooMany = await request(app)
      .post('/api/ai/ocr-summarize')
      .set('Authorization', `Bearer ${token}`)
      .send({
        images: Array.from({ length: 6 }, () => ({
          base64: TINY_PNG_BASE64,
          mimeType: 'image/png',
        })),
      });
    assert.strictEqual(tooMany.status, 400);

    // 7. Route succeeds end-to-end
    const okRes = await request(app)
      .post('/api/ai/ocr-summarize')
      .set('Authorization', `Bearer ${token}`)
      .send({
        images: [{ base64: TINY_PNG_BASE64, mimeType: 'image/png' }],
        style: 'bullets',
        language: 'Auto',
      });
    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(okRes.body.success, true);
    assert.strictEqual(okRes.body.data.sourceType, 'ocr');
    assert.strictEqual(okRes.body.data.pageCount, 1);
    assert.ok(okRes.body.data.extractedText.length > 20);
  } finally {
    aiService.setActiveProvider(originalProvider);
    prisma.user.findUnique = originalFindUnique;
  }

  console.log('✓ All OCR Summarizer tests passed!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('✗ OCR Summarizer tests failed:', err);
  process.exit(1);
});
