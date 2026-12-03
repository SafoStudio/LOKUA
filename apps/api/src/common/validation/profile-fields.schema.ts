import { z } from 'zod';

const withoutNullCharacters = (value: string) => !value.includes('\0');
const nullCharacterMessage = 'Null characters are not allowed';

export const optionalProfileFields = {
  bio: z
    .string()
    .trim()
    .max(300)
    .refine(withoutNullCharacters, nullCharacterMessage)
    .nullable()
    .optional(),
  languages: z
    .array(z.string().trim().min(1).max(10).refine(withoutNullCharacters, nullCharacterMessage))
    .nullable()
    .optional(),
  socialLinks: z
    .record(
      z.string().refine(withoutNullCharacters, nullCharacterMessage),
      z
        .url({ protocol: /^https?$/ })
        .regex(/^https?:\/\//i)
        .refine(withoutNullCharacters, nullCharacterMessage)
    )
    .nullable()
    .optional()
};
