import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { loginSchema, signupSchema, updateProfileSchema } from './auth.schema.js';
import * as authService from './auth.service.js';

export const authRouter = Router();

const authRateLimit = createRateLimit({
  windowMs: 60_000,
  maxRequests: 20,
  keyFn: (req) => `auth:${req.ip ?? 'unknown'}`,
  message: 'Too many authentication attempts. Try again shortly.',
});

const loginRateLimit = createRateLimit({
  windowMs: 60_000,
  maxRequests: 10,
  keyFn: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `login:${req.ip ?? 'unknown'}:${email}`;
  },
  message: 'Too many login attempts. Try again shortly.',
});

authRouter.post('/signup', authRateLimit, validateBody(signupSchema), async (req, res, next) => {
  try {
    const result = await authService.signup(req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', loginRateLimit, validateBody(loginSchema), async (req, res, next) => {
  try {
    const result = await authService.login(req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.status(200).json({ user: req.user });
});

authRouter.patch(
  '/profile',
  requireAuth,
  validateBody(updateProfileSchema),
  async (req, res, next) => {
    try {
      const user = await authService.updateProfileName(req.user!.id, req.body.name);
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  }
);
