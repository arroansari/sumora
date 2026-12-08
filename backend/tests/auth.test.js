const assert = require('assert');
const { encrypt, decrypt } = require('../src/utils/encryption.util');
const {
  signToken,
  verifyToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} = require('../src/utils/jwt.util');
const bcrypt = require('bcryptjs');

async function runTests() {
  console.log('🧪 Starting Phase 1 Backend Foundation Tests...\n');

  // Test 1: Encryption Utility (AES-256-GCM)
  console.log('Test 1: AES-256-GCM Token Encryption & Decryption');
  const sampleToken = 'ya29.a0AfH6SMD_mock_google_oauth_access_token_1234567890';
  const encrypted = encrypt(sampleToken);
  assert.ok(encrypted, 'Encrypted output should not be null');
  assert.notStrictEqual(encrypted, sampleToken, 'Ciphertext should not match plaintext');
  assert.strictEqual(encrypted.split(':').length, 3, 'Format must be iv:authTag:ciphertext');

  const decrypted = decrypt(encrypted);
  assert.strictEqual(decrypted, sampleToken, 'Decrypted text must match original plaintext');

  // Verify tampering detection (GCM auth tag check)
  const parts = encrypted.split(':');
  const tamperedCiphertext = parts[0] + ':' + parts[1] + ':' + parts[2].slice(0, -2) + 'ff';
  assert.throws(
    () => decrypt(tamperedCiphertext),
    /Unsupported state or unable to authenticate data|bad decrypt/i,
    'Tampered ciphertext must fail authentication'
  );
  console.log('  ✅ Encryption, decryption, and integrity verification passed.');

  // Test 2: JWT Utility
  console.log('\nTest 2: JWT Token Signing & Verification');
  const payload = { userId: 'user-uuid-1234', email: 'test@example.com' };
  const token = signToken(payload);
  assert.ok(token, 'Signed token should be generated');

  const decoded = verifyToken(token);
  assert.strictEqual(decoded.userId, payload.userId, 'Decoded userId should match');
  assert.strictEqual(decoded.email, payload.email, 'Decoded email should match');

  assert.throws(
    () => verifyToken('invalid.jwt.token'),
    /jwt malformed|invalid token/i,
    'Invalid token must be rejected'
  );
  console.log('  ✅ JWT signing and verification passed.');

  // Test 3: Password Hashing (bcryptjs)
  console.log('\nTest 3: Password Hashing with bcrypt');
  const password = 'SuperSecurePassword123!';
  const hash = await bcrypt.hash(password, 10);
  assert.notStrictEqual(hash, password, 'Hash should not match plaintext password');

  const isMatch = await bcrypt.compare(password, hash);
  assert.strictEqual(isMatch, true, 'bcrypt.compare should return true for valid password');

  const isWrongMatch = await bcrypt.compare('WrongPassword456!', hash);
  assert.strictEqual(isWrongMatch, false, 'bcrypt.compare should return false for invalid password');
  console.log('  ✅ Password hashing and comparison passed.');

  // Test 4: Zod Validation Schemas
  console.log('\nTest 4: Input Validation via Zod');
  const { validateRegister, validateLogin } = require('../src/modules/auth/auth.validator');

  // Test invalid email
  let req = { body: { email: 'not-an-email', password: 'password123' } };
  let statusResult = null;
  let jsonResult = null;
  let res = {
    status: (code) => {
      statusResult = code;
      return {
        json: (data) => {
          jsonResult = data;
        },
      };
    },
  };
  let nextCalled = false;
  validateRegister(req, res, () => {
    nextCalled = true;
  });
  assert.strictEqual(statusResult, 400, 'Invalid email should return 400');
  assert.strictEqual(nextCalled, false, 'Next should not be called on validation failure');

  // Test short password (< 8 chars)
  req = { body: { email: 'valid@example.com', password: 'short' } };
  statusResult = null;
  validateRegister(req, res, () => {
    nextCalled = true;
  });
  assert.strictEqual(statusResult, 400, 'Password under 8 chars should return 400');

  // Test valid registration data
  req = { body: { email: 'User@Example.com ', password: 'ValidPassword123!' } };
  nextCalled = false;
  validateRegister(req, res, () => {
    nextCalled = true;
  });
  assert.strictEqual(nextCalled, true, 'Valid payload should call next()');
  assert.strictEqual(req.body.email, 'User@Example.com', 'Email should be trimmed');
  console.log('  ✅ Input validation passed.');

  // Test 5: Express App Route Mounting
  console.log('\nTest 5: Express App Route Mounting');
  const app = require('../src/app');
  assert.ok(app, 'Express app should be successfully exported');
  console.log('  ✅ Express app initialized and all routes mounted.');

  // Test 6: Verify Account Deletion Endpoint is Mounted
  console.log('\nTest 6: Account Deletion Route (/api/auth/account DELETE)');
  const authRoutes = require('../src/modules/auth/auth.routes');
  const deleteRoute = authRoutes.stack.find(
    (layer) => layer.route && layer.route.path === '/account' && layer.route.methods.delete
  );
  assert.ok(deleteRoute, 'DELETE /account route must be registered in auth router');
  console.log('  ✅ Account deletion route verified.');

  // Test 7: Access vs Refresh JWT token isolation
  console.log('\nTest 7: Access vs Refresh JWT isolation');
  const accessTok = signAccessToken(payload);
  const refreshTok = signRefreshToken({ userId: payload.userId, familyId: 'fam-1' });
  assert.strictEqual(verifyAccessToken(accessTok).type, 'access');
  assert.strictEqual(verifyRefreshToken(refreshTok).type, 'refresh');
  assert.throws(() => verifyRefreshToken(accessTok), /invalid signature|Invalid refresh token type/i);
  assert.throws(() => verifyAccessToken(refreshTok), /invalid signature|Invalid access token type/i);
  console.log('  ✅ Access and refresh JWT isolation verified.');

  // Test 8: Strong password & refresh validation
  console.log('\nTest 8: Strong password policy & refresh validator');
  const { validateRefresh } = require('../src/modules/auth/auth.validator');
  let weakStatus = null;
  validateRegister(
    { body: { email: 'weak@example.com', password: 'alllowercase123' } },
    { status: (c) => ({ json: () => { weakStatus = c; } }) },
    () => {}
  );
  assert.strictEqual(weakStatus, 400, 'Password missing uppercase must be rejected');

  let refreshStatus = null;
  validateRefresh(
    { body: { refreshToken: '' } },
    { status: (c) => ({ json: () => { refreshStatus = c; } }) },
    () => {}
  );
  assert.strictEqual(refreshStatus, 400, 'Empty refreshToken must be rejected');
  console.log('  ✅ Validator rules verified.');

  // Test 9: Refresh route & rate limiter registration
  console.log('\nTest 9: Auth router /refresh & /logout endpoints');
  const refreshRoute = authRoutes.stack.find(
    (layer) => layer.route && layer.route.path === '/refresh' && layer.route.methods.post
  );
  const logoutRoute = authRoutes.stack.find(
    (layer) => layer.route && layer.route.path === '/logout' && layer.route.methods.post
  );
  assert.ok(refreshRoute, 'POST /refresh route must be registered');
  assert.ok(logoutRoute, 'POST /logout route must be registered');
  console.log('  ✅ Auth routes verified.');

  // Test 10: DB-backed register, login, refresh rotation, reuse detection & logout
  console.log('\nTest 10: Register, Login, Refresh Rotation, Reuse Detection & Logout');
  const prisma = require('../src/config/db');
  const authService = require('../src/modules/auth/auth.service');
  const testEmail = `auth_e2e_${Date.now()}@sumora.test`;
  let createdUserId = null;
  try {
    const reg = await authService.register(
      { email: testEmail, password: 'Password123!' },
      { userAgent: 'JestAuthTest', ipAddress: '127.0.0.1' }
    );
    createdUserId = reg.user.id;
    assert.ok(reg.accessToken && reg.refreshToken, 'Register must return accessToken and refreshToken');

    const logged = await authService.login({ email: testEmail, password: 'Password123!' });
    assert.ok(logged.accessToken && logged.refreshToken, 'Login must return accessToken and refreshToken');

    const rotated = await authService.refresh({ refreshToken: logged.refreshToken });
    assert.ok(rotated.accessToken && rotated.refreshToken);
    assert.notStrictEqual(rotated.refreshToken, logged.refreshToken, 'Refresh must rotate refreshToken');

    // Reusing old refresh token must fail AND revoke the family
    let reuseErr = null;
    try {
      await authService.refresh({ refreshToken: logged.refreshToken });
    } catch (e) {
      reuseErr = e;
    }
    assert.ok(reuseErr && reuseErr.status === 401, 'Reused refresh token must fail with 401');

    let postReuseErr = null;
    try {
      await authService.refresh({ refreshToken: rotated.refreshToken });
    } catch (e) {
      postReuseErr = e;
    }
    assert.ok(postReuseErr && postReuseErr.status === 401, 'Family must be revoked after reuse detection');

    await authService.logout({ userId: createdUserId, accessToken: rotated.accessToken, allDevices: true });

    const { isTokenRevoked } = require('../src/utils/tokenRevocation.util');
    assert.strictEqual(
      await isTokenRevoked(verifyAccessToken(reg.accessToken)),
      true,
      'allDevices logout must revoke earlier access tokens'
    );
    assert.strictEqual(
      await isTokenRevoked(verifyAccessToken(rotated.accessToken)),
      true,
      'logout must revoke active access token JTI'
    );

    // Concurrent refresh race on single refresh token: only 1 may succeed
    const session3 = await authService.login({ email: testEmail, password: 'Password123!' });
    const raceResults = await Promise.allSettled([
      authService.refresh({ refreshToken: session3.refreshToken }),
      authService.refresh({ refreshToken: session3.refreshToken }),
    ]);
    const fulfilledCount = raceResults.filter((r) => r.status === 'fulfilled').length;
    const rejectedCount = raceResults.filter((r) => r.status === 'rejected').length;
    assert.strictEqual(fulfilledCount, 1, 'Exactly one concurrent refresh may succeed');
    assert.strictEqual(rejectedCount, 1, 'Second concurrent refresh must be rejected');
    console.log('  ✅ Register, login, rotation, reuse detection, race safety & logout verified.');
  } finally {
    if (createdUserId) {
      await authService.deleteAccount(createdUserId).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }

  console.log('\n🎉 All Phase 1 Foundation Tests Passed Successfully!');
}

runTests().catch(async (err) => {
  console.error('\n❌ Test failed:', err);
  try {
    const prisma = require('../src/config/db');
    await prisma.$disconnect().catch(() => {});
  } catch {}
  process.exit(1);
});

