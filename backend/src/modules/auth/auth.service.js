const crypto = require('crypto');
const bcrypt = require('bcrypt');
const prisma = require('../../config/db');
const config = require('../../config');
const cache = require('../../utils/cache.util');
const { revokeJti, revokeAllForUser, getNextSafeIssuedAtMs } = require('../../utils/tokenRevocation.util');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  decodeToken,
  hashToken,
} = require('../../utils/jwt.util');

const DUMMY_PASSWORD_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8aE8k9gQ8W9X8oK7d0x9M2G2f1xK5a';

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function createAuthError(message, status = 401, name = 'UnauthorizedError') {
  const error = new Error(message);
  error.status = status;
  error.name = name;
  return error;
}

class AuthService {
  /**
   * Generates a fresh access + refresh token pair and persists hashed refresh token state.
   */
  async _issueSessionTokens(user, { familyId = crypto.randomUUID(), userAgent = null, ipAddress = null } = {}, dbClient = prisma) {
    const issuedAtMs = getNextSafeIssuedAtMs(user.id);
    const accessToken = signAccessToken({ userId: user.id, email: user.email, iatMs: issuedAtMs });
    const refreshToken = signRefreshToken({ userId: user.id, familyId });
    const tokenId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + config.jwt.refreshTtlMs);

    await dbClient.refreshToken.create({
      data: {
        id: tokenId,
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        familyId,
        expiresAt,
        userAgent: userAgent ? String(userAgent).slice(0, 255) : null,
        ipAddress: ipAddress ? String(ipAddress).slice(0, 64) : null,
      },
    });

    // Opportunistically clean up expired refresh rows for this user
    prisma.refreshToken
      .deleteMany({
        where: {
          userId: user.id,
          expiresAt: { lt: new Date() },
        },
      })
      .catch(() => {});

