import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error.js';
import { createRateLimit } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { getPubSub, matchChannel } from '../../realtime/pubsub.js';
import { createChatSchema } from './chat.schema.js';
import * as chatService from './chat.service.js';

export const chatRouter = Router({ mergeParams: true });
export const communityChatRouter = Router();

const createGroupSchema = z
  .object({
    name: z.string().trim().min(2, 'Group name is required').max(60),
  })
  .strip();

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    onlyAdminsSend: z.boolean().optional(),
  })
  .strip();

const updateMemberRoleSchema = z
  .object({
    role: z.enum(['admin', 'member']),
  })
  .strip();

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

// --- Global & Friend Group Chat Routes (/api/chat/*) ---

communityChatRouter.get('/global', async (_req, res, next) => {
  try {
    const messages = await chatService.listCommunityMessages('global');
    res.status(200).json({ messages });
  } catch (err) {
    next(err);
  }
});

communityChatRouter.post(
  '/global',
  requireAuth,
  chatRateLimit,
  validateBody(createChatSchema),
  async (req, res, next) => {
    try {
      const message = await chatService.postCommunityMessage('global', req.user!, req.body.text);
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  }
);

communityChatRouter.get('/groups', requireAuth, async (req, res, next) => {
  try {
    const groups = await chatService.listUserGroups(req.user!.id);
    res.status(200).json({ groups });
  } catch (err) {
    next(err);
  }
});

communityChatRouter.post(
  '/groups',
  requireAuth,
  validateBody(createGroupSchema),
  async (req, res, next) => {
    try {
      const group = await chatService.createChatGroup(req.user!, req.body.name);
      res.status(201).json({ group });
    } catch (err) {
      next(err);
    }
  }
);

communityChatRouter.get('/groups/:code', optionalAuth, async (req, res, next) => {
  try {
    const code = String((req.params as Record<string, string | undefined>).code ?? '');
    const group = await chatService.getChatGroupByCode(code, req.user);
    const messages = await chatService.listCommunityMessages(`group:${group.code}`);
    res.status(200).json({ group, messages });
  } catch (err) {
    next(err);
  }
});

communityChatRouter.get('/groups/:code/members', requireAuth, async (req, res, next) => {
  try {
    const code = String((req.params as Record<string, string | undefined>).code ?? '');
    const members = await chatService.listGroupMembers(code, req.user!);
    res.status(200).json({ members });
  } catch (err) {
    next(err);
  }
});

communityChatRouter.patch(
  '/groups/:code',
  requireAuth,
  validateBody(updateGroupSchema),
  async (req, res, next) => {
    try {
      const code = String((req.params as Record<string, string | undefined>).code ?? '');
      const group = await chatService.updateGroupSettings(code, req.user!, req.body);
      res.status(200).json({ group });
    } catch (err) {
      next(err);
    }
  }
);

communityChatRouter.delete('/groups/:code', requireAuth, async (req, res, next) => {
  try {
    const code = String((req.params as Record<string, string | undefined>).code ?? '');
    await chatService.deleteChatGroup(code, req.user!);
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

communityChatRouter.patch(
  '/groups/:code/members/:userId',
  requireAuth,
  validateBody(updateMemberRoleSchema),
  async (req, res, next) => {
    try {
      const params = req.params as Record<string, string | undefined>;
      await chatService.updateGroupMemberRole(
        String(params.code ?? ''),
        req.user!,
        String(params.userId ?? ''),
        req.body.role
      );
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

communityChatRouter.delete('/groups/:code/members/:userId', requireAuth, async (req, res, next) => {
  try {
    const params = req.params as Record<string, string | undefined>;
    await chatService.removeGroupMember(
      String(params.code ?? ''),
      req.user!,
      String(params.userId ?? '')
    );
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

communityChatRouter.post(
  '/groups/:code/messages',
  requireAuth,
  chatRateLimit,
  validateBody(createChatSchema),
  async (req, res, next) => {
    try {
      const code = String((req.params as Record<string, string | undefined>).code ?? '');
      const group = await chatService.getChatGroupByCode(code, req.user);
      if (group.onlyAdminsSend && group.myRole !== 'admin') {
        throw new AppError(403, 'Only group admins can send messages right now.', {
          code: 'ADMINS_ONLY_CHAT',
        });
      }
      const message = await chatService.postCommunityMessage(
        `group:${group.code}`,
        req.user!,
        req.body.text
      );
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  }
);
