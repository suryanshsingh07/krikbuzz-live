import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { createPredictionSchema } from './predictions.schema.js';
import * as predictionsService from './predictions.service.js';

export const predictionsRouter = Router({ mergeParams: true });

const predictionRateLimit = createRateLimit({
  windowMs: 10_000,
  maxRequests: 10,
  message: 'Too many prediction requests. Slow down.',
});

predictionsRouter.post(
  '/predictions',
  requireAuth,
  predictionRateLimit,
  validateBody(createPredictionSchema),
  async (req, res, next) => {
    try {
      const prediction = await predictionsService.placePrediction(
        req.user!.id,
        String(req.params.id),
        req.body
      );
      res.status(201).json({ prediction });
    } catch (err) {
      next(err);
    }
  }
);

predictionsRouter.get('/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const predictions = await predictionsService.getUserPredictions(
      req.user!.id,
      String(req.params.id)
    );
    res.status(200).json({ predictions });
  } catch (err) {
    next(err);
  }
});

predictionsRouter.get('/leaderboard', optionalAuth, async (req, res, next) => {
  try {
    const board = await predictionsService.getLeaderboard(String(req.params.id), req.user?.id);
    res.status(200).json(board);
  } catch (err) {
    next(err);
  }
});
