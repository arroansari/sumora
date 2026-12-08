const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config();

const DEFAULT_DEV_JWT_SECRET = 'sumora_development_secret_key_12345';
const DEFAULT_DEV_REFRESH_SECRET = 'sumora_development_refresh_secret_key_12345';
const DEFAULT_DEV_ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function parseDurationMs(spec, fallbackMs) {
  if (typeof spec === 'number' && Number.isFinite(spec)) return spec * 1000;
  if (!spec || typeof spec !== 'string') return fallbackMs;
  const match = spec.trim().match(/^(\d+)\s*(ms|s|m|h|d)$/i);
  if (!match) return fallbackMs;
  const val = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const multipliers = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return val * (multipliers[unit] || 1000);
}

const env = process.env.NODE_ENV || 'development';
if (env === 'production') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_DEV_JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('Fatal security configuration: JWT_SECRET must be set (>= 32 chars) in production.');
  }
  if (process.env.JWT_REFRESH_SECRET && process.env.JWT_REFRESH_SECRET === process.env.JWT_SECRET) {
    throw new Error('Fatal security configuration: JWT_REFRESH_SECRET must differ from JWT_SECRET in production.');
  }
  if (!process.env.TOKEN_ENCRYPTION_KEY || process.env.TOKEN_ENCRYPTION_KEY === DEFAULT_DEV_ENC_KEY) {
    throw new Error('Fatal security configuration: TOKEN_ENCRYPTION_KEY must be configured in production.');
  }
}

const jwtRefreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '30d';

module.exports = {
  env,
  port: parseInt(process.env.PORT, 10) || 5000,
  databaseUrl: process.env.DATABASE_URL,
  redis: {
    url: process.env.REDIS_URL || undefined,
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    tls: process.env.REDIS_TLS === 'true' || (process.env.REDIS_URL && process.env.REDIS_URL.startsWith('rediss://')),
    rejectUnauthorized: process.env.REDIS_REJECT_UNAUTHORIZED === 'true',
  },
  cors: {
    allowedOrigins: process.env.CORS_ALLOWED_ORIGINS
      ? process.env.CORS_ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
      : ['*'],
  },
  workers: {
    runInProcess: process.env.RUN_WORKERS_IN_PROCESS !== 'false',
  },
  jwt: {
    secret: process.env.JWT_SECRET || DEFAULT_DEV_JWT_SECRET,
    refreshSecret:
      process.env.JWT_REFRESH_SECRET ||
      (process.env.JWT_SECRET ? `${process.env.JWT_SECRET}_refresh` : DEFAULT_DEV_REFRESH_SECRET),
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshExpiresIn: jwtRefreshExpiresIn,
    refreshTtlMs: parseDurationMs(jwtRefreshExpiresIn, 30 * 24 * 60 * 60 * 1000),
  },
  encryption: {
    key: process.env.TOKEN_ENCRYPTION_KEY || DEFAULT_DEV_ENC_KEY,
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5000/api/integrations/youtube/callback',
  },
  websub: {
    secret: process.env.WEBSUB_SECRET || 'websub_secret_key_sumora',
    callbackUrl: process.env.WEBSUB_CALLBACK_URL || 'http://localhost:5000/api/webhooks/youtube',
  },
  reddit: {
    clientId: process.env.REDDIT_CLIENT_ID || '',
    clientSecret: process.env.REDDIT_CLIENT_SECRET || '',
    redirectUri: process.env.REDDIT_REDIRECT_URI || 'http://localhost:5000/api/auth/reddit/callback',
    userAgent: process.env.REDDIT_USER_AGENT || 'Sumora/1.0.0 (by /u/sumora_app)',
  },
  ai: {
    provider: process.env.AI_PROVIDER || 'gemini',
    geminiApiKey: process.env.GEMINI_API_KEY,
    geminiApiKeys: (process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean),
    openaiApiKey: process.env.OPENAI_API_KEY,
    openaiApiKeys: (process.env.OPENAI_API_KEYS || process.env.OPENAI_API_KEY || '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean),
    requestTimeoutMs: parseInt(process.env.AI_REQUEST_TIMEOUT_MS, 10) || 10000,
    videoTimeoutMs: parseInt(process.env.AI_VIDEO_TIMEOUT_MS, 10) || 40000,
    workerConcurrency: parseInt(process.env.AI_WORKER_CONCURRENCY, 10) || 10,
    maxRequestsPerMinute: parseInt(process.env.AI_MAX_REQUESTS_PER_MINUTE, 10) || 120,
    prewarmMinSubscribers: parseInt(process.env.PREWARM_MIN_SUBSCRIBERS, 10) || 0,
  },
  supadata: {
    apiKey: process.env.SUPADATA_API_KEY || 'sd_92410e265e753bc2cc4be134a377cb9c',
  },
};
