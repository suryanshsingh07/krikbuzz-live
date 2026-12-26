import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createBugReportSchema,
  createMatchSchema,
  moderateUserSchema,
  updateBugStatusSchema,
  updateMatchSchema,
  updateRoleSchema,
} from './admin.schema.js';
import * as adminService from './admin.service.js';

export const adminRouter = Router();

// Every admin route requires authentication and at least `admin` role (`superadmin` passes automatically).
adminRouter.use(requireAuth, requireRole('admin'));

adminRouter.get('/metrics', async (_req, res, next) => {
  try {
    res.status(200).json(await adminService.getSystemMetrics());
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/users', async (_req, res, next) => {
  try {
    res.status(200).json({ users: await adminService.listUsers() });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch(
  '/users/:id/role',
  requireRole('superadmin'),
  validateBody(updateRoleSchema),
  async (req, res, next) => {
    try {
      const result = await adminService.setUserRole(req.user!, String(req.params.id), req.body.role);
      res.status(200).json({ user: result });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post(
  '/users/:id/moderate',
  validateBody(moderateUserSchema),
  async (req, res, next) => {
    try {
      const result = await adminService.moderateUser(req.user!, String(req.params.id), req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post('/matches', validateBody(createMatchSchema), async (req, res, next) => {
  try {
    const match = await adminService.createMatch(req.user!, req.body);
    res.status(201).json({ match });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/matches/:id', validateBody(updateMatchSchema), async (req, res, next) => {
  try {
    const match = await adminService.updateMatch(req.user!, String(req.params.id), req.body);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/chat/:messageId', async (req, res, next) => {
  try {
    const result = await adminService.deleteChatMessage(req.user!, String(req.params.messageId));
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/audit', requireRole('superadmin'), async (_req, res, next) => {
  try {
    res.status(200).json({ logs: await adminService.getAuditLogs() });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/bugs', requireRole('superadmin'), async (_req, res, next) => {
  try {
    res.status(200).json({ bugs: await adminService.listBugReports() });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch(
  '/bugs/:id',
  requireRole('superadmin'),
  validateBody(updateBugStatusSchema),
  async (req, res, next) => {
    try {
      const bug = await adminService.updateBugReportStatus(
        req.user!,
        String(req.params.id),
        req.body.status
      );
      res.status(200).json({ bug });
    } catch (err) {
      next(err);
    }
  }
);

// Public / optional-auth endpoint so any user can report a bug with an instant screenshot.
export { createBugReportSchema };
