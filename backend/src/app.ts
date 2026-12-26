import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { errorHandler, notFoundApiHandler } from './middleware/error.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { optionalAuth } from './middleware/auth.js';
import { createRateLimit } from './middleware/rateLimit.js';
import { validateBody } from './middleware/validate.js';
import { adminRouter, createBugReportSchema } from './modules/admin/admin.routes.js';
import { createBugReport } from './modules/admin/admin.service.js';
import { askRouter } from './modules/ask/ask.routes.js';
import { chatRouter, communityChatRouter } from './modules/chat/chat.routes.js';
import { matchesRouter } from './modules/matches/matches.routes.js';
import { predictionsRouter } from './modules/predictions/predictions.routes.js';

export function createApp(): express.Express {
  const app = express();

  if (config.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(compression());
  const allowedOrigins = config.CORS_ORIGIN.split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (config.NODE_ENV !== 'production' || !origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/$/, '');
        if (allowedOrigins.includes('*') || allowedOrigins.includes(normalized)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: false,
    })
  );
  app.use(express.json({ limit: '5mb' }));

  // Required health contract
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  const bugReportRateLimit = createRateLimit({
    windowMs: 60_000,
    maxRequests: 5,
    keyFn: (req) => `bug:${req.user?.id ?? req.ip ?? 'unknown'}`,
    message: 'Too many bug reports. Please wait a minute.',
  });

  app.post(
    '/api/bugs',
    optionalAuth,
    bugReportRateLimit,
    validateBody(createBugReportSchema),
    async (req, res, next) => {
      try {
        const report = await createBugReport(req.user, req.body);
        res.status(201).json({ report });
      } catch (err) {
        next(err);
      }
    }
  );

  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/chat', communityChatRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/matches/:id', predictionsRouter);
  app.use('/api/matches/:id', chatRouter);
  app.use('/api/matches/:id', askRouter);

  // Unknown API routes always return JSON 404
  app.use('/api', notFoundApiHandler);

  // Serve built Vite client in the same Node process
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const frontendDist = path.resolve(__dirname, '..', '..', 'frontend', 'dist');
  const indexHtml = path.join(frontendDist, 'index.html');

  if (fs.existsSync(indexHtml)) {
    app.use(express.static(frontendDist));
    app.get('*', (_req, res) => {
      res.sendFile(indexHtml);
    });
  } else {
    app.get('/', (_req, res) => {
      res.status(200).json({
        service: 'krikbuzz-live-api',
        status: 'ok',
        health: '/api/health',
        ws: '/ws?matchId=demo&since=0',
      });
    });
  }

  app.use(errorHandler);
  return app;
}
