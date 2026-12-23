import { z } from 'zod';

// Route params arrive as strings: "/api/users/42" -> { id: 42 }
export const userIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(255).optional(),
    email: z.email().max(255).toLowerCase().trim().optional(),
    password: z.string().min(6).max(128).optional(),
    role: z.enum(['user', 'admin']).optional(),
  })
  .strict() // reject unknown fields such as id or createdAt
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
