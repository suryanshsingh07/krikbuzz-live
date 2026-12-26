import { Router } from 'express';
import { createRateLimit } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { askSchema } from './ask.schema.js';
import * as askService from './ask.service.js';

export const askRouter = Router({ mergeParams: true });

const askRateLimit = createRateLimit({
  windowMs: 60_000,
  maxRequests: 20,
  keyFn: (req) => `ask:${req.user?.id ?? req.ip ?? 'unknown'}`,
  message: 'Too many questions. Wait a moment before asking again.',
});

askRouter.post('/ask', askRateLimit, validateBody(askSchema), async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const result = await askService.askMatch(matchId, req.body.question);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});
