const cache = require('./cache.util');

const MAX_LOCAL_JTIS = 5000;
const localRevokedJtis = new Map(); // jti -> expiresAtMs
const localRevokedUserBefore = new Map(); // userId -> revokedAtMs

function pruneExpiredLocal() {
  const now = Date.now();
  if (localRevokedJtis.size > MAX_LOCAL_JTIS) {
    for (const [jti, expMs] of localRevokedJtis.entries()) {
      if (expMs <= now) localRevokedJtis.delete(jti);
    }
  }
}

async function revokeJti(jti, ttlSeconds = 900) {
  if (!jti) return;
  const ttl = Math.max(1, Math.floor(ttlSeconds));
  pruneExpiredLocal();
  localRevokedJtis.set(jti, Date.now() + ttl * 1000);
  await cache.setRaw(`revoked:jti:${jti}`, '1', ttl).catch(() => {});
}

async function revokeAllForUser(userId, ttlSeconds = 3600) {
  if (!userId) return 0;
  const prev = localRevokedUserBefore.get(userId) || 0;
  const nowMs = Math.max(Date.now(), prev + 1);
  localRevokedUserBefore.set(userId, nowMs);
  await cache.setRaw(`revoked:user_before:${userId}`, String(nowMs), Math.max(60, ttlSeconds)).catch(() => {});
  return nowMs;
}

function getNextSafeIssuedAtMs(userId) {
  const revokedBefore = localRevokedUserBefore.get(userId) || 0;
  return Math.max(Date.now(), revokedBefore + 1);
}

async function isTokenRevoked(decoded) {
  if (!decoded) return false;
  const now = Date.now();

  if (decoded.jti) {
    const localExp = localRevokedJtis.get(decoded.jti);
    if (localExp && localExp > now) {
      return true;
    }
    if (localExp && localExp <= now) {
      localRevokedJtis.delete(decoded.jti);
    }
    const redisHit = await cache.getRaw(`revoked:jti:${decoded.jti}`).catch(() => null);
    if (redisHit) return true;
  }

  const userId = decoded.userId || decoded.id || decoded.sub;
  if (userId) {
    const tokenIssuedMs =
      typeof decoded.iatMs === 'number'
        ? decoded.iatMs
        : typeof decoded.iat === 'number'
        ? decoded.iat * 1000
        : null;

    if (tokenIssuedMs !== null) {
      const localBefore = localRevokedUserBefore.get(userId) || 0;
      if (tokenIssuedMs <= localBefore) {
        return true;
      }
      const redisBeforeRaw = await cache.getRaw(`revoked:user_before:${userId}`).catch(() => null);
      const redisBefore = redisBeforeRaw ? Number(redisBeforeRaw) : 0;
      if (redisBefore > 0 && tokenIssuedMs <= redisBefore) {
        return true;
      }
    }
  }

  return false;
}

module.exports = {
  revokeJti,
  revokeAllForUser,
  getNextSafeIssuedAtMs,
  isTokenRevoked,
};
