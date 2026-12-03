import { z } from 'zod';

export const profileSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .refine((value) => !value.includes('\0'), 'Null characters are not allowed'),
  mainPhotoUrl: z
    .url({ protocol: /^https?$/ })
    .trim()
    .max(2048)
    .regex(/^https?:\/\//i)
    .refine((value) => !value.includes('\0'), 'Null characters are not allowed')
});
