import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from './auth.js';
import { AppError } from './error.js';

/**
 * Superadmin implicitly satisfies every admin check.
 */
export function hasRole(actual: UserRole, allowed: UserRole[]): boolean {
  if (actual === 'superadmin') return true;
  return allowed.includes(actual);
}

export function requireRole(...allowed: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Authentication required', { code: 'UNAUTHORIZED' }));
      return;
    }
    if (!hasRole(req.user.role, allowed)) {
      next(new AppError(403, 'Insufficient permissions', { code: 'FORBIDDEN' }));
      return;
    }
    next();
  };
}
