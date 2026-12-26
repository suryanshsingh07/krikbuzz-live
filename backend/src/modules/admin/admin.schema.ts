import { z } from 'zod';

export const updateRoleSchema = z.object({
  role: z.enum(['fan', 'admin']),
});

export const createMatchSchema = z.object({
  id: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Match ID may contain lowercase letters, numbers, and hyphens only'),
  title: z.string().trim().min(3).max(120),
  teamA: z.string().trim().min(2).max(60),
  teamB: z.string().trim().min(2).max(60),
  startsAt: z.string().datetime({ message: 'startsAt must be an ISO UTC timestamp' }),
  oversLimit: z.coerce.number().int().min(1).max(50).default(20),
});

export const updateMatchSchema = z.object({
  startsAt: z.string().datetime().optional(),
  status: z.enum(['scheduled', 'cancelled']).optional(),
});

export const moderateUserSchema = z.object({
  action: z.enum(['mute', 'unmute', 'ban', 'unban']),
  durationMinutes: z.coerce.number().int().min(1).max(10_080).optional(),
});

export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type CreateMatchInput = z.infer<typeof createMatchSchema>;
export type UpdateMatchInput = z.infer<typeof updateMatchSchema>;
export type ModerateUserInput = z.infer<typeof moderateUserSchema>;
