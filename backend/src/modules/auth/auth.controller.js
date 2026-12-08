const authService = require('./auth.service');

function extractRequestMeta(req) {
  return {
    userAgent: req.get('user-agent') || null,
    ipAddress: req.ip || null,
  };
}

function extractAccessToken(req) {
  if (req.auth?.token) return req.auth.token;
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(\S+)$/i);
    if (match) return match[1].trim();
  }
  if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

class AuthController {
  async register(req, res, next) {
    try {
      const { email, password } = req.body;
      const result = await authService.register({ email, password }, extractRequestMeta(req));
      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async login(req, res, next) {
    try {
      const { email, password } = req.body;
      const result = await authService.login({ email, password }, extractRequestMeta(req));
      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async refresh(req, res, next) {
    try {
      const { refreshToken } = req.body;
      const result = await authService.refresh({ refreshToken }, extractRequestMeta(req));
      res.status(200).json({
        success: true,
        message: 'Session refreshed successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async logout(req, res, next) {
    try {
      const result = await authService.logout({
        userId: req.user?.id || null,
        accessToken: extractAccessToken(req),
        refreshToken: req.body?.refreshToken || null,
        allDevices: Boolean(req.body?.allDevices),
      });
      res.status(200).json({
        success: true,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }

  async me(req, res, next) {
    try {
      const profile = await authService.getProfile(req.user.id);
      res.status(200).json({
        success: true,
        data: profile,
      });
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req, res, next) {
    try {
      const result = await authService.changePassword(
        req.user.id,
        {
          currentPassword: req.body.currentPassword,
          newPassword: req.body.newPassword,
          accessToken: extractAccessToken(req),
        },
        extractRequestMeta(req)
      );
      res.status(200).json({
        success: true,
        message: 'Password updated successfully.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteAccount(req, res, next) {
    try {
      const result = await authService.deleteAccount(req.user.id, {
        accessToken: extractAccessToken(req),
      });
      res.status(200).json({
        success: true,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new AuthController();
