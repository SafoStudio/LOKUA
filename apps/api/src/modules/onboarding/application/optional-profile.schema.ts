import { z } from 'zod';
import { optionalProfileFields } from '../../../common/validation/profile-fields.schema.js';

export const optionalProfileSchema = z
  .object(optionalProfileFields)
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one optional field required'
  });
