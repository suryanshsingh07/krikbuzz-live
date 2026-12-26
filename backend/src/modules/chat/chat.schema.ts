import { z } from 'zod';

export const createChatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(300, 'Message must be 300 characters or fewer'),
});

export type CreateChatInput = z.infer<typeof createChatSchema>;
