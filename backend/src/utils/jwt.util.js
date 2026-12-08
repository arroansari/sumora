const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');

/**
 * Generates a signed short-lived access JWT with a unique JTI and explicit token type.
 * @param {object} payload - Data to embed in the token.
 * @param {object} [options] - Optional JWT options.
 * @returns {string} Signed access JWT.
 */
function signAccessToken(payload, options = {}) {
  return jwt.sign(
    {
      ...payload,
      type: 'access',
      jti: payload?.jti || crypto.randomUUID(),
      iatMs: payload?.iatMs || Date.now(),
    },
    config.jwt.secret,
    {
      expiresIn: config.jwt.expiresIn,
      ...options,
    }
  );
}

/**
 * Generates a signed refresh JWT for obtaining new access tokens.
 * @param {object} payload - Data to embed in the refresh token.
 * @param {object} [options] - Optional JWT options.
 * @returns {string} Signed refresh JWT.
 */
function signRefreshToken(payload, options = {}) {
  return jwt.sign(
    {
      ...payload,
      type: 'refresh',
      jti: payload?.jti || crypto.randomUUID(),
    },
    config.jwt.refreshSecret,
    {
      expiresIn: config.jwt.refreshExpiresIn,
      ...options,
    }
  );
}

/**
 * Verifies and decodes an access JWT (rejects refresh tokens).
 * @param {string} token - JWT token string.
 * @returns {object} Decoded payload.
 */
function verifyAccessToken(token) {
  const decoded = jwt.verify(token, config.jwt.secret);
  if (decoded?.type && decoded.type !== 'access') {
    throw new Error('Invalid access token type');
  }
  return decoded;
}

/**
 * Verifies and decodes a refresh JWT.
 * @param {string} token - Refresh JWT token string.
 * @returns {object} Decoded payload.
 */
function verifyRefreshToken(token) {
  const decoded = jwt.verify(token, config.jwt.refreshSecret);
  if (decoded?.type !== 'refresh') {
    throw new Error('Invalid refresh token type');
  }
  return decoded;
}

/**
 * Decodes a JWT without validating expiry/signature (used for logout JTI extraction).
 * @param {string} token
 * @returns {object|null}
 */
function decodeToken(token) {
  return jwt.decode(token);
}

/**
 * Computes a SHA-256 hex digest for storing refresh tokens safely at rest.
 * @param {string} token
 * @returns {string}
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

module.exports = {
  signToken: signAccessToken,
  verifyToken: verifyAccessToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
  hashToken,
};
