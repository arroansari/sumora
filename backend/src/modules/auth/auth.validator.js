const { z } = require('zod');

const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const registerSchema = z.object({
  email: z.string().trim().email('Invalid email address format').max(254, 'Email address is too long'),
  password: passwordPolicySchema,
});

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address format').max(254, 'Email address is too long'),
  password: z.string().min(1, 'Password is required').max(128, 'Password must not exceed 128 characters'),
});

const refreshSchema = z.object({
  refreshToken: z.string().trim().min(1, 'Refresh token is required'),
});

const logoutSchema = z
  .object({
    refreshToken: z.string().trim().min(1).optional(),
    allDevices: z.boolean().optional(),
  })
  .optional()
  .default({});

const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, 'Current password is required')
    .max(128, 'Password must not exceed 128 characters'),
  newPassword: passwordPolicySchema,
});

function createBodyValidator(schema) {
  return function validateBody(req, res, next) {
    try {
      req.body = schema.parse(req.body ?? {});
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          error: 'ValidationError',
          message: err.errors[0]?.message || 'Invalid input data',
          details: err.errors,
        });
      }
      next(err);
    }
  };
}

module.exports = {
  validateRegister: createBodyValidator(registerSchema),
  validateLogin: createBodyValidator(loginSchema),
  validateRefresh: createBodyValidator(refreshSchema),
  validateLogout: createBodyValidator(logoutSchema),
  validateChangePassword: createBodyValidator(changePasswordSchema),
};
