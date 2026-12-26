import { z } from 'zod';

/**
 * Signup explicitly strips unknown fields (including any client-supplied `role`),
 * and the service always stores role = 'fan'.
 */
export const signupSchema = z
  .object({
    email: z.string().trim().email('Valid email is required').max(254),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    name: z.string().trim().min(1, 'Name is required').max(80),
  })
  .strip();

export const loginSchema = z
  .object({
    email: z.string().trim().email('Valid email is required').max(254),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strip();

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80),
  })
  .strip();

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
