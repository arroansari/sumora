const prisma = require('../config/db');
const { verifyAccessToken } = require('../utils/jwt.util');
const cache = require('../utils/cache.util');
const { isTokenRevoked } = require('../utils/tokenRevocation.util');

const USER_CACHE_TTL_SEC = 300;

function extractBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1].trim() : null;
}

async function findUserByIdCached(userId) {
  const cacheKey = `cache:user:${userId}`;
  const cached = await cache.getJson(cacheKey);
  if (cached) return cached;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (user) {
    await cache.setJson(cacheKey, user, USER_CACHE_TTL_SEC);
  }
  return user;
}

async function authenticate(req, res, next) {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication token is required in Bearer format',
      });
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch (err) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or expired token',
      });
    }

    if (await isTokenRevoked(decoded)) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Session has been revoked',
      });
    }

    const userId = decoded?.userId || decoded?.id || decoded?.sub;
    if (!userId) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid token payload',
      });
    }

    const user = await findUserByIdCached(userId);

    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'User account not found',
      });
    }

    req.user = user;
    req.auth = { token, jti: decoded.jti || null, exp: decoded.exp || null };
    next();
  } catch (error) {
    next(error);
  }
}

async function optionalAuthenticate(req, res, next) {
  try {
    const token = extractBearerToken(req.headers.authorization) || (typeof req.query.token === 'string' ? req.query.token.trim() : null);

    if (token) {
      try {
        const decoded = verifyAccessToken(token);
        if (!(await isTokenRevoked(decoded))) {
          const userId = decoded?.userId || decoded?.id || decoded?.sub;
          if (userId) {
            const user = await findUserByIdCached(userId);
            if (user) {
              req.user = user;
              req.auth = { token, jti: decoded.jti || null, exp: decoded.exp || null };
            }
          }
        }
      } catch (err) {
        // invalid optional token; continue unauthenticated
      }
    }
    next();
  } catch (error) {
    next();
  }
}

module.exports = {
  authenticate,
  optionalAuthenticate,
};
