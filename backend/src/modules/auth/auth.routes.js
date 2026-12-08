const express = require('express');
const authController = require('./auth.controller');
const {
  validateRegister,
  validateLogin,
  validateRefresh,
  validateLogout,
  validateChangePassword,
} = require('./auth.validator');
const { authenticate, optionalAuthenticate } = require('../../middlewares/auth.middleware');
const { authLimiter, refreshLimiter, apiLimiter } = require('../../middlewares/rateLimiter');
const { redditController } = require('../integrations/reddit');

const router = express.Router();

router.post('/register', authLimiter, validateRegister, authController.register);
router.post('/login', authLimiter, validateLogin, authController.login);
router.post('/refresh', refreshLimiter, validateRefresh, authController.refresh);
router.post('/logout', apiLimiter, optionalAuthenticate, validateLogout, authController.logout);
router.get('/me', apiLimiter, authenticate, authController.me);
router.post('/change-password', apiLimiter, authenticate, validateChangePassword, authController.changePassword);
router.delete('/account', apiLimiter, authenticate, authController.deleteAccount);

// ─── Reddit OAuth Endpoints (/api/auth/reddit/*) ──────────────────────────────
router.get('/reddit/connect', optionalAuthenticate, (req, res, next) =>
  redditController.getConnectUrl(req, res, next)
);
router.get('/reddit/callback', (req, res, next) =>
  redditController.handleOAuthCallback(req, res, next)
);

module.exports = router;
