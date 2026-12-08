const assert = require('assert');
const { signOAuthState, verifyOAuthState } = require('../src/utils/oauth.util');
const redditController = require('../src/modules/integrations/reddit/reddit.controller');

async function runOAuthTests() {
  console.log('🧪 Starting OAuth Security & State Verification Tests...\n');

  // Test 1: Sign and verify valid state
  console.log('Test 1: Sign and verify valid OAuth state');
  const state = signOAuthState({ userId: 'user-12345', platform: 'reddit' });
  assert(typeof state === 'string' && state.length > 20, 'State must be a non-empty string');
  const decoded = verifyOAuthState(state);
  assert.strictEqual(decoded.userId, 'user-12345', 'UserId should match');
  assert.strictEqual(decoded.platform, 'reddit', 'Platform should match');
  console.log('  ✅ Valid state signing and verification passed.\n');

  // Test 2: Tampered state rejection
  console.log('Test 2: Tampered state payload rejection');
  const raw = Buffer.from(state, 'base64url').toString('utf8');
  const parsed = JSON.parse(raw);
  const tamperedData = JSON.stringify({ ...JSON.parse(parsed.data), userId: 'victim-user' });
  const tamperedToken = Buffer.from(JSON.stringify({ data: tamperedData, sig: parsed.sig })).toString('base64url');
  const tamperedDecoded = verifyOAuthState(tamperedToken);
  assert.strictEqual(tamperedDecoded, null, 'Tampered state must return null');
  console.log('  ✅ Tampered state successfully rejected.\n');

  // Test 3: Malformed state rejection
  console.log('Test 3: Malformed state rejection');
  assert.strictEqual(verifyOAuthState('not-a-valid-token'), null);
  assert.strictEqual(verifyOAuthState(''), null);
  assert.strictEqual(verifyOAuthState(null), null);
  console.log('  ✅ Malformed inputs safely rejected.\n');

  // Test 4: Reddit OAuth connect ignores spoofed query.userId and escapes HTML errors
  console.log('Test 4: Reddit OAuth userId binding & HTML error escaping');
  let connectJson = null;
  redditController.getConnectUrl(
    { user: null, query: { userId: 'victim-uuid' }, headers: {} },
    { status: () => ({ json: (body) => { connectJson = body; } }) },
    (err) => { throw err; }
  );
  const decodedSpoofAttempt = verifyOAuthState(connectJson.data.state);
  assert.strictEqual(decodedSpoofAttempt.userId, 'anonymous', 'Unauthenticated connect must not bind query.userId');

  let renderedHtml = '';
  await redditController.handleOAuthCallback(
    { query: { error: '<script>alert(1)</script>' }, headers: { accept: 'text/html' } },
    { status: () => ({ send: (html) => { renderedHtml = html; } }) },
    (err) => { throw err; }
  );
  assert.strictEqual(renderedHtml.includes('<script>alert(1)</script>'), false, 'HTML callback must escape error payloads');
  assert.strictEqual(renderedHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
  console.log('  ✅ Reddit OAuth state binding & HTML escaping verified.\n');

  console.log('🎉 All OAuth Security Tests Passed Successfully!');
}

runOAuthTests().catch((err) => {
  console.error('❌ OAuth Tests Failed:', err);
  process.exit(1);
});
