import { z } from 'zod';

export const moderationIdParams = z.object({ id: z.uuid().toLowerCase() });
export const moderationText = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((value) => !value.includes('\0'), 'Text must not contain a null character');

export const changeBirthDateSchema = z.strictObject({
  birthDate: z.iso.date(),
  reason: moderationText
});

export type ChangeBirthDateInput = z.infer<typeof changeBirthDateSchema>;
