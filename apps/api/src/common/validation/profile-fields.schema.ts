import { z } from 'zod';

export const optionalProfileFields = {
  bio: z.string().trim().max(300).nullable().optional(),
  languages: z.array(z.string().trim().min(1).max(10)).nullable().optional(),
  socialLinks: z
    .record(z.string(), z.url({ protocol: /^https?$/ }).regex(/^https?:\/\//i))
    .nullable()
    .optional()
};
