import { z } from 'zod';
import { optionalProfileSchema } from '../../application/optional-profile.schema.js';
import { profileSchema } from '../../application/profile.schema.js';

export { optionalProfileSchema, profileSchema };

const normalizedId = z.uuid().transform((id) => id.toLowerCase());

export const dateOfBirthSchema = z.strictObject({
  birthDate: z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`))
});

export const citySchema = z.strictObject({
  cityId: normalizedId
});

export const interestsSchema = z.strictObject({
  interestIds: z
    .array(normalizedId)
    .min(3, 'At least 3 interests required')
    .max(20, 'Maximum 20 interests allowed')
});

export type DateOfBirthInput = z.infer<typeof dateOfBirthSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type CityInput = z.infer<typeof citySchema>;
export type InterestsInput = z.infer<typeof interestsSchema>;
export type OptionalProfileInput = z.infer<typeof optionalProfileSchema>;
