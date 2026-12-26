import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { getPubSub, matchChannel } from '../../realtime/pubsub.js';
import { createChatSchema } from './chat.schema.js';
import * as chatService from './chat.service.js';

export const chatRouter = Router({ mergeParams: true });

const chatRateLimit = createRateLimit({
  windowMs: 10_000,
  maxRequests: 5,
  keyFn: (req) => `chat:${req.user?.id ?? req.ip ?? 'unknown'}`,
  message: 'Slow down — limit is 5 messages per 10 seconds.',
});

chatRouter.get('/chat', async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const messages = await chatService.listRecentMessages(matchId);
    res.status(200).json({ messages });
  } catch (err) {
    next(err);
  }
});

chatRouter.post(
  '/chat',
  requireAuth,
  chatRateLimit,
  validateBody(createChatSchema),
  async (req, res, next) => {
    try {
      const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
      const message = await chatService.postChatMessage(matchId, req.user!, req.body.text);
      await getPubSub().publish(
        matchChannel(matchId),
        JSON.stringify({ type: 'chat', message })
      );
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  }
);
