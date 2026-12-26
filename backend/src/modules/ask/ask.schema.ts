import { z } from 'zod';

export const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Question must be at least 2 characters')
    .max(240, 'Question must be 240 characters or fewer'),
});

export type AskInput = z.infer<typeof askSchema>;