    return {
      tokenId,
      token: accessToken,
      accessToken,
      refreshToken,
      expiresIn: config.jwt.expiresIn,
    };
  }

  async _blacklistAccessToken(accessToken) {
    if (!accessToken) return;
    try {
      const decoded = decodeToken(accessToken);
      if (!decoded?.jti) return;
      const nowSec = Math.floor(Date.now() / 1000);
      const ttlSec = decoded.exp ? Math.max(1, decoded.exp - nowSec) : 900;
      await revokeJti(decoded.jti, ttlSec);
    } catch {
      // ignore malformed bearer token on logout
    }
  }

  /**
   * Registers a new user in PostgreSQL and returns initial access + refresh tokens.
   */
  async register({ email, password }, meta = {}) {
    const normalizedEmail = email.toLowerCase().trim();

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw createAuthError('A user with this email address already exists', 409, 'ConflictError');
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        notificationPreferences: {
          create: {
            platform: 'youtube',
            enabled: true,
          },
        },
      },
      select: {
        id: true,
        email: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const session = await this._issueSessionTokens(user, meta);

    return {
      user,
      token: session.token,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
    };
  }

  /**
   * Authenticates user against PostgreSQL and returns access + refresh tokens.
   */
  async login({ email, password }, meta = {}) {
    const normalizedEmail = email.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH).catch(() => {});
      throw createAuthError('Invalid email or password', 401, 'UnauthorizedError');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      throw createAuthError('Invalid email or password', 401, 'UnauthorizedError');
    }

    const cleanUser = sanitizeUser(user);
    const session = await this._issueSessionTokens(cleanUser, meta);

    return {
      user: cleanUser,
      token: session.token,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
    };
  }

  /**
   * Verifies and rotates a refresh token, issuing a new access + refresh token pair.
   * Detects token reuse and revokes the entire token family immediately.
   */
  async refresh({ refreshToken }, meta = {}) {
    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      throw createAuthError('Invalid or expired refresh token', 401, 'UnauthorizedError');
    }

    const tokenHash = hashToken(refreshToken);
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!existing || !existing.user || existing.user.id !== decoded.userId) {
      throw createAuthError('Invalid refresh session', 401, 'UnauthorizedError');
    }

    if (existing.revokedAt) {
      // Reuse detection: invalidate all tokens in this family immediately
      await prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw createAuthError('Session compromised or already refreshed. Please sign in again.', 401, 'UnauthorizedError');
    }

    if (existing.expiresAt <= new Date()) {
      await prisma.refreshToken
        .update({ where: { id: existing.id }, data: { revokedAt: new Date() } })
        .catch(() => {});
      throw createAuthError('Refresh token expired. Please sign in again.', 401, 'UnauthorizedError');
    }

    const session = await prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      if (claimed.count !== 1) {
        await tx.refreshToken.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        throw createAuthError('Session compromised or already refreshed. Please sign in again.', 401, 'UnauthorizedError');
      }

      const issued = await this._issueSessionTokens(
        existing.user,
        { familyId: existing.familyId, userAgent: meta.userAgent, ipAddress: meta.ipAddress },
        tx
      );
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: issued.tokenId },
      });
      return issued;
    });

    return {
      user: existing.user,
      token: session.token,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
    };
  }

  /**
   * Revokes active access JTI and refresh token family (or all sessions for user).
   */
  async logout({ userId = null, accessToken = null, refreshToken = null, allDevices = false } = {}) {
    await this._blacklistAccessToken(accessToken);

    let resolvedUserId = userId;
    let refreshFamilyId = null;

    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      const record = await prisma.refreshToken.findUnique({
        where: { tokenHash },
        select: { familyId: true, userId: true },
      });
      if (record) {
        refreshFamilyId = record.familyId;
        if (!resolvedUserId) resolvedUserId = record.userId;
      }
    }

    if (allDevices && resolvedUserId) {
      await revokeAllForUser(resolvedUserId);
      await prisma.refreshToken.updateMany({
        where: { userId: resolvedUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else if (refreshFamilyId) {
      await prisma.refreshToken.updateMany({
        where: { familyId: refreshFamilyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return { message: 'Logged out successfully' };
  }

  /**
   * Retrieves profile of current user from PostgreSQL.
   */
  async getProfile(userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        createdAt: true,
        updatedAt: true,
        connectedAccounts: {
          select: {
            id: true,
            platform: true,
            platformUserId: true,
            status: true,
            connectedAt: true,
          },
        },
        trackedSources: {
          select: {
            id: true,
            platform: true,
            sourceId: true,
            sourceName: true,
            createdAt: true,
          },
        },
        notificationPreferences: {
          select: {
            id: true,
            platform: true,
            enabled: true,
          },
        },
      },
    });

    if (!user) {
      throw createAuthError('User not found', 404, 'NotFoundError');
    }

    return user;
  }

  /**
   * Permanently deletes user account and cascades all associated data & sessions.
   */
  async deleteAccount(userId, { accessToken = null } = {}) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw createAuthError('User not found', 404, 'NotFoundError');
    }

    await this._blacklistAccessToken(accessToken);
    await revokeAllForUser(userId);

    await prisma.user.delete({
      where: { id: userId },
    });

    await cache.del(`cache:user:${userId}`, `cache:prefs:${userId}`, `cache:integrations:${userId}`);

    return { message: 'Account and all associated personal data have been permanently deleted.' };
  }

  /**
   * Changes an authenticated user's password, revokes all prior access/refresh tokens,
   * and issues a fresh session token pair for the active client.
   */
  async changePassword(userId, { currentPassword, newPassword, accessToken = null }, meta = {}) {
    if (!currentPassword || !newPassword) {
      throw createAuthError('Current password and new password are required', 400, 'ValidationError');
    }
    if (currentPassword === newPassword) {
      throw createAuthError('New password must be different from your current password', 400, 'ValidationError');
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw createAuthError('User not found', 404, 'NotFoundError');
    }

    const isPasswordValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isPasswordValid) {
      // Return 400 instead of 401 so authenticated mobile clients treat this as form validation feedback rather than an expired session.
      throw createAuthError('Current password is incorrect', 400, 'InvalidPasswordError');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this._blacklistAccessToken(accessToken);
    await revokeAllForUser(userId);

    const { cleanUser, session } = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const sanitized = sanitizeUser(updatedUser);
      const issued = await this._issueSessionTokens(sanitized, meta, tx);
      return { cleanUser: sanitized, session: issued };
    });

    await cache.del(`cache:user:${userId}`);

    return {
      user: cleanUser,
      ...session,
    };
  }

  /**
   * Globally deletes expired refresh tokens and long-revoked audit rows.
   */
  async cleanupExpiredRefreshTokens({ revokedRetentionDays = 7 } = {}) {
    const now = new Date();
    const revokedCutoff = new Date(now.getTime() - revokedRetentionDays * 24 * 60 * 60 * 1000);

    const result = await prisma.refreshToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { revokedAt: { lt: revokedCutoff } },
        ],
      },
    });

    return { deletedCount: result.count };
  }
}

module.exports = new AuthService();
