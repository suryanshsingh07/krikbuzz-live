import { z } from 'zod';

export const ballsQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
});

export type BallsQuery = z.infer<typeof ballsQuerySchema>;
