const assert = require('assert');
const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/config/db');
const { signAccessToken } = require('../src/utils/jwt.util');
const { aiService, textSummarizerService } = require('../src/modules/ai');
const {
  validateArticleUrl,
  extractReadableTextFromHtml,
  countWords,
} = require('../src/modules/ai/text-summarizer.service');

async function runTests() {
  console.log('--- Running Text Summarizer Tests ---');

  // 1. HTML extraction strips scripts/styles/nav and keeps readable content
  const sampleHtml = `
    <html>
      <head><title>Sample &amp; Article</title><style>.x{color:red}</style></head>
      <body>
        <nav>Menu Home</nav>
        <script>console.log("secret")</script>
        <article><h1>Main Title</h1><p>First important sentence about AI summarization.</p><p>Second sentence with details.</p></article>
        <footer>Copyright 2026</footer>
      </body>
    </html>
  `;
  const extracted = extractReadableTextFromHtml(sampleHtml);
  assert.strictEqual(extracted.title, 'Sample & Article');
  assert.ok(extracted.text.includes('First important sentence'));
  assert.ok(!extracted.text.includes('console.log'));
  assert.ok(!extracted.text.includes('Menu Home'));
  assert.ok(!extracted.text.includes('Copyright 2026'));

  // 1b. Zero-allocation countWords accuracy
  assert.strictEqual(countWords(''), 0);
  assert.strictEqual(countWords('   \t\n\u00a0  '), 0);
  assert.strictEqual(countWords('hello'), 1);
  assert.strictEqual(countWords('one  two\nthree\tfour\u00a0five'), 5);

  // 2. SSRF URL guard blocks private/local hosts
  assert.throws(() => validateArticleUrl('http://localhost:5001/api/health'));
  assert.throws(() => validateArticleUrl('http://127.0.0.1/secret'));
  assert.throws(() => validateArticleUrl('http://169.254.169.254/latest/meta-data/'));
  assert.throws(() => validateArticleUrl('http://192.168.1.1/admin'));
  assert.throws(() => validateArticleUrl('ftp://example.com/file.txt'));
  assert.strictEqual(validateArticleUrl('https://example.com/article'), 'https://example.com/article');

  // 3. Mock provider integration via textSummarizerService
  const originalProvider = aiService.activeProviderName;
  aiService.setActiveProvider('mock');
  try {
    const longSampleText =
      'Team sync notes for the upcoming Q1 launch: the release date is moving to January 20 so QA has two extra weeks to finish end-to-end push notification verification across both iOS and Android devices in staging and production-like environments. ' +
      'Marketing requested updated App Store screenshots and revised onboarding headlines by January 10 to stay on track for editorial review. ' +
      'On the infrastructure side, Redis feed caching lowered p95 API latency by 38 percent across home timeline queries while keeping memory usage safely within cluster limits. ' +
      'Action items: finalize the Entry Hub UI redesign, update onboarding copy, and verify staging autoscaling thresholds before launch day.';
    const res = await textSummarizerService.summarize({
      text: longSampleText,
      style: 'actions',
    });
    assert.strictEqual(res.style, 'actions');
    assert.strictEqual(res.sourceType, 'text');
    assert.ok(res.title.length > 0);
    assert.ok(res.overview.length > 0);
    assert.ok(Array.isArray(res.bullets) && res.bullets.length > 0);
    assert.ok(Array.isArray(res.actionItems) && res.actionItems.length > 0);
    assert.ok(res.wordCount > 10);

    // 4. HTTP route requires auth
    const unauthRes = await request(app)
      .post('/api/ai/summarize-text')
      .send({ text: 'Some long text that should fail without auth token.' });
    assert.strictEqual(unauthRes.status, 401);

    // 5. HTTP route validates empty input (stub user lookup so dev DB stays untouched)
    const originalFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = async () => ({
      id: 'test-user-id',
      email: 'test@example.com',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    try {
      const token = signAccessToken({ id: 'test-user-id', email: 'test@example.com' });
      const emptyRes = await request(app)
        .post('/api/ai/summarize-text')
        .set('Authorization', `Bearer ${token}`)
        .send({ style: 'tldr' });
      assert.strictEqual(emptyRes.status, 400);

      // 6. HTTP route blocks SSRF URL
      const ssrfRes = await request(app)
        .post('/api/ai/summarize-text')
        .set('Authorization', `Bearer ${token}`)
        .send({ url: 'http://127.0.0.1:5001/api/health', style: 'tldr' });
      assert.strictEqual(ssrfRes.status, 400);

      // 6b. HTTP route rejects text below minimum 100-word requirement
      const tooShortRes = await request(app)
        .post('/api/ai/summarize-text')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: 'This short note only has nine words right here.', style: 'tldr' });
      assert.strictEqual(tooShortRes.status, 400);
      assert.ok(tooShortRes.body.message.includes('100 words'));

      // 7. HTTP route succeeds with valid text (>= 100 words)
      const okRes = await request(app)
        .post('/api/ai/summarize-text')
        .set('Authorization', `Bearer ${token}`)
        .send({
          text: longSampleText,
          style: 'bullets',
        });
      assert.strictEqual(okRes.status, 200);
      assert.strictEqual(okRes.body.success, true);
      assert.strictEqual(okRes.body.data.style, 'bullets');
      assert.ok(okRes.body.data.overview.length > 0);

      // 8. Large text (50k chars > old 30k cap) succeeds without validation error
      const fiftyKText = 'Batteries convert chemical energy directly into electrical energy. '.repeat(800);
      assert.ok(fiftyKText.length > 50000);
      const largeRes = await request(app)
        .post('/api/ai/summarize-text')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: fiftyKText, style: 'tldr' });
      assert.strictEqual(largeRes.status, 200);
      assert.strictEqual(largeRes.body.data.chunked, false);
      assert.strictEqual(largeRes.body.data.truncated, false);

      // 9. Very large text (>120k chars) triggers paragraph-aware chunked synthesis
      const hugeText = ('Electrochemistry studies electron transfer in redox reactions.\n').repeat(2200);
      assert.ok(hugeText.length > 130000);
      const chunkedRes = await request(app)
        .post('/api/ai/summarize-text')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: hugeText, style: 'tldr' });
      assert.strictEqual(chunkedRes.status, 200);
      assert.strictEqual(chunkedRes.body.data.chunked, true);
      assert.strictEqual(chunkedRes.body.data.truncated, false);

      // 10. In-flight request coalescing shares a single AI provider call
      let providerCalls = 0;
      const origGen = aiService.generateStructuredJson.bind(aiService);
      aiService.generateStructuredJson = async (args) => {
        providerCalls++;
        await new Promise((r) => setTimeout(r, 40));
        return origGen(args);
      };
      try {
        const dedupeInput = `${longSampleText} unique-coalesce-marker-${Date.now()}`;
        const [r1, r2] = await Promise.all([
          textSummarizerService.summarize({ text: dedupeInput, style: 'tldr' }),
          textSummarizerService.summarize({ text: dedupeInput, style: 'tldr' }),
        ]);
        assert.strictEqual(providerCalls, 1);
        assert.strictEqual(r1.overview, r2.overview);
      } finally {
        aiService.generateStructuredJson = origGen;
      }
    } finally {
      prisma.user.findUnique = originalFindUnique;
    }
  } finally {
    aiService.setActiveProvider(originalProvider);
  }

  console.log('✓ All Text Summarizer tests passed!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('✗ Text Summarizer tests failed:', err);
  process.exit(1);
});
