import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { validateQuery } from '../../middleware/validate.js';
import { ballsQuerySchema } from './matches.schema.js';
import { fetchRealWorldMatches } from './liveFeed.js';
import * as matchesService from './matches.service.js';

export const matchesRouter = Router();

matchesRouter.get('/', async (_req, res, next) => {
  try {
    const data = await matchesService.listMatches();
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

// Must be declared BEFORE `/:id` so Express does not treat "live-feed" as a match ID.
matchesRouter.get('/live-feed', async (_req, res, next) => {
  try {
    const data = await fetchRealWorldMatches();
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

matchesRouter.get('/:id', async (req, res, next) => {
  try {
    const data = await matchesService.getMatchWithScoreboard(String(req.params.id));
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

matchesRouter.get('/:id/balls', validateQuery(ballsQuerySchema), async (req, res, next) => {
  try {
    const since = Number(req.query.since ?? 0);
    const balls = await matchesService.getBallsSince(String(req.params.id), since);
    res.status(200).json({ balls });
  } catch (err) {
    next(err);
  }
});

matchesRouter.post(
  '/:id/simulate',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const result = await matchesService.simulateNextBall(String(req.params.id));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
);
